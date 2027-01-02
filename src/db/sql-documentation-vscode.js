'use strict';

const { randomBytes } = require('node:crypto');
const { createRowDocumentation } = require('./row-documentation');
const { createDocumentationTabs, documentationSize, TAB_STYLE, TAB_SCRIPT, sizeStyle } = require('../documentation-tabs');
const { sourceHtml, PAGE_STYLE } = require('../documentation-html');
const { namedObject, objectStatement, namePage } = require('./sql-name-documentation');
const { aliasPage } = require('./sql-query-names');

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
  tabList: 'rocketbrain.sql.documentationTabList',
  showTab: 'rocketbrain.sql.documentationShowTab',
  explorer: 'rocketbrain.sql.documentationFromExplorer',
  row: 'rocketbrain.sql.rowDocumentation',
  grid: 'rocketbrain.sql.documentationFromGrid',
  page: 'rocketbrain.sql.documentationPage',
  key: 'rocketbrain.sql.documentationKey',
  hover: 'rocketbrain.sql.documentationHover',
  size: 'rocketbrain.sql.documentationSize',
  name: 'rocketbrain.sql.nameDocumentation',
});

// The cells a data grid's value popup showed: one value, or a table in its regular and transposed forms
// (docs/desktop-04480-grid-documentation-tool-window.md).
const text = (value, limit) => typeof value === 'string' && value.length <= limit;
const gridForm = form => Boolean(form) && Array.isArray(form.head) && form.head.length > 0 && form.head.length <= 512 && form.head.every(item => text(item, 512)) &&
  Array.isArray(form.rows) && form.rows.length <= 512 && form.rows.every(row => Array.isArray(row) && row.length === form.head.length && row.every(item => text(item, 8192)));
const gridView = view => Boolean(view) && text(view.range, 64) && /^\[\d+x\d+(\.\.\d+x\d+)?\]$/u.test(view.range) && (view.single === undefined || text(view.single, 23000)) &&
  gridForm(view.regular) && gridForm(view.transposed) && ['regular', 'transposed'].includes(view.mode);

// The page of a name in a SQLite console, as its Quick Documentation popup shows it: sourceDocumentationParts in
// desktop/workbench/rocketbrainToolWindowLayouts.ts builds the same text.
function sourceDocumentationText(found) {
  return [...found.heading ? [found.heading.join(' ')] : [], ...found.rows.map(entry => entry ? `${entry[0]}: ${entry[1]}` : ''),
    ...found.contents.length ? ['', 'Contents:', ...found.contents.map(item => `  ${item}`)] : [], ...(found.lines ?? []).flatMap(item => ['', item]),
    ...found.code !== undefined ? ['', found.code] : []].join('\n');
}
// How long the caret rests before a source is asked for its page.
const FOLLOW_DELAY = 400;
// How long the window of a name waits for the statement of its object. A server that takes longer shows the window without it.
const STATEMENT_WAIT = 1000;

