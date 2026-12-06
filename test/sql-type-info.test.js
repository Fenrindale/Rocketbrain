'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeSql } = require('../src/db/sql-analysis');
const { typeInfoAt } = require('../src/db/sql-type-info');

const catalog = { database: 'app', tables: [{ name: 'people', columns: [
  { name: 'id', type: 'bigint', nullable: false },
  { name: 'name', type: 'varchar(100)', nullable: true }
] }], views: [], coverage: { tables: 'loaded', columns: 'loaded' } };
const analyze = source => analyzeSql(source, catalog, { dialect: 'mysql', catalogComplete: true });

test('Type Info uses the bound column type and reports nullability', () => {
  const source = 'SELECT p.name FROM people p';
  const info = typeInfoAt(analyze(source), source.indexOf('name') + 2);
  assert.deepEqual(info, { text: 'varchar(100) (nullable)', kind: 'column',
    name: 'name', provenance: 'catalog' });
});

test('Type Info reads literals and a selected function result without guessing argument types', () => {
  const source = "SELECT COUNT(*), 2.5, 'word' FROM people";
  const model = analyze(source);
  assert.equal(typeInfoAt(model, source.indexOf('COUNT') + 2)?.text, 'integer');
  assert.equal(typeInfoAt(model, source.indexOf('2.5') + 1)?.text, 'decimal');
  assert.equal(typeInfoAt(model, source.indexOf("'word'") + 2)?.text, 'string');
  assert.equal(typeInfoAt(model, source.indexOf('COUNT(') + 6), null);
});

test('Type Info refuses comments, table aliases and unresolved types', () => {
  const source = 'SELECT p.unknown FROM people p -- 42';
  const model = analyze(source);
  assert.equal(typeInfoAt(model, source.indexOf('unknown') + 2), null);
  assert.equal(typeInfoAt(model, source.indexOf('p.unknown')), null);
  assert.equal(typeInfoAt(model, source.indexOf('42') + 1), null);
  const adjacent = "SELECT 'word' -- comment";
  assert.equal(typeInfoAt(analyze(adjacent), adjacent.indexOf('--')), null);
});
