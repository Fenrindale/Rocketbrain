'use strict';

const { randomBytes } = require('node:crypto');

const VIEW_ID = 'rocketbrain.db.documentation';
const COMMANDS = Object.freeze({
  open: 'rocketbrain.sql.documentationToolWindow',
  back: 'rocketbrain.sql.documentationBack',
  forward: 'rocketbrain.sql.documentationForward',
  pin: 'rocketbrain.sql.documentationPin',
  follow: 'rocketbrain.sql.documentationFollowCaret',
  source: 'rocketbrain.sql.documentationSource',
  closeAll: 'rocketbrain.sql.documentationCloseAll',
});

const escapeHtml = value => String(value).replace(/[&<>"']/gu, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function registerSqlDocumentation(vscode, sqlAnalysis) {
  let view, viewMessages, closed = false, generation = 0, current = -1, selectedPin;
  let history = [], pins = [];
  let followCaret = vscode.workspace.getConfiguration('rocketbrain.database').get('documentationAutoUpdate', false) === true;
  const disposables = [];
  const currentPage = () => pins.find(page => page.id === selectedPin) || history[current];

  function capture(editor = vscode.window.activeTextEditor) {
    const document = editor?.document;
    if (closed || !vscode.workspace.isTrusted || !document || document.isClosed || document.languageId !== 'sql') return;
    const position = editor.selection?.active;
    if (!position) return;
    const text = sqlAnalysis.documentationAt(document, position);
    if (!text) return;
    const source = document.getText();
    const offset = document.offsetAt(position);
    const token = /^[\w$]+/u.exec(source.slice(offset))?.[0] ||
      /[\w$]+$/u.exec(source.slice(Math.max(0, offset - 80), offset))?.[0];
    return { id: ++generation, label: (token || document.uri?.path?.split('/').at(-1) || 'SQL').slice(0, 80),
      text: text.slice(0, 24000), uri: document.uri, position,
      version: document.version, document };
  }

  function remember(page) {
    if (!page) return false;
    selectedPin = undefined;
    if (history[current]?.uri?.toString() === page.uri?.toString() &&
        history[current]?.version === page.version && history[current]?.position?.line === page.position.line &&
        history[current]?.position?.character === page.position.character && history[current]?.text === page.text) {
      render(); return true;
    }
    history = history.slice(0, current + 1);
    history.push(page);
    if (history.length > 32) history.shift();
    current = history.length - 1;
    render();
    return true;
  }

  function render() {
    if (!view) return;
    const page = currentPage();
    const nonce = randomBytes(16).toString('base64');
    view.webview.options = { enableScripts: true, enableCommandUris: false, localResourceRoots: [] };
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'"><style nonce="${nonce}">body{margin:0;background:var(--vscode-editor-background);color:var(--vscode-editor-foreground);font:var(--vscode-font-family);font-size:var(--vscode-font-size)}header{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:7px;border-bottom:1px solid var(--vscode-panel-border)}button{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border:0;border-radius:3px;padding:4px 7px;cursor:pointer}button[disabled]{opacity:.45;cursor:default}button[aria-selected="true"]{outline:1px solid var(--vscode-focusBorder)}main{padding:14px}pre{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}.muted{color:var(--vscode-descriptionForeground)}</style></head><body><header aria-label="Documentation navigation"><button data-action="back" ${current <= 0 ? 'disabled' : ''} aria-label="Back">←</button><button data-action="forward" ${current >= history.length - 1 ? 'disabled' : ''} aria-label="Forward">→</button><button data-action="pin" ${!page ? 'disabled' : ''} aria-label="Keep This Documentation">Keep</button><button data-action="source" ${!page ? 'disabled' : ''} aria-label="Edit Source">Source</button><button data-action="follow" aria-pressed="${followCaret}">Auto-update from Source: ${followCaret ? 'On' : 'Off'}</button><button data-action="close-all">Close All</button>${pins.map(pin => `<button data-action="select-pin" data-id="${pin.id}" aria-selected="${selectedPin === pin.id}">${escapeHtml(pin.label)}</button><button data-action="close-pin" data-id="${pin.id}" aria-label="Close ${escapeHtml(pin.label)}">×</button>`).join('')}</header><main>${page ? `<strong>${escapeHtml(page.label)}${selectedPin ? '' : ' *'}</strong><pre>${escapeHtml(page.text)}</pre>` : '<p class="muted">Place the caret on a SQL symbol and press Ctrl+Q twice.</p>'}</main><script nonce="${nonce}">const vscode=acquireVsCodeApi();document.addEventListener('click',event=>{const button=event.target.closest('button[data-action]');if(button&&!button.disabled)vscode.postMessage({action:button.dataset.action,id:Number(button.dataset.id)});});document.addEventListener('keydown',event=>{if(event.key==='F4'){event.preventDefault();vscode.postMessage({action:'source'});}});</script></body></html>`;
  }

  async function open() {
    if (closed || !vscode.workspace.isTrusted) return false;
    remember(capture());
    await vscode.commands.executeCommand(VIEW_ID + '.focus');
    return true;
  }
  function back() { if (current <= 0) return false; current--; selectedPin = undefined; render(); return true; }
  function forward() { if (current >= history.length - 1) return false; current++; selectedPin = undefined; render(); return true; }
  function pin() {
    const page = currentPage();
    if (!page || pins.some(item => item.id === page.id)) return false;
    pins = [...pins, page].slice(-8); selectedPin = page.id; render(); return true;
  }
  function selectPin(id) { if (!pins.some(page => page.id === id)) return false; selectedPin = id; render(); return true; }
  function closePin(id) { if (!pins.some(page => page.id === id)) return false;
    pins = pins.filter(page => page.id !== id); if (selectedPin === id) selectedPin = undefined; render(); return true; }
  async function follow() {
    followCaret = !followCaret;
    await vscode.workspace.getConfiguration('rocketbrain.database').update('documentationAutoUpdate', followCaret,
      vscode.ConfigurationTarget?.Global);
    if (followCaret) remember(capture());
    render(); return followCaret;
  }
  async function source() {
    const page = currentPage();
    if (!page) return false;
    if (!vscode.workspace.isTrusted || page.document.isClosed || page.document.version !== page.version) {
      void vscode.window.showInformationMessage('Documentation source changed. Request it again from the SQL editor.');
      return false;
    }
    const document = await vscode.workspace.openTextDocument(page.uri);
    if (document.version !== page.version) {
      void vscode.window.showInformationMessage('Documentation source changed. Request it again from the SQL editor.');
      return false;
    }
    await vscode.window.showTextDocument(document, { selection: new vscode.Range(page.position, page.position) });
    return true;
  }
  async function closeAll() { history = []; pins = []; current = -1; selectedPin = undefined; render(); return true; }

  if (vscode.window.registerWebviewViewProvider) disposables.push(vscode.window.registerWebviewViewProvider(VIEW_ID, {
    resolveWebviewView(value) {
      view = value;
      viewMessages?.dispose();
      viewMessages = value.webview.onDidReceiveMessage?.(message => {
        if (closed || !message || typeof message.action !== 'string') return;
        if (message.action === 'back') back();
        else if (message.action === 'forward') forward();
        else if (message.action === 'pin') pin();
        else if (message.action === 'follow') void follow();
        else if (message.action === 'source') void source();
        else if (message.action === 'close-all') void closeAll();
        else if (message.action === 'select-pin' && Number.isSafeInteger(message.id)) selectPin(message.id);
        else if (message.action === 'close-pin' && Number.isSafeInteger(message.id)) closePin(message.id);
      });
      value.onDidDispose?.(() => { if (view === value) { view = undefined; viewMessages?.dispose(); viewMessages = undefined; } });
      if (!currentPage()) remember(capture());
      render();
    },
  }));
  for (const [name, command] of Object.entries(COMMANDS)) {
    const handler = { open, back, forward, pin, follow, source, closeAll }[name];
    disposables.push(vscode.commands.registerCommand(command, handler));
  }
  if (vscode.window.onDidChangeTextEditorSelection) disposables.push(
    vscode.window.onDidChangeTextEditorSelection(event => {
      if (view && followCaret && event.textEditor === vscode.window.activeTextEditor) remember(capture(event.textEditor));
    }));
  return { open, back, forward, pin, follow, source, closeAll, selectPin, closePin,
    snapshot: () => ({ history: history.length, current, pins: pins.length, selectedPin,
      followCaret, hasView: Boolean(view), hasPage: Boolean(currentPage()) }),
    dispose() { closed = true; viewMessages?.dispose(); for (const item of disposables) item.dispose(); } };
}

module.exports = { registerSqlDocumentation, VIEW_ID, COMMANDS };
