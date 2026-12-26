'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createCockroachDialogAdapter } = require('../src/db/cockroach-dialog-adapter');
const { createDerbyDialogAdapter } = require('../src/db/derby-dialog-adapter');
const { keepSession } = require('../src/db/kept-session');
const { safeJdbcError, withoutPassword } = require('../src/db/jdbc-safe-error');
const { createJdbcSource } = require('../src/db/live/jdbc-source');

const lost = () => Object.assign(Error('gone'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '08006' });
const gone = () => Object.assign(Error('The JDBC session closed before the operation completed.'), { code: 'ROCKETBRAIN_JDBC_DRIVER' });

/** A server that can go away. Its sessions end like those of the worker: the first reading hears it from the driver, the later ones from the process. */
function server() {
  const at = { up: true, made: 0, closed: 0, sent: [] };
  at.connect = async () => {
    if (!at.up) throw Object.assign(Error('refused'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '08001' });
    const number = ++at.made, own = at.life = { alive: true, ended: false }; let left = false;
    return { catalog: { number }, ended: () => own.ended, async close() { if (!left) at.closed++; left = true; },
      async run(request) {
        at.sent.push([number, request.operation]);
        await null;
        if (own.ended) throw gone();
        if (!own.alive) { own.ended = true; throw lost(); }
        return { number };
      } };
  };
  at.restart = () => { at.life.alive = false; at.up = true; };
  return at;
}

test('a kept connection is made again when the server came back, once for all the rows that were read together', async () => {
  const at = server(), session = await keepSession(at.connect);
  assert.deepEqual(await session.run({ operation: 'describe' }), { number: 1 });
  at.restart();
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => session.run({ operation: 'describe' }))), [{ number: 2 }, { number: 2 }, { number: 2 }]);
  assert.deepEqual([at.made, at.closed], [2, 1]);
  await session.close();
  assert.equal(at.closed, 2);
});

test('while the server is away each reading tells it, and the first one afterwards connects', async () => {
  const at = server(), session = await keepSession(at.connect);
  at.life.alive = false; at.up = false;
  await assert.rejects(session.run({ operation: 'query' }), { sqlState: '08001' });
  await assert.rejects(session.run({ operation: 'query' }), { sqlState: '08001' });
  at.up = true;
  assert.deepEqual(await session.run({ operation: 'query' }), { number: 2 });
  await session.close();
});

test('a password that the server does not take any more is sent once, not for each row', async () => {
  const at = server(); let tries = 0, right = true;
  const session = await keepSession(async () => { tries++; if (!right) throw Object.assign(Error('refused'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '28000', vendorCode: 28000 }); return at.connect(); });
  right = false; at.restart();
  for (let row = 0; row < 3; row++) await assert.rejects(session.run({ operation: 'describe' }), { sqlState: '28000' });
  assert.equal(tries, 2);
  await session.close();
});

test('an error of the statement, a cancelled reading and a closed source connect nobody again', async () => {
  const at = server(), session = await keepSession(at.connect), stop = new AbortController();
  const run = at.life; stop.abort(); run.alive = false;
  await assert.rejects(session.run({ operation: 'query', signal: stop.signal }), { sqlState: '08006' });
  assert.equal(at.made, 1);
  const other = await keepSession(async () => ({ catalog: {}, async run() { throw Object.assign(Error('no table'), { sqlState: '42X05' }); }, async close() {} }));
  await assert.rejects(other.run({ operation: 'query' }), { sqlState: '42X05' });
  await session.close();
  await assert.rejects(session.run({ operation: 'query' }));
  assert.equal(at.made, 1);
});

test('a source that is closed while it connects again leaves no connection behind', async () => {
  const at = server(), session = await keepSession(at.connect);
  at.restart();
  const reading = session.run({ operation: 'query' });
  reading.catch(() => {});
  await null; await null; await null;
  await session.close();
  await assert.rejects(reading);
  assert.equal(at.made, at.closed);
});

test('what the process of the consoles hands on is told as the driver says it, without the password', async () => {
  const refused = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DATABASE', sqlState: '08001', vendorCode: 0 });
  assert.equal(safeJdbcError(refused('Connection to 127.0.0.1:5432 refused.')), '[08001] Connection to 127.0.0.1:5432 refused.');
  assert.equal(safeJdbcError(Object.assign(Error('This statement gives no rows.'), { code: 'ROCKETBRAIN_DATABASE' })),
    'The JDBC operation did not complete. Review the driver and connection settings.', 'only what an engine said is shown as its sentence');
  assert.equal(safeJdbcError(Object.assign(Error('failed'), { code: 'ROCKETBRAIN_JDBC_SOURCE', connectionDiagnostic: { code: 'ROCKETBRAIN_JDBC_TIMEOUT' } })), 'The JDBC operation reached its time limit.', 'an own driver that waited too long');
  const source = createJdbcSource({ engine: 'x', profile: {}, credential: { url: 'jdbc:x://h/d', user: 'u', password: 'long(secret)' }, getJavaHome: () => '',
    start: async () => ({ closed: () => false, async close() {}, async connect({ credential }) { throw refused(`Cannot log in with u and ${credential.password}`); } }) });
  const told = await source.connect({}).catch(error => error);
  assert.equal(told.message, 'Cannot log in with u and ***');
  assert.doesNotMatch(told.stack, /secret/u);
  assert.equal(withoutPassword('ab')('ab about cab, ab.'), '*** about cab, ***.', 'a short one stands alone');
  assert.equal(withoutPassword('')('as it is'), 'as it is');
});

