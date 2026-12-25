'use strict';

// A read-only console does not write, whatever its driver makes of Connection.setReadOnly (helpers/driver-engine.js).

const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { mayWrite } = require('../src/db/live/read-only');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { driverEngine, ENGINES } = require('./helpers/driver-engine');

const MESSAGE = 'This console is read-only. Enable read/write mode explicitly before changing data.', all = 'SELECT id, label FROM box ORDER BY id';
const before = ['1|one', '2|two', '3|three'], insert = "INSERT INTO box VALUES (4, 'four')", at = { sessionId: 'a' };

async function consoleOf(t, dialect, readOnly) {
  const engine = driverEngine(t, dialect), service = new LiveConsoleService(engine.source);
  t.after(() => service.dispose());
  await service.openSession('a', { readOnly });
  return { engine, service };
}

for (const dialect of Object.keys(ENGINES)) for (const auto of [true, false]) test(`${dialect}: a read-only console refuses changes with autocommit ${auto ? 'on' : 'off'}, and takes them after it was made writable`, async t => {
  const { engine, service } = await consoleOf(t, dialect, false), own = !ENGINES[dialect].keepsReadOnly;
  if (!auto) await service.setAutocommit(false, at);
  assert.equal((await service.setReadOnly(true, at)).readOnly, true);
  assert.equal(service.getSessionState('a').autocommit, auto);
  engine.sent.length = 0;
  await assert.rejects(service.query(insert, at), own ? { code: 'ROCKETBRAIN_READ_ONLY', message: MESSAGE } : /readonly/u);
  await assert.rejects(service.query('DELETE FROM box', at), own ? { message: MESSAGE } : /WHERE|readonly/u);
  if (own) assert.deepEqual(engine.sent, [], 'nothing reaches the driver');
  await assert.rejects(service.submitRows([{ sql: insert, line: insert }], at), { code: 'ROCKETBRAIN_READ_ONLY', message: MESSAGE });
  if (own) await assert.rejects(service.readRows(insert, at, () => {}), { message: MESSAGE });
  assert.equal((await service.query(all, at)).rowCount, 3);
  await service.rollback(at);
  assert.deepEqual(engine.stored(all), before);
  assert.equal((await service.setReadOnly(false, at)).readOnly, false);
  await service.query(insert, at);
  if (!auto) await service.commit(at);
  assert.equal(engine.stored(all).length, 4);
});

for (const dialect of Object.keys(ENGINES)) test(`${dialect}: a console of a read-only data source opens, reads and does not write`, async t => {
  const { engine, service } = await consoleOf(t, dialect, true);
  assert.equal(service.getSessionState('a').readOnly, true);
  assert.equal((await service.query(all, at)).rowCount, 3);
  await assert.rejects(service.query(insert, at));
  assert.deepEqual(engine.stored(all), before);
  // Also on the connection that comes after a lost one.
  engine.connections[0].end();
  await assert.rejects(service.query(insert, at));
  assert.equal(engine.connections.length, 2);
  assert.deepEqual(engine.stored(all), before);
});

test('a SQLite file that was opened for reading only can be written after the console was made writable', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-read-only-')), file = path.join(folder, 'box.sqlite'), db = new DatabaseSync(file);
  db.exec('CREATE TABLE box(id INTEGER PRIMARY KEY, label TEXT)'); db.close();
  const service = new LiveConsoleService(createSqliteSource({ file }));
  t.after(async () => { await service.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  await service.openSession('a', { readOnly: true });
  await assert.rejects(service.query(insert, at), /readonly/u);
  assert.equal((await service.setReadOnly(false, at)).readOnly, false);
  assert.equal((await service.query(insert, at)).affectedRows, 1);
  await service.setReadOnly(true, at);
  await assert.rejects(service.query('DELETE FROM box', at), /readonly/u);
});

test('a connection that cannot be made for another reason is not tried a second time', async t => {
  const engine = driverEngine(t, 'duckdb'); let tries = 0;
  const service = new LiveConsoleService({ ...engine.source, connect: async () => { tries++; throw Error('The file is in use.'); } });
  t.after(() => service.dispose());
  await assert.rejects(service.openSession('a', { readOnly: true }), /in use/u);
  assert.equal(tries, 1);
});

test('the driver keeps the console read-only when it cannot be made writable', async t => {
  const { engine, service } = await consoleOf(t, 'hsqldb', true);
  engine.before = name => { if (name === 'readonly false') throw Error('The database is read-only.'); };
  await assert.rejects(service.setReadOnly(false, at), error => error.message === 'The database is read-only.' && error.state.readOnly);
  assert.equal(service.getSessionState('a').readOnly, true);
});

test('the isolation level can be chosen with autocommit off, where the question about the state begins a transaction', async t => {
  const { engine, service } = await consoleOf(t, 'postgresql', false);
  await service.setAutocommit(false, at);
  engine.sent.length = 0;
  await service.setTransactionIsolation(8, { ...at, selection: 'explicit' });
  assert.deepEqual(engine.sent, ['autocommit true', 'isolation', 'autocommit false']);
  assert.equal(service.getSessionState('a').transactionIsolationSelection, 'explicit');
});

test('what may change the database is told from what only reads', () => {
  const judged = (dialect, expected, ...list) => { for (const sql of list) assert.equal(mayWrite(sql, dialect), expected, `${dialect}: ${sql}`); };
  judged('h2', false, 'SELECT 1;', '-- insert\nselect * from box', "SELECT 'drop table box; delete'", 'SELECT * FROM box FOR UPDATE', 'SET SCHEMA depot', 'SET @n = 1', 'SHOW TABLES', 'SCRIPT', 'EXPLAIN DELETE FROM box', 'COMMIT', 'SELECT 1; SELECT 2');
  judged('h2', true, insert, 'TRUNCATE TABLE box', 'SELECT 1; DROP TABLE box', 'SET CACHE_SIZE 1', 'CALL tidy()', 'EXPLAIN ANALYZE DELETE FROM box', "SCRIPT TO 'copy.sql'", 'MERGE INTO box VALUES (1, 2)', '');
  judged('postgresql', false, 'BEGIN', 'BEGIN READ WRITE', 'START TRANSACTION', 'TABLE box', 'VALUES (1)', "SELECT replace('a', 'b', 'c')", 'SET search_path TO depot', 'WITH a AS (SELECT 1) SELECT * FROM a');
  judged('postgresql', true, 'SELECT * INTO other FROM box', 'WITH a AS (DELETE FROM box RETURNING *) SELECT * FROM a', 'EXPLAIN (ANALYZE) UPDATE box SET id = 1', 'DO $$ begin end $$', 'CALL tidy()', 'VACUUM');
  judged('duckdb', false, 'FROM box', 'SUMMARIZE box', 'DESCRIBE box', "PRAGMA table_info('box')", 'USE depot');
  judged('duckdb', true, "COPY box TO 'box.csv'", "ATTACH 'other.db'", 'CREATE TABLE other AS FROM box');
  judged('oracle', false, 'SELECT 1 FROM dual', "ALTER SESSION SET nls_date_format = 'YYYY'");
  judged('oracle', true, 'BEGIN tidy; END;', 'ALTER TABLE box ADD n NUMBER');
  judged('sqlserver', false, 'DECLARE @n int = 1 SELECT @n', 'USE depot', 'SET NOCOUNT ON');
  judged('sqlserver', true, 'SELECT 1 DROP TABLE box', 'BEGIN TRAN DELETE FROM box WHERE id = 1', 'DECLARE @n int EXEC tidy', 'SET NOCOUNT ON DELETE FROM box');
});
