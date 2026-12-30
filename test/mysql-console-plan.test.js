'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MysqlService } = require('../src/db/mysql');

// Keep the real session queue and transaction bookkeeping, with a server
// that reports a schema different from the one in the saved profile.
function consoleServer(engine = 'mysql') {
  const db = new MysqlService({ host: '127.0.0.1', port: 3306, user: 'fixture', database: 'books' });
  const session = db._session('default'), calls = [];
  Object.assign(session, { connectionId: 47, connection: { destroy() {} }, connected: true, database: 'archive',
    readOnly: false, temporaryNames: true, schemaRevision: 3 });
  const options = { sessionId: session.id, expectedConnectionId: 47, expectedDatabase: 'archive', expectedSchemaRevision: 3 };
  const server = { db, session, options, calls, state: 2, id: 47 };
  db._createConnection = () => { throw Error('Unexpected new login'); };
  db._metadataQuery = async () => { throw Error('Unexpected metadata query'); };
  db._control = async (active, sql) => {
    assert.equal(active, session);
    calls.push(sql);
    if (sql === 'START TRANSACTION READ ONLY') server.state |= 0x2001;
    else if (sql === 'ROLLBACK') server.state &= ~0x2001;
    else assert.equal(sql, 'DO 0');
    return { serverStatus: server.state };
  };
  db._stream = async (active, sql, params, { maxRows, timeoutMs }, mayWrite) => {
    assert.equal(active, session);
    assert.deepEqual(params, []);
    assert.equal(mayWrite, false);
    calls.push(sql);
    if (sql.startsWith('SELECT @@SESSION.sql_mode')) {
      const version = engine === 'mariadb' ? '11.4.8-MariaDB' : '8.4.13';
      return { rows: [['ANSI_QUOTES', version, 'archive', server.id]] };
    }
    assert.equal(maxRows, 1);
    assert.ok(timeoutMs > 0 && timeoutMs <= 10000);
    assert.equal(server.state & 0x2001, 0x2001);
    if (server.answer) return server.answer(sql);
    return { rows: [[sql.includes('FORMAT=TREE') ? '-> Table scan on shelf' : '{"query_block":{"table":{"table_name":"shelf"}}}']] };
  };
  return server;
}
const query = 'select * from shelf';
const plans = server => server.calls.filter(sql => /^(?:EXPLAIN|ANALYZE)/.test(sql));

for (const engine of ['mysql', 'mariadb']) {
  test(`${engine} estimate and measurement use the selected console and restore its idle state`, async () => {
    const server = consoleServer(engine), { db, options, session } = server;
    const estimated = await db.explainQueryPlan(query, options);
    assert.equal(estimated.engine, engine);
    assert.equal(estimated.database, 'archive');
    const actual = await db.measureQueryPlan(query, { ...options, confirmed: true });
    assert.equal(actual.engine, engine);
    assert.equal(actual.measured, true);
    assert.equal(actual.database, 'archive');
    assert.deepEqual(plans(server), ['EXPLAIN FORMAT=JSON\n' + query,
      (engine === 'mysql' ? 'EXPLAIN ANALYZE FORMAT=TREE' : 'ANALYZE FORMAT=JSON') + '\n' + query]);
    assert.equal(server.calls.filter(sql => sql === 'ROLLBACK').length, 2);
    assert.equal(session.temporaryNames, true);
    assert.equal(session.connectionId, 47);
    assert.equal(session.autocommit, true);
    assert.equal(session.inTransaction, false);
    assert.equal(session.readOnly, false);
  });
}

test('a stale connection, schema or returned server thread cannot run the selected plan', async () => {
  const server = consoleServer(), { db, options } = server;
  for (const stale of [{ expectedConnectionId: 46 }, { expectedDatabase: 'books' }, { expectedSchemaRevision: 1 },
    { expectedConnectionId: undefined }, { sessionId: undefined }]) {
    await assert.rejects(db.explainQueryPlan(query, { ...options, ...stale }), /console|connection/i);
  }
  server.id++;
  await assert.rejects(db.explainQueryPlan(query, options), /connection/i);
  assert.deepEqual(plans(server), []);
  assert.ok(!server.calls.includes('START TRANSACTION READ ONLY'));
});

