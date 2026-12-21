'use strict';

const { randomBytes } = require('node:crypto');
const { createDatabaseExplorerActions } = require('./database-explorer-actions-vscode');

const VIEW_ID = 'rocketbrain.db.documentation';
const COMMANDS = Object.freeze({
  open: 'rocketbrain.sql.documentationToolWindow',
  back: 'rocketbrain.sql.documentationBack',
  forward: 'rocketbrain.sql.documentationForward',
  pin: 'rocketbrain.sql.documentationPin',
  follow: 'rocketbrain.sql.documentationFollowCaret',
  source: 'rocketbrain.sql.documentationSource',
  closeAll: 'rocketbrain.sql.documentationCloseAll',
  closeTab: 'rocketbrain.sql.documentationCloseTab',
  closeOthers: 'rocketbrain.sql.documentationCloseOthers',
  nextTab: 'rocketbrain.sql.documentationNextTab',
  previousTab: 'rocketbrain.sql.documentationPreviousTab',
  explorer: 'rocketbrain.sql.documentationFromExplorer',
  grid: 'rocketbrain.sql.documentationFromGrid',
  page: 'rocketbrain.sql.documentationPage',
});

// The cells a data grid's value popup showed: one value, or a table in its regular and transposed forms
// (docs/desktop-04480-grid-documentation-tool-window.md).
const text = (value, limit) => typeof value === 'string' && value.length <= limit;
const gridForm = form => Boolean(form) && Array.isArray(form.head) && form.head.length > 0 && form.head.length <= 512 && form.head.every(item => text(item, 512)) &&
  Array.isArray(form.rows) && form.rows.length <= 512 && form.rows.every(row => Array.isArray(row) && row.length === form.head.length && row.every(item => text(item, 8192)));
const gridView = view => Boolean(view) && text(view.range, 64) && /^\[\d+x\d+(\.\.\d+x\d+)?\]$/u.test(view.range) && (view.single === undefined || text(view.single, 23000)) &&
  gridForm(view.regular) && gridForm(view.transposed) && ['regular', 'transposed'].includes(view.mode);

