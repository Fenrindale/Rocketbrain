'use strict';

// Which settings are read while somebody types in a console, moves the caret and formats, and with which scope: a read that does not
// fit the scope in package.json costs a line in the log of the extension host. The real workbench and its real SQL features run here;
// of the settings only the answers and the check of the scope are a stand-in (test/helpers/setting-scopes.js).

const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { registerSqlEditing } = require('../src/db/sql-editing-vscode');
const { registerSqlInlayHints } = require('../src/db/sql-inlay-hints-vscode');
const { registerSqlRefactorings } = require('../src/db/sql-refactoring-vscode');
const { registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');
const { ResultsView } = require('../src/results');
const { workstation } = require('./sql-file-profiles-host');
const { scopedSettings, scopes, wrongScope } = require('./helpers/setting-scopes');

const pause = time => new Promise(resolve => { setTimeout(resolve, time); });
const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });

/** The desktop with one console open, as src/extension.js puts its SQL parts together. */
async function desktop(t, values) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-setting-reads-')), shell = workstation(folder, new Map()), { vscode } = shell, settings = scopedSettings(values), found = {};
  const edited = new vscode.EventEmitter(), moved = new vscode.EventEmitter(), plain = class { constructor(...parts) { this.parts = parts; } };
  const provider = name => (_selector, given) => { (found[name] ??= []).push(given); return { dispose() {} }; };
  shell.context.extensionUri = vscode.Uri.file(folder);
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing; vscode.window.onDidChangeTextEditorSelection = moved.event;
  Object.assign(vscode.workspace, { onDidChangeTextDocument: edited.event, getConfiguration: settings.getConfiguration });
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), EndOfLine: { LF: 1, CRLF: 2 }, CodeActionKind: {}, CompletionItemKind: {}, InlayHintKind: {}, DiagnosticSeverity: {},
    languages: quiet({ registerInlayHintsProvider: provider('hints'), registerCodeActionsProvider: provider('actions'), registerCompletionItemProvider: provider('completion'), registerDocumentFormattingEditProvider: provider('format'),
      createDiagnosticCollection: () => ({ set() {}, delete() {}, clear() {}, dispose() {} }) }),
    CompletionItem: plain, CompletionList: plain, SnippetString: plain, WorkspaceEdit: plain, Diagnostic: plain, CodeAction: plain, InlayHint: plain,
    TextEdit: { replace: (range, newText) => ({ range, newText }) }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } } });
  class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  const sqlAnalysis = registerSQLAnalysis(shell.context, vscode, { catalog: api.databaseCatalog, catalogSnapshot: api.catalogSnapshot, onDidChangeDatabase: api.onDidChangeDatabase, isProfileConsole: api.isProfileSql,
    onDidChangeSqlFileProfile: api.onDidChangeSqlFileProfile, profileCatalog: api.profileCatalog, liveDialect: api.liveConsoleDialect, onDidChangeProfileSessions: api.onDidChangeProfileSessions, desktop: true });
  const parts = [sqlAnalysis, registerSqlSuggestions(vscode, { dialectOf: api.liveConsoleDialect, catalogOf: sqlAnalysis.catalogOf }), registerSqlEditing(shell.context, vscode, { database: api, sqlAnalysis, openDesigner: async () => true }),
    registerSqlInlayHints(vscode, { getMode: () => 'datagrip', catalogSnapshot: api.catalogSnapshot, isProfileSql: api.isProfileSql, onDidChangeDatabase: api.onDidChangeDatabase })];
  t.after(async () => { for (const part of parts) part.dispose(); await api.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const file = await createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') }).createConsole(randomUUID());
  fs.writeFileSync(file, '');
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file)), inLines = document.positionAt.bind(document), at = place => Object.assign(inLines(place), { offset: place, translate: (_lines, by) => at(place + by), isEqual: other => other.offset === place });
  Object.assign(document, { eol: 1, positionAt: at, offsetAt: position => position?.offset ?? position ?? 0, getText(range) { return range ? this.text.slice(range.start.offset ?? range.start, range.end.offset ?? range.end) : this.text; } });
  const editor = await vscode.window.showTextDocument(document); editor.selections = [editor.selection];
  parts.push(registerSqlRefactorings(vscode, { database: api, sqlAnalysis }));
  return { api, document, errors: shell.errors, found, vscode, warned: settings.warned,
    /** What the window does at a letter: the text and the caret change, then it asks for the light bulb, the names and the hints. */
    async type(letter) {
      const before = document.text.length, start = at(before);
      document.text += letter; document.version++;
      editor.selection = Object.assign({ isEmpty: true, active: at(before + 1), start: at(before + 1), end: at(before + 1) }); editor.selections = [editor.selection];
      edited.fire({ document, contentChanges: [{ range: { start, end: start }, rangeOffset: before, rangeLength: 0, text: letter }] });
      moved.fire({ textEditor: editor, selections: editor.selections });
      for (const one of found.actions) await one.provideCodeActions(document, editor.selection, {}, {});
      for (const one of found.completion) await one.provideCompletionItems(document, editor.selection.active, {}, {});
      for (const one of found.hints) await one.provideInlayHints(document, { start: at(0), end: at(before + 1) }, {});
      await pause(0);
    } };
}

