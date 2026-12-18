'use strict';

// Explain Plan for SQLite against what DataGrip 2026.3 showed for the same statements (_local/qa-0339/observed.md). The plans come from
// a SQLite database in memory with tables shaped like the ones the original was tried with.

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { sqlitePlanStatement, sqlitePlanReport, sqliteOperation } = require('../src/db/sqlite-plan');

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE big (n INTEGER PRIMARY KEY, label TEXT);
  CREATE TABLE rel_box (id INTEGER PRIMARY KEY, label TEXT);
  CREATE TABLE rel_item (id INTEGER PRIMARY KEY, box_id INTEGER REFERENCES rel_box, other_id INTEGER, note TEXT);
  CREATE TABLE crate (id INTEGER PRIMARY KEY, label TEXT);`);
const plan = sql => {
  const { text, word } = sqlitePlanStatement(sql);
  const steps = db.prepare(`EXPLAIN QUERY PLAN ${text}`); steps.setReturnArrays(true);
  const program = db.prepare(`EXPLAIN ${text}`); program.setReturnArrays(true);
  return sqlitePlanReport({ word, steps: steps.all(), program: { columns: program.columns().map(column => column.name), rows: program.all() } });
};
const lines = report => report.nodes.map(node => `${'  '.repeat(node.depth)}${node.name} | ${node.params} | ${node.desc}`);

test('a scan by the primary key is an Index Scan below Select', () => {
  const report = plan('SELECT * FROM big WHERE n > 5;');
  assert.deepEqual(lines(report), ['Select |  | ', '  Index Scan | table: big; | SEARCH big USING INTEGER PRIMARY KEY (rowid>?)']);
  assert.deepEqual(report.nodes[0].properties, [{ label: 'Operation', value: 'select' }]);
  assert.equal(report.engine, 'sqlite');
  assert.deepEqual(report.rawTable.columns, ['addr', 'opcode', 'p1', 'p2', 'p3', 'p4', 'p5', 'comment']);
  assert.ok(report.rawTable.rows.some(row => row[1] === 'SeekGT'));
});

test('a join with ORDER BY names its tables by their aliases', () => {
  const report = plan("SELECT b.label, r.note FROM rel_item r JOIN rel_box b ON b.id = r.box_id WHERE r.note = 'z' ORDER BY b.label");
  assert.deepEqual(lines(report), ['Select |  | ', '  Full Scan | table: r; | SCAN r', '  Index Scan | table: b; | SEARCH b USING INTEGER PRIMARY KEY (rowid=?)', '  Order By |  | USE TEMP B-TREE FOR ORDER BY']);
  assert.deepEqual(report.nodes[1].properties, [{ label: 'Operation', value: 'full scan' }, { label: 'Table', value: 'r' }, { label: 'SCAN r', value: '' }]);
});

test('grouping, subqueries, materialized tables and unions', () => {
  assert.deepEqual(lines(plan('SELECT label, count(*) FROM big GROUP BY label ORDER BY 2')), ['Select |  | ', '  Full Scan | table: big; | SCAN big', '  Group By |  | USE TEMP B-TREE FOR GROUP BY', '  Order By |  | USE TEMP B-TREE FOR ORDER BY']);
  const sub = lines(plan('SELECT * FROM big WHERE n IN (SELECT box_id FROM rel_item) AND label = (SELECT max(label) FROM rel_box)'));
  assert.ok(sub.includes('  Subquery |  | LIST SUBQUERY 1'), sub.join('\n'));
  assert.ok(sub.includes('    Full Scan | table: rel_item; | SCAN rel_item'), sub.join('\n'));
  assert.ok(sub.includes('  Subquery | Scalar; | SCALAR SUBQUERY 2'), sub.join('\n'));
  assert.ok(sub.includes('    Full Scan | table: rel_box; | SEARCH rel_box') || sub.includes('    Full Scan | table: rel_box; | SCAN rel_box'), sub.join('\n'));
  const made = lines(plan('WITH c AS MATERIALIZED (SELECT n FROM big WHERE n < 9) SELECT DISTINCT c.n FROM c, crate'));
  assert.ok(made.includes('  Operation (MATERIALIZE) |  | MATERIALIZE c'), made.join('\n'));
  assert.ok(made.includes('    Index Scan | table: big; | SEARCH big USING INTEGER PRIMARY KEY (rowid<?)'), made.join('\n'));
  assert.ok(made.includes('  Unique |  | USE TEMP B-TREE FOR DISTINCT'), made.join('\n'));
  // The SQLite of DataGrip's driver joined the two sides with a temporary b-tree, the one of Node with a merge: both are one Union.
  const union = lines(plan('SELECT n FROM big UNION SELECT id FROM rel_item'));
  assert.deepEqual([union[0], union[1].replace(/ \| [^|]*$/u, ''), ...union.slice(2)], ['Select |  | ', '  Union | ', '    Full Scan | table: big; | SCAN big', '    Full Scan | table: rel_item; | SCAN rel_item']);
  assert.deepEqual(sqlitePlanReport({ word: 'SELECT', steps: [[1, 0, 0, 'COMPOUND QUERY'], [2, 1, 0, 'LEFT-MOST SUBQUERY'], [5, 2, 0, 'SCAN big'], [10, 1, 0, 'UNION USING TEMP B-TREE'], [13, 10, 0, 'SCAN rel_item']] }).nodes.map(node => `${node.depth} ${node.name} ${node.desc}`),
    ['0 Select ', '1 Union UNION USING TEMP B-TREE', '2 Full Scan SCAN big', '2 Full Scan SCAN rel_item']);
});

test('the words of SQLite that have no name of their own stand in brackets', () => {
  assert.deepEqual(sqliteOperation('CREATE BLOOM FILTER'), { name: 'Operation (CREATE BLOOM FILTER)', params: [] });
  assert.deepEqual(sqliteOperation('CO-ROUTINE sub'), { name: 'Operation (CO-ROUTINE)', params: [] });
  assert.equal(sqliteOperation('SCAN t USING COVERING INDEX t_a').name, 'Index Scan');
  assert.equal(sqliteOperation('SEARCH t USING INDEX t_a (a=?)').name, 'Index Scan');
  assert.deepEqual(sqliteOperation('CORRELATED SCALAR SUBQUERY 3').params, [['', 'Correlated'], ['', 'Scalar']]);
});

test('changes are explained without running them, and only one statement of a known kind is taken', () => {
  db.exec("INSERT INTO big VALUES (1, 'one')");
  const report = plan("DELETE FROM big WHERE label = 'one'");
  assert.equal(report.nodes[0].name, 'Delete');
  assert.equal(db.prepare('SELECT count(*) AS n FROM big').get().n, 1);
  assert.throws(() => sqlitePlanStatement('SELECT 1; DROP TABLE big'), /one statement/u);
  assert.throws(() => sqlitePlanStatement('PRAGMA writable_schema = 1'), /reads SELECT/u);
  assert.throws(() => sqlitePlanStatement('  '), /Place the cursor/u);
  assert.deepEqual(sqlitePlanStatement("SELECT ';' AS semi; "), { text: "SELECT ';' AS semi", word: 'SELECT' });
});

test('a SQLite console explains a statement through its data source and leaves the rows as they were', async t => {
  const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
  const { LiveConsoleService } = require('../src/db/live/console-service');
  const { createSqliteSource } = require('../src/db/live/sqlite-source');
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-plan-')), file = path.join(folder, 'plan.sqlite'), made = new DatabaseSync(file);
  made.exec("CREATE TABLE big (n INTEGER PRIMARY KEY, label TEXT); INSERT INTO big VALUES (1, 'one'), (7, 'seven');");
  made.close();
  const service = new LiveConsoleService(createSqliteSource({ file }));
  t.after(async () => { await service.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  let checked = 0;
  const report = await service.explainQueryPlan('SELECT * FROM big WHERE n > 5;', { assertCurrent: () => { checked++; } });
  assert.deepEqual(lines(report), ['Select |  | ', '  Index Scan | table: big; | SEARCH big USING INTEGER PRIMARY KEY (rowid>?)']);
  assert.equal(checked, 2);
  assert.ok(report.rawTable.rows.length > 3);
  assert.equal((await service.explainQueryPlan('DELETE FROM big')).nodes[0].name, 'Delete');
  await service.openSession('a', { readOnly: true });
  assert.equal(String((await service.query('SELECT count(*) FROM big', { sessionId: 'a' })).rows[0][0]), '2');
  await assert.rejects(service.explainQueryPlan('SELECT 1', { format: 'tree' }), /MySQL, MariaDB and SQLite/u);
});

test('Explain Plan explains the query chosen in the Statements popup, and nothing when the popup is cancelled', async () => {
  const { registerExplainPlans } = require('../src/db/explain-plan-vscode');
  const text = 'SELECT n FROM big UNION SELECT id FROM rel_item;', commands = new Map(), explained = [], published = [];
  const document = { uri: { toString: () => 'file:///console.sql', scheme: 'file', path: '/console.sql' }, languageId: 'sql', isClosed: false, version: 1,
    getText: () => text, offsetAt: position => position, positionAt: offset => offset };
  const editor = { document, selection: { isEmpty: true, active: text.length, start: text.length, end: text.length } };
  const target = { kind: 'profile', sourceUri: 'file:///console.sql', sourceVersion: 1, sessionId: 's', connectionEpoch: 1, connectionId: 1, profileId: 'p', key: 'k', label: 'console_1 [second.sqlite]', database: 'main' };
  let answer;
  const database = { isProfileSql: () => true, captureExplainTarget: () => target, connectConsole: async () => true,
    chooseStatementToExplain: async () => answer,
    explainQueryPlan: async sql => { explained.push(sql); return plan(sql); }, publishQueryPlan: async report => { published.push(report); } };
  const vscode = { commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; } },
    window: { activeTextEditor: editor, withProgress: (_, work) => work({}, { isCancellationRequested: false }), showErrorMessage: async message => { throw Error(message); } },
    workspace: { isTrusted: true }, ProgressLocation: { Notification: 15 }, ViewColumn: { Beside: -2 } };
  registerExplainPlans({ subscriptions: [], secrets: { get: async () => undefined, store: async () => {} } }, vscode, { database, outputOnly: true });
  answer = null;
  assert.equal(await commands.get('rocketbrain.sql.explainVisual')(), undefined);
  assert.deepEqual(explained, []);
  answer = { start: 0, end: text.length - 1, active: text.length - 1, anchor: 0, isEmpty: false };
  const report = await commands.get('rocketbrain.sql.explainVisual')();
  assert.deepEqual(explained, ['SELECT n FROM big UNION SELECT id FROM rel_item']);
  assert.equal(report.nodes[1].name, 'Union');
  assert.equal(published.length, 1);
});
