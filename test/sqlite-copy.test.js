'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { setting } = require('./helpers/transfer-setting');

const from = { kind: 'table', source: 'shop', schema: 'main', name: 'shelf', dataOnly: false };
const original = `create table shelf (
  id integer primary key autoincrement,
  title text collate nocase not null default 'it''s title; new',
  price integer default -1,
  twice integer generated always as (price * 2) stored,
  constraint valid_price check (price >= -1 and length(title) > 0 and title <> 'price')
);
create index by_price on shelf(price desc, title collate nocase) where price >= 0;
create unique index by_title on shelf(lower(title));
insert into shelf(title,price) values('Blue',2),('Green',5);
create trigger do_not_copy after insert on shelf begin update shelf set price = 0; end;`;

async function copy(t, { source = 'other', rename = {}, dataOnly = false, change, prepare, columns, table = 'archive' } = {}) {
  let text;
  const found = await setting(t, async (_command, { from: [input] }, ask) => {
    const place = { source, schema: 'main' };
    const read = await ask('read', { from: input });
    assert.equal(read.error, undefined);
    const made = await ask('target', { from: input, to: place, name: 'shelf' });
    assert.equal(made.error, undefined);
    const to = { ...place, existing: false, table, columns: columns ?? made.columns.map(({ name, type }) => ({
      name: rename[name] ?? name, type, from: name
    })) };
    const answer = await ask('statement', { from: input, to });
    assert.equal(answer.error, undefined);
    text = answer.text;
    change?.(found, to);
    return { list: [{ from: input, to }] };
  });
  found.sql('shop', original);
  prepare?.(found);
  const result = await found.transfer.importData({ from: [{ ...from, dataOnly }] });
  const sql = statement => found.sql(source, statement);
  return { result, text, sql, told: found.told, found };
}

test('Copy Table writes the previewed SQLite structure and computes the generated cells', async t => {
  const { result, text, sql, told } = await copy(t);
  assert.deepEqual(result, { state: 'applied', rows: 2, failed: 0 }, JSON.stringify(told));
  assert.match(text, /default 'it''s title; new'/);
  assert.match(text, /constraint archive_pk\s+primary key autoincrement/);
  assert.match(text, /constraint valid_price/);
  assert.match(text, /create unique index by_title/i);
  assert.doesNotMatch(text, /trigger/i);
  assert.deepEqual(sql("select name from sqlite_schema where type='index' and tbl_name='archive' order by name"), [['by_price'], ['by_title']]);
  assert.deepEqual(sql("select name, desc, coll from pragma_index_xinfo('by_price') where key=1 order by seqno"), [['price', 1, 'BINARY'], ['title', 0, 'NOCASE']]);
  assert.deepEqual(sql("select partial from pragma_index_list('archive') where name='by_price'"), [[1]]);
  sql('insert into archive default values; update archive set price=9 where id=2');
  assert.deepEqual(sql('select id,title,price,twice from archive order by id'), [[1,'Blue',2,4], [2,'Green',9,18], [3,"it's title; new",-1,-2]]);
  assert.throws(() => sql("insert into archive(title) values('BLUE')"), /UNIQUE/);
  assert.throws(() => sql("insert into archive(title,price) values('low',-2)"), /CHECK/);
  assert.throws(() => sql("insert into archive(title) values('price')"), /CHECK/);
});

test('a copy within one file maps quoted column names and chooses free index names', async t => {
  const { result, text, sql, told } = await copy(t, { source: 'shop', rename: { price: 'unit cost', title: 'select' },
    prepare: found => found.sql('shop', 'create index archive_by_price on box(size)') });
  assert.equal(result.state, 'applied', JSON.stringify(told));
  assert.match(text, /create index archive_by_price_2/i);
  assert.match(text, /where "unit cost" >= 0/i);
  assert.match(text, /lower\("select"\)/i);
  assert.match(text, /'price'/);
  assert.deepEqual(sql('select "select","unit cost",twice from archive order by id'), [['Blue',2,4],['Green',5,10]]);
  assert.deepEqual(sql("select name from sqlite_schema where tbl_name='shelf' and type='index' order by name"), [['by_price'], ['by_title']]);
  assert.throws(() => sql('update archive set "unit cost"=-8'), /CHECK/);
  assert.throws(() => sql(`update archive set "select"='price'`), /CHECK/);
});

