'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogObjectAt } = require('../src/db/sql-catalog-object');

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
  assert.equal(at('delete from crate;', 'crate'), null);
  assert.equal(catalogObjectAt('select id from crate;', 16, undefined), null);
});

test('a column named with its schema and table is that column, unless the table has an alias or another schema', () => {
  const catalog = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id' }] }] }, at = (sql, offset) => catalogObjectAt(sql, offset, catalog);
  assert.deepEqual(at('select main.crate.id from main.crate', 18), { kind: 'column', schema: 'main', table: 'crate', column: 'id' });
  assert.deepEqual(at('select main.crate.id from crate', 18), { kind: 'column', table: 'crate', column: 'id' });
  assert.equal(at('select main.crate.id from main.crate c', 18), null);
  assert.equal(at('select other.crate.id from main.crate', 19), null);
});
