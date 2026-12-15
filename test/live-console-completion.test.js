'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { liveCompletions } = require('../src/db/live/console-completion');

const column = (name, type) => ({ name, type });
const catalog = { database: 'public', tables: [
  { name: 'orders', kind: 'table', columns: [column('id', 'int4'), column('Customer', 'text'), column('total', 'numeric')] },
  { name: 'people', kind: 'table', columns: [column('id', 'int4'), column('name', 'text')] }],
views: [{ name: 'order_totals', kind: 'view', columns: [column('total', 'numeric')] }] };
// `|` is the caret.
const at = (sql, dialect = 'postgresql') => liveCompletions(sql.replace('|', ''), sql.indexOf('|'), { dialect, catalog });
const labels = (sql, dialect) => at(sql, dialect).map(item => item.label);

test('tables and views follow FROM and JOIN, also after a comma', () => {
  assert.deepEqual(labels('select * from |'), ['orders', 'people', 'order_totals']);
  assert.deepEqual(labels('select * from orders o join pe|'), ['people']);
  assert.deepEqual(labels('select * from orders, p|'), ['people']);
});

test('the columns of a table come from its alias or its name, and are quoted where the engine needs it', () => {
  assert.deepEqual(at('select o.| from orders o').map(item => item.insertText), ['id', '"Customer"', 'total']);
  assert.deepEqual(at('select orders.cu| from orders', 'sqlserver').map(item => item.insertText), ['Customer']);
  assert.deepEqual(labels('select "o".t| from orders "o"'), ['total']);
  assert.deepEqual(labels('select public.ord| '), ['orders', 'order_totals']);
  assert.deepEqual(labels('select missing.| from orders o'), []);
});

test('elsewhere the columns of the statement come first, then aliases, tables and words', () => {
  const found = at('select 1; select t| from orders ord');
  assert.deepEqual(found.map(item => [item.label, item.kind]), [['total', 'column'], ['TABLE', 'keyword'], ['THEN', 'keyword']].filter(([label]) => found.some(item => item.label === label)));
  assert.deepEqual(labels('select * from orders ord where or|'), ['ord', 'orders', 'order_totals', 'ORDER BY', 'OR']);
  assert.equal(labels('update people set |').includes('name'), true);
  // The other statement's table is not used.
  assert.equal(labels('select * from people; select | from orders').includes('name'), false);
});

test('nothing is offered inside strings, comments and dollar quotes', () => {
  for (const sql of ["select 'or|' from orders", 'select 1 -- or|', 'select /* or| */ 1', 'do $$ begin or| end $$', "select 'or|"]) assert.deepEqual(labels(sql), [], sql);
  assert.notDeepEqual(labels("select 'a', or| from orders"), []);
});
