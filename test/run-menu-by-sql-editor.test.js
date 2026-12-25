'use strict';

// The Run menu of DataGrip mode follows the SQL editor in front, as DataGrip 2026.3 showed it on 2026-12-21
// (docs/desktop-04520-run-menu-by-sql-editor.md).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { caretOnStatement } = require('../src/db/query-execution-settings');
const { registerSqlRefactorings } = require('../src/db/sql-refactoring-vscode');

const STATEMENT_AT_CARET = 'rocketbrain.sql.statementAtCaret';
// The text of the recorded console: a statement of 27 characters, its semicolon on the next line, then blank lines.
const CONSOLE = 'select id, label from crate\n;\n\n\n';

test('the caret is on a statement from its first character to its last, not on the semicolon or the lines after it', () => {
  const on = [0, 5, 20, 27], off = [28, 29, 30, 31, 32];
  for (const at of on) assert.equal(caretOnStatement(CONSOLE, at, { dialect: 'sqlite' }), true, `offset ${at}`);
  for (const at of off) assert.equal(caretOnStatement(CONSOLE, at, { dialect: 'sqlite' }), false, `offset ${at}`);
  const two = 'select 1;\n\nselect 2;';
  assert.deepEqual([4, 9, 10, 11, two.length].map(at => caretOnStatement(two, at)), [true, false, false, true, false]);
  assert.equal(caretOnStatement('-- note\nselect 1', 3), false, 'a comment before the statement');
  assert.equal(caretOnStatement('', 0), false);
  assert.equal(caretOnStatement("select 1;\nselect 'open", 15, { dialect: 'mysql' }), true, 'a statement that is still being written');
  assert.equal(caretOnStatement("select 1;\nselect 'open", 9, { dialect: 'mysql' }), false);
  assert.equal(caretOnStatement('select 1', 4, { dialect: 'nothing' }), true, 'an unknown dialect reads like MySQL');
});

test('the caret key follows the caret and the place of a right-click', async () => {
  const text = CONSOLE;
  const offsetAt = position => text.split('\n').slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character;
  const positionAt = offset => { const lines = text.slice(0, offset).split('\n'); return { line: lines.length - 1, character: lines.at(-1).length }; };
  const at = offset => { const place = positionAt(offset); return { start: place, end: place, active: place, isEqual: () => true }; };
  const document = { uri: { scheme: 'file', toString: () => 'file:///c.sql' }, languageId: 'sql', isClosed: false, version: 1, getText: () => text, offsetAt, positionAt };
  const editor = { document, selection: at(20), selections: [at(20)] }, context = new Map(), commands = {}, listeners = [];
  const vscode = {
    Range: class { constructor(start, end) { this.start = start; this.end = end; } }, SnippetString: class {},
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    Selection: class { constructor(start, end) { this.start = start; this.end = end; this.active = end; } },
    window: { activeTextEditor: editor, onDidChangeTextEditorSelection: listener => { listeners.push(listener); return { dispose() {} }; },
      onDidChangeActiveTextEditor: () => ({ dispose() {} }), showErrorMessage: message => { throw Error(message); } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (key, fallback) => fallback }), getWorkspaceFolder: () => undefined },
    commands: { registerCommand: (id, run) => { commands[id] = run; return { dispose() {} }; },
      executeCommand: async (id, key, value) => { if (id === 'setContext') context.set(key, value); } },
  };
  const refactorings = registerSqlRefactorings(vscode, { database: { liveCatalogIdentity: () => ({}) },
    sqlAnalysis: { virtualActive: () => false, snapshot: () => ({ dialect: 'sqlite' }) } });
  try {
    assert.equal(context.get(STATEMENT_AT_CARET), true);
    editor.selection = editor.selections[0] = at(32);
    listeners[0]();
    assert.equal(context.get(STATEMENT_AT_CARET), false);
    await commands['rocketbrain.sql.caretKeys']({ uri: 'file:///c.sql', ...positionAt(0) });
    assert.equal(context.get(STATEMENT_AT_CARET), true);
    await commands['rocketbrain.sql.caretKeys']({ uri: 'file:///c.sql', ...positionAt(28) });
    assert.equal(context.get(STATEMENT_AT_CARET), false);
    document.languageId = 'plaintext';
    editor.selection = editor.selections[0] = at(0);
    listeners[0]();
    assert.equal(context.get(STATEMENT_AT_CARET), false, 'only SQL');
  } finally { refactorings.dispose(); }
});