const escapeHtml = value => String(value).replace(/[&<>"']/gu, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function registerSqlDocumentation(vscode, sqlAnalysis, { database, dbConnections, sized, virtualObjects } = {}) {
  let view, viewMessages, closed = false, generation = 0, asked = 0, waiting, rowWaiting;
  const disposables = [];
  const tabs = createDocumentationTabs(vscode, { keys: 'rocketbrain.sql.documentation', render: () => render(), hasView: () => Boolean(view) });
  const currentPage = tabs.page, remember = tabs.remember;

  const setting = (name, usual) => vscode.workspace.getConfiguration('rocketbrain.database').get(name, usual) ?? usual;

  // The page of the name at the caret, or at a place under the mouse.
  function capture(editor = vscode.window.activeTextEditor, position = editor?.selection?.active) {
    const document = editor?.document;
    if (closed || !vscode.workspace.isTrusted || !document || document.isClosed || document.languageId !== 'sql') return;
    if (!position) return;
    const text = sqlAnalysis.documentationAt(document, position);
    if (!text) return;
    const source = document.getText();
    const offset = document.offsetAt(position);
    // The whole name at the caret, as the original names the tab (`* crate` with the caret inside crate).
    const token = /[\w$]*$/u.exec(source.slice(Math.max(0, offset - 80), offset))[0] + /^[\w$]*/u.exec(source.slice(offset, offset + 80))[0];
    return { id: ++generation, key: `sql:${document.uri?.toString()}:${document.version}:${position.line}:${position.character}`,
      label: (token || document.uri?.path?.split('/').at(-1) || 'SQL').slice(0, 80),
      text: text.slice(0, 24000), uri: document.uri, position,
      version: document.version, document };
  }

  function render() {
    if (!view) return;
    const page = currentPage();
    const nonce = randomBytes(16).toString('base64');
    view.webview.options = { enableScripts: true, enableCommandUris: false, localResourceRoots: [] };
    view.webview.html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'"><style nonce="${nonce}">body{margin:0;background:var(--vscode-editor-background);color:var(--vscode-editor-foreground);font-family:var(--vscode-font-family);font-size:var(--vscode-font-size)}${PAGE_STYLE}${TAB_STYLE}main{padding:14px}pre{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size)}.muted{color:var(--vscode-descriptionForeground)}a{color:var(--vscode-textLink-foreground);text-decoration:none}table{border-collapse:collapse;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size);background:var(--vscode-textCodeBlock-background)}th,td{padding:3px 14px;text-align:left;white-space:nowrap}th{font-weight:600}.grid-value{padding:8px 14px;background:var(--vscode-textCodeBlock-background)}${sizeStyle(setting('documentationFontSize', 13))}</style></head><body>${tabs.header()}<main${page?.html ? ' class="page"' : ''}>${page ? page.html ?? `${page.view ? gridViewHtml(page.view) : `<pre>${escapeHtml(page.text)}</pre>`}` : '<p class="muted">Place the caret on a SQL symbol and press Ctrl+Q twice.</p>'}</main><script nonce="${nonce}">const vscode=acquireVsCodeApi();document.addEventListener('click',event=>{const link=event.target.closest('[data-grid-mode]');if(!link)return;event.preventDefault();for(const form of document.querySelectorAll('[data-grid-form]'))form.hidden=!form.hidden;link.textContent=document.querySelector('[data-grid-form="transposed"]').hidden?'Transposed mode':'Regular mode';});${TAB_SCRIPT}document.addEventListener('keydown',event=>{if(event.key==='F4'){event.preventDefault();vscode.postMessage({action:'source'});}});</script></body></html>`;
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
    // The focus stays where Ctrl+Q was pressed, as in DataGrip.
    await vscode.commands.executeCommand(VIEW_ID + '.focus', { preserveFocus: true });
    return true;
  }

  const previews = dbConnections?.mysqlPreviews;
  const documentationOf = database?.sources && createRowDocumentation({ sources: database.sources, wait: STATEMENT_WAIT, previews });
  /** Quick Documentation of a row of a MySQL or MariaDB source, for the popup below it: that of the chosen one without an argument. Undefined for other rows, which the window of a SQLite file asks for itself. */
  async function rowDocumentation(item) {
    if (closed || !vscode.workspace.isTrusted) return;
    const row = item ?? database?.selectedDatabaseExplorerItem?.(), added = row?.virtualKind ? virtualObjects?.documentationOf(row) : undefined; if (added || !documentationOf) return added;
    const current = () => !closed && vscode.workspace.isTrusted && (item !== undefined || database.selectedDatabaseExplorerItem?.() === row);
    const page = await documentationOf(row, current);
    if (current()) return page;
  }
  /** The same as a page of the window. F4 there opens the definition of the row. */
  async function pageOfRow(given) {
    const item = given ?? database?.selectedDatabaseExplorerItem?.();
    const found = await rowDocumentation(given); if (!found) return undefined;
    return { ...madePage(found), ...found.code !== undefined && { sourceAction: () => vscode.commands.executeCommand(item.kind === 'table' || item.kind === 'column' ? 'rocketbrain.db.openObjectSource' : 'rocketbrain.db.tree.goToDdl', item) } };
  }
  const openExplorer = async item => openPage(await pageOfRow(item));

  // The window follows the source with the page the popup of Ctrl+Q shows (nameDocumentation), under the key the popup opens it with, so that
  // both say the same of a name. SQLite consoles and files have no other one.
  const madePage = found => ({ id: ++generation, key: `made:${found.title}`, label: String(found.title ?? '').slice(0, 80), text: sourceDocumentationText(found).slice(0, 24000), html: sourceHtml(found) });
  async function sourcePage(editor = vscode.window.activeTextEditor, place) {
    const document = editor?.document, position = place ?? editor?.selection?.active, request = ++asked;
    if (closed || !vscode.workspace.isTrusted || !document || document.isClosed || document.languageId !== 'sql' || !position) return;
    const version = document.version;
    let found;
    try { found = await nameDocumentation(document.uri.toString(), document.offsetAt(position), document); }
    catch { return; }
    const active = place ?? (vscode.window.activeTextEditor === editor ? editor.selection?.active : undefined);
    if (!found || request !== asked || closed || document.isClosed || document.version !== version ||
        active?.line !== position.line || active?.character !== position.character) return;
    // F4 in the window goes back to the place, as from what the analysis tells.
    return { ...madePage(found), ...hasNames(document) && { uri: document.uri, position, version, document } };
  }
  // What the analysis tells at once. The names of a MySQL or MariaDB data source are asked for their page first.
  const pageAtOnce = (editor = vscode.window.activeTextEditor, place) => hasNames(editor?.document) ? undefined : capture(editor, place);
  // The page of the caret, or of a place under the mouse. A name without a page has what the analysis tells of it.
  async function placePage(editor = vscode.window.activeTextEditor, place) {
    const page = pageAtOnce(editor, place);
    if (page) return page;
    const caret = editor?.selection?.active, reading = sourcePage(editor, place), request = asked, found = await reading, now = editor?.selection?.active;
    if (found || request !== asked || !hasNames(editor?.document) || sqlAnalysis.fileNames?.isFor(editor.document) || !place && (vscode.window.activeTextEditor !== editor || now?.line !== caret?.line || now?.character !== caret?.character)) return found;
    return capture(editor, place);
  }
  // ----- The window of a name
  function jdbcOf(document) {
    if (closed || !document || document.isClosed || document.languageId !== 'sql' || !vscode.workspace.isTrusted || !dbConnections?.jdbcDocumentation) return;
    const dialect = database?.liveConsoleDialect?.(document);
    if (!dialect || dialect === 'sqlite') return;
    const item = dbConnections.liveConsoles.ofFile(document.uri);
    if (item?.dialect === dialect) return item;
  }
  const hasNames = document => jdbcOf(document) || namesOf(document);
  /** The names a MySQL or MariaDB data source holds for an editor, undefined for other editors. */
  function namesOf(document) {
    if (closed || !database || !document || document.isClosed || document.languageId !== 'sql' || database.liveConsoleDialect?.(document)) return undefined;
    if (sqlAnalysis.fileNames?.isFor(document)) return sqlAnalysis.fileNames.now(document)?.catalog;
    let catalog;
    try { catalog = sqlAnalysis.catalogOf?.(document); } catch { /* The connection is on its way out. */ }
    return catalog && ['mysql', 'mariadb'].includes(catalog.dialect ?? 'mysql') ? catalog : undefined;
  }
  // The statement of an object is read once for each reading of what its data source holds.
  const statements = new WeakMap();
  /** Runs an action with a query on the server that holds the names of an editor. Nothing is connected for it and no console gets busy. */
  async function serverOf(document, ownId, current, catalog) {
    // Follow the connection that supplied this console's current catalog.
    const editor = database.editorSource?.(document.uri);
    if (editor?.database) {
      const own = await database.consoleObjects?.(document, { connectedOnly: true, catalog });
      if (!own || own.id && own.id !== editor.profileId || own.database && own.database !== editor.database) return;
      return { reader: own.reader, login: ['console', editor.profileId, editor.database, own.login], check: () => { current(); own.assertCurrent?.(); },
        read: action => own.read(action) };
    }
    // Before that its names are the ones Database Explorer shows, as those of a file without a data source of its own are.
    const at = database.liveCatalogIdentity?.(), shown = database.activeConnectionProfile?.();
    if (!at || !shown || !database.lendCatalogService || ownId && String(shown.id).toLowerCase() !== String(ownId).toLowerCase()) return undefined;
    const db = database.sources?.record(shown.id).db, reader = db?.documentationSession?.();
    if (db?.documentationSession && !reader) return;
    const check = () => {
      current();
      const now = database.liveCatalogIdentity?.();
      if (!now || now.connection !== at.connection || now.epoch !== at.epoch || now.database !== at.database || reader && !reader.current() ||
          database.activeConnectionProfile?.()?.id !== shown.id) throw Error('The connection of Database Explorer changed.');
      database.sources?.assertPlace(shown.id);
    };
    return { reader, login: ['explorer', shown.id, at.connection, at.epoch, at.database, reader?.login], check,
      read: action => database.lendCatalogService(service => action(reader?.query ?? ((sql, values) => service._metadataQuery(sql, values))), { sourceId: shown.id, assertSource: check }) };
  }
  async function statementOf(document, catalog, target, ownId, current) {
    if (target.kind === 'schema' || target.kind === 'column' && target.tableKind === 'view') return;
    const server = await serverOf(document, ownId, current, catalog);
    if (!server) return;
    server.check();
    let known = statements.get(catalog);
    if (!known) statements.set(catalog, known = new Map());
    const key = JSON.stringify([server.login, target.schema, target.kind, target.tableKind, target.table, target.name]);
    if (!known.has(key)) {
      const reading = Promise.resolve().then(() => server.read(query => objectStatement(target, async (sql, values) => {
        server.check();
        const result = await query(sql, values);
        server.check();
        return result;
      }))).then(text => { server.check(); return text; }).catch(() => undefined);
      if (known.size >= 32) known.delete(known.keys().next().value);
      known.set(key, reading);
      // What could not be read is asked for again at the next look.
      void reading.then(text => { if (text === undefined && known.get(key) === reading) known.delete(key); });
    }
    let timer;
    try {
      const result = await Promise.race([known.get(key), new Promise(resolve => { timer = setTimeout(resolve, STATEMENT_WAIT); timer.unref?.(); })]);
      server.check();
      const preview = result && previews?.offer(server.reader, target, catalog, result, () => { server.check(); return true; });
      return { code: result, preview };
    } finally { clearTimeout(timer); }
  }
  function sourceName(document, ownId) {
    if (!ownId) return database.activeConnectionProfile?.()?.name;
    const saved = dbConnections?.list?.().find(row => row.id === ownId)?.profile?.name;
    if (saved) return saved;
    try { return database.describeEditorFile?.(document.uri)?.label?.split(' · ')[0]; } catch { return undefined; }
  }
  /** The same for a file that belongs to no data source: the first of those of its dialect that has the name tells of it. */
  async function fileDocumentation(document, offset) {
    const { version } = document, text = document.getText(), { parts = [] } = await sqlAnalysis.fileNames.read(document) ?? {}, current = () => !closed && !document.isClosed && document.version === version && vscode.workspace.isTrusted;
    if (/^ddl:/u.test(parts[0]?.id ?? '')) { const found = await dbConnections.ddlSources.about(document, offset); return found && current() ? namePage(found.target, found.source, found.code, found.catalog) : undefined; }
    for (const { id, name, engine, catalogs } of parts) for (const catalog of catalogs) {
      if (!current()) return undefined; const item = dbConnections?.liveConsoles?.find?.(id);
      if (item && engine !== 'sqlite') { const found = await dbConnections.jdbcDocumentation?.editor(item, catalog, text, offset, current).catch(() => undefined); if (found && current()) return found; continue; }
      const target = namedObject(text, offset, catalog); if (!target) continue;
      const check = () => { if (!current()) throw Error('The SQL editor changed.'); }, { code, preview } = item ? {} : await statementOf(document, catalog, target, id, check).catch(() => undefined) ?? {};
      if (!current()) return undefined; const page = namePage(target, name, code, catalog); if (preview) page.preview = preview; return page;
    }
    return undefined;
  }
  /**
   * Quick Documentation of the table, the view or the column named at a place of a SQL editor, for the popup below the caret and under the
   * mouse. Read only from the source attached to this editor.
   */
  async function nameDocumentation(uri, offset, document = vscode.workspace.textDocuments?.find(item => item.uri?.toString() === uri)) {
    if (closed || !vscode.workspace.isTrusted || typeof uri !== 'string' || !Number.isInteger(offset) ||
        document && document.uri?.toString() !== uri) return undefined;
    // A name the statement makes itself asks no data source.
    try { const own = document?.languageId === 'sql' && aliasPage(document.getText(), offset, sqlAnalysis.catalogOf?.(document) ?? { dialect: jdbcOf(document)?.dialect }); if (own) return own; } catch { /* The connection is on its way out. */ }
    if (document && sqlAnalysis.fileNames?.isFor(document)) return fileDocumentation(document, offset).catch(() => undefined);
    try {
      const item = jdbcOf(document);
      if (item) {
        const version = document.version, model = sqlAnalysis.catalogOf(document);
        const current = () => document.version === version && jdbcOf(document)?.id === item.id && sqlAnalysis.catalogOf(document) === model;
        const found = await dbConnections.jdbcDocumentation.editor(item, model, document.getText(), offset, current);
        return current() ? found : undefined;
      }
    } catch { return undefined; }
    const initialVersion = document?.version;
    try {
      const ofFile = await vscode.commands.executeCommand('rocketbrain.db.editorDocumentation', uri, offset);
      if (closed || !vscode.workspace.isTrusted || document?.isClosed || document?.version !== initialVersion) return;
      if (ofFile) return ofFile;
    } catch { /* No SQLite file answers for this editor. */ }
    try {
      if (closed || !vscode.workspace.isTrusted || document?.version !== initialVersion) return;
      const catalog = namesOf(document), target = catalog && namedObject(document.getText(), offset, catalog);
      if (!target) return undefined;
      const ownId = database.consoleSourceId?.(document), editor = database.editorSource?.(document.uri);
      const source = ownId ?? database.activeConnectionProfile?.()?.id, mode = JSON.stringify([catalog.dialect, catalog.sqlMode, catalog.database]);
      const check = () => {
        if (closed || !vscode.workspace.isTrusted || document.isClosed || document.version !== initialVersion || namesOf(document) !== catalog ||
            database.consoleSourceId?.(document) !== ownId || !ownId && database.activeConnectionProfile?.()?.id !== source ||
            JSON.stringify([catalog.dialect, catalog.sqlMode, catalog.database]) !== mode) throw Error('The SQL editor changed.');
        const now = database.editorSource?.(document.uri);
        if (editor?.profileId !== now?.profileId || editor?.database !== now?.database) throw Error('The console changed.');
      };
      const { code, preview } = await statementOf(document, catalog, target, ownId, check) ?? {};
      check();
      const page = namePage(target, sourceName(document, ownId), code, catalog);
      if (preview) page.preview = preview;
      return page;
    } catch { return undefined; }
  }

  // The page of the row chosen in Database Explorer, for the rows that have a Quick Documentation popup.
  async function rowPage() {
    const request = ++asked, own = await pageOfRow().catch(() => undefined);
    if (own) return request === asked && !closed ? own : undefined;
    const found = await Promise.resolve(vscode.commands.executeCommand('rocketbrain.db.sourceDocumentation')).catch(() => undefined);
    return found && request === asked && !closed ? madePage(found) : undefined;
  }
  // The page of the caret: at once where the analysis tells it, after a short rest where its source is asked.
  function followEditor(editor = vscode.window.activeTextEditor) {
    clearTimeout(waiting);
    const page = pageAtOnce(editor);
    if (page || editor?.document?.languageId !== 'sql') { asked++; if (page) remember(page); return; }
    waiting = setTimeout(() => {
      void placePage(editor).then(found => { if (found && view && tabs.following()) remember(found); });
    }, FOLLOW_DELAY);
    waiting.unref?.();
  }

  // The chosen row of Database Explorer has its page in the tab that follows the source while the tree has the focus.
  function followRow() {
    clearTimeout(rowWaiting);
    if (!view || !tabs.following()) return;
    rowWaiting = setTimeout(async () => {
      if (await Promise.resolve(vscode.commands.executeCommand('rocketbrain.desktop.databaseTreeFocused')).catch(() => false) !== true) return;
      const page = await rowPage();
      if (page && view && tabs.following()) remember(page);
    }, FOLLOW_DELAY);
    rowWaiting.unref?.();
  }
  // Show on Mouse Move: the workbench tells the place under the mouse while the window follows the source.
  async function hover(uri, line, character) {
    const editor = vscode.window.visibleTextEditors?.find(item => item.document?.uri?.toString() === uri);
    if (!editor || !view || !tabs.following() || !Number.isSafeInteger(line) || !Number.isSafeInteger(character) || line < 0 || character < 0) return false;
    clearTimeout(waiting);
    const page = await placePage(editor, new vscode.Position(line, character));
    if (page && view && tabs.following()) remember(page);
    return true;
  }
  // Ctrl+Q in the editor or in Database Explorer before its popup: true when the window answered it.
  async function key({ tree } = {}) {
    if (closed || !vscode.workspace.isTrusted) return false;
    const step = tabs.keyStep(setting('documentationPopupFirst', true) !== false, view?.visible === true);
    if (step === 'popup') return false;
    // In the tree the focus stays, also while the window follows the rows. A row without a page keeps its own answer.
    if (tree) { const page = await rowPage(); return page ? openPage(page) : false; }
    if (step === 'page') return open();
    await vscode.commands.executeCommand(VIEW_ID + '.focus');
    return true;
  }

  // A page the window made, such as Quick Documentation of a data source (docs/desktop-04380-data-source-documentation.md).
  async function openMadePage({ key, label, text, found } = {}) {
    if (closed || !vscode.workspace.isTrusted || typeof text !== 'string') return false;
    return openPage({ id: ++generation, key: `made:${key}`, label: String(label ?? '').slice(0, 80), text: text.slice(0, 24000), html: sourceHtml(found) });
  }
  // Adjust Font Size… reaches the page before the setting is written.
  function size(value) {
    void view?.webview.postMessage?.({ fontSize: documentationSize(value) });
    sized?.(documentationSize(value));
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
    const page = await placePage();
    if (page) return openPage(page);
    await vscode.commands.executeCommand(VIEW_ID + '.focus', { preserveFocus: true });
    return true;
  }
  async function follow() {
    const value = !tabs.follows();
    await vscode.workspace.getConfiguration('rocketbrain.database').update('documentationAutoUpdate', value,
      vscode.ConfigurationTarget?.Global);
    tabs.setFollows(value);
    if (tabs.following()) followEditor();
    return value;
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
  if (vscode.window.registerWebviewViewProvider) disposables.push(vscode.window.registerWebviewViewProvider(VIEW_ID, {
    resolveWebviewView(value) {
      view = value;
      viewMessages?.dispose();
      viewMessages = value.webview.onDidReceiveMessage?.(message => {
        if (closed || !message || typeof message.action !== 'string') return;
        if (tabs.handle(message)) return;
        // F4 in the view.
        if (message.action === 'source') void source().catch(error =>
          vscode.window.showErrorMessage?.('Documentation: ' + (error.message || String(error))));
      });
      value.onDidDispose?.(() => { if (view === value) { view = undefined; viewMessages?.dispose(); viewMessages = undefined; } });
      if (!currentPage()) { remember(pageAtOnce()); if (!currentPage()) void placePage().then(found => { if (found && view && !currentPage()) remember(found); }); }
      tabs.update();
    },
  }));
  for (const [name, command] of Object.entries(COMMANDS)) {
    const handler = { open, back: tabs.back, forward: tabs.forward, pin: tabs.keep, follow, source, closeAll: tabs.closeAll, closeTab: tabs.closeTab,
      closeOthers: tabs.closeOthers, nextTab: tabs.nextTab, previousTab: tabs.previousTab, tabList: tabs.tabList, showTab: tabs.showTab, explorer: openExplorer, row: rowDocumentation, grid: openGrid, page: openMadePage, key, hover, size, name: nameDocumentation }[name];
    disposables.push(vscode.commands.registerCommand(command, async (...args) => {
      try { return await handler(...args); }
      catch (error) { await vscode.window.showErrorMessage?.('Documentation: ' + (error.message || String(error))); return false; }
    }));
  }
  if (vscode.window.onDidChangeTextEditorSelection) disposables.push(
    vscode.window.onDidChangeTextEditorSelection(event => {
      if (view && tabs.following() && event.textEditor === vscode.window.activeTextEditor) followEditor(event.textEditor);
    }));
  const rows = database?.onDidChangeDatabaseTreeSelection?.(followRow);
  if (rows) disposables.push(rows);
  if (vscode.workspace.onDidChangeConfiguration) disposables.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (event.affectsConfiguration('rocketbrain.database.documentationFontSize')) size(setting('documentationFontSize', 13));
  }));
  tabs.setFollows(setting('documentationAutoUpdate', true) !== false);
  return { open, openExplorer, openGrid, back: tabs.back, forward: tabs.forward, pin: tabs.keep, follow, source, closeAll: tabs.closeAll,
    closeTab: tabs.closeTab, closeOthers: tabs.closeOthers, nextTab: tabs.nextTab, previousTab: tabs.previousTab, openTabMenu: tabs.openTabMenu,
    selectCurrent: tabs.selectCurrent, selectPin: tabs.selectPin, closePin: tabs.closePin,
    snapshot: () => ({ ...tabs.snapshot(), followCaret: tabs.follows(), hasView: Boolean(view), hasPage: Boolean(currentPage()) }),
    dispose() { closed = true; clearTimeout(waiting); clearTimeout(rowWaiting); viewMessages?.dispose(); for (const item of disposables) item.dispose(); } };
}

module.exports = { registerSqlDocumentation, sourceDocumentationText, FOLLOW_DELAY, STATEMENT_WAIT, VIEW_ID, COMMANDS };
