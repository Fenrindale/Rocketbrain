'use strict';

// Cancel in a session of MySQL or MariaDB (docs/desktop-05930-mysql-cancel.md): the statement ends on the server and the session stays.
const test = require('node:test');
const assert = require('node:assert/strict');
const { MysqlService } = require('../src/db/mysql');
const { schemaServer } = require('./helpers/schema-server');

const config = { host: 'localhost', port: 3306, user: 'reader', password: 'never-log-this', database: 'app' };
const kills = server => server.asked.filter(sql => /^KILL/.test(sql)), until = async ready => { for (let turn = 0; turn < 400; turn++) { if (ready()) return; await new Promise(done => setTimeout(done, 5)); } assert.fail('It did not come.'); };
async function open(t, options, begin = { readOnly: false }) {
  const server = schemaServer({ app: [] }, options), service = new MysqlService(config, server); t.after(() => service.dispose());
  await service.openSession('one', begin); const [own] = server.connections;
  return { server, service, own, runs: () => until(() => own.waiting), state: () => service.getSessionState('one') };
}
const silent = { answer: sql => /^\s*(?:SELECT SLEEP|UPDATE|CALL)/.test(sql) ? 'nothing' : undefined };

test('Cancel ends the statement on the server and leaves the session with its open transaction', async t => {
  const { server, service, own, runs, state } = await open(t, silent);
  await service.begin({ sessionId: 'one' }); const { connectionId } = state();
  const pending = service.query('UPDATE shelf SET room = 1 WHERE id = 1', { sessionId: 'one' }), next = service.query('SELECT 2', { sessionId: 'one' });
  const ended = assert.rejects(pending, error => { assert.deepEqual([error.code, error.state.connected, error.state.inTransaction, error.state.outcomeUnknown], ['ROCKETBRAIN_CANCELLED', true, true, false]); assert.match(error.message, /^The statement was cancelled\. A table without transactions/u); return true; });
  const left = assert.rejects(next, { code: 'ROCKETBRAIN_CANCELLED', message: /before execution/u }); await runs(); await service.cancel('one'); await service.cancel('one'); await Promise.all([ended, left]);
  assert.deepEqual([kills(server), own.isDestroyed, state().needsReconnect, state().connectionId], [['KILL QUERY 7'], false, false, connectionId], 'a second Cancel asks for nothing more');
  assert.equal((await service.query('SELECT 3', { sessionId: 'one' })).rows.length, 1); await service.commit({ sessionId: 'one' }); assert.equal(state().inTransaction, false);
  // The connection that sent it is gone.
  assert.deepEqual(server.connections.map(connection => connection.isDestroyed), [false, true]);
});

test('a write that was done before the server heard of Cancel is told as done, and a read is not', async t => {
  let end; const { service, state } = await open(t, { wait: sql => /^(?:UPDATE|SELECT 4)/.test(sql) ? new Promise(done => { end = done; }) : undefined, answer: sql => sql.startsWith('KILL') ? (end(), undefined) : undefined });
  const pending = service.query('UPDATE shelf SET room = 1 WHERE id = 1', { sessionId: 'one' }); await until(() => end); await service.cancel('one'); assert.equal((await pending).state.connected, true);
  end = undefined; const read = assert.rejects(service.query('SELECT 4', { sessionId: 'one' }), { code: 'ROCKETBRAIN_CANCELLED', message: 'The statement was cancelled.' }); await until(() => end); await service.cancel('one'); await read; assert.equal(state().needsReconnect, false);
});

test('where the server takes no second connection the session is closed, and a write has no known outcome', async t => {
  const { service, own, runs, state } = await open(t, { answer: sql => /^UPDATE/.test(sql) ? 'nothing' : sql.startsWith('KILL') ? Object.assign(Error('You are not owner of thread 7'), { code: 'ER_KILL_DENIED_ERROR' }) : undefined });
  const ended = assert.rejects(service.query('UPDATE shelf SET room = 1 WHERE id = 1', { sessionId: 'one' }), { code: 'ROCKETBRAIN_CANCELLED', message: /did not confirm .* its outcome is not known\. Reconnect explicitly\.$/u });
  await runs(); await service.cancel('one'); await ended; assert.deepEqual([own.isDestroyed, state().needsReconnect, state().outcomeUnknown], [true, true, true]);
});

test('closing a console and disconnecting its data source end the statement as well', async t => {
  const { server, service, own, runs } = await open(t, silent), second = service.openSession('two', { readOnly: true });
  const closed = assert.rejects(service.query('CALL work()', { sessionId: 'one', direct: true }), { code: 'ROCKETBRAIN_SESSION_CLOSED' }); await second; await runs(); await service.closeSession('one'); await closed;
  assert.deepEqual([kills(server), own.isDestroyed], [['KILL QUERY 7'], true]); assert.throws(() => service.getSessionState('one'));
  const other = server.connections[1], gone = assert.rejects(service.query('SELECT SLEEP(100)', { sessionId: 'two' }), { code: 'ROCKETBRAIN_CLOSED' }); await until(() => other.waiting); await service.dispose(); await gone;
  assert.deepEqual([kills(server), server.connections.every(connection => connection.isDestroyed)], [['KILL QUERY 7', 'KILL QUERY 8'], true]);
});

test('a script stops at the statement that was cancelled and keeps its session', async t => {
  const { server, service, runs, state } = await open(t, silent), review = await service.previewScript('SELECT 1; SELECT SLEEP(100); SELECT 3', { sessionId: 'one' }), stop = new AbortController();
  const pending = service.runScript({ reviewId: review.reviewId, cancellation: stop.signal }); await runs(); stop.abort(); const result = await pending;
  assert.deepEqual([result.state, result.statements.map(({ status }) => status), kills(server), state().needsReconnect], ['cancelled', ['completed', 'failed', 'not-run'], ['KILL QUERY 7'], false]);
});
