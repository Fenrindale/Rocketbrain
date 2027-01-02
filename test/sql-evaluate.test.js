'use strict';

// What Evaluate Expression… of a console starts with and how it shows an answer, as DataGrip 2026.3 did in console_17 [second.sqlite]
// on 2026-12-22 (docs/desktop-04780-evaluate-expression.md).
const test = require('node:test'), assert = require('node:assert/strict');
const { evaluateExpressionAt, evaluationAt, evaluationTree, quickEvaluation } = require('../src/db/sql-evaluate');
const { catalogObjectAt } = require('../src/db/sql-catalog-object');

// What DataGrip 2026.3 put into the field in console_17 [second.sqlite], by the text and the caret: 86 carets, each read from the window.
const SEEN = [
  ["select id, label from crate;",[[13,"SELECT t.label FROM crate t LIMIT 51"],[24,"SELECT t.* FROM crate t LIMIT 51"],[2,"select id, label from crate"]]],
  ["select 1 + 2;",[[6,"select 1 + 2"],[7,"SELECT 1"],[9,"SELECT 1 + 2"],[12,""],[13,""]]],
  ["select 1 + 2",[[12,""]]],
  ["",[[0,""]]],
  ["select count(*) from crate;",[[10,"SELECT count(*)"],[13,"SELECT count(*)"]]],
  ["select upper(label) from crate;",[[8,"SELECT upper(label)"]]],
  ["select 1 as a, 'x' as b union all select 2, 'y';",[[2,"select 1 as a, 'x' as b"],[26,"select 1 as a, 'x' as b union all select 2, 'y'"],[30,"select 1 as a, 'x' as b union all select 2, 'y'"]]],
  ["with q as (select 1 as a) select a from q;",[[1,"with q as (select 1 as a) select a from q"],[13,"select 1 as a"],[27,"select a from q"]]],
  ["select (select 2) + 1;",[[7,"select 2"],[12,"select 2"],[20,"SELECT 1"]]],
  ["select 1 as a, 'x' as b;",[[13,"select 1 as a, 'x' as b"],[16,"SELECT 'x'"]]],
  ["select 'abc', 3;",[[16,""]]],
  ["select 1 + 2; select 3;",[[13,""],[14,"select 3"]]],
  ["select id from crate order by id limit 5;",[[2,"select id from crate order by id limit 5"],[12,"select id from crate order by id limit 5"],[23,"select id from crate order by id limit 5"],[31,"SELECT t.id FROM crate t LIMIT 51"],[35,"select id from crate order by id limit 5"],[39,"SELECT 5"]]],
  ["select c.id, c.label from crate c where c.id > 1 and c.label = 'x';",[[7,"select c.id, c.label from crate c where c.id > 1 and c.label = 'x'"],[10,"SELECT t.id FROM crate t LIMIT 51"],[17,"SELECT t.label FROM crate t LIMIT 51"],[32,"SELECT t.* FROM crate t LIMIT 51"],[36,"select c.id, c.label from crate c where c.id > 1 and c.label = 'x'"],[43,"SELECT t.id FROM crate t LIMIT 51"],[45,"SELECT c.id > 1"],[50,"SELECT c.id > 1 and c.label = 'x'"]]],
  ["select * from crate;",[[7,"select * from crate"]]],
  ["select main.crate.id from main.crate;",[[9,"select main.crate.id from main.crate"],[18,"SELECT t.id FROM crate t LIMIT 51"],[27,"select main.crate.id from main.crate"],[32,"SELECT t.* FROM crate t LIMIT 51"]]],
  ["select (1 + 2) * 3;",[[7,"SELECT 1 + 2"],[9,"SELECT 1 + 2"]]],
  ["select 'abc';",[[8,"SELECT 'abc'"]]],
  ["select ab from ab_view;",[[10,"select ab from ab_view"]]],
  ["select * from ab_view;",[[19,"SELECT t.* FROM ab_view t LIMIT 51"]]],
  ["select case when 1 then 2 else 3 end;",[[20,"select case when 1 then 2 else 3 end"]]],
  ["select -1;",[[7,"SELECT -1"],[8,"SELECT 1"]]],
  ["select label from crate;",[[12,"SELECT t.label FROM crate t LIMIT 51"],[23,"SELECT t.* FROM crate t LIMIT 51"]]],
  ["select c.id from crate c;",[[8,"select c.id from crate c"]]],
  ["select case when 1 then 2 end;",[[8,"select case when 1 then 2 end"]]],
  ["select case when 1 then 2 end + 5;",[[18,"SELECT case when 1 then 2 end + 5"],[30,"SELECT case when 1 then 2 end + 5"]]],
  ["select 3 between 1 and 2;",[[12,"select 3 between 1 and 2"]]],
  ["select 3 in (1, 2);",[[10,"SELECT 3 in (1, 2)"],[14,"SELECT (1, 2)"]]],
  ["select not 1;",[[8,"SELECT not 1"]]],
  ["select null;",[[8,"SELECT null"]]],
  ["select cast(1 as text);",[[9,"SELECT cast(1 as text)"],[19,"SELECT cast(1 as text)"]]],
  ["select exists (select 1);",[[8,"SELECT exists (select 1)"]]],
  ["select id + 1 from crate;",[[7,"SELECT t.id FROM crate t LIMIT 51"],[10,"SELECT id + 1"]]],
  ["select 'a' || 'b';",[[9,"SELECT 'a'"]]],
  ["-- note\nselect 1;",[[3,""]]],
  ["select distinct label from crate;",[[8,"select distinct label from crate"]]],
  ["select id from crate where id in (select id from crate);",[[41,"SELECT t.id FROM crate t LIMIT 51"]]],
  ["values (1, 2);",[[3,"values (1, 2)"],[10,"SELECT (1, 2)"]]],
  ["select x.id from crate;",[[8,"select x.id from crate"],[10,"select x.id from crate"]]],
  ["select absent from crate;",[[8,"select absent from crate"]]],
  ["select absent + 1 from crate;",[[7,"SELECT absent + 1"]]],
  ["select upper(absent) from crate;",[[13,"SELECT upper(absent)"]]],
  ["select id from crate union select id from crate order by id;",[[25,"select id from crate union select id from crate order by id"],[40,"select id from crate"],[50,"select id from crate union select id from crate order by id"]]],
  ["select id as other from crate order by other;",[[20,"select id as other from crate order by other"],[41,"select id as other from crate order by other"]]]
];
const catalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }], views: [{ name: 'ab_view', columns: [{ name: 'ab' }] }] };

