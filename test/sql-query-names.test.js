'use strict';

// Quick Documentation of a name the statement makes itself: src/db/sql-query-names.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { aliasPage, queryColumnAt } = require('../src/db/sql-query-names');
const { objectScript } = require('../src/db/sql-object-scope');
const { catalogObjectAt } = require('../src/db/sql-catalog-object');
const { namedObject } = require('../src/db/sql-name-documentation');
const columns = (...names) => names.map(name => ({ name, type: 'int' }));
const catalog = (dialect = 'mysql', more = {}) => ({ dialect, database: 'home', tables: [{ name: 'shelf', columns: columns('id', 'label') }, { name: 'book', columns: columns('id', 'shelf_id', 'title') }], views: [{ name: 'labels', columns: columns('label') }], ...more });
/** The place of the mark | in a text. */
const marked = (text, ...rest) => { const at = text.indexOf('|'); return [text.replace('|', ''), at, ...rest]; };
const alias = (text, dialect) => { const page = aliasPage(...marked(text, catalog(dialect))); return page && [page.heading.join(' '), page.code]; };
const column = (text, own = catalog()) => { const [sql, at] = marked(text), parsed = objectScript(sql, own); assert.equal(catalogObjectAt(sql, at, own, parsed), null, text); const found = queryColumnAt(parsed, at, own); return found && `${found.table}.${found.column}`; };

test('a WITH query and a subquery tell of their own text', () => {
  const low = "low as (select id from shelf where label = 'low')";
  for (const dialect of ['mysql', 'sqlite', 'postgresql', 'oracle', 'sqlserver']) {
    assert.deepEqual(alias(`with ${low} select id from lo|w`, dialect), ['alias low', low], dialect);
    assert.deepEqual(alias(`with l|${low.slice(1)} select id from low`, dialect), ['alias low', low], dialect);
    assert.deepEqual(alias('select x.id from (select id from shelf) |x', dialect), ['alias x', '(select id from shelf) x'], dialect);
  }
  assert.deepEqual(alias(`with ${low} select lo|w.id from low`), ['alias low', low]); assert.deepEqual(alias('select |x.id from (select id from shelf) x'), ['alias x', '(select id from shelf) x']);
  assert.deepEqual(alias('with a as (select 1 n), b as (select n from |a) select * from b'), ['alias a', 'a as (select 1 n)'], 'inside the next one');
  for (const text of ['select id from |shelf', 'select |id from shelf', 'select s.id from shelf |s', 'select |s.id from shelf s', `with ${low} select id from home.lo|w`, `with ${low} select l|.id from low l`, `with ${low} select |id from low`, 'select 1 |', '|']) assert.equal(alias(text), undefined, text);
  assert.equal(aliasPage(undefined, 0), undefined);
});

test('a column that comes through a subquery is that of the table below it', () => {
  for (const [text, found] of [['with low as (select id from shelf) select |id from low', 'shelf.id'], ['select x.|id from (select id from shelf) x', 'shelf.id'], ['select x.|n from (select label as n from shelf) x', 'shelf.label'],
    ['with low (a, b) as (select id, label from shelf) select |b from low', 'shelf.label'], ['with a as (select * from book), b as (select title t from a) select |t from b', 'book.title'], ['select x.|label from (select s.*, b.title from shelf s, book b) x', 'shelf.label'],
    ['select x.|title from (select s.label, b.* from shelf s join book b on true) x', 'book.title'], ['select x.|id from (select id from shelf union select id from book) x', 'shelf.id'], ['select |label from (select label from labels) v', 'labels.label'],
    ['with recursive up as (select id from shelf union all select id from up) select |id from up', 'shelf.id']]) assert.equal(column(text), found, text);
  // A value, a name nobody knows, and a loop of names.
  for (const text of ['select x.|n from (select count(*) n from shelf) x', 'select x.|missing from (select id from shelf) x', 'select x.|id from (select id from nowhere) x', 'select x.|id from (select n.*, s.id from nowhere n, shelf s) x', 'with a as (select id from a) select |id from a', 'select |a.id from (select id from shelf) a', 'with low (a) as (select *, 1 from shelf) select |a from low'])
    assert.equal(column(text), undefined, text);
});

test('a column that several tables have is that of the first one in FROM', () => {
  assert.equal(column('select |id from shelf s join book b on s.id = b.shelf_id'), 'shelf.id'); assert.equal(column('select |id from book, shelf'), 'book.id'); assert.equal(column('select title from book b join shelf s on |id = 1'), 'book.id');
  assert.equal(column('select |id from nowhere, shelf'), undefined, 'the first table was not read'); assert.equal(column('select |id from book, shelf', catalog('mysql', { views: [{ name: 'book', columns: columns('id') }] })), undefined, 'two objects of one name');
  const [sql, at] = marked('select |id from book b join shelf s on s.id = b.shelf_id'); assert.deepEqual(namedObject(sql, at, { ...catalog(), sqlMode: [] }), { kind: 'column', schema: 'home', table: 'book', tableKind: 'table', name: 'id' });
});
