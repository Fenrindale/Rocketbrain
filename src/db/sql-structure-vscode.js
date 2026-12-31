'use strict';

// The structure of SQL texts in the editor: the rows of the Structure window, the File Structure popup (Ctrl+F12) and the way from one
// routine to the next (Alt+Up, Alt+Down). What the rows are stands in sql-structure.js.

const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { adjacentRoutine, entryAt, ofGroups, structureSteps } = require('./sql-structure');

const LANGUAGES = ['sql', 'rocketbrain-sqlite', 'duckdb-sql', 'rocketbrain-jdbc'];
const OWN_DIALECT = { 'rocketbrain-sqlite': 'sqlite', 'duckdb-sql': 'duckdb' };
const OBJECT_SCHEME = 'rocketbrain-object-source', { dialectOf: editDialectOf } = require('./definition-editor-vscode');
// The check boxes of the popup, two in a line, as DataGrip 2026.3 has them. There the first one alone was ticked, and all four rows of View Options in Structure.
const BOXES = [['ddl', 'DDL statements (Ctrl+D)', 'd'], ['dml', 'DML statements (Ctrl+M)', 'm'], ['select', 'Select statements (Ctrl+S)', 's'], ['other', 'Other (Ctrl+O)', 'o']];
const GROUPS = BOXES.map(([group]) => group);
const POPUP_KEY = 'rocketbrain.sql.fileStructure.shown', WINDOW_KEY = 'rocketbrain.sql.structure.shown';
// Not Package: the navigation bar passes over that one, which is the first line of a Java file.
const KINDS = { package: 'Module', 'package-body': 'Module', function: 'Function', procedure: 'Method', variable: 'Variable', return: 'TypeParameter', type: 'Struct', cursor: 'Object', exception: 'Event', table: 'Class', view: 'Interface',
  column: 'Field', key: 'Key', index: 'Array', trigger: 'Event', event: 'Event', schema: 'Namespace', 'sql-object': 'Object', statement: 'Operator' };
// How long a long text may be read before others get their turn.
const SLICE = 25;

/** The rows of the popup in the order of the text, each with the place its row leads to. Those of the first level name the box that shows them. */
function popupRows(entries, depth = 0) {
  return entries.flatMap(entry => [{ entry, row: { depth, label: entry.name, icon: entry.icon, ...entry.type && { detail: entry.type }, ...!depth && { box: GROUPS.indexOf(entry.group) } } }, ...popupRows(entry.children, depth + 1)]);
}

/**
 * getOptions: what is known of the connected database. dialectOf: the dialect of a document, if one is known. globalState: keeps what is
 * shown. onDidChange: tells when a document may have got another dialect.
 */
