'use strict';

const path = require('node:path');
const { classCandidates, inspectBytecode } = require('./bytecode-viewer-core');

const VIEW_ID = 'rocketbrain.java.bytecode';
const SHOW = 'rocketbrain.java.showBytecode';
const REFRESH = 'rocketbrain.java.refreshBytecode';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function bytecodeHtml(result, failedSource = null) {
  const label = result ? result.internalName.replaceAll('/', '.') : '';
  const description = result ? `${result.label} · ${result.sourceRelative}` : '';
  const notice = result?.sourceDirty
    ? 'The editor has unsaved changes. This bytecode reflects the last build.'
    : result?.staleSource ? 'The source file is newer than this compiled class. Build again to refresh it.'
      : result && !result.sourceFileAttribute ? 'This class has no matching SourceFile attribute; review its class identity.' : '';
  const code = result?.text.replace(/^Classfile [^\r\n]+/m,
    'Classfile ' + result.compiledRelative) || '';
  const failed = failedSource ? `<p class="notice" role="alert">Could not load bytecode for ${
    escapeHtml(failedSource)}. ${result ? `Showing the previous result for ${escapeHtml(label)}.` :
      'No bytecode result is displayed.'}</p>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>
    :root{color-scheme:dark light}body{font:12px var(--vscode-font-family,Segoe UI,sans-serif);color:var(--vscode-foreground);background:var(--vscode-editor-background);margin:0;padding:10px}h2{font-size:13px;margin:0 0 4px}.meta,.notice{opacity:.75;margin:0 0 8px}.notice{color:var(--vscode-editorWarning-foreground,var(--vscode-foreground))}pre{font:12px var(--vscode-editor-font-family,Consolas,monospace);white-space:pre;overflow:auto;margin:0;border-top:1px solid var(--vscode-panel-border);padding:10px 0;tab-size:4}</style></head><body>${failed}${
      result ? `<h2>${escapeHtml(label)}</h2><div class="meta">${escapeHtml(description)}</div>${
        notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ''}<pre>${escapeHtml(code)}</pre>` :
        '<h2>Bytecode</h2><p>Open a compiled Java source and choose View &gt; Show Bytecode.</p>'}</body></html>`;
}

function registerJavaBytecodeViewer(context, vscode, { java, getMode = () => 'intellij',
  inspect = inspectBytecode } = {}) {
  let disposed = false, view, selection = null, result = null, failedSource = null, generation = 0;
  const subscriptions = [];
  const enabled = () => !disposed && getMode() === 'intellij' && vscode.workspace.isTrusted;
  const render = () => { if (view) view.webview.html = bytecodeHtml(result, failedSource); };
  const reportFailure = (document, error) => {
    if (error?.message === 'Bytecode inspection cancelled.' || error?.name === 'CancellationError') return;
    failedSource = path.basename(document?.uri?.fsPath || selection?.uri?.fsPath || '') || 'the selected Java source';
    render();
  };

  async function inspectEditor(document, { usePrevious = false } = {}) {
    if (!enabled()) throw Error('Switch to a trusted Java project before showing bytecode.');
    const uri = document?.uri;
    if (document?.languageId !== 'java' || uri?.scheme !== 'file' || uri.authority || uri.query ||
        uri.fragment || !vscode.workspace.getWorkspaceFolder(uri)) {
      throw Error('Open a local Java source file in the workspace.');
    }
    const workspace = vscode.workspace.getWorkspaceFolder(uri);
    const sourceText = document.getText();
    const version = document.version, dirty = document.isDirty;
    const candidates = classCandidates(uri.fsPath, sourceText, workspace.uri.fsPath);
    let candidate = usePrevious && candidates.find(item => item.file === selection?.chosenFile);
    if (!candidate && candidates.length === 1) candidate = candidates[0];
    if (!candidate) {
      const chosen = await vscode.window.showQuickPick(candidates.map(item => ({
        label: item.label, description: path.relative(workspace.uri.fsPath, item.file), candidate: item
      })), { title: 'Choose compiled Java class', placeHolder: 'Select the build output to inspect' });
      candidate = chosen?.candidate;
    }
    if (!candidate) return null;
    const ticket = ++generation;
    const inspectTask = token => inspect({ sourcePath: uri.fsPath, sourceText,
      workspaceRoot: workspace.uri.fsPath, chosenFile: candidate.file,
      javaHome: java?.getState?.().javaHome, cancellation: token });
    const inspected = vscode.window.withProgress
      ? await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification,
        title: 'Reading Java bytecode', cancellable: true }, (_progress, token) => inspectTask(token))
      : await inspectTask(null);
    if (ticket !== generation || !enabled() || document.isClosed || document.version !== version ||
        document.isDirty !== dirty || document.getText() !== sourceText ||
        vscode.workspace.getWorkspaceFolder(uri)?.uri.toString() !== workspace.uri.toString()) {
      throw Error('The Java source or workspace changed while reading bytecode.');
    }
    selection = { uri, chosenFile: candidate.file };
    failedSource = null;
    result = { ...inspected, sourceDirty: dirty,
      sourceRelative: path.relative(workspace.uri.fsPath, uri.fsPath),
      compiledRelative: path.relative(workspace.uri.fsPath, candidate.file) };
    render();
    await vscode.commands.executeCommand(VIEW_ID + '.focus');
    return result;
  }

  async function show() {
    const document = vscode.window.activeTextEditor?.document;
    try { return await inspectEditor(document); }
    catch (error) { reportFailure(document, error); await vscode.window.showWarningMessage(error.message); return null; }
  }
  async function refresh() {
    if (!selection) return show();
    let document;
    try {
      document = vscode.workspace.textDocuments?.find(item =>
        item.uri.toString() === selection.uri.toString()) ||
        await vscode.workspace.openTextDocument(selection.uri);
      return await inspectEditor(document, { usePrevious: true });
    } catch (error) { reportFailure(document, error); await vscode.window.showWarningMessage(error.message); return null; }
  }

  subscriptions.push(vscode.window.registerWebviewViewProvider(VIEW_ID, {
    resolveWebviewView(value) { view = value; render(); }
  }));
  subscriptions.push(vscode.commands.registerCommand(SHOW, show));
  subscriptions.push(vscode.commands.registerCommand(REFRESH, refresh));
  return { show, refresh, getState: () => ({ selection, result, failedSource, hasView: Boolean(view) }),
    dispose() { disposed = true; ++generation; for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { registerJavaBytecodeViewer, bytecodeHtml, VIEW_ID, SHOW, REFRESH };
