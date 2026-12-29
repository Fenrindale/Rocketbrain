'use strict';

// The DataGrip mode editor menu follows the kind of SQL editor, as DataGrip 2026.3 showed it on 2026-12-20
// (docs/desktop-04290-editor-menu-by-sql-editor.md): a project file without a data source, one with a data source, and a query console.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { registerSqlDialects } = require('../src/db/sql-dialects-vscode');
const { registerAttachDataSource, TOOLBAR_COMMAND } = require('../src/db/attach-data-source-vscode');

const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
const line = source.split('\n').find(text => text.startsWith('export const datagripContextMenuSpec'));
const editorMenu = JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1)).find(menu => menu.place === 'editor');

// The conditions of these rows join keys with && and ||, a key may be negated or compared with 0.
const holds = (condition, keys) => {
  if (!condition) return true;
  if (condition === 'selection') return Boolean(keys.editorHasSelection);
  if (condition === 'noSelection') return !keys.editorHasSelection;
  return condition.split(' || ').some(all => all.split(' && ').every(term => {
    const found = /^(!?)([\w.]+)(?: != 0)?$/u.exec(term);
    assert(found, term);
    return Boolean(keys[found[2]]) !== Boolean(found[1]);
  }));
};
const shown = (rows, keys) => {
  const out = [];
  for (const row of rows) {
    if (row === '-') { if (out.length && out.at(-1) !== '-') out.push('-'); continue; }
    if (holds(row.w, keys)) out.push(row);
  }
  if (out.at(-1) === '-') out.pop();
  return out;
};
const text = keys => shown(editorMenu.items, keys).map(row => row === '-' ? '|' : row.t + (row.s ? '>' : '')).join('; ');
const repo = { gitOpenRepositoryCount: 1 };
const top = 'Show Context Actions; |; Paste; Copy / Paste Special>; Add to Agent Context; Column Selection Mode; |; Find Usages; Go To>; |; Folding>; Save as Live Template…; Reformat Code; |; ';
const rename = 'Rename…; Refactor>; Generate…; |; ';

test('a project SQL file without a data source has Change Dialect, Attach Data Source and Execute alone', () => {
  assert.equal(text({ ...repo, 'rocketbrain.db.sqlFileToolbarActive': true }), top + 'Change Dialect (Generic SQL) to…; |; ' + rename
    + 'Run Current File; More Run/Debug>; |; Attach Data Source; |; Execute; |; Open In>; |; Local History>; Git>; |; Compare with Clipboard; Diagrams>');
});

test('a project SQL file with a data source has Switch Data Source, the run rows and Send to Workspace Console', () => {
  const keys = { ...repo, 'rocketbrain.profileConsole': true, 'rocketbrain.sqlToolbarDataSource': 'observe.sqlite', 'rocketbrain.sql.statementAtCaret': true };
  assert.equal(text(keys), top + rename
    + 'Run Current File; More Run/Debug>; |; Switch Data Source; |; Explain Plan; Execute; Execute to File; |; Open In>; |; Local History>; Git>; |; '
    + 'Compare with Clipboard; Diagrams>; Send to Workspace Console');
  // Execute to File is there only with the caret on a statement (docs/desktop-04520-run-menu-by-sql-editor.md).
  assert.equal(text({ ...keys, 'rocketbrain.sql.statementAtCaret': false }).includes('Execute to File'), false);
});

