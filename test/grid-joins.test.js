'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { consoleOf } = require('./helpers/live-console');
const { missing, openDatabase } = require('./helpers/engine-database');
const { LiveGrid } = require('../src/live-grid');
const { gridSource } = require('../src/db/grid-source');

const SHOP = ['create table shelf(id integer primary key, label text, note text)', "insert into shelf values (1,'deep','a'),(2,'high','b'),(3,'empty','c')",
  'create table book(id integer primary key, title text, shelf_id integer)', "insert into book values (10,'Ash',1),(11,'Birch',1),(12,'Cedar',2),(13,'Doubt',null)",
  'create table seat(hall integer, place integer, state text, primary key(hall, place))', "insert into seat values (1,1,'free'),(1,2,'free'),(2,1,'free')",
  'create table guest(id integer primary key, name text, hall integer, place integer)', "insert into guest values (1,'Kim',1,1),(2,'Lee',2,1)",
  'create table heap(id integer, text_ text)', "insert into heap values (1,'x'),(1,'x')",
  'create view deep_shelf as select id, label from shelf', 'create table untyped(id primary key, label text)', "insert into untyped values (1,'int'),('1','text')"];
const text = value => ({ kind: 'value', text: value });
async function shop(t, editsJoins) {
  const made = await consoleOf(t);
  for (const sql of SHOP) await made.service.query(sql, { sessionId: 'a', allowUnboundedDml: true });
  if (editsJoins) made.grid.editsJoins = editsJoins;
  const edit = async sql => (await made.run(sql)).result.edit;
  return { ...made, edit, editable: async sql => { const found = await edit(sql); return [found.canEdit, ...found.columns.filter(column => column.editable).map(column => column.name)]; },
    why: async (sql, column) => { const found = await edit(sql); return column === undefined ? found.why : found.columns.find(item => item.name === column).why; } };
}

test('a table of a join can be changed when its whole key is in the result, and nothing else can', async t => {
  const { editable, edit, why } = await shop(t);
  assert.deepEqual(await editable('select b.id, b.title, s.id as shelf, s.label from book b join shelf s on s.id = b.shelf_id'), [true, 'title', 'label']);
  // Without its key a table stays as it is, and the other one does not.
  const half = 'select b.id, b.title, s.label from book b join shelf s on s.id = b.shelf_id';
  assert.deepEqual(await editable(half), [true, 'title']);
  assert.equal(await why(half, 'label'), 'To change shelf here, the query needs its key column id.');
  assert.equal(await why(half, 'id'), 'id is the key of book, which finds the row of a change.');
  // A part of a key finds the rows of others too.
  const part = 'select g.id, g.name, s.hall, s.state from guest g join seat s on s.hall = g.hall and s.place = g.place';
  assert.deepEqual(await editable(part), [true, 'name']);
  assert.equal(await why(part, 'state'), 'To change seat here, the query needs its key column place.');
  assert.equal(await why('select g.id, s.state from guest g join seat s on s.hall = g.hall', 'state'), 'To change seat here, the query needs its key columns hall and place.');
  assert.deepEqual(await editable('select g.name, s.* from guest g, seat s where s.hall = g.hall and s.place = g.place'), [true, 'state']);
  // The key of the one table under the name of the other is not its key.
  assert.deepEqual(await editable('select b.shelf_id as id, s.label from book b join shelf s on s.id = b.shelf_id'), [false]);
  assert.equal(await why('select h.id, h.text_, s.id as shelf from heap h join shelf s on s.id = h.id', 'text_'), 'heap has no primary key, so its rows cannot be told apart.');
  assert.equal(await why('select u.id, u.label, s.id as shelf from untyped u join shelf s on s.id = u.id', 'label'), 'The key of untyped has no type, so its rows cannot be told apart.');
  const { parts, insertable, rowIds } = await edit('select b.id, b.title, s.id as shelf, s.label from book b left join shelf s on s.id = b.shelf_id order by b.id');
  assert.deepEqual([insertable, rowIds.length, parts.map(item => [item.table, item.rowKeys])], [false, 4, [['book', [0, 1, 2, 3]], ['shelf', [0, 0, 1, -1]]]]);
});

