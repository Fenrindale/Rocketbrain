'use strict';

const { randomBytes } = require('node:crypto');

function setupPage() {
  const nonce = randomBytes(24).toString('base64');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<title>Java Setup</title>
<style nonce="${nonce}">
* { box-sizing: border-box; }
body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: var(--vscode-font-weight) 14px/1.5 var(--vscode-font-family); }
main { max-width: 790px; margin: 0 auto; padding: clamp(24px, 7vw, 70px) clamp(20px, 5vw, 48px); }
h1 { font-size: 29px; font-weight: 650; margin: 0 0 6px; }
h2 { font-size: 15px; font-weight: 650; margin: 0 0 3px; }
p { margin: 0 0 12px; }
.description { color: var(--vscode-descriptionForeground); }
.state { margin: 24px 0 18px; padding: 12px 16px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; }
.row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 14px 0; border-bottom: 1px solid var(--vscode-panel-border); }
.row p { margin: 0; overflow-wrap: anywhere; }
.row div { min-width: 0; }
.actions { margin: 20px 0 10px; display: flex; flex-wrap: wrap; gap: 8px; }
button { border: 1px solid transparent; border-radius: 4px; padding: 6px 12px; min-height: 29px; font: inherit; white-space: nowrap; cursor: pointer; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
button:hover:enabled { background: var(--vscode-button-secondaryHoverBackground); }
button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
button:disabled { opacity: .55; cursor: default; }
.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
.primary:hover:enabled { background: var(--vscode-button-hoverBackground); }
#steps { display: flex; gap: 8px; flex-wrap: wrap; margin: 20px 0 4px; padding: 0; list-style: none; }
#steps li { padding: 4px 9px; border: 1px solid var(--vscode-panel-border); border-radius: 12px; color: var(--vscode-descriptionForeground); }
#steps li.current { color: var(--vscode-foreground); border-color: var(--vscode-focusBorder); }
#steps li.done { color: var(--vscode-testing-iconPassed); }
#problem:empty, #server-info:empty { display: none; }
#problem { color: var(--vscode-errorForeground); overflow-wrap: anywhere; margin-top: 12px; }
@media (max-width: 460px) { .row { align-items: flex-start; flex-direction: column; } }
</style></head>
<body><main>
  <h1>Java Setup</h1>
  <p class="description">Open or import a project at any time. Configure the JDK and language engine for Java navigation, completion, and debugging.</p>
  <ol id="steps" aria-label="Java setup steps"><li data-step="project">1 Project</li><li data-step="jdk">2 JDK</li><li data-step="engine">3 Engine</li><li data-step="ready">4 Ready</li></ol>
  <div class="state" role="status"><strong id="status">Checking Java setup…</strong><div id="server-info" class="description"></div></div>
  <div class="row"><div><h2>Java engine JDK</h2><p id="java-home" class="description">Checking for a JDK…</p></div><button data-action="pick-jdk">Choose JDK…</button></div>
  <div class="row"><div><h2>Language engine</h2><p id="language-engine" class="description">Checking for Eclipse JDT LS…</p></div><button data-action="pick-engine">Choose JDT LS…</button></div>
  <div class="actions">
    <button data-action="open-project" hidden>Open Project…</button>
    <button data-action="import-project" hidden>Import Project…</button>
    <button class="primary" data-action="download">Download Java Engine</button>
    <button data-action="cancel" hidden>Cancel Setup</button>
    <button data-action="restart">Start Java</button>
    <button data-action="enable-java" hidden>Enable Java</button>
    <button data-action="use-detected" hidden>Use Detected JDK</button>
    <button data-action="settings">Project JDKs and Build Tools</button>
    <button data-action="output">View Java Log</button>
  </div>
  <p id="download-info" class="description">The managed installation includes Eclipse JDT LS and the Rocketbrain debugger.</p>
  <p id="problem" role="alert"></p>
</main><script nonce="${nonce}">
'use strict';
const vscode = acquireVsCodeApi();
const buttons = new Map();
for (const button of document.querySelectorAll('button[data-action]')) {
  const action = button.dataset.action;
  button.addEventListener('click', () => vscode.postMessage({ action }));
  buttons.set(action, button);
  button.disabled = true;
}
const set = (id, text) => { document.getElementById(id).textContent = text || ''; };
window.addEventListener('message', ({ data }) => {
  if (data?.type !== 'setupState') return;
  set('status', data.status);
  set('server-info', data.detail);
  set('java-home', data.javaHome);
  set('language-engine', data.serverPath);
  set('download-info', data.downloadInfo);
  set('problem', data.problem);
  for (const step of document.querySelectorAll('#steps li')) {
    step.classList.toggle('current', step.dataset.step === data.step);
    step.classList.toggle('done', data.completedSteps.includes(step.dataset.step));
  }
  for (const [action, button] of buttons) {
    button.disabled = !data.available.includes(action);
    if (action === 'open-project' || action === 'import-project' || action === 'enable-java' || action === 'use-detected' || action === 'cancel' || action === 'restart') {
      button.hidden = button.disabled;
    }
  }
  buttons.get('open-project').classList.toggle('primary', data.step === 'project');
  buttons.get('download').classList.toggle('primary', data.step !== 'project');
  buttons.get('restart').textContent = data.restartLabel;
  buttons.get('download').textContent = data.downloadLabel;
});
vscode.postMessage({ action: 'requestState' });
</script></body></html>`;
}

function registerDesktopJavaSetup(vscode, { runtime, getState, canStart, detectJdk, discoverJdks = () => [], describeJdk = jdk => jdk.version,
  downloadLocation = '', install, save, restart, output }) {
  let panel, progress, job, lastError, notice, abort, cancelEnabled = false;
  let publishedBanner, bannerTimer;
  const config = () => vscode.workspace.getConfiguration('rocketbrain.java');
  const settings = () => vscode.commands.executeCommand('workbench.action.openSettings', '@ext:rocketbrain-local.rocketbrain rocketbrain.java');
  const canOpenProject = () => !job && !vscode.workspace.workspaceFolders?.length;

  function refresh() {
    scheduleBanner();
    if (!panel) return;
    const engine = runtime();
    const state = getState();
    const trusted = vscode.workspace.isTrusted;
    const enabled = config().get('enabled', true);
    const available = ['settings', 'output'];
    const configured = engine.jdk && engine.serverPath;
    if (canOpenProject()) available.push('open-project', 'import-project');
    if (job === 'download' && cancelEnabled) available.push('cancel');
    if (trusted && !job) {
      available.push('pick-jdk', 'pick-engine', 'download');
      if (configured && enabled && canStart() && ['error', 'running', 'eclipse-isolated'].includes(state.state)) available.push('restart');
      if (!enabled) available.push('enable-java');
      if (engine.configuredJdk && detectJdk()) available.push('use-detected');
    }
    const active = ['running', 'starting', 'eclipse-isolated'].includes(state.state);
    const hasProject = Boolean(vscode.workspace.workspaceFolders?.length);
    const step = !hasProject ? 'project' : !engine.jdk ? 'jdk' : !engine.serverPath ? 'engine' : 'ready';
    const completedSteps = [hasProject && 'project', engine.jdk && 'jdk', engine.serverPath && 'engine',
      active && state.ready && 'ready'].filter(Boolean);
    let status, detail;
    if (job === 'download') {
      status = 'Installing Java Engine'; detail = progress;
    } else if (!hasProject) {
      status = 'Open or import a Java project';
      detail = 'Choose a project folder or import an existing one. You can also use the Project menu; the Java engine can be configured later.';
    } else if (!trusted) {
      status = 'Workspace trust required'; detail = 'Trust this workspace to install Java or import its projects.';
    } else if (!enabled) {
      status = 'Java is disabled'; detail = 'Enable Java to start editor services.';
    } else if (active) {
      status = state.state === 'starting' ? 'Starting Java engine' : state.ready ? 'Java is ready' : 'Indexing Java project';
    } else if (state.state === 'error') {
      status = 'Java could not start'; detail = 'Check the Java log, review these paths, and retry.';
    } else if (state.state === 'container') {
      status = 'Java is managed by the container'; detail = state.message;
    } else if (configured) {
      status = 'Java engine is configured'; detail = canStart() ? 'Java starts automatically for this project.' : 'Open a Java source or switch to Java mode to start the engine.';
    } else {
      status = 'Java setup required'; detail = 'Download the managed engine or select an existing JDK and Eclipse JDT LS distribution.';
    }
    void panel.webview.postMessage({
      type: 'setupState', available, status, detail: notice || detail, step, completedSteps,
      javaHome: engine.jdk ? `JDK ${engine.jdk.version} · ${engine.jdk.path}` : engine.configuredJdk || 'No compatible JDK 25 or newer detected',
      serverPath: engine.serverPath || engine.configuredServer || 'Eclipse JDT LS is not installed',
      problem: lastError || (state.state === 'error' ? state.message : engine.problems.join(' ')) || state.definitionProblem || '',
      restartLabel: active ? 'Restart Java' : state.state === 'error' ? 'Retry Java' : 'Start Java',
      downloadLabel: configured ? 'Install Managed Engine' : 'Download Java Engine',
      downloadInfo: engine.jdk ? 'Rocketbrain will reuse this JDK and install Eclipse JDT LS and the debugger in its own data folder.' :
        'Rocketbrain will download Temurin JDK 25 and install Eclipse JDT LS and the debugger in its own data folder.'
    });
  }

  async function receive(message) {
    const { action } = message || {};
    if (action === 'requestState') return refresh();
    if (action === 'cancel') {
      if (job === 'download' && cancelEnabled && abort) {
        cancelEnabled = false;
        progress = 'Stopping setup…';
        abort.abort();
        refresh();
      }
      return;
    }
    if (action === 'settings') return settings();
    if (action === 'output') return output.show();
    if (action === 'open-project' || action === 'import-project') {
      if (!canOpenProject()) return;
    } else if (!['download', 'pick-jdk', 'pick-engine', 'restart', 'enable-java', 'use-detected'].includes(action) ||
      job || !vscode.workspace.isTrusted) return;
    job = action;
    lastError = undefined;
    notice = undefined;
    try {
      if (action === 'open-project') {
        await vscode.commands.executeCommand('rocketbrain.java.openProject');
      } else if (action === 'import-project') {
        await vscode.commands.executeCommand('rocketbrain.java.importProject');
      } else if (action === 'download') {
        progress = 'Preparing download…';
        cancelEnabled = true;
        abort = new AbortController();
        refresh();
        await install(runtime().jdk?.path || detectJdk()?.path, (message, stage) => {
          progress = message;
          cancelEnabled = stage?.cancellable !== false;
          refresh();
        }, abort.signal);
      } else if (action === 'restart') {
        if (canStart()) await restart();
      } else if (action === 'enable-java') {
        await save('enabled', true);
      } else if (action === 'use-detected') {
        if (detectJdk()) await save('javaHome', undefined);
      } else {
        const jdk = action === 'pick-jdk';
        const selection = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true,
          canSelectMany: false, title: jdk ? 'Select a JDK 25 or newer' : 'Select the extracted Eclipse JDT LS directory',
          openLabel: jdk ? 'Use This JDK' : 'Use This Language Engine' });
        if (selection?.[0]?.scheme === 'file') await save(jdk ? 'javaHome' : 'serverPath', selection[0].fsPath);
      }
    } catch (error) {
      if (abort?.signal.aborted && action === 'download') {
        notice = 'Java setup stopped. Choose Download Java Engine to resume; verified files are reused.';
      } else {
        lastError = error.message;
        output.appendLine(`Java setup: ${error.message}`);
      }
    } finally {
      job = undefined;
      abort = undefined;
      cancelEnabled = false;
      refresh();
    }
  }

  function open() {
    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      refresh();
      return;
    }
    const next = vscode.window.createWebviewPanel('rocketbrain.java.setup', 'Java Setup',
      vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: [] });
    panel = next;
    const listener = next.webview.onDidReceiveMessage(message => receive(message).catch(error => {
      lastError = error.message;
      output.appendLine(`Java setup: ${error.message}`);
      refresh();
    }));
    next.onDidDispose(() => {
      listener.dispose();
      if (panel === next) panel = undefined;
    });
    next.webview.html = setupPage();
  }

  // IntelliJ IDEA shows "Project JDK is not defined" above a Java file instead of opening a setup page. The banner
  // reads this: 'jdk' while no JDK is chosen or found, then 'engine' while the language engine, which the original has
  // built in, is not installed. Nothing shows during an installation or where Java cannot run yet.
  function bannerState() {
    if (job === 'download' || !vscode.workspace.isTrusted || !vscode.workspace.workspaceFolders?.length || !config().get('enabled', true)) return '';
    const engine = runtime();
    return !engine.jdk ? 'jdk' : !engine.serverPath ? 'engine' : '';
  }
  function publishBanner() {
    clearTimeout(bannerTimer);
    bannerTimer = undefined;
    const next = bannerState();
    if (next === publishedBanner) return next;
    publishedBanner = next;
    Promise.resolve(vscode.commands.executeCommand('setContext', 'rocketbrain.java.sdkBanner', next)).catch(() => undefined);
    return next;
  }
  // Looking for JDKs reads the disk, so a burst of opened documents checks once.
  function scheduleBanner() {
    if (bannerTimer) return;
    bannerTimer = setTimeout(() => {
      try { publishBanner(); } catch (error) { output.appendLine(`Java setup: ${error.message}`); }
    }, 250);
    bannerTimer.unref?.();
  }
  async function runBannerJob(name, task) {
    if (job || !vscode.workspace.isTrusted) return;
    job = name;
    publishBanner();
    try { await task(); }
    finally { job = undefined; refresh(); publishBanner(); }
  }

  // What Setup SDK lists: the compatible JDKs found, and what Download JDK… installs and where.
  function sdkChoices() {
    const jdks = discoverJdks().map(jdk => ({ label: describeJdk(jdk), path: jdk.path }));
    return { jdks, download: { version: '25', vendor: 'Eclipse Temurin', location: downloadLocation } };
  }
  const useJdk = home => runBannerJob('pick-jdk', async () => {
    if (typeof home !== 'string' || !home) throw Error('Choose a JDK.');
    await save('javaHome', home);
  });
  const addJdkFromDisk = () => runBannerJob('pick-jdk', async () => {
    const selection = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
      title: 'Select Home Directory for JDK' });
    if (selection?.[0]?.scheme === 'file') await save('javaHome', selection[0].fsPath);
  });
  // Download JDK… and the engine's Install: the managed installation reuses a JDK it already has.
  const installFromBanner = () => runBannerJob('download', () => install(runtime().jdk?.path || detectJdk()?.path));

  return { open, refresh, publishBanner, sdkChoices, useJdk, addJdkFromDisk, installFromBanner,
    dispose: () => { clearTimeout(bannerTimer); panel?.dispose(); } };
}

module.exports = { registerDesktopJavaSetup };