test('the Expression field starts with what DataGrip put there for the caret or the selection', () => {
  for (const [sql, carets] of SEEN) {
    const text = sql + (sql.endsWith(';') || !sql ? '\n' : ''), objectAt = offset => catalogObjectAt(text, offset, catalog);
    for (const [caret, expression] of carets) assert.equal(evaluateExpressionAt(text, caret, caret, { dialect: 'sqlite', objectAt, current: 'main' }), expression, `${text.trim()} at ${caret}`);
  }
  assert.equal(evaluateExpressionAt('select 1 + 2;\n', 7, 12, { dialect: 'sqlite' }), 'SELECT 1 + 2', 'the selection after SELECT');
  const both = "select 1 as a, 'x' as b union all select 2, 'y'";
  assert.equal(evaluateExpressionAt(both + ';\n', 0, both.length, { dialect: 'sqlite' }), both, 'a selected query stays as it is');
});

test('my own choices for what was not seen: quoted names, another schema, MySQL quotes and no LIMIT where the dialect has none', () => {
  const at = (dialect, object, current) => evaluateExpressionAt('x', 0, 0, { dialect, objectAt: () => object, current });
  assert.equal(at('sqlite', { kind: 'column', schema: 'aux', table: 'odd name', column: 'x' }, 'main'), 'SELECT t.x FROM aux."odd name" t LIMIT 51');
  assert.equal(at('mysql', { kind: 'view', table: 'a-b' }), 'SELECT t.* FROM `a-b` t LIMIT 51');
  assert.equal(at('oracle', { kind: 'table', table: 'T' }), 'SELECT t.* FROM T t');
  assert.equal(at('postgresql', { kind: 'table', schema: 'Sales', table: 'Orders' }), 'SELECT t.* FROM "Sales"."Orders" t LIMIT 51');
});

test('the text that is evaluated is marked: what DataGrip shaded under its popup', () => {
  const marked = (sql, start, end = start) => { const found = evaluationAt(sql, start, end, { dialect: 'sqlite', objectAt: offset => catalogObjectAt(sql, offset, catalog) }); return found && sql.slice(found.start, found.end); };
  assert.deepEqual([marked('select 1 + 2;', 7), marked('select 1 + 2;', 9), marked("select upper('abc');", 10), marked('select 1 + 2;', 2)], ['1', '1 + 2', "upper('abc')", 'select 1 + 2']);
  assert.equal(marked("select 1 as a, 'x' as b union all select 2, 'y';", 2), "select 1 as a, 'x' as b");
  assert.equal(marked('\n', 0), undefined);
  // Not seen, as these read a table: the name itself.
  assert.deepEqual([marked('select label from crate;', 9), marked('select * from crate c;', 20)], ['label', 'c']);
});

