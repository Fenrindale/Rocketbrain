'use strict';

// Scripts on a real SQLite file: every statement, the first one that fails, a stop, and where the data sources and files come from.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const test = require('node:test');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { createScriptRuns } = require('../src/db/script-runs-vscode');
const { eachStatement, splitVisibleStatements } = require('../src/db/query-execution-settings');
const { textOf } = require('../src/db/script-run');

async function setting(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-script-')), database = path.join(folder, 'shop.sqlite'), lines = [], lent = [], connected = [];
  t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  new DatabaseSync(database).close();
  const rows = sql => { const db = new DatabaseSync(database); try { return db.prepare(sql).all().map(row => Object.values(row)); } finally { db.close(); } };
  const put = (name, text) => { const file = path.join(folder, name); fs.writeFileSync(file, text); return file; };
  const known = [{ id: 'shop', name: 'shop.sqlite', schema: 'main' }], picks = { files: [], source: 0 }, told = [];
  const vscode = { Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, workspace: { isTrusted: true, workspaceFolders: [{ uri: 'folder' }], async saveAll() { told.push('saved'); } },
    window: { showOpenDialog: async options => { told.push(options.title); picks.filters = options.filters; return picks.files?.map(fsPath => ({ scheme: 'file', fsPath })); }, showQuickPick: async (items, { title }) => { told.push(title); return items[picks.source]; } } };
  const write = (text, category = 'stdout') => {
    // The time of each line goes to the millisecond, as in DataGrip.
    assert.match(text, /^\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\d:\d{3}\] /u); lines.push((category === 'stdout' ? '' : 'error: ') + text.slice(26).trimEnd().replace(/\d+ ms/u, 'N ms'));
  };
  const scripts = createScriptRuns(vscode, { connect: async id => { connected.push(id); },
    places: { runnable: () => known, ofId: id => ({ name: id, names: { dialect: 'sqlite' }, async lend(work, options) { lent.push(options); const service = new LiveConsoleService(createSqliteSource({ file: database })); try { return await work(service); } finally { await service.dispose(); } } }) },
    runTask: async ({ name, window, task }) => { const stop = new AbortController(); told.push([name, window.icon]); return { finished: task({ write, signal: stop.signal }) }; } });
  return { folder, rows, put, lines, lent, connected, known, picks, told, write, scripts, vscode };
}

test('a script changes data without a question and tells each statement', async t => {
  const { scripts, rows, lines, lent, connected, write } = await setting(t);
  assert.deepEqual(scripts.dataSources(), [{ id: 'shop', name: 'shop.sqlite', namespace: 'main' }]);
  const scriptText = `create table box (id integer primary key, label text);
insert into box values (1, 'semi;colon'), (2, 'two');
-- a comment
update box set label = 'three' where id = 2;
create trigger seen after insert on box begin update box set label = new.label || '!' where id = new.id; end;
insert into box values (3, 'four');;
/* nothing */;
select * from box`;
  assert.equal(await scripts.run({ targets: [{ id: 'shop' }], scriptText, write }), 0);
  assert.deepEqual(rows('select * from box'), [[1, 'semi;colon'], [2, 'three'], [3, 'four!']]); assert.deepEqual(lent, [{ writes: true }]); assert.deepEqual(connected, ['shop']);
  assert.deepEqual(lines, ['Connecting to shop.sqlite (main)', 'Running the SQL of this configuration', 'create table box (id integer primary key, label text);', '  done in N ms',
    "insert into box values (1, 'semi;colon'), (2, 'two');", '  done in N ms, 2 rows changed', "update box set label = 'three' where id = 2;", '  done in N ms, 1 row changed',
    "create trigger seen after insert on box begin update box set label = new.label || '!' where id = new.id; end;", '  done in N ms', "insert into box values (3, 'four');", '  done in N ms, 1 row changed', 'select * from box', '  done in N ms, 3 rows', '6 statements ran in N ms']);
});

test('the first failure ends the run, what ran before it stays', async t => {
  const { scripts, rows, lines, put, write } = await setting(t), one = put('one.sql', 'create table box (id int);\ninsert into gone values (1);\ninsert into box values (1);'), two = put('two.sql', 'create table later (id int);');
  assert.equal(await scripts.run({ targets: [{ id: 'shop' }], scriptMode: 'files', files: [one, two], write }), 1);
  assert.deepEqual(rows("select name from sqlite_master"), [['box']]); assert.deepEqual(rows('select count(*) from box'), [[0]]);
  assert.match(lines.at(-2), /^error: .*no such table: gone/u); assert.equal(lines.at(-1), '1 statement ran in N ms, 1 failed. The rest of the script did not run.');
  lines.length = 0; assert.equal(await scripts.run({ targets: [{ id: 'shop' }], scriptMode: 'files', files: [path.join(path.dirname(one), 'none.sql')], write }), 1); assert.equal(lines.at(-2), 'error: There is no such file.');
  lines.length = 0; assert.equal(await scripts.run({ targets: [{ id: 'shop' }], scriptText: '-- nothing', write }), 0); assert.equal(lines.at(-1), 'There is no statement in this script.');
  await assert.rejects(scripts.run({ targets: [{ id: 'gone' }], scriptText: 'select 1', write }), /no longer exists/u); await assert.rejects(scripts.run({ targets: [], scriptText: 'select 1', write }), /Choose a data source/u);
});

