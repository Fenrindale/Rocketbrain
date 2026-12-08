'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareSubqueryAsCte } = require('../src/db/sql-subquery-cte');

test('extracts one top-level derived SELECT without changing its alias or surrounding SQL', () => {
  const source = "-- leading comment\nSELECT d.id FROM (SELECT id FROM items WHERE flag = 'FROM (SELECT no)') AS d WHERE d.id > 2;";
  const caret = source.indexOf('SELECT id') + 4;
  const prepared = prepareSubqueryAsCte(source, { start: caret, end: caret });
  assert.ok(prepared);
  const plan = prepared.plan('filtered_items');
  assert.equal(plan.preview,
    "-- leading comment\nWITH filtered_items AS (SELECT id FROM items WHERE flag = 'FROM (SELECT no)')\n" +
    "SELECT d.id FROM filtered_items AS d WHERE d.id > 2;");
  assert.deepEqual(plan.changes.map(change => [change.start, change.end]),
    [[source.indexOf('SELECT d.id'), source.indexOf('SELECT d.id')],
      [source.indexOf('(SELECT id'), source.indexOf(') AS d') + 1]]);
});

test('accepts a full derived-table selection and chooses a free default name', () => {
  const source = 'SELECT * FROM (SELECT id FROM t) x JOIN (SELECT id FROM y) z ON x.id=z.id';
  const start = source.indexOf('(SELECT id'), end = source.indexOf(') x') + 1;
  const prepared = prepareSubqueryAsCte(source, { start, end });
  assert.ok(prepared);
  assert.match(prepared.plan(prepared.suggested).preview, /^WITH extracted_cte AS \(SELECT id FROM t\)\nSELECT \* FROM extracted_cte x JOIN/);
  assert.equal(prepareSubqueryAsCte(source, { start: source.indexOf('SELECT *'), end: source.indexOf('SELECT *') }), null);
  const occupied = 'SELECT extracted_cte FROM (SELECT id FROM t) x';
  const cursor = occupied.indexOf('SELECT id');
  assert.equal(prepareSubqueryAsCte(occupied, { start: cursor, end: cursor }).suggested, 'extracted_cte_2');
});

test('rejects ambiguous, nested, non-derived, multi-statement and malformed SQL', () => {
  const cases = [
    ['SELECT * FROM (SELECT 1) x, (SELECT 2) y', 0],
    ['SELECT * FROM t WHERE id IN (SELECT id FROM x)', 32],
    ['SELECT * FROM (SELECT 1) x; SELECT * FROM y', 23],
    ['SELECT * FROM (SELECT 1) x /* unterminated', 23],
    ["SELECT * FROM (SELECT 'unterminated) x", 23],
    ['UPDATE t SET x = (SELECT 1)', 21],
    ['SELECT * FROM (SELECT 1) WHERE x = 1', 23],
    ['SELECT * FROM (SELECT 1;) x', 23]
  ];
  for (const [source, initial] of cases) {
    const caret = Math.min(initial, source.length);
    assert.equal(prepareSubqueryAsCte(source, { start: caret, end: caret }), null, source);
  }
});

test('refuses duplicate and reserved CTE names without modifying the source', () => {
  const source = 'SELECT x.id FROM (SELECT id FROM t) AS x';
  const cursor = source.indexOf('SELECT id');
  const prepared = prepareSubqueryAsCte(source, { start: cursor, end: cursor });
  assert.ok(prepared);
  for (const name of ['x', 'SELECT', 'a b', 'a'.repeat(65)]) assert.throws(() => prepared.plan(name));
  assert.equal(prepared.plan('ct').preview, 'WITH ct AS (SELECT id FROM t)\nSELECT x.id FROM ct AS x');
});
