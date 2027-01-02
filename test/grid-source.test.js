'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { gridSource } = require('../src/db/grid-source');
const { gridStatements } = require('../src/db/grid-statements');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');

const result = (...fields) => ({ columns: fields.map(([name]) => name), fields: fields.map(([name, originalTable = '', originalName = name, schema = 'main']) => ({ name, originalTable, originalName, schema })) });
const id = ['id', 'crate'], label = ['label', 'crate'];

test('a result of one table can be changed, one of several or with an expression cannot', () => {
  const crate = { table: 'crate', schema: 'main', catalog: undefined, checked: true };
  assert.deepEqual(gridSource(result(id, label), 'select * from crate;', 'sqlite'), { ...crate, columns: ['id', 'label'] });
  assert.deepEqual(gridSource(result(['name', 'crate', 'label']), 'select distinct label as name from "main"."crate" c where id > 1', 'sqlite'), { ...crate, columns: ['label'] });
  assert.equal(gridSource(result(id, ['x', '']), 'select id, id*2 as x from crate', 'sqlite'), undefined);
  const part = (table, ...columns) => ({ table, schema: 'main', catalog: undefined, columns: columns.map(([at, name]) => ({ at, name })) });
  assert.deepEqual(gridSource(result(id, ['label', 'big']), 'select c.id, b.label from crate c join big b on b.n = c.id', 'sqlite'), { joined: true, parts: [part('crate', [0, 'id']), part('big', [1, 'label'])], others: [] });
  assert.deepEqual(gridSource(result(id, label), 'select c.* from crate c, big b', 'sqlite'), { joined: true, parts: [part('crate', [0, 'id'], [1, 'label'])], others: [{ table: 'big', schema: undefined, catalog: undefined }] });
  assert.deepEqual(gridSource(result(id), 'select * from crate_view', 'sqlite'), { joined: true });
  assert.equal(gridSource(result(id), 'select id from crate union select n from big', 'sqlite'), undefined);
  assert.equal(gridSource({ columns: [], fields: [] }, 'update crate set id = 1', 'sqlite'), undefined);
});

test('the other name of a column is not its own, whatever the driver says', () => {
  // As the drivers of PostgreSQL and Derby say it: the name of the result in both places.
  const own = (sql, dialect, ...names) => gridSource({ columns: names, fields: names.map(name => ({ name, originalName: name, originalTable: 'book', schema: 'own', jdbcType: 4 })) }, sql, dialect)?.columns;
  assert.deepEqual(own('select shelf_id as id, title from book', 'postgresql', 'id', 'title'), ['shelf_id', 'title']);
  assert.deepEqual(own('select Shelf_Id "id", "Title" as title, TITLE t from book', 'postgresql', 'id', 'title', 't'), ['shelf_id', 'Title', 'title']);
  assert.deepEqual(own('select shelf_id id, "Title" t from book', 'derby', 'ID', 'T'), ['SHELF_ID', 'Title']);
  assert.deepEqual(own('select title as id, b.*, shelf_id as title from book b', 'postgresql', 'id', 'id', 'title', 'shelf_id', 'title'), ['title', 'id', 'title', 'shelf_id', 'shelf_id']);
  assert.deepEqual(own('select distinct on (shelf_id, (id)) shelf_id as id, title from book', 'postgresql', 'id', 'title'), ['shelf_id', 'title']);
  assert.deepEqual(own('select * from book', 'postgresql', 'id', 'title'), ['id', 'title']);
  assert.deepEqual(own('table book', 'postgresql', 'id', 'title'), ['id', 'title']);
  // Nobody knows where a column between two stars stands.
  for (const sql of ['select b.*, shelf_id as id, b.* from book b', 'select id, title, shelf_id from book', 'select id + 1 as id, title from book', 'select b.*, title, shelf_id, id from book b']) assert.equal(own(sql, 'postgresql', 'id', 'title'), undefined, sql);
  // SQLite, H2 and the protocol of MySQL say both names.
  assert.deepEqual(gridSource(result(['id', 'crate', 'label']), 'select label as id from crate', 'sqlite').columns, ['label']);
});

test('where the driver says nothing, the statement tells the table', () => {
  const told = (sql, ...names) => gridSource(result(...names.map(name => [name])), sql, 'oracle');
  assert.deepEqual(told('select t.*, t.id from shop.crate t order by id', 'ID', 'LABEL', 'ID'), { table: 'crate', schema: 'shop', catalog: undefined, columns: ['ID', 'LABEL', 'ID'], checked: false });
  assert.equal(told('select id, "Label" from crate', 'ID', 'Label').checked, false);
  assert.equal(told('select count(*) as id from crate', 'ID'), undefined);
  assert.equal(told('select upper(label) label from crate', 'LABEL'), undefined);
  assert.equal(told('select id as label from crate', 'LABEL'), undefined);
  assert.equal(told('select label from crate group by label', 'LABEL'), undefined);
  assert.equal(told('select * from crate, big', 'ID'), undefined);
  assert.equal(gridSource(result(['id']), 'select top 10 id from crate', 'sqlserver').table, 'crate');
});