function registerSqlStructure(vscode, getOptions, { dialectOf, globalState, onDidChange } = {}) {
  const kept = new WeakMap(), isSql = document => LANGUAGES.includes(document?.languageId), dialects = require('./sql-dialects-vscode').dialectsOf(vscode);
  const stored = (key, fallback) => { const value = globalState?.get(key); return Object.fromEntries(GROUPS.map(group => [group, typeof value?.[group] === 'boolean' ? value[group] : fallback(group)])); };
  const keep = (key, shown) => { void Promise.resolve(globalState?.update(key, { ...shown })).catch(() => undefined); };
  let inPopup = stored(POPUP_KEY, group => group === 'ddl'), inWindow = stored(WINDOW_KEY, () => true), provider, disposed = false;

  function optionsOf(document) {
    const known = getOptions?.() ?? undefined, own = editDialectOf(document.uri) ??
      OWN_DIALECT[document.languageId] ?? dialectOf?.(document) ?? dialects?.dialectIdFor(document.uri);
    // A file without a dialect is generic SQL. The word DELIMITER belongs to the clients of MySQL alone.
    const dialect = own ?? (document.uri.scheme !== 'file' && document.languageId === 'sql' ? known?.dialect ?? 'mysql' : /^[ \t]*delimiter[ \t]+\S/imu.test(document.getText()) ? 'mysql' : 'generic');
    return { dialect, ansiQuotes: known?.sqlMode?.some?.(mode => /^ANSI(?:_QUOTES)?$/iu.test(mode)) === true };
  }
  const keyOf = ({ dialect, ansiQuotes }) => `${dialect}${ansiQuotes ? '"' : ''}`;
  /** The entries of a document as it stands now. Nothing when it changed while it was read. */
  async function entriesOf(document, token) {
    const { version } = document, options = optionsOf(document), key = keyOf(options), known = kept.get(document); if (known?.version === version && known.key === key) return known.entries;
    const text = document.getText(), steps = structureSteps(text, options); let until = performance.now() + SLICE, step;
    while (!(step = steps.next()).done) {
      if (performance.now() < until) continue;
      await new Promise(resolve => setImmediate(resolve)); if (token?.isCancellationRequested || document.isClosed || document.version !== version) return undefined; until = performance.now() + SLICE;
    }
    let entries = step.value;
    // The text of one object is one definition, whatever stands in it.
    if ([OBJECT_SCHEME, 'rocketbrain-object-edit'].includes(document.uri.scheme) && entries[0]?.group === 'ddl') entries = [{ ...entries[0], end: text.trimEnd().length }];
    kept.set(document, { version, key, entries }); return entries;
  }

  function symbolOf(document, entry) {
    const range = (start, end) => new vscode.Range(document.positionAt(start), document.positionAt(end));
    const symbol = new vscode.DocumentSymbol(entry.name || entry.icon, entry.type, vscode.SymbolKind[KINDS[entry.icon]], range(entry.start, entry.end), range(entry.at, entry.until));
    symbol.children = entry.children.map(child => symbolOf(document, child)); return symbol;
  }
  // Code OSS keeps the outline of a text until the text changes or another provider comes.
  function provide() {
    const former = provider;
    provider = vscode.languages.registerDocumentSymbolProvider(LANGUAGES.map(language => ({ language })), {
      async provideDocumentSymbols(document, token) {
        if (token?.isCancellationRequested) return [];
        const entries = await entriesOf(document, token); return entries && !token?.isCancellationRequested ? ofGroups(entries, inWindow).map(entry => symbolOf(document, entry)) : undefined;
      }
    });
    former?.dispose();
  }
  const renew = () => { if (!disposed && vscode.window.visibleTextEditors?.some(({ document }) => isSql(document) && kept.has(document) && kept.get(document).key !== keyOf(optionsOf(document)))) provide(); };
  /** Show in View Options of Structure: which statements stand there. Without an argument it tells what is shown now. */
  function showInWindow(shown) {
    if (shown && GROUPS.every(group => typeof shown[group] === 'boolean') && GROUPS.some(group => shown[group] !== inWindow[group])) { inWindow = Object.fromEntries(GROUPS.map(group => [group, shown[group]])); keep(WINDOW_KEY, inWindow); provide(); }
    return { ...inWindow };
  }

  async function navigateRoutine(direction) {
    const editor = vscode.window.activeTextEditor, document = editor?.document; if (!isSql(document) || document.isClosed) return false;
    const entries = await entriesOf(document), routine = entries && vscode.window.activeTextEditor === editor && adjacentRoutine(entries, document.offsetAt(editor.selection.active), direction); if (!routine) return false;
    const position = document.positionAt(routine.at); editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport); return true;
  }

  async function showFileStructure() {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (!isSql(document)) return require('../java/file-structure-files').showFileStructure(vscode);
    const { version } = document, entries = await entriesOf(document);
    // A long text takes a moment, in which another file may have come to the front.
    if (!entries || disposed || document.isClosed || vscode.window.activeTextEditor !== editor) return undefined;
    const rows = popupRows(entries), chosen = entryAt(ofGroups(entries, inPopup), document.offsetAt(editor.selection.active));
    const answer = await vscode.commands.executeCommand('rocketbrain.desktop.fileStructure', { title: path.posix.basename(document.uri.path) || document.fileName || '', isSearched: true,
      boxes: BOXES.map(([group, label, key]) => ({ label, key, checked: inPopup[group] })), rows: rows.map(({ row }) => row), selected: Math.max(0, rows.findIndex(({ entry }) => entry === chosen)) });
    if (Array.isArray(answer?.boxes) && answer.boxes.length === GROUPS.length) { inPopup = Object.fromEntries(GROUPS.map((group, index) => [group, answer.boxes[index] === true])); keep(POPUP_KEY, inPopup); }
    const row = rows[answer?.row]; if (!row || disposed || document.isClosed || document.version !== version) return undefined;
    const place = document.positionAt(row.entry.at);
    await vscode.window.showTextDocument(document, { selection: new vscode.Range(place, place), preserveFocus: false }); return undefined;
  }

  provide();
  // The window draws the marks of View Options and learns here what was shown before.
  void Promise.resolve().then(() => vscode.commands.executeCommand('rocketbrain.desktop.sqlStructureShown', { ...inWindow })).catch(() => undefined);
  const subscriptions = [dialects?.onDidChange?.(renew), onDidChange?.(renew),
    vscode.commands.registerCommand('rocketbrain.sql.fileStructure', showFileStructure),
    // Ctrl+F12 in every other file but the Java and Kotlin sources: SQL of another mode or language, JSON, XML, HTML, HTTP requests and the rest.
    vscode.commands.registerCommand('rocketbrain.files.fileStructure', showFileStructure),
    vscode.commands.registerCommand('rocketbrain.sql.structure.show', showInWindow),
    vscode.commands.registerCommand('rocketbrain.sql.nextRoutine', () => navigateRoutine(1)),
    vscode.commands.registerCommand('rocketbrain.sql.previousRoutine', () => navigateRoutine(-1))].filter(Boolean);
  return vscode.Disposable.from({ dispose() { disposed = true; provider?.dispose(); } }, ...subscriptions);
}

module.exports = { registerSqlStructure };
