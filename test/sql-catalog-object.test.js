'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogObjectAt, editorObjectAt } = require('../src/db/sql-catalog-object');

const catalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }, { name: 'label' }] }, { name: 'box', columns: [{ name: 'id' }, { name: 'shelf' }] }],
  views: [{ name: 'ab_view', columns: [{ name: 'id' }] }] };
// The object at the given letter of the first place of word in text.
const at = (text, word, letter = 1) => catalogObjectAt(text, text.indexOf(word) + letter, catalog);

test('a table, a view and a column of the data source are named where DataGrip offered Modify', () => {
  assert.deepEqual(at('select id, label from crate;', 'crate'), { kind: 'table', table: 'crate' });
  assert.deepEqual(at('select * from ab_view;', 'ab_view'), { kind: 'view', table: 'ab_view' });
  assert.deepEqual(at('select id, label from crate;', 'id'), { kind: 'column', table: 'crate', column: 'id' });
  assert.deepEqual(at('select id from main.crate;', 'crate'), { kind: 'table', schema: 'main', table: 'crate' });
  assert.deepEqual(at('select ID from CRATE;', 'CRATE'), { kind: 'table', table: 'crate' });
});

test('keywords, calls, aliases, their qualifiers and schema names name nothing, as in DataGrip', () => {
  assert.equal(at('select id, label from crate;', 'select'), null);
  assert.equal(at('select count(*) from crate;', 'count'), null);
  assert.equal(at('select c.id from crate c;', 'crate c', 6), null);
  assert.equal(at('select c.id from crate c;', 'c.', 0), null);
  assert.equal(at('select id from main.crate;', 'main'), null);
});

test('a column belongs to its qualifier, or to the one table of the innermost query that has it', () => {
  assert.deepEqual(at('select c.id from crate c;', 'id'), { kind: 'column', table: 'crate', column: 'id' });
  assert.deepEqual(at('select crate.label from crate;', 'label'), { kind: 'column', table: 'crate', column: 'label' });
  assert.deepEqual(at('select shelf from crate join box on box.id = crate.id;', 'shelf'), { kind: 'column', table: 'box', column: 'shelf' });
  assert.deepEqual(at('select * from crate where id in (select shelf from box);', 'shelf'), { kind: 'column', table: 'box', column: 'shelf' });
  // Two tables of one query with that column leave it unclear (my decision: not tried in DataGrip).
  assert.equal(at('select id from crate join box on box.id = crate.id;', 'id'), null);
});

test('what the catalog does not have, a column alias, other statements and no catalog name nothing', () => {
  assert.equal(at('select x from crate;', 'x'), null);
  assert.equal(at('select id from lot;', 'lot'), null);
  assert.equal(at('select 1 as label from crate;', 'label'), null);
  assert.equal(at('select id from other.crate;', 'crate'), null);
  assert.equal(at('drop table crate;', 'crate'), null);
  assert.equal(catalogObjectAt('select id from crate;', 16, undefined), null);
});

const marked = (sql, data = catalog) => catalogObjectAt(sql.replace('|', ''), sql.indexOf('|'), data);
test('INSERT columns, UPDATE assignments and DELETE conditions refer to the target of their own statement', () => {
  const table = { kind: 'table', table: 'crate' }, column = { kind: 'column', table: 'crate', column: 'label' };
  for (const text of ['insert into cr|ate(id, label) values (1, ?)', 'update cr|ate set label = ?', 'delete from cr|ate where id = ?'])
    assert.deepEqual(marked(text), table, text);
  for (const text of ['insert into crate(id, la|bel) values (1, ?)', 'update crate as c set la|bel = ? where c.id = 1',
    'update crate set label = upper(crate.la|bel)', 'delete from crate where la|bel = ?', 'update crate as c set id = 4 where c.la|bel = ?'])
    assert.deepEqual(marked(text), column, text);
  assert.deepEqual(marked('select id from box;\nupdate "main"."crate" set "la|bel" = ?;'), { ...column, schema: 'main' });
  assert.deepEqual(marked('delete from [crate] where [la|bel] = ?', { ...catalog, dialect: 'sqlite' }), column);
  assert.deepEqual(marked('update `crate` set `la|bel` = ?', { ...catalog, dialect: 'mysql' }), column);
  for (const text of ['insert into crate(label) values (la|bel)', "update crate set label = 'la|bel'", 'delete from crate -- la|bel',
    'update other.crate set la|bel = ?', 'update crate set la|bel =', 'delete from crate where la|bel(?) = 1'])
    assert.equal(marked(text), null, text);
});