for (const [name, create, driverClass, profile, connection] of [
  ['Derby', createDerbyDialogAdapter, 'org.apache.derby.client.ClientAutoloadedDriver', { connectionType: 'remote', host: 'localhost', port: 1527, database: 'shop' }, { product: 'Apache Derby', version: '10.17', schema: 'READER', catalog: '' }],
  ['CockroachDB', createCockroachDialogAdapter, 'org.postgresql.Driver', { connectionType: 'default', host: 'localhost', port: 26257, database: 'shop', schema: 'READER', authMode: 'no-auth', tlsMode: 'loopback' }, { product: 'PostgreSQL', version: '16', schema: 'READER', catalog: 'shop' }]
]) test(`the tables of a ${name} source open again after its server came back, without connecting by hand`, async () => {
  const values = new Map(), jar = path.resolve(name === 'Derby' ? 'derbytools.jar' : 'driver.jar'), objects = [{ catalog: connection.catalog, schema: 'READER', name: 'ORDERS', kind: 'TABLE' }];
  let made = 0, alive;
  const adapter = create({ state: { get: key => values.get(key), async update(key, value) { values.set(key, value); } }, getJavaHome: () => path.resolve('jdk'), approve: async () => true, approveSource: async () => true,
    inspect: async (file, driver, _signal, libraries = []) => ({ jar: file, driverClass: driver ?? driverClass, sha256: 'a'.repeat(64), size: 1000, classpathFingerprint: 'b'.repeat(64), libraries: libraries.map(item => ({ jar: item, sha256: 'c'.repeat(64), size: 1000 })) }),
    async open() { const own = alive = { is: true }; made++;
      return { catalog: { connection, objects, truncated: false }, async close() {}, async run({ operation }) { if (!own.is) throw lost(); return operation === 'query' ? { rows: [['CockroachDB CCL v25']] } : { columns: [], made }; } }; } });
  const row = await adapter.save({ profile: { id: randomUUID(), name: 'Shop', user: name === 'Derby' ? 'READER' : 'root', jar, ...profile } });
  const opened = await adapter.openSaved({ id: row.id, revision: row.revision, password: '' }), table = { ...opened, objectIndex: 0, object: opened.objects[0] };
  assert.equal((await adapter.describeObject(table)).made, 1);
  alive.is = false;
  assert.equal((await adapter.describeObject(table)).made, 2);
  assert.equal(adapter.session().connectionId, opened.connectionId, 'the rows of Database Explorer stay as they are');
  await adapter.dispose();
});

test('a Derby source that is connected twice at the same time keeps one connection', async () => {
  const values = new Map(), jar = path.resolve('derbytools.jar'), open = new Set();
  const adapter = createDerbyDialogAdapter({ state: { get: key => values.get(key), async update(key, value) { values.set(key, value); } }, getJavaHome: () => path.resolve('jdk'), approve: async () => true, approveSource: async () => true,
    inspect: async (file, driver, _signal, libraries = []) => ({ jar: file, driverClass: driver, sha256: 'a'.repeat(64), size: 1000, classpathFingerprint: 'b'.repeat(64), libraries: libraries.map(item => ({ jar: item, sha256: 'c'.repeat(64), size: 1000 })) }),
    async open() { const own = {}; open.add(own); await new Promise(resolve => setImmediate(resolve));
      return { catalog: { connection: { product: 'Apache Derby', version: '10.17', schema: 'APP', catalog: '' }, objects: [], truncated: false }, async run() {}, async close() { open.delete(own); } }; } });
  const row = await adapter.save({ profile: { id: randomUUID(), name: 'Shop', user: 'app', jar, connectionType: 'remote', host: 'localhost', port: 1527, database: 'shop' } });
  await Promise.all([1, 2].map(() => adapter.openSaved({ id: row.id, revision: row.revision, password: '' })));
  assert.equal(open.size, 1);
  await adapter.closeSaved();
  assert.equal(open.size, 0);
  await adapter.dispose();
});