test('the types of MySQL and MariaDB have names and not the numbers of a result', () => {
  const names = list => quickEvaluation({ fields: list.map(([type, characterSet = 45, flags = 0], at) => ({ name: `c${at}`, type, characterSet, flags })), rows: [] }).columns.map(column => column.type);
  assert.deepEqual(names([[3, 63], [8, 63], [246, 63], [5, 63], [253], [253, 63], [254], [254, 63], [252], [252, 63], [12, 63], [245], [254, 45, 0x100], [254, 45, 0x800], [16, 63]]),
    ['int', 'bigint', 'decimal', 'double', 'varchar', 'varbinary', 'char', 'binary', 'text', 'blob', 'datetime', 'json', 'enum', 'set', 'bit']);
});

test('the popup gets one value with its type, or the columns and rows', () => {
  assert.deepEqual(quickEvaluation({ fields: [{ name: '1', type: '', numeric: true }], rows: [['1']] }), { value: { type: 'integer', text: '1' } });
  assert.deepEqual(quickEvaluation({ fields: [{ name: 'a', type: '', numeric: true }, { name: 'b', type: '' }], rows: [['1', 'x'], ['2', null]] }),
    { columns: [{ name: 'a', type: 'integer' }, { name: 'b', type: 'text' }], rows: [['1', 'x'], ['2', 'null']] });
  assert.equal(quickEvaluation({ columns: ['n'], rows: [[1], [2]], truncated: true }).more, true);
});

test('the Result tree is one line for one value, and the rows with their columns otherwise', () => {
  assert.deepEqual(evaluationTree({ fields: [{ name: '1', type: '' }], rows: [[1]] }), [{ name: 'result', type: 'integer', value: '1' }]);
  assert.deepEqual(evaluationTree({ fields: [{ name: 'a', type: '' }, { name: 'b', type: '' }], rows: [[1, 'x'], [2, 'y']] }), [{ name: 'result', note: '(2 rows)', icon: 'table', open: true, children: [
    { name: 'columns', note: '{a, b}', children: [{ name: 'a', note: '{integer}', icon: 'column' }, { name: 'b', note: '{text}', icon: 'column' }] },
    { name: '1', note: '{1, x}', children: [{ name: 'a', type: 'integer', value: '1' }, { name: 'b', type: 'text', value: 'x' }] },
    { name: '2', note: '{2, y}', children: [{ name: 'a', type: 'integer', value: '2' }, { name: 'b', type: 'text', value: 'y' }] }] }]);
  const none = evaluationTree({ fields: [{ name: 'label', type: 'TEXT' }], rows: [] });
  assert.equal(none[0].note, '(0 rows)');
  assert.deepEqual(none[0].children, [{ name: 'columns', note: '{label}', children: [{ name: 'label', note: '{text}', icon: 'column' }] }]);
  // SELECT null, a row of three types and 120 rows, of which DataGrip read 50.
  assert.deepEqual(evaluationTree({ fields: [{ name: 'x', type: '' }], rows: [[null]] }), [{ name: 'result', type: 'numeric', value: 'null' }]);
  const mixed = { fields: [{ name: 'a', type: '', numeric: true }, { name: 'b', type: '', numeric: true }, { name: 'c', type: '', numeric: true }], rows: [['1', null, '1.5']] };
  assert.deepEqual([evaluationTree(mixed)[0].note, evaluationTree(mixed)[0].children[0].children.map(item => item.note)], ['(1 row)', ['{integer}', '{numeric}', '{float}']]);
  const many = evaluationTree({ fields: [{ name: 'column1', type: '', numeric: true }], rows: Array.from({ length: 50 }, (_, at) => [String(at + 1)]), truncated: true });
  assert.deepEqual([many[0].note, many[0].more, many[0].children.length], ['(50+ rows)', true, 51]);
});