test('a query console has Duplicate and no Run or Git rows; a MySQL or MariaDB one has Explain Plan with Explain Analyse', () => {
  const keys = { ...repo, 'rocketbrain.profileConsole': true, 'rocketbrain.dbFiles.managedConsoleActive': true, 'rocketbrain.sqlToolbarAnalysable': true, 'rocketbrain.sql.statementAtCaret': true };
  assert.equal(text(keys), top + 'Duplicate; |; ' + rename + 'Evaluate Expression…; Explain Plan>; Execute; Execute to File; |; Open In>; |; Local History>; |; '
    + 'Compare with Clipboard; Diagrams>; Send to Workspace Console');
  // Evaluate Expression… was there in console_17 [second.sqlite] and not in intent.sql [observe.sqlite], both connected, on 2026-12-22
  // (docs/desktop-04780-evaluate-expression.md).
  assert.deepEqual((row => [row.k, row.c])(shown(editorMenu.items, keys).find(row => row !== '-' && row.t === 'Evaluate Expression…')), ['Alt+F8', 'rocketbrain.sql.evaluateExpression']);
  assert.equal(text({ ...repo, 'rocketbrain.profileConsole': true }).includes('Evaluate Expression…'), true);
  const plan = shown(editorMenu.items, keys).find(row => row !== '-' && row.t === 'Explain Plan');
  assert.deepEqual(plan.s.map(row => [row.t, row.c]), [['Explain Plan', 'rocketbrain.sql.explainVisual'], ['Explain Analyse', 'rocketbrain.sql.measurePlan']]);
  assert.equal(plan.s.length, 2);
  const h2 = { ...keys, 'rocketbrain.sqlToolbarAnalysable': false, 'rocketbrain.sqlToolbarExplainHidden': true };
  assert.match(text(h2), /Evaluate Expression…; Execute; Execute to File/);
  assert.doesNotMatch(text(h2), /Explain Plan/);
  // A console that is no file, opened from a data source, is a console too.
  assert.equal(text({ ...repo, 'rocketbrain.profileConsole': true }).includes('Duplicate; |; '), true);
  assert.deepEqual((row => [row.c, row.e])(shown(editorMenu.items, keys).find(row => row !== '-' && row.t === 'Duplicate')),
    ['rocketbrain.db.files.duplicateConsole', 'rocketbrain.dbFiles.managedConsoleActive'], 'Duplicate copies a console file; a console with no file has none to copy');
});

test('the rows of a file without a data source run the commands of its toolbar and of Change Dialect', () => {
  const rows = shown(editorMenu.items, { 'rocketbrain.db.sqlFileToolbarActive': true }).filter(row => row !== '-');
  const of = title => rows.find(row => row.t === title);
  assert.equal(of('Change Dialect (Generic SQL) to…').c, 'rocketbrain.db.files.changeDialect');
  assert.equal(of('Attach Data Source').c, TOOLBAR_COMMAND);
  assert.deepEqual([of('Execute').c, of('Execute').k], ['rocketbrain.db.sqlFileToolbar.execute', 'Ctrl+Enter']);
  assert.equal(shown(editorMenu.items, { 'rocketbrain.sqlToolbarDataSource': 'x' }).find(row => row !== '-' && row.t === 'Switch Data Source').c, TOOLBAR_COMMAND);
  assert.match(source, /const editorDialectNamed = rowsNamed\(sqlDialectTitles, \(\) => editorSqlDialectRowName\(\)\);/u);
  assert.match(source, /const asked = \/\^!\?rocketbrain\\\.\/\.test\(row\.w \?\? ''\) \? host\.expr\.deserialize\(row\.w!\)[^]*: asked \? place \? asked/u);
});