const escapeHtml = value => String(value).replace(/[&<>"']/gu, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function registerSqlDocumentation(vscode, sqlAnalysis, { database, dbConnections, schemaCatalog } = {}) {
  let view, viewMessages, closed = false, generation = 0, current = -1, selectedPin;
  let history = [], pins = [];
  let followCaret = vscode.workspace.getConfiguration('rocketbrain.database').get('documentationAutoUpdate', true) !== false;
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
    return { id: ++generation, key: `sql:${document.uri?.toString()}:${document.version}:${position.line}:${position.character}`,
      label: (token || document.uri?.path?.split('/').at(-1) || 'SQL').slice(0, 80),
      text: text.slice(0, 24000), uri: document.uri, position,
      version: document.version, document };
  }

  function remember(page) {
    if (!page) return false;
    selectedPin = undefined;
    if (history[current]?.key === page.key && history[current]?.text === page.text) {
      render(); return true;
    }
    history = history.slice(0, current + 1);
    history.push(page);
    if (history.length > 32) history.shift();
    current = history.length - 1;
    render();
    return true;
  }

  // The tabs of the tool window: the kept ones, then the one that follows the source.
  const tabs = () => [...pins.map(page => page.id), ...history[current] ? [undefined] : []];
  // The workbench marks and enables the rows of the tool window's menus, and Back and Forward, from these keys.
  const told = new Map();
  let telling = Promise.resolve();
  function tell() {
    const page = history[current], count = tabs().length;
    for (const [key, value] of [['rocketbrain.sql.documentationFollowsCaret', followCaret],
      ['rocketbrain.sql.documentationCanGoBack', selectedPin === undefined && current > 0],
      ['rocketbrain.sql.documentationCanGoForward', selectedPin === undefined && current < history.length - 1],
      ['rocketbrain.sql.documentationCanKeep', selectedPin === undefined && Boolean(page)],
      ['rocketbrain.sql.documentationHasTabs', count > 0], ['rocketbrain.sql.documentationManyTabs', count > 1]]) {
      if (told.get(key) === value) continue;
      told.set(key, value);
      const sent = Promise.resolve(vscode.commands.executeCommand?.('setContext', key, value)).catch(() => {});
      telling = Promise.all([telling, sent]);
    }
  }

  function render() {
    // A closed tab hands the view to another one.
    if (selectedPin !== undefined && !pins.some(page => page.id === selectedPin)) selectedPin = undefined;
    if (selectedPin === undefined && !history[current] && pins.length) selectedPin = pins.at(-1).id;
    tell();
    if (!view) return;
    const page = currentPage();
    const nonce = randomBytes(16).toString('base64');
    view.webview.options = { enableScripts: true, enableCommandUris: false, localResourceRoots: [] };
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'"><style nonce="${nonce}">body{margin:0;background:var(--vscode-editor-background);color:var(--vscode-editor-foreground);font-family:var(--vscode-font-family);font-size:var(--vscode-font-size)}header{display:flex;gap:2px;align-items:center;flex-wrap:wrap;padding:4px 7px;border-bottom:1px solid var(--vscode-panel-border)}button{background:transparent;color:var(--vscode-foreground);border:0;border-radius:3px;padding:4px 7px;cursor:pointer}button[disabled]{opacity:.45;cursor:default}button[aria-selected="true"]{background:var(--vscode-toolbar-activeBackground,var(--vscode-button-secondaryBackground))}main{padding:14px}pre{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}.muted{color:var(--vscode-descriptionForeground)}a{color:var(--vscode-textLink-foreground);text-decoration:none}table{border-collapse:collapse;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);background:var(--vscode-textCodeBlock-background)}th,td{padding:3px 14px;text-align:left;white-space:nowrap}th{font-weight:600}.grid-value{padding:8px 14px;background:var(--vscode-textCodeBlock-background)}</style></head><body><header role="tablist" aria-label="Documentation tabs">${pins.map(pin => `<button role="tab" data-action="select-pin" data-id="${pin.id}" aria-selected="${selectedPin === pin.id}">${escapeHtml(pin.label)}</button><button data-action="close-pin" data-id="${pin.id}" aria-label="Close ${escapeHtml(pin.label)}">×</button>`).join('')}${history[current] ? `<button role="tab" data-action="select-current" aria-selected="${selectedPin === undefined}">* ${escapeHtml(history[current].label)}</button>` : ''}</header><main>${page ? `${page.view ? gridViewHtml(page.view) : `<pre>${escapeHtml(page.text)}</pre>`}` : '<p class="muted">Place the caret on a SQL symbol and press Ctrl+Q twice.</p>'}</main><script nonce="${nonce}">const vscode=acquireVsCodeApi();document.addEventListener('click',event=>{const link=event.target.closest('[data-grid-mode]');if(!link)return;event.preventDefault();for(const form of document.querySelectorAll('[data-grid-form]'))form.hidden=!form.hidden;link.textContent=document.querySelector('[data-grid-form="transposed"]').hidden?'Transposed mode':'Regular mode';});document.addEventListener('contextmenu',event=>{const tab=event.target.closest('[role="tab"]');if(!tab)return;event.preventDefault();vscode.postMessage({action:'tab-menu',id:Number(tab.dataset.id),x:event.clientX,y:event.clientY});});document.addEventListener('click',event=>{const button=event.target.closest('button[data-action]');if(button&&!button.disabled)vscode.postMessage({action:button.dataset.action,id:Number(button.dataset.id)});});document.addEventListener('keydown',event=>{if(event.key==='F4'){event.preventDefault();vscode.postMessage({action:'source'});}});</script></body></html>`;
  }

  function gridViewHtml(view) {
    const table = form => `<table><thead><tr>${form.head.map(item => `<th>${escapeHtml(item)}</th>`).join('')}</tr></thead><tbody>${form.rows.map(row =>
      `<tr>${row.map(item => `<td>${escapeHtml(item)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const turned = view.mode === 'transposed';
    return `<p><a href="#" data-grid-mode>${turned ? 'Regular mode' : 'Transposed mode'}</a></p><div data-grid-form="regular"${turned ? ' hidden' : ''}>${
      view.single !== undefined ? `<pre class="grid-value">${escapeHtml(view.single)}</pre>` : table(view.regular)}</div><div data-grid-form="transposed"${turned ? '' : ' hidden'}>${table(view.transposed)}</div>`;
  }

  async function openPage(page) {
    if (closed || !vscode.workspace.isTrusted || !page) return false;
    remember(page);
    await vscode.commands.executeCommand(VIEW_ID + '.focus');
    return true;
  }

  async function openExplorer(item) {
    if (closed || !vscode.workspace.isTrusted || !database || !dbConnections) return false;
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    if (!selected || !['table', 'column'].includes(selected.kind)) return false;
    const actions = createDatabaseExplorerActions(vscode, { database, dbConnections, schemaCatalog });
    const context = actions.capture(selected, { live: true, object: true });
    if (!context.table || !['table', 'view'].includes(context.table.kind)) return false;
    context.assertSource();
    const { table, column, catalog } = context;
    const title = column ? `${table.name}.${column.name}` : table.name;
    const details = column
      ? [`Column: ${column.name}`, `Type: ${column.type || 'unknown'}`,
        `Nullable: ${column.nullable === false ? 'No' : column.nullable === true ? 'Yes' : 'unknown'}`,
        ...(column.default !== undefined ? [`Default: ${String(column.default)}`] : []),
        ...(column.comment ? [`Comment: ${column.comment}`] : [])]
      : [`${table.kind === 'view' ? 'View' : 'Table'}: ${table.name}`,
        `Columns: ${table.columns?.length || 0}`,
        ...(table.comment ? [`Comment: ${table.comment}`] : []),
        ...(table.columns || []).slice(0, 80).map(value => `  ${value.name}  ${value.type || 'unknown'}`)];
    return openPage({ id: ++generation, key: `object:${catalog.connection}:${catalog.epoch}:${catalog.database}:${title}`,
      label: title.slice(0, 80), text: [`Schema: ${catalog.database}`, ...details].join('\n').slice(0, 24000),
      sourceAction: async () => {
        context.assertSource();
        return vscode.commands.executeCommand('rocketbrain.db.openObjectSource', selected);
      } });
  }

  // A page the window made, such as Quick Documentation of a data source (docs/desktop-04380-data-source-documentation.md).
  async function openMadePage({ key, label, text } = {}) {
    if (closed || !vscode.workspace.isTrusted || typeof text !== 'string') return false;
    return openPage({ id: ++generation, key: `made:${key}`, label: String(label ?? '').slice(0, 80), text: text.slice(0, 24000) });
  }

  async function openGrid(cell) {
    if (closed || !vscode.workspace.isTrusted || !cell ||
        !Number.isSafeInteger(cell.resultId) || !Number.isSafeInteger(cell.revision) ||
        !Number.isSafeInteger(cell.rowNumber) || cell.rowNumber < 1 ||
        !Number.isSafeInteger(cell.column) || cell.column < 0 ||
        typeof cell.columnName !== 'string' || !cell.columnName || cell.columnName.length > 256 ||
        typeof cell.sourceLabel !== 'string' || cell.sourceLabel.length > 256) return false;
    let value;
    try { value = cell.value === null ? 'NULL' : typeof cell.value === 'object'
      ? JSON.stringify(cell.value) : String(cell.value); }
    catch { return false; }
    if (typeof value !== 'string') return false;
    if (gridView(cell.view)) {
      const { view } = cell;
      return openPage({ id: ++generation, key: `grid:${cell.resultId}:${cell.revision}:${view.range}:${view.mode}`, label: view.range,
        text: view.single ?? view.regular.rows.map(row => row.join('\t')).join('\n'), view });
    }
    return openPage({ id: ++generation,
      key: `cell:${cell.resultId}:${cell.revision}:${cell.rowNumber}:${cell.column}`,
      label: `${cell.columnName} · Row ${cell.rowNumber}`.slice(0, 80),
      text: [`${cell.sourceLabel || 'Captured result'} · Row ${cell.rowNumber}`,
        `Column: ${cell.columnName}${cell.columnType ? ` (${String(cell.columnType).slice(0, 80)})` : ''}`,
        '', value.slice(0, 23000) + (value.length > 23000 ? '\n…' : '')].join('\n').slice(0, 24000) });
  }

  async function open() {
    if (closed || !vscode.workspace.isTrusted) return false;
    const page = capture();
    if (page) return openPage(page);
    await vscode.commands.executeCommand(VIEW_ID + '.focus');
    return true;
  }
  function back() { if (current <= 0) return false; current--; selectedPin = undefined; render(); return true; }
  function forward() { if (current >= history.length - 1) return false; current++; selectedPin = undefined; render(); return true; }
  // Keep This Documentation turns the tab that follows the source into a kept tab; the next page opens a new one.
  function pin() {
    const page = history[current];
    if (selectedPin !== undefined || !page) return false;
    pins = [...pins, page].slice(-8); selectedPin = page.id; history = []; current = -1; render(); return true;
  }
  function selectPin(id) { if (!pins.some(page => page.id === id)) return false; selectedPin = id; render(); return true; }
  function closePin(id) { if (!pins.some(page => page.id === id)) return false;
    pins = pins.filter(page => page.id !== id); if (selectedPin === id) selectedPin = undefined; render(); hideWhenEmpty(); return true; }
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
    if (page.sourceAction) {
      if (!vscode.workspace.isTrusted) return false;
      return page.sourceAction();
    }
    if (!page.document) return false;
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
  // IntelliJ IDEA and DataGrip hid the tool window when Close All Tabs closed its last tab.
  function hideWhenEmpty() {
    if (tabs().length || !view) return;
    void Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.hideToolWindow', 'documentation')).catch(() => {});
  }
  async function closeAll() { history = []; pins = []; current = -1; selectedPin = undefined; render(); hideWhenEmpty(); return true; }
  // Close Tab of the tab menu closes the kept tab on show, or else the tab that follows the source.
  function closeTab() {
    if (selectedPin !== undefined) return closePin(selectedPin);
    if (current < 0) return false;
    history = []; current = -1; render(); hideWhenEmpty(); return true;
  }
  function selectCurrent() { if (selectedPin === undefined || current < 0) return false; selectedPin = undefined; render(); return true; }
  function closeOthers() {
    if (tabs().length < 2) return false;
    if (selectedPin === undefined) pins = [];
    else { pins = pins.filter(page => page.id === selectedPin); history = []; current = -1; }
    render(); return true;
  }
  function stepTab(step) {
    const list = tabs();
    if (list.length < 2) return false;
    selectedPin = list[(list.indexOf(selectedPin) + step + list.length) % list.length];
    render(); return true;
  }
  const nextTab = () => stepTab(1), previousTab = () => stepTab(-1);
  // The menu of a tab in the view. The tab is chosen first, and the workbench opens the tab menu at the point.
  async function openTabMenu({ id, x, y }) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (Number.isSafeInteger(id) ? !pins.some(page => page.id === id) : !history[current]) return false;
    selectedPin = Number.isSafeInteger(id) ? id : undefined;
    render();
    await telling;
    return vscode.commands.executeCommand('rocketbrain.desktop.toolWindowOptions', { x, y, tab: true });
  }

  if (vscode.window.registerWebviewViewProvider) disposables.push(vscode.window.registerWebviewViewProvider(VIEW_ID, {
    resolveWebviewView(value) {
      view = value;
      viewMessages?.dispose();
      viewMessages = value.webview.onDidReceiveMessage?.(message => {
        if (closed || !message || typeof message.action !== 'string') return;
        if (message.action === 'select-current') selectCurrent();
        else if (message.action === 'tab-menu') void Promise.resolve(openTabMenu(message)).catch(() => {});
        // F4 in the view.
        else if (message.action === 'source') void source().catch(error =>
          vscode.window.showErrorMessage?.('Documentation: ' + (error.message || String(error))));
        else if (message.action === 'select-pin' && Number.isSafeInteger(message.id)) selectPin(message.id);
        else if (message.action === 'close-pin' && Number.isSafeInteger(message.id)) closePin(message.id);
      });
      value.onDidDispose?.(() => { if (view === value) { view = undefined; viewMessages?.dispose(); viewMessages = undefined; } });
      if (!currentPage()) remember(capture());
      render();
    },
  }));
  for (const [name, command] of Object.entries(COMMANDS)) {
    const handler = { open, back, forward, pin, follow, source, closeAll, closeTab, closeOthers, nextTab, previousTab, explorer: openExplorer, grid: openGrid, page: openMadePage }[name];
    disposables.push(vscode.commands.registerCommand(command, async (...args) => {
      try { return await handler(...args); }
      catch (error) { await vscode.window.showErrorMessage?.('Documentation: ' + (error.message || String(error))); return false; }
    }));
  }
  if (vscode.window.onDidChangeTextEditorSelection) disposables.push(
    vscode.window.onDidChangeTextEditorSelection(event => {
      if (view && followCaret && event.textEditor === vscode.window.activeTextEditor) remember(capture(event.textEditor));
    }));
  tell();
  return { open, openExplorer, openGrid, back, forward, pin, follow, source, closeAll, closeTab, closeOthers, nextTab, previousTab, openTabMenu, selectCurrent, selectPin, closePin,
    snapshot: () => ({ history: history.length, current, pins: pins.length, selectedPin,
      followCaret, hasView: Boolean(view), hasPage: Boolean(currentPage()) }),
    dispose() { closed = true; viewMessages?.dispose(); for (const item of disposables) item.dispose(); } };
}

module.exports = { registerSqlDocumentation, VIEW_ID, COMMANDS };
