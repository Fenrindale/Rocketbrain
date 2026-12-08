'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { resolveManagedConsoleStatement } = require('../src/db/sql-console-resolve-mode');

const settings = { startSchema: 'app', dialect: 'mysql', sqlMode: [] };
const atLastSelect = (sql, mode = 'Script', overrides = {}) =>
  resolveManagedConsoleStatement(sql, sql.lastIndexOf('SELECT') + 8, { ...settings, mode, ...overrides });

test('Playground keeps the starting schema while Script applies successive preceding USE statements', () => {
  const sql = 'USE other; SELECT 1; USE information_schema; SELECT * FROM SCHEMATA;';
  const start = sql.lastIndexOf(';', sql.lastIndexOf('SELECT')) + 1;
  assert.deepEqual(atLastSelect(sql, 'Playground'), {
    state: 'resolved', statement: { start, end: sql.length }, schema: 'app', usedUse: false
  });
  assert.deepEqual(atLastSelect(sql), {
    state: 'resolved', statement: { start, end: sql.length },
    schema: 'information_schema', usedUse: true
  });
  const first = resolveManagedConsoleStatement(sql, sql.indexOf('SELECT') + 8, { ...settings, mode: 'Script' });
  assert.equal(first.schema, 'other');
  assert.equal(resolveManagedConsoleStatement('USE other;SELECT 1;', 10,
    { ...settings, mode: 'Script' }).schema, 'other');
});

test('comments and strings containing USE are inert; quoted identifiers retain their actual names', () => {
  const decoys = "-- USE false_schema\nSELECT 'USE false_schema' AS note; # USE ignored\nSELECT 2;";
  assert.equal(atLastSelect(decoys).schema, 'app');
  const quoted = '/* USE false_schema */ USE `quoted``schema`; SELECT * FROM t;';
  assert.equal(atLastSelect(quoted).schema, 'quoted`schema');
  assert.equal(atLastSelect(quoted, 'Playground').schema, 'app');
  assert.equal(atLastSelect('USE "double quoted"; SELECT * FROM t;', 'Script',
    { sqlMode: ['ANSI_QUOTES'] }).schema, 'double quoted');
});

test('malformed or incomplete USE and uncertain boundaries never guess a schema', () => {
  for (const sql of [
    'USE a, b; SELECT * FROM t;', 'USE (a); SELECT * FROM t;',
    'USE missing SELECT * FROM t;', 'SELECT 1;; SELECT * FROM t;',
    'UPDATE t SET x=1; SELECT * FROM t;', "SELECT 'unterminated; SELECT * FROM t;"
  ]) assert.equal(atLastSelect(sql).state, 'unknown', sql);
  assert.equal(atLastSelect('USE a, b; SELECT * FROM t;', 'Playground').schema, 'app');
  assert.equal(atLastSelect('UPDATE t SET x=1; SELECT * FROM t;', 'Playground').schema, 'app');
});

test('the helper has bounded inputs and accepts only the current supported statement kinds', () => {
  const sql = 'SELECT 1;';
  for (const mode of ['Playground', 'Script']) {
    assert.equal(resolveManagedConsoleStatement(sql, 1, { ...settings, mode }).state, 'resolved');
    assert.equal(resolveManagedConsoleStatement('CALL work();', 1, { ...settings, mode }).state, 'resolved');
    assert.equal(resolveManagedConsoleStatement('DELETE FROM t;', 1, { ...settings, mode }).state, 'unknown');
  }
  assert.equal(resolveManagedConsoleStatement(sql, -1, { ...settings, mode: 'Script' }).state, 'unknown');
  assert.equal(atLastSelect('SELECT 1;'.repeat(101)).state, 'unknown');
  assert.equal(atLastSelect('SELECT ' + 'x'.repeat(128 * 1024)).state, 'unknown');
});