test('Evaluate Expression… opens the window with the expression at the caret and answers it in the session of the console', async () => {
  const { registerSqlEvaluate } = require('../src/db/sql-evaluate-vscode');
  const text = 'select id, label from crate;\n', uri = { toString: () => 'file:///c/console_7.sql' };
  const document = { uri, languageId: 'sql', isClosed: false, getText: () => text, offsetAt: position => position.offset };
  const handlers = new Map(), calls = [], asked = [];
  const vscode = {
    window: { activeTextEditor: { document, selection: { start: { offset: 13 }, end: { offset: 13 } } }, showErrorMessage: async message => calls.push(['error', message]) },
    workspace: { textDocuments: [document] },
    commands: { registerCommand: (id, run) => { handlers.set(id, run); return { dispose() { handlers.delete(id); } }; }, executeCommand: async (id, request) => { calls.push([id, request]); } }
  };
  const database = { evaluateInConsole: async (doc, sql) => { asked.push([doc === document, sql]); if (/broken/u.test(sql)) throw Error('no such column: broken');
    return { columns: ['a', 'b'], fields: [{ name: 'a', type: '' }, { name: 'b', type: '' }], rows: [[1, 'x'], [2, 'y']] }; } };
  const sqlAnalysis = { consoleCatalog: () => ({ tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }] }) };
  const registered = registerSqlEvaluate(vscode, { database, sqlAnalysis, dialectOf: () => 'sqlite' });
  await handlers.get('rocketbrain.sql.evaluateExpression')();
  assert.deepEqual(calls, [['rocketbrain.desktop.sqlEvaluate', { expression: 'SELECT t.label FROM crate t LIMIT 51', evaluate: 'rocketbrain.sql.evaluateRun', count: 'rocketbrain.sql.evaluateCount', uri: 'file:///c/console_7.sql' }]]);
  const answer = await handlers.get('rocketbrain.sql.evaluateRun')('file:///c/console_7.sql', "select 1 as a, 'x' as b union all select 2, 'y';");
  assert.deepEqual(asked, [[true, "select 1 as a, 'x' as b union all select 2, 'y'"]], 'the semicolon at the end is left out');
  const [root] = answer.items;
  assert.deepEqual([root.name, root.icon, root.note, root.open], ['result', 'table', '(2 rows)', true]);
  assert.deepEqual(root.children.map(item => [item.name, item.note]), [['columns', '{a, b}'], ['1', '{1, x}'], ['2', '{2, y}']]);
  assert.deepEqual(root.children[1].children.map(item => [item.name, item.icon, item.valueType, item.value]), [['a', 'none', 'integer', '1'], ['b', 'none', 'text', 'x']]);
  assert.equal(new Set([root, ...root.children, ...root.children.flatMap(item => item.children)].map(item => item.key)).size, 10, 'every row has a key of its own');
  assert.deepEqual(await handlers.get('rocketbrain.sql.evaluateRun')('file:///c/console_7.sql', 'select broken'), { error: 'no such column: broken' });
  assert.deepEqual(await handlers.get('rocketbrain.sql.evaluateRun')('file:///c/other.sql', 'select 1'), { error: 'The console of this window was closed.' });
  // Quick Evaluate Expression runs at once, marks what it runs while the popup is open, and says nothing where there is nothing to run.
  const editor = vscode.window.activeTextEditor, marks = [], place = offset => ({ start: { offset }, end: { offset } });
  Object.assign(vscode, { ThemeColor: class {}, Range: class { constructor(start, end) { this.at = [start, end]; } } });
  vscode.window.createTextEditorDecorationType = () => ({ dispose() { marks.push('gone'); } });
  Object.assign(editor, { setDecorations: (_, ranges) => marks.push(ranges.map(range => range.at)) }); document.positionAt = offset => offset; document.version = 1;
  calls.length = 0; asked.length = 0; editor.selection = place(2);
  await handlers.get('rocketbrain.sql.quickEvaluateExpression')();
  assert.deepEqual(asked, [[true, 'select id, label from crate']]);
  assert.deepEqual(calls, [['rocketbrain.desktop.sqlQuickEvaluate', { uri: 'file:///c/console_7.sql', expression: 'select id, label from crate', count: 'rocketbrain.sql.evaluateCount',
    answer: { columns: [{ name: 'a', type: 'integer' }, { name: 'b', type: 'text' }], rows: [['1', 'x'], ['2', 'y']] } }]]);
  assert.deepEqual(marks, [[[0, 27]], []]);
  editor.selection = place(text.length);
  await handlers.get('rocketbrain.sql.quickEvaluateExpression')();
  assert.deepEqual([calls.length, asked.length], [1, 1]);
  database.countInConsole = async (doc, sql) => { asked.push(['count', sql]); return 120; };
  assert.deepEqual(await handlers.get('rocketbrain.sql.evaluateCount')('file:///c/console_7.sql', 'values (1), (2);'), { count: 120 });
  assert.deepEqual(asked.at(-1), ['count', 'values (1), (2)']);
  registered.dispose();
  assert.equal(marks.at(-1), 'gone');
  assert.equal(handlers.size, 0);
});