test('Change Dialect from the editor asks for the file in front under the caret, 305 wide as DataGrip drew it', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'rb-editor-dialect-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'cte.sql'), 'select 1;\n');
  // notes.sql is set to MySQL, as it was in the DataGrip project where cte.sql's list began with MySQL.
  fs.mkdirSync(path.join(root, '.idea'));
  fs.writeFileSync(path.join(root, '.idea', 'sqldialects.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<project version="4">\n  <component name="SqlDialectMappings">\n    <file url="file://$PROJECT_DIR$/notes.sql" dialect="MySQL" />\n  </component>\n</project>\n');
  const calls = [], handlers = new Map();
  class Uri { constructor(fsPath) { this.scheme = 'file'; this.fsPath = fsPath; this.path = fsPath.replace(/\\/g, '/'); }
    static file(fsPath) { return new Uri(fsPath); } toString() { return `file://${this.path}`; } }
  const folder = { uri: Uri.file(root) };
  const vscode = { Uri, workspace: { isTrusted: true, workspaceFolders: [folder], getWorkspaceFolder: () => folder },
    window: { showErrorMessage: async message => { calls.push(['error', message]); } },
    commands: { registerCommand: (id, handler) => { handlers.set(id, handler); return { dispose() {} }; },
      executeCommand: async (id, value) => { if (id !== 'rocketbrain.desktop.sqlDialects' && id !== 'setContext') calls.push([id, value]); return id === 'rocketbrain.desktop.newListPopup' ? 'MySQL' : undefined; } } };
  const dialects = registerSqlDialects(vscode, { getMode: () => 'datagrip' });
  t.after(() => dialects.dispose());
  await dialects.reload();
  await handlers.get('rocketbrain.db.files.changeDialect')(Uri.file(path.join(root, 'cte.sql')));
  const [id, asked] = calls[0];
  assert.equal(id, 'rocketbrain.desktop.newListPopup');
  // 293 for the rows makes the whole list, with its title and bottom margin, as high as the 340 DataGrip drew.
  assert.deepEqual([asked.title, asked.width, asked.height, asked.caret], ['Change SQL Dialect', 305, 293, true]);
  assert.deepEqual(asked.rows.slice(0, 2).map(row => [row.label, row.separator ?? false]), [['MySQL', false], ['Amazon DynamoDB', true]]);
  assert.match(fs.readFileSync(path.join(root, '.idea', 'sqldialects.xml'), 'utf8'), /cte\.sql" dialect="MySQL"/u);
  assert.equal(calls.length, 1);
});

test('Attach Data Source and Switch Data Source from the editor open Data Sources under the caret', async t => {
  const routes = new Map(), asked = [];
  const folder = { uri: { scheme: 'file', path: '/d:/work' } };
  const Uri = { parse: text => ({ scheme: text.split(':')[0], path: text.replace(/^[a-z]+:\/\//u, ''), fsPath: text.replace(/^[a-z]+:\/\/\/?/u, ''), toString: () => text }) };
  const vscode = { Uri, workspace: { isTrusted: true, textDocuments: [], getWorkspaceFolder: uri => uri.path.startsWith('/d:/work/') ? folder : undefined },
    window: { showErrorMessage: async message => { asked.push(['error', message]); } },
    commands: { registerCommand: (id, run) => { routes.set(id, run); return { dispose() {} }; }, executeCommand: async (id, request) => { asked.push([id, request]); return undefined; } } };
  const sources = [{ id: 'a', name: 'observe.sqlite', engine: 'sqlite' }, { id: 'b', name: 'second.sqlite', engine: 'sqlite' }];
  const made = registerAttachDataSource(vscode, { getMode: () => 'datagrip', sources: () => sources, fileDialect: () => undefined,
    database: { describeEditorFile: uri => uri.path.endsWith('intent.sql') ? { kind: 'query', profileId: 'a', label: 'x' } : undefined } });
  t.after(() => made.dispose());
  await routes.get(TOOLBAR_COMMAND)(Uri.parse('file:///d:/work/cte.sql'));
  await routes.get(TOOLBAR_COMMAND)(Uri.parse('file:///d:/work/intent.sql'));
  assert.deepEqual(asked.map(([id, request]) => [id, request.title, request.width, request.caret, request.at]), [
    ['rocketbrain.desktop.newListPopup', 'Data Sources', 305, true, undefined], ['rocketbrain.desktop.newListPopup', 'Data Sources', 305, true, undefined]]);
  assert.deepEqual(asked[1][1].rows.map(row => row.label), ['Detach Data Source', 'second.sqlite', 'All'], 'as the list DataGrip opened from intent.sql');
});