test('a different file can use a source index name for its destination table', async t => {
  const { result, sql, told } = await copy(t, { table: 'by_price' });
  assert.equal(result.state, 'applied', JSON.stringify(told));
  assert.deepEqual(sql("select name from sqlite_schema where type='index' and tbl_name='by_price' order by name"), [['by_price_by_price'], ['by_title']]);
  assert.deepEqual(sql('select twice from by_price order by id'), [[4], [10]]);
});

test('the spelling of a case-only table change is used in indexes and self references', async t => {
  const { result, sql, text, told } = await copy(t, { table: 'Shelf',
    prepare: f => f.sql('shop', 'alter table shelf add column parent integer references shelf(id); update shelf set parent=1 where id=2;') });
  assert.equal(result.state, 'applied', JSON.stringify(told));
  assert.match(text, /on Shelf \(/);
  assert.deepEqual(sql(`select "table" from pragma_foreign_key_list('Shelf')`), [['Shelf']]);
});

test('an integer key declared after the columns stays a rowid alias with descending order', async t => {
  const { result, sql, told } = await copy(t, { prepare: f => f.sql('shop',
    "drop table shelf; create table shelf(id integer, title text, primary key(id desc)); insert into shelf(title) values('Blue');") });
  assert.equal(result.state, 'applied', JSON.stringify(told));
  sql("insert into archive(title) values('Green')");
  assert.deepEqual(sql('select id,rowid as local_id from archive order by rowid'), [[1,1],[2,2]]);
});

test('an inline descending key remains independent of rowid', async t => {
  const { result, sql, told } = await copy(t, { prepare: f => f.sql('shop',
    "drop table shelf; create table shelf(id integer primary key desc, title text); insert into shelf(title) values('Blue');") });
  assert.equal(result.state, 'applied', JSON.stringify(told));
  assert.deepEqual(sql('select id,rowid as local_id from archive'), [[null,1]]);
});

test('a collated unique key keeps its own comparison without changing column equality', async t => {
  const { result, sql, told } = await copy(t, { prepare: f => f.sql('shop',
    "drop table shelf; create table shelf(title text, unique(title collate nocase)); insert into shelf values('한글 Blue');") });
  assert.equal(result.state, 'applied', JSON.stringify(told));
  assert.deepEqual(sql("select title from archive where title='한글 blue'"), []);
  assert.throws(() => sql("insert into archive values('한글 blue')"), /UNIQUE/);
});

test('Data Only keeps generated values as ordinary cells and leaves out checks, defaults and indexes', async t => {
  const { result, text, sql } = await copy(t, { dataOnly: true });
  assert.equal(result.state, 'applied');
  assert.doesNotMatch(text, /check|default|create index|generated|primary key/i);
  sql('update archive set price=-8 where id=2');
  assert.deepEqual(sql('select twice from archive where id=2'), [[10]]);
  assert.deepEqual(sql("select name from sqlite_schema where tbl_name='archive' and type='index'"), []);
});

for (const [reason, change] of [
  ['source index removed', f => f.sql('shop', 'drop index by_title')],
  ['destination index name taken', f => f.sql('other', 'create index by_title on item(n)')],
  ['mapping replaced', (_f, to) => { to.columns[1].name = 'new_title'; }],
  ...['shop', 'other'].map(id => [`${id} replaced by an identical file`, f => {
    const file = f.files[id];
    fs.renameSync(file, file + '.old');
    fs.copyFileSync(file + '.old', file);
  }])
]) {
  test(`a changed DDL preview cancels the copy: ${reason}`, async t => {
    const { result, sql, told } = await copy(t, { change });
    assert.equal(result.state, 'failed');
    assert.match(told.at(-1)[1], /preview.*changed|changed.*preview/i);
    assert.deepEqual(sql("select name from sqlite_schema where tbl_name='archive'"), []);
  });
}

test('a failed insert rolls back the new table and all its SQLite indexes', async t => {
  const { result, sql, told } = await copy(t, { prepare(f) {
    f.sql('shop', "pragma ignore_check_constraints=on; drop trigger do_not_copy; insert into shelf(title,price) values('low',-2)");
  } });
  assert.equal(result.state, 'failed');
  assert.match(told.at(-1)[1], /CHECK/i);
  assert.deepEqual(sql("select name from sqlite_schema where tbl_name='archive'"), []);
});

test('a change of data alone leaves the reviewed plan valid and reads the new rows', async t => {
  const { result, sql } = await copy(t, { change: f => f.sql('shop', "update shelf set title='Gray',price=9 where id=1") });
  assert.equal(result.state, 'applied');
  assert.deepEqual(sql('select title, twice from archive where id=1'), [['Gray',18]]);
});

test('a rejected row cannot overwrite the source file through the error log path', async t => {
  const { result, sql, found } = await copy(t, {
    prepare: f => f.sql('shop', "pragma ignore_check_constraints=on; drop trigger do_not_copy; insert into shelf(title,price) values('low',-2)"),
    change: (f, to) => { to.errors = f.files.shop; }
  });
  assert.equal(result.state, 'failed');
  assert.deepEqual(found.sql('shop', 'select title from shelf where price < -1'), [['low']]);
  assert.deepEqual(sql("select name from sqlite_schema where tbl_name='archive'"), []);
});

test('a Data Only import cannot replace its source file with an error log', async t => {
  const found = await setting(t, async () => {});
  const csv = found.files.shop + '.csv', contents = 'n\n1\n1\n';
  fs.writeFileSync(csv, contents);
  found.sql('other', 'create unique index unique_n on item(n)');
  const result = await found.transfer.carry([{ from: { kind: 'file', path: csv, format: 'csv', header: true, charset: 'UTF-8' },
    to: { source: 'other', schema: 'main', table: 'item', existing: true, errors: csv, columns: [{ name: 'n', type: 'int', from: 'n' }] } }]);
  assert.equal(result.state, 'failed');
  assert.equal(fs.readFileSync(csv, 'utf8'), contents);
  assert.deepEqual(found.sql('other', 'select * from item'), []);
});

test('SQLite resolves renamed function arguments, swapped names and self references', async t => {
  const { result, sql, text, told } = await copy(t, { rename: { price: 'title', title: 'price', id: 'item id' },
    prepare: f => f.sql('shop', 'alter table shelf add column parent integer references shelf(id); update shelf set parent=1 where id=2;') });
  assert.equal(result.state, 'applied', JSON.stringify(told));
  assert.match(text, /lower\("price"\)/i);
  assert.deepEqual(sql('select "item id",price,title,twice,parent from archive order by 1'), [[1,'Blue',2,4,null],[2,'Green',5,10,1]]);
  assert.deepEqual(sql(`select "table","from","to" from pragma_foreign_key_list('archive')`), [['archive','parent','item id']]);
});

test('omitted dependencies and unsafe conflict policies fail before creating a table', async t => {
  const found = await setting(t, async (_command, _request, ask) => {
    const to = { source: 'other', schema: 'main', table: 'bad', columns: [{ name: 'a', type: 'int', from: 'a' }] };
    for (const name of ['has_check','has_conflict','has_index','has_reference']) {
      const answer = await ask('statement', { from: { ...from, name }, to });
      assert.ok(answer.error, name);
      assert.equal(answer.text, undefined);
    }
    return {};
  });
  found.sql('shop', `create table has_check(a int, b text, check(length(b)>0));
    create table has_conflict(a int unique on conflict ignore);
    create table has_reference(a int references bad(a));
    create table has_index(a int, b text); create index on_b on has_index(b);`);
  assert.equal((await found.transfer.importData({ from: [{ ...from, name: 'has_check' }] })).state, 'cancelled');
  assert.deepEqual(found.sql('other', "select name from sqlite_schema where name='bad'"), []);
});