test('a query is evaluated in the session of its SQLite console and written to Output; anything else is refused', async t => {
  const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
  const { registerDatabaseWorkbench } = require('../src/database-workbench');
  const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
  const { LiveConsoleService } = require('../src/db/live/console-service');
  const { createSqliteSource } = require('../src/db/live/sqlite-source');
  const { ResultsView } = require('../src/results');
  const { workstation } = require('./sql-file-profiles-host');
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-evaluate-'));
  const shell = workstation(folder, new Map());
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  const logged = [], log = ResultsView.prototype.logClient;
  ResultsView.prototype.logClient = function (client, sql) {
    const finish = log.call(this, client, sql), entry = this.databaseOutput.snapshot().at(-1), id = entry.id;
    assert.equal(this.activeClientId, entry.clientId, 'Output shows the console');
    return (...outcome) => { finish(...outcome); logged.push(this.databaseOutput.snapshot().find(entry => entry.id === id)); };
  };
  t.after(() => { ResultsView.prototype.logClient = log; });
  class Tree { refresh() {} dispose() {} }
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree, undefined, undefined, { sampleData: false });
  t.after(async () => { await api.dispose(); await fs.rm(folder, { recursive: true, force: true }); });
  const id = require('node:crypto').randomUUID();
  const file = await createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') }).createConsole(id);
  await fs.writeFile(file, 'select 1 + 2;\n');
  const uri = shell.vscode.Uri.file(file);
  await api.openLiveConsole({ profile: { id, name: 'second.sqlite' }, label: 'second.sqlite', endpoint: 'second.sqlite', routeKey: `sqlite:${id}:1`, dialect: 'sqlite',
    createService: reporters => new LiveConsoleService(createSqliteSource({ file: path.join(folder, 'second.sqlite') }), reporters) }, { fileUri: uri.toString() });
  const document = await shell.vscode.workspace.openTextDocument(uri);
  const answer = await api.evaluateInConsole(document, "select 1 as a, 'x' as b union all select 2, 'y'");
  assert.deepEqual(answer.rows, [['1', 'x'], ['2', 'y']]);
  assert.deepEqual(evaluationTree(answer)[0].children[0].children.map(item => item.note), ['{integer}', '{text}']);
  assert.deepEqual(evaluationTree(await api.evaluateInConsole(document, 'SELECT 1')), [{ name: 'result', type: 'integer', value: '1' }]);
  assert.deepEqual(evaluationTree(await api.evaluateInConsole(document, "SELECT '12'")), [{ name: 'result', type: 'text', value: '12' }]);
  assert.equal(evaluationTree(await api.evaluateInConsole(document, 'SELECT 1.5'))[0].type, 'float');
  logged.splice(1);
  assert.deepEqual([logged[0].sql, logged[0].schema, logged[0].status, logged[0].clientUri], ["select 1 as a, 'x' as b union all select 2, 'y'", 'main', 'done', uri.toString()]);
  assert.match(logged[0].message, /^2 rows retrieved starting from 1 in /u);
  const rows = await api.evaluateInConsole(document, `values ${Array.from({ length: 120 }, (_, at) => `(${at + 1})`).join(', ')}`);
  assert.deepEqual([rows.rows.length, rows.truncated, evaluationTree(rows)[0].note], [50, true, '(50+ rows)']);
  logged.length = 0;
  assert.equal(await api.countInConsole(document, 'values (1), (2), (3)'), 3);
  assert.equal(logged[0].sql, 'SELECT COUNT(*) FROM (values (1), (2), (3)) t');
  assert.match(logged[0].message, /^completed in /u);
  assert.equal(await api.countInConsole(document, "select 1 as a union all select 2 order by 1"), 2);
  logged.splice(1);
  assert.deepEqual(api.editorSource(uri), { profileId: id, database: 'main' });
  assert.equal(api.editorSource(shell.vscode.Uri.file(path.join(folder, 'plain.sql'))), undefined);
  // A change of the objects made elsewhere makes the console read its catalog again.
  const key = api.profileCatalog.key(document);
  assert.equal(api.profileCatalog.key(document), key);
  api.consoleObjectsChanged('another-source');
  assert.equal(api.profileCatalog.key(document), key);
  api.consoleObjectsChanged(id.toUpperCase());
  const changed = api.profileCatalog.key(document);
  assert.notEqual(changed, key);
  api.consoleObjectsChanged();
  assert.notEqual(api.profileCatalog.key(document), changed);
  await assert.rejects(api.evaluateInConsole(document, 'select absent'), /no such column: absent/u);
  assert.deepEqual([logged[1].status, /no such column: absent/u.test(logged[1].message)], ['error', true]);
  await assert.rejects(api.evaluateInConsole(document, 'create table made (id integer)'), /Only a query can be evaluated/u);
  await assert.rejects(api.countInConsole(document, 'delete from sqlite_master'), /Only a query can be evaluated/u);
  assert.equal(logged.length, 2, 'a refused statement never reaches the console');
  assert.deepEqual((await api.evaluateInConsole(document, "select count(*) from sqlite_master where name = 'made'")).rows, [['0']]);
});

