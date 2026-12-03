'use strict';

const jvmLanguages = new Set(['java','kotlin','groovy']);
const projectFiles = '**/{pom.xml,build.gradle,build.gradle.kts,build.sbt,*.java}';
const excluded = '**/{.git,.gradle,node_modules,build,target,out,bin}/**';
const javaSource = document => !document.isClosed && document.uri?.scheme==='file' && jvmLanguages.has(document.languageId);
const javaEditorOpen = documents => documents.some(document =>
  !document.isClosed && document.uri?.scheme === 'file' && document.languageId === 'java');
const javaEngineAllowed = (desktop, workspaceMode, documents) =>
  !desktop || (workspaceMode !== undefined && (workspaceMode !== 'datagrip' || javaEditorOpen(documents)));

function registerJavaAutostart(vscode,start,reportError,allowsStart=()=>true) {
  let closed=false, admitted=false, generation=0;
  const workspace = vscode.workspace;
  function eligible() {
    return !closed && !admitted && workspace.isTrusted && allowsStart();
  }
  function admit() {
    if (!eligible()) return;
    admitted=true;
    void start().then(started => {
      if (started === false && !closed) {
        admitted=false;
        check();
      }
    }).catch(error => {
      // A failed launch must not permanently consume the automatic start slot.
      // A later Java document, workspace change, or trust grant can retry it.
      admitted = false;
      if (!closed) reportError(error);
    });
  }
  async function inspect() {
    if (!eligible()) return;
    const request=++generation;
    if (workspace.textDocuments.some(javaSource)) return admit();
    if (!workspace.workspaceFolders?.length) return;
    const files = await workspace.findFiles(projectFiles,excluded,1);
    if (files.length && generation===request) admit();
  }
  const check = () => { void inspect().catch(error => { if(!closed)reportError(error); }); };
  const subscriptions = [
    workspace.onDidOpenTextDocument(document => { if(javaSource(document))admit(); }),
    workspace.onDidChangeWorkspaceFolders(check),
    workspace.onDidGrantWorkspaceTrust(check)
  ];
  check();
  return { check, get admitted(){return admitted;}, dispose(){
    closed=true;
    for(const subscription of subscriptions)subscription.dispose();
  }};
}

function registerJavaDefinitionStartup(vscode, { start, provider, isAvailable, onAttempt = () => {} }) {
  return vscode.languages.registerDefinitionProvider({ scheme: 'file', language: 'java' }, {
    async provideDefinition(document, position, token) {
      onAttempt('request');
      if (token.isCancellationRequested) { onAttempt('cancelled'); return; }
      if (!isAvailable()) { onAttempt('unavailable'); return; }
      if (provider(document)) { onAttempt('provider-ready'); return; }
      const version = document.version;
      try {
        if (await start(token) === false) { onAttempt('startup-incomplete'); return; }
      } catch {
        // Java startup already publishes the failure and recovery action in its status item.
        onAttempt('startup-error');
        return;
      }
      if (token.isCancellationRequested || document.isClosed || document.version !== version || !isAvailable()) {
        onAttempt('source-or-engine-changed');
        return;
      }
      const ready = provider(document);
      if (!ready) { onAttempt('provider-missing'); return; }
      onAttempt('forwarded');
      return ready.provideDefinition(document, position, token);
    }
  });
}

function createDefinitionReadiness(timeout = 180000, now = Date.now) {
  const { promise, resolve } = Promise.withResolvers();
  const deadline = now() + timeout;
  let ready = false, stopped = false;
  return {
    get isReady() { return ready; },
    complete() { if (!stopped) ready = true; resolve(); },
    stop() { stopped = true; resolve(); },
    async wait(token) {
      const remaining = deadline - now();
      if (ready || stopped || remaining <= 0 || token?.isCancellationRequested) {
        return ready && !stopped && !token?.isCancellationRequested;
      }
      let timer, subscription, cancelled = false;
      try {
        await Promise.race([promise, new Promise(done => {
          timer = setTimeout(done, remaining);
          subscription = token?.onCancellationRequested(() => { cancelled = true; done(); });
        })]);
      } finally {
        clearTimeout(timer);
        subscription?.dispose();
      }
      return ready && !stopped && !cancelled && !token?.isCancellationRequested;
    }
  };
}

function createProjectModelRefresh({ eligible, refresh, reportError }) {
  const inFlight = new WeakSet();
  return server => {
    if (!server || !eligible(server) || inFlight.has(server)) return;
    inFlight.add(server);
    void Promise.resolve().then(async () => {
      if (!eligible(server)) return;
      await refresh();
    }).catch(reportError).finally(() => inFlight.delete(server));
  };
}

module.exports = {registerJavaAutostart, registerJavaDefinitionStartup, createDefinitionReadiness,
  createProjectModelRefresh, javaEngineAllowed};