// A condition of a menu row, with the context keys of an editor.
const holds = (condition, keys) => {
  if (!condition) return true;
  if (condition === 'editor') return Boolean(keys.editorIsOpen);
  const text = condition.replace(/(!?)([\w.]+)(?: (==|!=) '?([\w-]+)'?)?/gu, (_all, not, name, compare, value) => {
    const found = compare ? (String(keys[name] ?? '') === value) === (compare === '==') : Boolean(keys[name]);
    return String(not ? !found : found);
  });
  assert.match(text, /^[\s()&|]*(?:(?:true|false)[\s()&|]*)+$/u, condition);
  return Function(`return ${text};`)();
};

test('the Run menu has the rows the original shows for each kind of SQL editor', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
  const line = source.split('\n').find(text => text.startsWith('export const datagripMainMenuSpec'));
  const run = JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1)).find(menu => menu.title === 'Run');
  const shown = keys => {
    const out = [];
    for (const row of run.items) {
      if (row === '-') { if (out.length && out.at(-1) !== '|') out.push('|'); continue; }
      if (holds(row.w, { editorIsOpen: true, editorLangId: 'sql', ...keys })) out.push(row.t);
    }
    if (out.at(-1) === '|') out.pop();
    return out.join('; ');
  };
  const last = 'Compare Schema Structure; |; Compare Data', file = 'Run Current File; Edit Configurations…; |; ';
  const on = { [STATEMENT_AT_CARET]: true };
  // cte.sql and notes.sql: project files without a data source.
  assert.equal(shown({ 'rocketbrain.db.sqlFileToolbarActive': true, ...on }), `Execute; |; ${file}${last}`);
  // intent.sql [observe.sqlite]: a project file with a data source.
  const attached = { 'rocketbrain.profileConsole': true, 'rocketbrain.sqlToolbarDataSource': 'observe.sqlite' };
  assert.equal(shown({ ...attached, ...on }), `Execute; Execute to File; |; Explain Plan; |; ${file}${last}; Full-Text Search…; |; Import Data from File(s)…`);
  // Run Current File is on in both, and Explain Plan where there is a data source.
  const enabled = (title, keys) => holds(run.items.find(item => item.t === title && item.c?.startsWith('rocketbrain.sql.')).e, { editorLangId: 'sql', ...keys });
  assert.deepEqual([enabled(file.split(';')[0], {}), enabled(file.split(';')[0], attached), enabled(file.split(';')[0], { 'rocketbrain.profileConsole': true })], [true, true, false]);
  const commands = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).contributes.commands;
  const explains = keys => holds(commands.find(item => item.command === 'rocketbrain.sql.explainVisual').enablement, { editorLangId: 'sql', isWorkspaceTrusted: true, ...keys });
  const runs = { 'rocketbrain.sqlToolbarRunnable': true, 'rocketbrain.sqlToolbarExplainable': true }, console = { 'rocketbrain.dbFiles.managedConsoleActive': true };
  assert.deepEqual([explains({}), explains(runs), explains({ ...attached, ...runs }), explains(attached), explains({ ...console, ...runs }), explains({ 'rocketbrain.mysqlConnected': true })], [false, false, true, false, true, true]);
  // Once the data source was removed Execute stays on, to say so, and Explain Plan is off as in the toolbar of the editor.
  runs['rocketbrain.sqlToolbarExplainable'] = false;
  assert.deepEqual([explains({ ...attached, ...runs }), explains({ ...console, ...runs })], [false, false]);
  // console_17 [second.sqlite]: a query console, with the caret on the statement and after it.
  const query = { 'rocketbrain.profileConsole': true, 'rocketbrain.dbFiles.managedConsoleActive': true };
  const rest = `Explain Plan; |; Edit Configurations…; |; ${last}; Full-Text Search…; |; Import Data from File(s)…`;
  assert.equal(shown({ ...query, ...on }), `Execute; Execute to File; |; ${rest}`);
  assert.equal(shown(query), `Execute; |; ${rest}`);
  const row = run.items.find(item => item.t === 'Import Data from File(s)…');
  assert.equal(row.c, 'rocketbrain.db.tree.importIntoEditor');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.contributes.commands.find(item => item.command === row.c)?.title, 'Import Data from File(s)…');
});