test('the Evaluate window shows the answer as DataGrip did: 500 by 350, the tree with its types, and an error in the same place', async t => {
  const fs = require('node:fs'), path = require('node:path'), { buildSync } = require('esbuild'), { browserRuntime } = require('./helpers/browser-runtime');
  const folder = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();
  if (runtime.skip) return t.skip(runtime.skip);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export { connectDatabaseDialogs } from './rocketbrainDatabaseDialogs';`, resolveDir: folder, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  await tab.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(folder, 'rocketbrainWorkbench.css'), 'utf8')}</style><div class="monaco-workbench rb-workbench" style="position:relative;height:700px"><textarea id="editor"></textarea></div>`);
  await tab.addScriptTag({ content: script });
  const many = [{ key: 'r', icon: 'table', name: 'result', note: '(50+ rows)', more: true, open: true, children: [
    { key: 'c', icon: 'none', name: 'columns', note: '{a, b}', children: [{ key: 'ca', icon: 'column', name: 'a', note: '{integer}' }] },
    { key: '1', icon: 'none', name: '1', note: '{1, x}', children: [{ key: '1a', icon: 'none', name: 'a', value: '1', valueType: 'integer' }, { key: '1b', icon: 'none', name: 'b', value: 'user@12 x', valueType: 'text' }] }] }];
  await tab.evaluate(many => {
    const root = document.querySelector('.monaco-workbench'), commands = new Map();
    window.state = { asked: [], menus: [], field: undefined, answer: { items: [{ key: 'v', icon: 'none', name: 'result', value: '1', valueType: 'integer' }] }, many };
    made.connectDatabaseDialogs({ dialogs: { root, closeDialog: undefined, focusBack: () => {} }, run: async (...call) => { if (call[0] === 'rocketbrain.desktop.sqlField') return state.field; state.asked.push(call); return call[0] === 'count' ? { count: 120 } : state.answer; }, command: (id, run) => commands.set(id, run),
      fail: error => { throw error; }, menu: (point, label, entries) => state.menus.push([label, entries.map(entry => entry.title)]) });
    window.open = () => commands.get('rocketbrain.desktop.sqlEvaluate')({ expression: 'SELECT 1', evaluate: 'answer', count: 'count', uri: 'file:///console.sql' });
    return open();
  }, many);
  const read = () => tab.evaluate(() => { const dialog = document.querySelector('.rb-dialog'), box = dialog.getBoundingClientRect();
    return { title: dialog.querySelector('h2').textContent, size: [Math.round(box.width), Math.round(box.height)], text: dialog.querySelector('textarea').value, chosen: document.activeElement.selectionEnd - document.activeElement.selectionStart,
      empty: dialog.querySelector('.rb-dbgd-empty')?.textContent, buttons: [...dialog.querySelectorAll('.rb-dialog-actions button')].map(item => item.textContent), rows: [...dialog.querySelectorAll('.rb-dbg-row')].map(item => item.textContent), wrong: !!dialog.querySelector('.rb-dbgd-wrong') }; });
  assert.deepEqual(await read(), { title: 'Evaluate', size: [500, 350], text: 'SELECT 1', chosen: 8, empty: 'Nothing to show', buttons: ['?', 'Evaluate', 'Close'], rows: [], wrong: false });
  await tab.keyboard.press('Enter');
  await tab.waitForSelector('.rb-dbg-row');
  assert.deepEqual((await read()).rows, ['result = {integer} 1']);
  assert.equal(await tab.evaluate(() => document.querySelector('.rb-dbg-row').getAttribute('aria-selected')), 'true', 'the first row is chosen');
  assert.deepEqual(await tab.evaluate(() => state.asked), [['answer', 'file:///console.sql', 'SELECT 1']]);
  await tab.evaluate(() => { state.answer = { items: state.many }; });
  await tab.fill('.rb-dialog textarea', 'select two rows'); await tab.click('.rb-dialog-primary');
  await tab.waitForFunction(() => document.querySelectorAll('.rb-dbg-row').length === 3);
  assert.deepEqual((await read()).rows, ['result(50+ rows)', 'columns{a, b}', '1{1, x}'], 'the result is open and what is in it closed');
  await tab.click('.rb-dbg-link');
  await tab.waitForFunction(() => /120/u.test(document.querySelector('.rb-dbg-row').textContent));
  assert.deepEqual((await read()).rows, ['result(120 rows)', 'columns{a, b}', '1{1, x}'], 'the link had the rows counted');
  assert.deepEqual([await tab.evaluate(() => state.asked.at(-1)), await tab.evaluate(() => document.querySelectorAll('.rb-dbg-link').length)], [['count', 'file:///console.sql', 'select two rows'], 0]);
  // The page has no icon font, so the arrow has no size to click on.
  await tab.evaluate(() => document.querySelector('.rb-dbg-row:nth-child(3) .rb-dbg-twist').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
  await tab.waitForFunction(() => document.querySelectorAll('.rb-dbg-row').length === 5);
  assert.deepEqual((await read()).rows.slice(3), ['a = {integer} 1', 'b = {text} user@12 x'], 'a text that looks like an object of Java stays text');
  await tab.evaluate(() => { state.answer = { error: 'no such column: absent' }; });
  await tab.click('.rb-dialog-primary');
  await tab.waitForSelector('.rb-dbgd-wrong');
  assert.deepEqual((await read()).rows, ['no such column: absent']);
  assert.equal(await tab.evaluate(() => document.querySelector('.rb-dbg-row').getAttribute('aria-selected')), 'false', 'an error is not chosen');
  await tab.click('[aria-label="Recent Expressions"]');
  assert.deepEqual(await tab.evaluate(() => state.menus), [['Recent Expressions', ['select two rows', 'SELECT 1']]]);
  await tab.keyboard.press('Escape');
  assert.equal(await tab.evaluate(() => document.querySelectorAll('.rb-dialog').length), 0);
  // With the editor of SQL in the place of the text field: what it holds is asked, Recent Expressions writes into it, and it goes with the window.
  await tab.evaluate(() => { state.answer = { error: 'no' }; state.told = [];
    state.field = options => { const box = document.createElement('div'), input = document.createElement('textarea'); input.value = options.value; box.append(input); box.focus = () => input.focus(); state.given = { value: options.value, label: options.label, console: options.console, over: options.over.className }; state.enter = options.enter;
      return { box, text: () => input.value, show: text => { input.value = text; state.told.push(['show', text]); }, grow: on => state.told.push(['grow', on]), focus: () => input.focus(), dispose: () => state.told.push(['gone']) }; };
    return open(); });
  assert.deepEqual(await tab.evaluate(() => [state.given, document.activeElement.value]), [{ value: 'SELECT 1', label: 'Expression', console: 'file:///console.sql', over: 'rb-dialog-backdrop rb-gitd-backdrop' }, 'SELECT 1']);
  await tab.fill('.rb-dialog textarea', 'select 3'); await tab.evaluate(() => state.enter()); await tab.waitForSelector('.rb-dbgd-wrong'); assert.deepEqual(await tab.evaluate(() => state.asked.at(-1)), ['answer', 'file:///console.sql', 'select 3']);
  await tab.click('[aria-label="Expand"]'); await tab.keyboard.press('Escape'); assert.deepEqual(await tab.evaluate(() => [state.told, document.querySelectorAll('.rb-dialog').length]), [[['grow', true], ['gone']], 0]);
  // An editor that cannot be made leaves the text field.
  await tab.evaluate(() => { state.field = () => { throw Error('no editor'); }; return open(); }); assert.equal((await read()).text, 'SELECT 1'); await tab.keyboard.press('Escape');
});

