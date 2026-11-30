'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { availableObjects, limits, searchDatabaseRows } = require('../src/db/row-search');

const sample = {
  database: 'case`schema',
  tables: [{ name: 'rows`quoted', kind: 'table', columns: [
    { name: 'id', type: 'bigint unsigned', primaryKey: true },
    { name: 'my`value', type: 'varchar(50)' },
    { name: 'payload', type: 'blob' }
  ] }, { name: 'unselected', kind: 'table', columns: [{ name: 'text', type: 'text' }] }],
  views: [{ name: 'stale', kind: 'view', columns: [{ name: 'text', type: 'text' }] }],
  refresh: { staleObjects: [{ name: 'stale' }] }
};

test('full-text row search uses exact observable objects, literal parameters and bounded value previews', async () => {
  const term = 'hello%_\\\'world';
  const statements = [];
  assert.deepEqual(availableObjects(sample).map(item => item.name), ['rows`quoted', 'unselected']);
  const result = await searchDatabaseRows(async (sql, values, bound) => {
    statements.push(sql);
    assert.match(sql, /FROM `case``schema`\.`rows``quoted` WHERE LOCATE\(/);
    assert.doesNotMatch(sql, /payload|unselected|LIKE|hello/);
    assert.deepEqual(values, [term, term]);
    assert.equal(bound.maxRows, limits.matchesPerColumn + 1);
    assert.ok(bound.timeoutMs > 0 && bound.timeoutMs <= limits.queryMs);
    return { rows: sql.includes('`my``value`') ? [[`prefix-${term}`, '14070927918091717167']] : [] };
  }, sample, { term, tables: ['rows`quoted'] }, () => {});
  assert.equal(statements.length, 2);
  assert.equal(result.rowCount, 1);
  assert.deepEqual(result.rows[0], ['case`schema', 'rows`quoted', 'my`value', '{"id":"14070927918091717167"}', `prefix-${term}`]);
  assert.equal(result.warningCount, 0);
});

test('row search rejects stale or invented tables and blank terms before running a query', async () => {
  const query = () => assert.fail('invalid scope must never reach the server');
  await assert.rejects(searchDatabaseRows(query, sample, { term: 'ok', tables: ['stale'] }, () => {}), /current database/);
  await assert.rejects(searchDatabaseRows(query, sample, { term: ' \t' }, () => {}), /characters/);
  await assert.rejects(searchDatabaseRows(query, sample, { term: 'valid' }, () => { throw Error('stale session'); }), /stale session/);
  assert.deepEqual(availableObjects({ ...sample, database: 'mysql' }), []);
});

test('row search reports extra matches and unavailable columns without broadening the scope', async () => {
  let attempt = 0;
  const result = await searchDatabaseRows(async () => {
    if (++attempt === 1) throw Error('not visible to the current account');
    return { rows: Array.from({ length: limits.matchesPerColumn + 1 }, () => ['value', '88']) };
  }, sample, { term: 'value', tables: ['rows`quoted'] }, () => {});
  assert.equal(attempt, 2);
  assert.equal(result.coverage.unavailable, 1);
  assert.equal(result.coverage.searchedColumns, 1);
  assert.equal(result.rowCount, limits.matchesPerColumn);
  assert.equal(result.warningCount, 1);
  assert.equal(result.truncated, true);
});