test('reject profile writes, missing confirmation and unsupported formats before dispatch', async () => {
  const server = consoleServer('mariadb'), { db, options } = server;
  await assert.rejects(db.measureQueryPlan(query, options), /approve/i);
  await assert.rejects(db.measureQueryPlan('delete from shelf', { ...options, confirmed: true }), /read-only/i);
  await assert.rejects(db.explainQueryPlan('SELECT 1; SELECT 2', options), /one statement/i);
  await assert.rejects(db.explainQueryPlan(query, { ...options, format: 'tree' }), /MySQL/);
  assert.deepEqual(plans(server), []);
});

test('do not end or replace a transaction already open in the console', async () => {
  const server = consoleServer(), { db, options, session } = server;
  session.inTransaction = true;
  server.state = 3;
  await assert.rejects(db.measureQueryPlan(query, { ...options, confirmed: true }), /transaction/i);
  assert.deepEqual(plans(server), []);
  assert.ok(session.inTransaction);
  assert.ok(!server.calls.some(sql => /START TRANSACTION|COMMIT|ROLLBACK/.test(sql)));
});

test('a failed, truncated or cancelled plan cannot leave a transaction it began', async () => {
  for (const reason of ['failed', 'truncated', 'cancelled', 'stale']) {
    const server = consoleServer(), { db, options, session } = server;
    const cancellation = { isCancellationRequested: false };
    let stale = false;
    server.answer = () => {
      if (reason === 'failed') throw Error('Server refused plan');
      if (reason === 'cancelled') cancellation.isCancellationRequested = true;
      if (reason === 'stale') stale = true;
      return { rows: [['{"query_block":{}}']], truncated: reason === 'truncated' };
    };
    await assert.rejects(db.explainQueryPlan(query, { ...options, cancellation,
      assertCurrent: () => { if (stale) throw Error('Document changed'); } }), /refused|plan|cancelled|changed/i);
    assert.equal(plans(server).length, 1);
    assert.equal(server.calls.at(-1), 'ROLLBACK');
    assert.ok(session.connected && !session.inTransaction);
  }
});

test('cancellation while queued never interrupts the preceding console statement', async () => {
  const server = consoleServer(), { db, options, session } = server;
  let finish;
  session.queue = new Promise(resolve => { finish = resolve; });
  const cancellation = { isCancellationRequested: false };
  const waiting = db.explainQueryPlan(query, { ...options, cancellation });
  cancellation.isCancellationRequested = true;
  finish();
  await assert.rejects(waiting, /cancelled/i);
  assert.deepEqual(server.calls, []);
  assert.equal(session.connected, true);
});

test('a MySQL iterator that returns rows after KILL QUERY cannot turn a timeout into success', async () => {
  const { EventEmitter } = require('node:events');
  const { db, session } = consoleServer(), response = new EventEmitter();
  session.connection.query = () => response;
  let release;
  db._interrupt = (activeSession, active) => {
    assert.equal(activeSession, session);
    active.killing = new Promise(resolve => { release = resolve; });
    response.emit('fields', [{ name: 'EXPLAIN' }]);
    response.emit('result', ['-> Table scan on shelf']);
    response.emit('end');
    setImmediate(release);
  };
  await assert.rejects(db._executeStream(session, 'EXPLAIN ANALYZE SELECT * FROM shelf', [],
    { maxRows: 1, timeoutMs: 10 }, false, { category: 'query', plan: true }), { code: 'ROCKETBRAIN_TIMEOUT' });
  assert.equal(session.active, null);
  assert.equal(session.connected, true);
});

test('cancellation during cleanup finishes rollback and suppresses the captured result', async () => {
  const { db, options, session } = consoleServer(), control = db._control;
  const cancellation = { isCancellationRequested: false };
  db._control = async (current, sql) => {
    if (sql === 'ROLLBACK') cancellation.isCancellationRequested = true;
    return control(current, sql);
  };
  await assert.rejects(db.explainQueryPlan(query, { ...options, cancellation }), { code: 'ROCKETBRAIN_CANCELLED' });
  assert.equal(session.inTransaction, false);
  assert.equal(session.connected, true);
});

test('a plan is discarded if its console changed during rollback', async () => {
  const { db, options, session } = consoleServer(), control = db._control;
  db._control = async (current, sql) => {
    const reply = await control(current, sql);
    if (sql === 'ROLLBACK') current.schemaRevision++;
    return reply;
  };
  await assert.rejects(db.explainQueryPlan(query, options), /connection or schema changed/);
  assert.equal(session.inTransaction, false);
  assert.equal(session.cancelPlan, undefined);
});
