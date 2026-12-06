'use strict';

const { setTimeout: waitForRetry } = require('node:timers/promises');

const jvmLanguages = new Set(['java','kotlin','groovy']);
const projectFiles = '**/{pom.xml,build.gradle,build.gradle.kts,build.sbt,*.java}';
const excluded = '**/{.git,.gradle,node_modules,build,target,out,bin}/**';
const javaSource = document => !document.isClosed && document.uri?.scheme==='file' && jvmLanguages.has(document.languageId);
const javaDocumentSelector = [{ scheme: 'file', language: 'java' }, { scheme: 'jdt', language: 'java' }];
const javaEditorOpen = documents => documents.some(document =>
  !document.isClosed && document.uri?.scheme === 'file' && document.languageId === 'java');
const javaEngineAllowed = (desktop, workspaceMode, documents) =>
  !desktop || (workspaceMode !== undefined && workspaceMode !== 'datagrip') || javaEditorOpen(documents);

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
      const incomplete = started === false || started && typeof started.state === 'string' &&
        !['starting', 'running'].includes(started.state);
      if (incomplete && !closed) {
        // A configuration-required or disabled engine is not an admitted Java
        // session. Wait for a settings, workspace or mode event before retrying;
        // retrying immediately here would spin on the same missing setting.
        admitted=false;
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

function shouldRestartJavaAfterSettings({ desktop, modeActive, admitted, hasClient, canStart, state }) {
  return !desktop || modeActive && (admitted || hasClient || canStart &&
    ['configuration-required', 'disabled', 'error'].includes(state));
}

function definitionUnavailableReason({ disposed, containerOwner, modeActive, trusted, enabled, hasClient, javaHome, serverPath }) {
  if (disposed) return 'disposed';
  if (containerOwner) return 'container-owned';
  if (!modeActive) return 'java-mode-inactive';
  if (!trusted) return 'workspace-untrusted';
  if (!enabled) return 'java-disabled';
  if (!hasClient && (!javaHome || !serverPath)) return 'engine-unconfigured';
  return undefined;
}

function registerJavaDefinitionStartup(vscode, { start, provider, isAvailable, unavailableReason = () => 'unknown', onAttempt = () => {} }) {
  return vscode.languages.registerDefinitionProvider(javaDocumentSelector, {
    async provideDefinition(document, position, token) {
      onAttempt('request');
      if (token.isCancellationRequested) { onAttempt('cancelled'); return; }
      if (!isAvailable()) { onAttempt('unavailable', unavailableReason()); return; }
      const existing = provider(document);
      if (existing) {
        onAttempt('provider-ready');
        return existing.direct === true ? existing.provideDefinition(document, position, token) : undefined;
      }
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
  let ready = false, stopped = false;
  return {
    get isReady() { return ready; },
    complete() { if (!stopped) ready = true; resolve(); },
    stop() { stopped = true; resolve(); },
    async wait(token) {
      // A large workspace can still be importing when a user clicks well after
      // the server starts. Give each navigation request its own wait window.
      const deadline = now() + timeout;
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

function createProjectModelRefresh({ eligible, refresh, retryable = () => false,
  retryResult = () => false, reportError, onRetry = () => {},
  delays = [10000, 20000, 40000], wait = (ms, signal) => waitForRetry(ms, undefined, { signal }) }) {
  const active = new Map();
  const schedule = server => {
    if (!server || !eligible(server) || active.has(server)) return;
    const controller = new AbortController();
    active.set(server, controller);
    void Promise.resolve().then(async () => {
      for (let attempt = 0; attempt <= delays.length; attempt++) {
        if (controller.signal.aborted || !eligible(server)) return;
        let failure;
        try {
          const model = await refresh(controller.signal);
          if (controller.signal.aborted || !eligible(server)) return;
          if (!await retryResult(model)) return;
          failure = Error('Java Projects is still waiting for imported project metadata.');
        } catch (error) {
          if (controller.signal.aborted || !eligible(server)) return;
          if (!retryable(error)) { reportError(error); return; }
          failure = error;
        }
        if (attempt === delays.length) { reportError(failure); return; }
        onRetry(attempt + 1, delays[attempt]);
        try { await wait(delays[attempt], controller.signal); }
        catch (error) {
          if (!controller.signal.aborted) reportError(error);
          return;
        }
      }
    }).catch(error => {
      if (!controller.signal.aborted && eligible(server)) reportError(error);
    }).finally(() => { if (active.get(server) === controller) active.delete(server); });
  };
  schedule.cancelAll = () => {
    for (const controller of active.values()) controller.abort();
    active.clear();
  };
  return schedule;
}

module.exports = {registerJavaAutostart, shouldRestartJavaAfterSettings,
  registerJavaDefinitionStartup, definitionUnavailableReason, createDefinitionReadiness,
  javaDocumentSelector,
  createProjectModelRefresh, javaEngineAllowed};