test('a real table qualifier opens the table even before a star or an unknown column; an alias stays local', () => {
  for (const text of ['select cr|ate.id from crate', 'select cr|ate.* from crate', 'select cr|ate.unknown from crate',
    'update crate set label = cr|ate.label', 'delete from crate where cr|ate.id = 1'])
    assert.deepEqual(marked(text), { kind: 'table', table: 'crate' }, text);
  assert.deepEqual(marked('select main.cr|ate.id from main.crate'), { kind: 'table', schema: 'main', table: 'crate' });
  for (const text of ['select c|.id from crate c', 'select cr|ate.id from crate c', 'select other.cr|ate.id from main.crate',
    'select ma|in.crate.id from main.crate', 'update crate as c set label = ? where c|.id = 1',
    'with crate as (select id from box) delete from box where id in (select cr|ate.id from crate)',
    'select cr|ate.id from crate, crate', 'select cr|ate.id from (select id from box) crate'])
    assert.equal(marked(text), null, text);
});

test('SELECT sources of a write and CTEs have their own columns; a view column cannot fall through to the target', () => {
  const box = { kind: 'column', table: 'box', column: 'id' };
  for (const text of ['insert into crate(id) select i|d from box', 'update crate set id = (select i|d from box)',
    'delete from crate where id in (select i|d from box)', 'with q as (select i|d from box) update crate set id = 1'])
    assert.deepEqual(marked(text), box, text);
  assert.deepEqual(marked('update crate set id = (select box.id from box where box.id = crate.i|d)'), { kind: 'column', table: 'crate', column: 'id' });
  assert.deepEqual(marked('update crate set i|d = box.id from box'), { kind: 'column', table: 'crate', column: 'id' });
  assert.deepEqual(marked('insert into crate(id) select id from ab_|view'), { kind: 'view', table: 'ab_view' });
  for (const text of ['insert into crate(id) select i|d from ab_view', 'update crate set id = (select i|d from ab_view)',
    'select i|d from ab_view', 'select ab_view.i|d from ab_view', 'insert into crate(id) select i|d', 'update crate set id = (select i|d from unknown_table)',
    'with crate as (select id from box) select * from cr|ate', 'with crate as (select id from box) select i|d from crate'])
    assert.equal(marked(text, { ...catalog, dialect: 'sqlite' }), null, text);
});

test('a column named with its schema and table is that column, unless the table has an alias or another schema', () => {
  const catalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }] }] }, at = (sql, offset) => catalogObjectAt(sql, offset, catalog);
  assert.deepEqual(at('select main.crate.id from main.crate', 18), { kind: 'column', schema: 'main', table: 'crate', column: 'id' });
  assert.deepEqual(at('select main.crate.id from crate', 18), { kind: 'column', table: 'crate', column: 'id' });
  assert.equal(at('select main.crate.id from main.crate c', 18), null);
  assert.equal(at('select other.crate.id from main.crate', 19), null);
});

test('case variants in a catalog do not select an arbitrary table or column for a database change', () => {
  const data = { ...catalog, tables: [...catalog.tables, { name: 'CRATE', columns: [{ name: 'id' }] }] };
  for (const text of ['update cr|ate set id = 1', 'select cr|ate.id from crate', 'select la|bel from box, crate', 'select la|bel from crate, box'])
    assert.equal(marked(text, data), null, text);
});

test('SQLite editor navigation looks up real column names in VALUES, not ordinal positions or a separate SELECT source', () => {
  const data = { ...catalog, dialect: 'sqlite' };
  const here = sql => editorObjectAt(sql.replace('|', ''), sql.indexOf('|'), data);
  for (const sql of ['insert into crate values (1, la|bel)', 'insert into crate(id) values (la|bel)',
    'insert into crate values (1, upper(la|bel))', 'insert into crate values(1,crate.la|bel)',
    'insert into crate values(1,(select la|bel))', 'insert into crate values(1,"la|bel")'])
    assert.deepEqual(here(sql), { kind: 'column', table: 'crate', column: 'label' }, sql);
  assert.deepEqual(here('insert into crate values(1,(select i|d from box))'), { kind: 'column', table: 'box', column: 'id' });
  for (const sql of ['insert into crate select 1,la|bel', "insert into crate values (1,'la|bel')", 'insert into crate values (1,sh|elf)'])
    assert.equal(here(sql), null, sql);
  assert.equal(marked('insert into crate values(1,la|bel)', data), null);
});