// The drivers of PostgreSQL and Derby give the other name of a column as its name in the table. A change of such a result went to the row whose key was the
// value shown, which is another row.
test('where the driver gives only the names of the result, the statement tells the columns of the table', () => {
  const told = (dialect, sql, ...names) => { const { columns, joined } = gridSource({ columns: names, fields: names.map(name => ({ name, originalName: name, originalTable: 'book', schema: 'shop', jdbcType: 4 })) }, sql, dialect); return joined ? 'joined' : columns.join(); };
  assert.equal(told('postgresql', 'select shelf_id as id, title from book', 'id', 'title'), 'shelf_id,title');
  assert.equal(told('postgresql', 'select distinct on (Title) b.Shelf_Id id, b."Title" t from Book b', 'id', 't'), 'shelf_id,Title');
  assert.equal(told('derby', 'select shelf_id id, "title" as "Title" from book', 'ID', 'Title'), 'SHELF_ID,title');
  // All columns stand in the middle: the named ones are counted from both ends.
  assert.equal(told('postgresql', 'select shelf_id as id, b.*, title as other from book b', 'id', 'id', 'title', 'shelf_id', 'other'), 'shelf_id,id,title,shelf_id,title');
  assert.equal(told('postgresql', 'select * from book', 'id', 'title'), 'id,title'); assert.equal(told('postgresql', 'table book', 'id', 'title'), 'id,title');
  // A doubt leaves the result read-only.
  for (const sql of ['select shelf_id + 1 as id, title from book', 'select b.*, shelf_id as id, b.* from book b', 'select id from book']) assert.equal(told('postgresql', sql, 'id', 'title'), 'joined', sql);
  // A driver that tells the name in the table is believed.
  const fields = [{ name: 'id', originalName: 'shelf_id', originalTable: 'book', jdbcType: 4 }]; assert.deepEqual(gridSource({ columns: ['id'], fields }, 'select shelf_id as id from book', 'h2').columns, ['shelf_id']);
});

async function console_(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-grid-')), file = path.join(folder, 'grid.sqlite'), db = new DatabaseSync(file);
  db.exec("CREATE TABLE crate(id INTEGER PRIMARY KEY, label TEXT); INSERT INTO crate VALUES (1,'keep'),(2,'fresh'); CREATE TABLE loose(a INT, b TEXT); INSERT INTO loose VALUES (1,'x'),(1,'x'),(2,NULL);" +
    'CREATE TABLE defs(id INTEGER PRIMARY KEY AUTOINCREMENT, a INT DEFAULT 5, b TEXT NOT NULL, c INT GENERATED ALWAYS AS (a * 2))');
  db.close();
  const service = new LiveConsoleService(createSqliteSource({ file }));
  t.after(async () => { await service.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  await service.openSession('a', { readOnly: false });
  const rows = async sql => (await service.query(sql, { sessionId: 'a' })).rows.map(row => row.map(value => value === null ? null : String(value)));
  const target = async sql => {
    const result_ = await service.query(sql, { sessionId: 'a' }), source = gridSource(result_, sql, 'sqlite'), table = await service.gridTable(source, 'a');
    return { dialect: 'sqlite', name: table.table, keySize: table.keySize, rowIds: result_.rows.map((_, at) => at), rows: result_.rows, columns: source.columns.map(name => table.columns.find(column => column.name === name)) };
  };
  return { service, rows, target };
}

test('the changes of a grid reach the table as one unit', async t => {
  const { service, rows, target } = await console_(t), lines = [];
  const report = ({ line }) => { lines.push(line); return (outcome, error) => lines.push(error?.message ?? outcome.affectedRows); };
  const statements = gridStatements(await target('select * from crate'), { deletes: [1], updates: [{ rowId: 0, values: { label: "it's" } }], inserts: [{ values: { label: 'new' } }] });
  await service.submitRows(statements, { sessionId: 'a', report });
  assert.deepEqual(lines, ['DELETE FROM crate WHERE id = 2', 1, "UPDATE crate SET label = 'it''s' WHERE id = 1", 1, "INSERT INTO crate (id, label) VALUES (null, 'new')", 1]);
  assert.deepEqual(await rows('select * from crate'), [['1', "it's"], ['2', 'new']]);
  assert.equal(service.getSessionState('a').autocommit, true);
});

test('a statement that meets two rows takes the others back', async t => {
  const { service, rows, target } = await console_(t), before = await rows('select * from loose');
  const statements = gridStatements(await target('select * from loose'), { deletes: [2], updates: [{ rowId: 0, values: { b: 'y' } }] });
  await assert.rejects(service.submitRows(statements, { sessionId: 'a' }), error => error.message === 'Unexpected update count received (Actual: 2, Expected: 1). All changes will be rolled back.' && error.statement.rowId === 0);
  assert.deepEqual(await rows('select * from loose'), before);
});

test('in a manual transaction only the refused Submit is taken back', async t => {
  const { service, rows, target } = await console_(t);
  await service.setAutocommit(false, { sessionId: 'a' });
  await service.query("insert into crate values (3,'mine')", { sessionId: 'a' });
  const statements = gridStatements(await target('select * from crate'), { deletes: [1], updates: [{ rowId: 0, values: { id: '3' } }] });
  await assert.rejects(service.submitRows(statements, { sessionId: 'a' }), /UNIQUE constraint failed/);
  assert.deepEqual(await rows('select id from crate'), [['1'], ['2'], ['3']]);
  assert.equal(service.getSessionState('a').inTransaction, true);
  await service.rollback({ sessionId: 'a' });
  assert.deepEqual(await rows('select id from crate'), [['1'], ['2']]);
});

test('the grid knows the generated and default columns of a table', async t => {
  const { target } = await console_(t), { columns } = await target('select * from defs');
  assert.deepEqual(columns.map(({ name, kind, nullable, defaultValue, primaryKey, autoIncrement, generated }) => [name, kind, nullable, defaultValue, primaryKey, autoIncrement, generated]), [
    ['id', 'integer', true, null, true, true, false], ['a', 'integer', true, '5', false, false, false], ['b', 'text', false, null, false, false, false], ['c', 'integer', true, null, false, false, true]]);
});