test('no letter typed in a console reads a setting against its scope', async t => {
  const { document, errors, type, warned } = await desktop(t), text = 'select * from (select id from shelf) s where s.id = 1';
  warned.length = 0;
  for (const letter of text) await type(letter);
  t.diagnostic(`${(warned.length / text.length).toFixed(1)} a letter`);
  assert.deepEqual([document.text, [...new Set(warned)], errors], [text, [], []]);
});

test('the SQL formatter and Extract Subquery as CTE follow the keyword case, which belongs to the window', async t => {
  const { document, errors, found, type, vscode, warned } = await desktop(t, { 'rocketbrain.sql.formatting.keywordCase': 'upper' });
  for (const letter of 'select * from (select id from shelf') await type(letter);
  document.text += ') s'; document.version++; warned.length = 0;
  assert.match(found.format[0].provideDocumentFormattingEdits(document, { tabSize: 2, insertSpaces: true })[0].newText, /^SELECT/u);
  const parts = []; Object.assign(vscode, { SnippetString: class { appendText(part) { parts.push(part); } appendChoice([name]) { parts.push(name); } appendTabstop() {} } });
  vscode.window.activeTextEditor.selection.isEqual = () => true; vscode.window.activeTextEditor.insertSnippet = async () => true;
  await vscode.commands.executeCommand('rocketbrain.sql.extractSubqueryAsCte');
  assert.match(parts.join(''), /^WITH s AS \(/u);
  assert.deepEqual([warned, errors], [[], []]);
});

test('Database Output reads where results go, their tabs and its lines for any file', () => {
  const settings = scopedSettings({ 'rocketbrain.database.showResultsIn': 'editor', 'rocketbrain.database.openResultsInNewTab': true, 'rocketbrain.database.activateOutputOnlyForSelectedFile': false, 'rocketbrain.database.showTimestampForQueryOutput': false });
  const sent = [], vscode = { workspace: { getConfiguration: settings.getConfiguration }, window: {}, commands: { executeCommand: async () => {} } };
  const results = new ResultsView(vscode, { subscriptions: [] });
  results.viewReady = true; results.view = { visible: true, webview: { postMessage: message => sent.push(message) } };
  results.sendDatabaseOutput();
  assert.deepEqual([results.resultsLocation(), results.openResultsInNewTab(), results.activateOutputOnlyForSelectedFile(), sent.find(message => message.type === 'databaseOutput')?.showTimestamp], ['editor', true, false, false]);
  assert.deepEqual(settings.warned, []);
});

test('no part of the extension reads a setting by its name against the scope in package.json', () => {
  const root = path.join(__dirname, '../src'), files = fs.readdirSync(root, { recursive: true }).filter(file => file.endsWith('.js'));
  const READ = /getConfiguration(?:\?\.)?\(\s*'([\w.]+)'\s*(?:,\s*((?:[^()]|\([^()]*\))+))?\)\s*\??\.get(?:\?\.)?\(\s*'([\w.]+)'/gu, wrong = []; let count = 0;
  for (const file of files) for (const [, section, scope, key] of fs.readFileSync(path.join(root, file), 'utf8').matchAll(READ)) {
    if (!scopes.has(`${section}.${key}`)) continue;
    count++; const line = wrongScope(`${section}.${key}`, scope === undefined ? undefined : scope.trim() === 'null' ? null : { scheme: 'file' }); if (line) wrong.push(`${file}: ${line}`);
  }
  assert.ok(count > 50, `${count} reads were found`);
  assert.deepEqual(wrong, []);
});