test('a join that leaves a doubt is not changed at all and says why', async t => {
  const { edit, why } = await shop(t), from = 'from book b join shelf s on s.id = b.shelf_id';
  for (const [sql, expected] of [
    [`select * ${from}`, 'Two columns of this result are named id. Give one of them another name to change its rows.'],
    ['select a.id, a.label, b.id as other, b.label as second from shelf a join shelf b on b.id > a.id', 'shelf is in this query more than once, so it is not sure which row a value came from.'],
    [`select distinct b.id, s.label ${from}`, 'This query puts several rows into one, so they cannot be changed here.'],
    [`select b.id, s.label ${from} group by b.id, s.label`, 'This query puts several rows into one, so they cannot be changed here.'],
    ['select b.id, s.label from book b join (select id, label from shelf) s on s.id = b.shelf_id', 'Only a join of plain tables with plain columns can be changed here.'],
    ['select b.id, v.label from book b join deep_shelf v on v.id = b.shelf_id', 'The rows of this query do not come from its tables directly, so they cannot be changed here.'],
    // The column of the view would pass for one of the table beside it.
    ['select s.id, v.label from shelf s join deep_shelf v on v.id = s.id + 1', 'deep_shelf shows none of its columns here and has no primary key, so it is not sure which row a value came from.'],
    ['select shelf.id, book.label from book shelf join shelf book on book.id = shelf.shelf_id', 'book is in this query more than once, so it is not sure which row a value came from.']]) {
    assert.equal(await why(sql), expected, sql);
    assert.equal((await edit(sql)).canEdit, false, sql);
  }
  assert.equal((await edit(`select b.id, s.label || '!' as loud ${from}`)), undefined);
  const off = await shop(t, () => false);
  assert.match(await off.why(`select b.id, b.title, s.label ${from}`), /^Editing of queries with JOIN is off in Settings/u);
});

test('a console that only reads says so at every cell of a join', async t => {
  const { edit, service } = await shop(t), own = service.gridTable.bind(service);
  service.gridTable = async (...asked) => ({ ...await own(...asked), readOnly: true });
  const found = await edit('select b.id, b.title, s.id as shelf, s.label from book b join shelf s on s.id = b.shelf_id');
  assert.deepEqual([found.canEdit, ...new Set(found.columns.map(column => column.why))], [false, 'book cannot be changed here, because this console or its data source is read-only.', 'shelf cannot be changed here, because this console or its data source is read-only.']);
});

test('one changed row of a table is one statement, however many rows show it, and no other row changes', async t => {
  const { run, read, send, output } = await shop(t), sql = 'select b.id, b.title, s.id as shelf, s.label from book b left join shelf s on s.id = b.shelf_id order by b.id';
  const record = await run(sql), ids = record.result.edit.rowIds, changes = { updates: [{ rowId: ids[0], values: { title: text('Alder'), label: text('deeper') } }, { rowId: ids[1], values: { label: text('deeper') } }] };
  await send(record, 'reviewChanges', changes);
  assert.equal(record.review.text.trim(), "UPDATE main.book\nSET title = 'Alder'\nWHERE id = 10;\n\nUPDATE main.shelf\nSET label = 'deeper'\nWHERE id = 1;");
  await send(record, 'applyChanges', changes);
  assert.equal(record.gridError, undefined);
  assert.deepEqual(output().slice(-3).map(([line]) => line), ["UPDATE main.book SET title = 'Alder' WHERE id = 10", "UPDATE main.shelf SET label = 'deeper' WHERE id = 1", sql]);
  assert.deepEqual(await read('select id, label, note from shelf order by id'), ['1|deeper|a', '2|high|b', '3|empty|c']);
  assert.deepEqual(await read('select id, title, shelf_id from book order by id'), ['10|Alder|1', '11|Birch|1', '12|Cedar|2', '13|Doubt|']);
  assert.deepEqual(record.result.rows.map(row => row.map(value => value === null ? null : String(value)).join('|')), ['10|Alder|1|deeper', '11|Birch|1|deeper', '12|Cedar|2|high', '13|Doubt||']);
});

test('the host refuses what the page would not send: the open side, a key, two values for one row, new and deleted rows', async t => {
  const { run, read, send } = await shop(t), sql = 'select b.id, b.title, s.id as shelf, s.label from book b left join shelf s on s.id = b.shelf_id order by b.id';
  for (const [make, message] of [
    [ids => ({ updates: [{ rowId: ids[3], values: { label: text('x') } }] }), 'This row has no row of shelf that could be changed.'],
    [ids => ({ updates: [{ rowId: ids[0], values: { shelf: text('3') } }] }), 'shelf cannot be changed.'],
    [ids => ({ updates: [{ rowId: ids[0], values: { nowhere: text('3') } }] }), 'nowhere cannot be changed.'],
    [ids => ({ updates: [{ rowId: ids[0], values: { label: text('one') } }, { rowId: ids[1], values: { label: text('two') } }] }), 'Two rows of this result are the same row of shelf and have different values for label.'],
    [ids => ({ deletes: [ids[0]] }), 'Rows cannot be added to or deleted from the result of a query with a JOIN.'],
    [() => ({ inserts: [{ values: { title: text('x') } }] }), 'Rows cannot be added to or deleted from the result of a query with a JOIN.'],
    [() => ({ updates: [{ rowId: 'gone', values: { title: text('x') } }] }), 'The rows changed. Reload the page and make the change again.']]) {
    const record = await run(sql);
    await send(record, 'submitChanges', make(record.result.edit.rowIds));
    assert.equal(record.gridError.message, message);
  }
  assert.deepEqual(await read('select count(*), min(label), max(label) from shelf'), ['3|deep|high']);
  // A row that went meanwhile takes the others back.
  const record = await run(sql), [first, , third] = record.result.edit.rowIds;
  await read('delete from shelf where id = 2');
  await send(record, 'submitChanges', { updates: [{ rowId: first, values: { title: text('lost') } }, { rowId: third, values: { label: text('lost') } }] });
  assert.equal(record.gridError.message, 'Unexpected update count received (Actual: 0, Expected: 1). All changes will be rolled back.');
  assert.deepEqual(await read("select count(*) from book where title = 'lost'"), ['0']);
});