test('a quoted reference retains the spelling the driver stored; unquoted references follow the database', () => {
  const lower = { name: 'stock', columns: [{ name: 'a' }, { name: 'A' }] };
  const upper = { name: 'STOCK', columns: [{ name: 'A' }] };
  const pg = { dialect: 'postgresql', database: 'public', tables: [lower, upper] };
  const h2 = { ...pg, dialect: 'h2', database: 'PUBLIC' };
  assert.deepEqual(marked('select * from public.St|ock', pg), { kind: 'table', table: 'stock', schema: 'public' });
  assert.deepEqual(marked('select * from public.St|ock', h2), { kind: 'table', table: 'STOCK', schema: 'PUBLIC' });
  assert.deepEqual(marked('select "x"."A|" from "stock" as "x"', h2), { kind: 'column', table: 'stock', column: 'A' });
  assert.deepEqual(marked('select "x".A| from "stock" as "x"', pg), { kind: 'column', table: 'stock', column: 'a' });
  assert.equal(marked('select x.A| from "stock" as "x"', h2), null);
  assert.equal(marked('select * from "St|ock"', pg), null);
  assert.equal(marked('select * from "PUBLIC".St|ock', pg), null);
  assert.deepEqual(marked('select * from sto|ck', { ...h2, naming: { fold: 'lower' } }), { kind: 'table', table: 'stock' });
  const mysql = { dialect: 'mysql', database: 'shop', tables: [upper], tableNameCaseSensitive: true };
  assert.equal(marked('update stock set a| = 1', mysql), null);
  assert.equal(marked('update SHOP.STO|CK set a = 1', mysql), null);
  assert.deepEqual(marked('update STOCK set a| = 1', mysql), { kind: 'column', table: 'STOCK', column: 'A' });
  const lite = { dialect: 'sqlite', tables: [{ ...lower, name: 'Äpfel' }] };
  assert.equal(marked('select * from äp|fel', lite), null);
  assert.deepEqual(marked('select * from ÄP|FEL', lite), { kind: 'table', table: 'Äpfel' });
});

test('only SQLite editor commands can use the already typed names at an unfinished write target', () => {
  const data = { ...catalog, dialect: 'sqlite' };
  const here = sql => editorObjectAt(sql.replace('|', ''), sql.indexOf('|'), data);
  for (const sql of ['select 1; update cr|ate set', 'update cr|ate', 'delete from cr|ate where ', 'insert into cr|ate(']) {
    assert.deepEqual(here(sql), { kind: 'table', table: 'crate' }, sql);
    assert.equal(marked(sql, data), null, sql);
  }
  for (const sql of ['update crate set la|bel =', 'update crate set la|bel = (', 'insert into crate(la|bel,']) {
    assert.deepEqual(here(sql), { kind: 'column', table: 'crate', column: 'label' }, sql);
    assert.equal(marked(sql, data), null, sql);
  }
  for (const sql of ['update crate set la|bel = (select', 'update crate set id = la|bel +',
    'update crate set id = |', 'insert into crate(la|bel, /*', 'delete from other.cr|ate where'])
    assert.equal(here(sql), null, sql);
});

test('SQLite can open a physical table under a CTE name, without binding its columns or treating it as a source usage', () => {
  const data = { ...catalog, dialect: 'sqlite' };
  const here = sql => editorObjectAt(sql.replace('|', ''), sql.indexOf('|'), data);
  const cte = 'with crate as (select 1 as id) select * from cr|ate';
  assert.deepEqual(here(cte), { kind: 'table', table: 'crate', local: true });
  assert.equal(marked(cte, data), null);
  assert.equal(here('with crate as (select 1 as id) select la|bel from crate'), null);
  assert.equal(here('with temp as (select 1 as id) select * from te|mp'), null);
  assert.equal(here('select i|d from crate a, box b'), null);
  for (const sql of ['select la|bel from crate a, crate b', 'select la|bel from crate, crate']) {
    assert.deepEqual(here(sql), { kind: 'column', table: 'crate', column: 'label' });
    assert.equal(marked(sql, data), null);
  }
});
