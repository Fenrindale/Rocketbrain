'use strict';

// The rows of the Services window (src/db/services-rows.js). What the original shows is written down in docs/desktop-05880-services.md.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { serviceRows, offReasons, createServiceMemory } = require('../src/db/services-rows');

const sources = [{ id: 'pg', name: 'live.pg', engine: 'postgresql' }, { id: 'my', name: 'live.mysql', engine: 'mysql' }, { id: 'idle', name: 'idle', engine: 'h2' }];
const client = (name, more = {}) => ({ id: name, kind: 'console', name: `${name} [live.pg]`, uri: `file:///${name}.sql`, log: `log-${name}`, ...more });
const session = (id, clients, more = {}) => ({ id, sourceId: 'pg', kind: 'console', connected: true, autocommit: true, clients, ...more });
const done = (log, elapsedMs, more = {}) => ({ clientId: `log-${log}`, status: 'done', timestamp: '2027-01-01T03:00:00.000Z', finishedAt: '2027-01-01T03:00:09.000Z', elapsedMs, ...more });
const outline = rows => rows.map(source => [source.name, source.sessions.map(item => [item.name, item.time ?? '', item.clients.map(one => [one.name, one.time ?? ''])])]);

test('sources stand by name and without a session not at all, and a new session comes to the top', () => {
  const memory = createServiceMemory(), one = session('s1', [client('console')]), two = session('s2', [client('console_1')]);
  serviceRows({ sources, sessions: [one], memory });
  const rows = serviceRows({ sources, sessions: [one, two, session('s3', [client('console', { name: 'console [live.mysql]' })], { sourceId: 'my' })], memory });
  assert.deepEqual(rows.map(row => [row.name, row.sessions.map(item => item.id)]), [['live.mysql', ['s3']], ['live.pg', ['s2', 's1']]]);
  assert.deepEqual(rows[1].sessions.map(item => item.clients[0].name), ['console_1', 'console'], 'the name of the source is not said again');
});

test('a session has the time of the last statement of its clients, or since when one runs', () => {
  const both = session('s1', [client('console'), client('console_1')]);
  assert.deepEqual(outline(serviceRows({ sources, sessions: [both], entries: [done('console', 1356), done('console_1', 39, { finishedAt: '2027-01-01T03:01:00.000Z' })] })),
    [['live.pg', [['console', '39 ms', [['console', '1 s 356 ms'], ['console_1', '39 ms']]]]]]);
  const [{ sessions: [running] }] = serviceRows({ sources, sessions: [both], entries: [done('console', 5), { clientId: 'log-console', status: 'running', timestamp: '2027-01-01T03:02:00.000Z' }] });
  assert.deepEqual([running.busy, running.since, running.time, running.clients[0].since], [true, '2027-01-01T03:02:00.000Z', undefined, '2027-01-01T03:02:00.000Z']);
});

test('a commit and the end of the connection take the time away', () => {
  const own = session('s1', [client('console')]);
  assert.deepEqual(outline(serviceRows({ sources, sessions: [own], entries: [done('console', 5), { clientId: 'log-console', status: 'note', message: 'transaction committed' }] })), [['live.pg', [['console', '', [['console', '']]]]]]);
  assert.deepEqual(outline(serviceRows({ sources, sessions: [{ ...own, connected: false }], entries: [done('console', 5)] })), [['live.pg', [['console', '', [['console', '']]]]]]);
});

test('an open console without a connection is there, and gets its session in the same place', () => {
  const [{ sessions: [waiting] }] = serviceRows({ sources, waiting: [{ uri: 'file:///console.sql', sourceId: 'pg', name: 'console [live.pg]' }] });
  assert.deepEqual([waiting.name, waiting.connected, waiting.clients.map(one => one.uri)], ['console', false, ['file:///console.sql']]);
  assert.equal(offReasons(waiting).mode, 'The session is not connected.');
});

test('a renamed session is named behind its clients, until it is gone', () => {
  const memory = createServiceMemory(), own = session('s1', [client('console')]);
  memory.turnOf('s1'); memory.rename('s1', 'loads');
  const [{ sessions: [renamed] }] = serviceRows({ sources, sessions: [own], memory });
  assert.deepEqual([renamed.name, renamed.clients[0].name, renamed.clients[0].note], ['loads', 'console', '[session: loads]']);
  serviceRows({ sources, sessions: [], memory });
  assert.equal(serviceRows({ sources, sessions: [own], memory })[0].sessions[0].name, 'console');
});

test('what a session cannot do says why', () => {
  const names = reasons => Object.keys(reasons).sort();
  assert.deepEqual(names(offReasons({ connected: true })), ['cancel', 'commit', 'rollback']);
  assert.deepEqual(names(offReasons({ connected: true, busy: true })), ['close', 'commit', 'delete', 'mode', 'rollback', 'switch']);
  assert.deepEqual(names(offReasons({ connected: true, inTransaction: true })), ['cancel', 'mode', 'switch']);
  assert.deepEqual(names(offReasons({ connected: false })), ['cancel', 'commit', 'mode', 'rollback', 'switch']);
});

test('a console that gets or loses its connection keeps its place and the name it was given', () => {
  const memory = createServiceMemory(), waiting = name => ({ uri: `file:///${name}.sql`, sourceId: 'pg', name }), order = rows => rows[0].sessions.map(item => [item.id, item.name]);
  serviceRows({ sources, waiting: [waiting('console')], memory });
  assert.deepEqual(order(serviceRows({ sources, waiting: [waiting('console'), waiting('console_1')], memory })).map(([id]) => id), ['waiting:file:///console_1.sql', 'waiting:file:///console.sql']);
  assert.deepEqual(order(serviceRows({ sources, sessions: [session('s1', [client('console')])], waiting: [waiting('console_1')], memory })).map(([id]) => id), ['waiting:file:///console_1.sql', 's1'], 'connected, and still below');
  memory.rename('s1', 'loads');
  assert.deepEqual(order(serviceRows({ sources, waiting: [waiting('console'), waiting('console_1')], memory }))[1], ['waiting:file:///console.sql', 'loads']);
  // Another session is another row, also for the same console.
  serviceRows({ sources, sessions: [session('s2', [client('console')])], memory });
  assert.deepEqual(order(serviceRows({ sources, sessions: [session('s3', [client('console')]), session('s4', [client('console_1')])], memory })), [['s4', 'console_1'], ['s3', 'console']]);
});