test('the popup of Quick Evaluate Expression shows what DataGrip did for each answer, and closes as it did', async t => {
  const fs = require('node:fs'), path = require('node:path'), { buildSync } = require('esbuild'), { browserRuntime } = require('./helpers/browser-runtime');
  const folder = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();
  if (runtime.skip) return t.skip(runtime.skip);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const script = buildSync({ stdin: { contents: `export { showSqlQuickEvaluate } from './rocketbrainDebugDialogs';`, resolveDir: folder, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  await tab.setContent(`<style>body{margin:0;font:13px "Segoe UI"}${fs.readFileSync(path.join(folder, 'rocketbrainWorkbench.css'), 'utf8')}</style><div class="monaco-workbench rb-workbench" style="position:relative;height:700px"><textarea id="editor"></textarea></div>`);
  await tab.addScriptTag({ content: script });
  const show = (answer, anchor = { x: 100, top: 100, y: 120 }) => tab.evaluate(([answer, anchor]) => { window.shut = 0; document.getElementById('editor').focus();
    window.popup = made.showSqlQuickEvaluate(document.querySelector('.monaco-workbench'), anchor, answer, { count: async () => 120, closed: () => { window.shut++; } });
    const box = document.querySelector('.rb-qe'), at = box.getBoundingClientRect(); return { text: box.querySelector('table') ? box.innerText : box.textContent, at: [Math.round(at.left), Math.round(at.top)], rows: box.querySelectorAll('td').length, focus: document.activeElement.id }; }, [answer, anchor]);
  const open = () => tab.evaluate(() => [document.querySelectorAll('.rb-qe').length, window.shut]);
  const list = count => ({ columns: [{ name: 'column1', type: 'integer' }], rows: Array.from({ length: count }, (_, at) => [String(at + 1)]) });
  assert.deepEqual(await show({ value: { type: 'integer', text: '1' } }), { text: '{integer}1', at: [100, 120], rows: 0, focus: 'editor' }, 'under the caret, which stays in the editor');
  await tab.keyboard.press('ArrowRight');
  assert.deepEqual(await open(), [0, 1], 'a key of the editor closes it');
  assert.equal((await show({ value: { type: 'numeric', text: 'null' } })).text, '{numeric}null');
  await tab.keyboard.press('Shift');
  assert.deepEqual(await open(), [1, 0]);
  await tab.keyboard.press('Escape');
  assert.deepEqual(await open(), [0, 1]);
  assert.equal((await show({ value: { type: 'text', text: 'l1\nl2' } })).text, '{text}l1\\nl2');
  await tab.mouse.click(800, 600);
  assert.deepEqual(await open(), [0, 1], 'a click elsewhere closes it');
  const two = await show({ columns: [{ name: 'a', type: 'integer' }, { name: 'b', type: 'text' }], rows: [['1', 'x'], ['2', 'y']] });
  assert.deepEqual([two.text.replace(/\s+/gu, ' '), two.rows], ['a: integer b: text 1 x 2 y', 4]);
  await tab.evaluate(() => popup.close());
  assert.deepEqual([(await show(list(10))).rows, await tab.evaluate(() => document.querySelectorAll('.rb-qe-total, .rb-qe-link').length)], [10, 0], 'ten rows need no more');
  await tab.evaluate(() => popup.close());
  const eleven = await show(list(11));
  assert.deepEqual([eleven.rows, /^Rows: 11\s/u.test(eleven.text), /More…$/u.test(eleven.text)], [10, true, true]);
  await tab.click('text=More…');
  assert.deepEqual(await tab.evaluate(() => [document.querySelectorAll('.rb-qe td').length, document.querySelectorAll('.rb-qe-link').length]), [11, 0]);
  await tab.evaluate(() => popup.close());
  const height = await show(list(50)).then(() => tab.evaluate(() => document.querySelector('.rb-qe').offsetHeight));
  await tab.click('text=More…');
  assert.deepEqual(await tab.evaluate(() => { const rows = document.querySelector('.rb-qe-rows'); return [document.querySelector('.rb-qe').offsetHeight, rows.scrollHeight > rows.clientHeight, rows.scrollWidth <= rows.clientWidth]; }), [height, true, true], 'as tall as before, scrolled down only');
  await tab.evaluate(() => popup.close());
  assert.match((await show({ ...list(50), more: true })).text, /^Rows: 50\+\s/u);
  await tab.click('text=50+');
  await tab.waitForFunction(() => /^Rows: 120\s/u.test(document.querySelector('.rb-qe').innerText));
  assert.deepEqual(await open(), [1, 0], 'its links leave it open');
  await tab.evaluate(() => popup.close());
  const long = 'a rather long text that goes on and on and on so that the popup has to do something about its width, or not, who knows, it may cut it somewhere here';
  assert.equal((await show({ value: { type: 'text', text: long } })).text, `{text}${long.slice(0, 117)}...… View`);
  await tab.click('text=… View');
  assert.deepEqual(await tab.evaluate(() => { const area = document.querySelector('.rb-qe-text'), box = area.getBoundingClientRect(); return [area.value, area.readOnly, box.width, box.height]; }), [long, true, 700, 496]);
  await tab.keyboard.press('Escape');
  assert.deepEqual(await open(), [1, 0], 'Escape closes the text first');
  await tab.keyboard.press('Escape');
  assert.deepEqual(await open(), [0, 1]);
  const wrong = await show({ error: '[SQLITE_ERROR] SQL error or missing database (no such function: absent_fn)' }, { x: 950, top: 660, y: 680 });
  assert.match(wrong.text, /no such function: absent_fn/u);
  assert.ok(wrong.at[0] < 950 && wrong.at[1] < 660, 'above the line and inside the window where there is no room below');
});