test('a long script runs whole, with a line for every thousandth statement after the first thousand', async t => {
  const { scripts, rows, lines, put, write } = await setting(t);
  const file = put('long.sql', `create table big (n int, label text);\nbegin;\n${Array.from({ length: 3500 }, (_none, at) => `insert into big values (${at}, '${'x'.repeat(60)}');`).join('\n')}\ncommit;\n`); assert.ok(fs.statSync(file).size > 300000);
  assert.equal(await scripts.run({ targets: [{ id: 'shop' }], scriptMode: 'files', files: [file], write }), 0);
  assert.deepEqual(rows('select count(*) from big'), [[3500]]); assert.deepEqual(lines.slice(-4), ['2,000 statements ran', '3,000 statements ran', '3,503 statements ran in N ms'].length === 3 ? lines.slice(-4) : []); assert.deepEqual(lines.slice(-3), ['2,000 statements ran', '3,000 statements ran', '3,503 statements ran in N ms']);
});

test('a stop ends the script and takes its open transaction back', async t => {
  const { scripts, rows, lines, write } = await setting(t), stop = new AbortController();
  const told = (text, category) => { write(text, category); if (/insert into box/u.test(text)) stop.abort(); };
  assert.equal(await scripts.run({ targets: [{ id: 'shop' }], scriptText: 'create table box (id int); begin; insert into box values (1); insert into box values (2); commit;', write: told, signal: stop.signal }), 1);
  assert.deepEqual(rows('select count(*) from box'), [[0]]); assert.equal(lines.at(-2), 'error: The script was stopped.');
});

test('a row of Database Explorer asks for the files, a file asks for the data source', async t => {
  const { scripts, put, picks, told, known, rows, lines } = await setting(t), one = put('one.sql', 'create table one (id int);'), two = put('two.sql', 'create table two (id int);');
  picks.files = [one, two]; assert.equal(await (await scripts.runOn({ id: 'shop', namespace: 'main' })).finished, 0);
  assert.deepEqual(['sql', 'ddl', 'pkb'].map(name => picks.filters['SQL scripts'].includes(name)), [true, true, true]); assert.deepEqual(told, ['Run SQL Script', ['one.sql and 1 more', 'database'], 'saved']); assert.deepEqual(rows('select name from sqlite_master order by name'), [['one'], ['two']]);
  told.length = 0; picks.files = undefined; assert.equal(await scripts.runOn({ id: 'shop' }), undefined); assert.deepEqual(told, ['Run SQL Script']);
  // One data source needs no question.
  told.length = 0; const three = put('three.sql', 'create table three (id int);'); assert.equal(await (await scripts.runPicked({ scheme: 'file', fsPath: three })).finished, 0); assert.deepEqual(told, [['three.sql', 'database'], 'saved']);
  told.length = 0; known.push({ id: 'other', name: 'other.sqlite', schema: 'main' }); picks.source = 5; assert.equal(await scripts.runPicked({ scheme: 'file', fsPath: three }), undefined); assert.deepEqual(told, ['Target Data Source / Schema']);
  assert.equal(lines.filter(line => line.startsWith('Running ')).length, 3);
});

test('statements of a dump: other delimiters, code in comments, any length', async () => {
  const dump = `/*!40101 SET NAMES utf8mb4 */;\n/* plain */;\nDELIMITER ;;\n/*!50003 CREATE TRIGGER t BEFORE INSERT ON a FOR EACH ROW BEGIN SET NEW.n = 1; END */;;\nDELIMITER ;\n/*M!100616 SET @x = 1 */;\ninsert into a values ('/*!');`;
  assert.deepEqual([...eachStatement(dump, { noBackslashEscapes: false })].map(({ sql }) => sql), ['/*!40101 SET NAMES utf8mb4 */;', '/* plain */;', '/*!50003 CREATE TRIGGER t BEFORE INSERT ON a FOR EACH ROW BEGIN SET NEW.n = 1; END */', '/*M!100616 SET @x = 1 */;', "insert into a values ('/*!');"]);
  const many = 'select 1;'.repeat(101); assert.equal(splitVisibleStatements(many, {}).length, 101); assert.equal([...eachStatement(many, {})].length, 101);
  assert.equal(await textOf(Buffer.from('\ufeffselect 1', 'utf16le')), 'select 1'); assert.equal(await textOf(Buffer.from('\ufeff가')), '가'); assert.equal(await textOf(Buffer.from([0xb0, 0xa1]), bytes => new TextDecoder('euc-kr').decode(bytes)), '가');
});