test('the sides of every outer join and a shared column never lead to another row', async t => {
  const { run, read, send } = await shop(t);
  await read('create table aisle(shelf integer primary key, name text)');
  await read("insert into aisle values (1,'north'),(7,'south')");
  await read('create table lamp(shelf integer primary key, watt text)');
  await read("insert into lamp values (1,'40'),(2,'60')");
  for (const join of ['join', 'left join', 'right join', 'full join']) {
    const { edit, rows } = (await run(`select * from aisle ${join} lamp using (shelf)`)).result;
    for (const [column, { name, editable, part }] of (edit?.columns ?? []).entries()) if (editable) for (const [row, number] of edit.parts[part].rowKeys.entries()) {
      if (number < 0) continue;
      const key = rows[row][edit.parts[part].key[0]];
      assert.deepEqual(await read(`select ${name} from ${edit.parts[part].table} where shelf = ${key}`), [String(rows[row][column])], `${join} ${name}`);
    }
  }
  const record = await run('select a.shelf, a.name, l.shelf as lamp, l.watt from aisle a full join lamp l on l.shelf = a.shelf order by 1, 3');
  assert.deepEqual(record.result.edit.parts.map(part => part.rowKeys), [[-1, 0, 1], [0, 1, -1]]);
  await send(record, 'submitChanges', { updates: [{ rowId: record.result.edit.rowIds[0], values: { watt: text('75') } }] });
  assert.deepEqual([record.gridError, await read('select shelf, watt from lamp order by shelf')], [undefined, ['1|40', '2|75']]);
});

// The drivers of these engines name the table of each column. Where one does not, the result stays read-only.
for (const engine of ['postgresql', 'h2', 'hsqldb', 'derby', 'duckdb']) test(`a join on ${engine} changes the one row it shows`, { skip: missing(engine), timeout: 180000 }, async t => {
  const { run, query, service } = await openDatabase(t, engine), type = engine === 'derby' || engine === 'hsqldb' ? 'varchar(40)' : 'text';
  await run(`create table shelf(id integer not null primary key, label ${type}); create table book(id integer not null primary key, title ${type}, shelf_id integer);
    insert into shelf values (1,'deep'); insert into shelf values (2,'high'); insert into book values (10,'Ash',1); insert into book values (11,'Birch',1); insert into book values (12,'Cedar',2); insert into book values (13,'Doubt',null)`);
  const shown = { history: [], editState(id, patch) { Object.assign(shown.history.find(item => item.id === id), patch); }, logStatement: () => () => {}, forgetCount() {}, async reloadResult() {} };
  const grid = new LiveGrid({ results: shown, withSession: (id, action) => action(id, service), ask: async () => true });
  const open = async (id, sql) => { const console = { service, sessionId: 'a', dialect: engine, sql, current() {} }, result = await query(sql); await grid.describe(console, result); shown.history.push({ id, result }); grid.bind(id, console); return shown.history.at(-1); };
  const sql = 'select b.id, b.title, s.id as shelf, s.label from book b left join shelf s on s.id = b.shelf_id order by b.id', record = await open('one', sql), { edit } = record.result;
  const said = gridSource(record.result, sql, engine);
  t.diagnostic(`${engine}: ${edit ? edit.why ?? edit.columns.map(column => `${column.name} ${column.editable ? 'open' : column.why ?? 'closed'}`).join(', ') : 'the driver names no table'}${said?.why ? ' ' + said.why : ''}`);
  if (!edit?.parts) return;
  const values = Object.fromEntries(edit.columns.filter(column => column.editable).map(column => [column.name, text(/title/iu.test(column.name) ? 'Alder' : 'deeper')]));
  await grid.handle('one', { type: 'submitChanges', requestId: 'r', draftRevision: 1, changes: { updates: [{ rowId: edit.rowIds[0], values }], inserts: [], deletes: [] } });
  assert.equal(record.gridError, undefined);
  const read = async sql => (await query(sql)).rows.map(row => row.map(String).join('|')), names = Object.keys(values).join().toLowerCase();
  assert.deepEqual(await read('select id, title from book order by id'), [`10|${names.includes('title') ? 'Alder' : 'Ash'}`, '11|Birch', '12|Cedar', '13|Doubt']);
  assert.deepEqual(await read('select id, label from shelf order by id'), [`1|${names.includes('label') ? 'deeper' : 'deep'}`, '2|high']);
  assert.equal(names, 'title,label');
});
