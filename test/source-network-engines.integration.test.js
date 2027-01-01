'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createH2DialogAdapter } = require('../src/db/h2-dialog-adapter');
const { createHSQLDBDialogAdapter } = require('../src/db/hsqldb-dialog-adapter');
const { createDerbyDialogAdapter } = require('../src/db/derby-dialog-adapter');
const { createJdbcSources } = require('../src/db/live/jdbc-source');
const { createSourceNetwork } = require('../src/db/source-network');
const { createSshTunnels } = require('../src/db/ssh-tunnels');
const { createSshConfigurations } = require('../src/remote/ssh-configurations');
const { engineSentenceOf, saidBy } = require('../src/db/jdbc-safe-error');
const { startJavaDatabase } = require('./helpers/java-database-server');
const { testAuthority } = require('./helpers/test-authority');
const { memento, secret, secretStorage, startSshServer, until } = require('./helpers/ssh-server');

// Real servers of H2, HSQLDB and Derby behind a real SSH server. Their names are known to the SSH server only, and no other computer trusts their authority.
const javaHome = process.env.ROCKETBRAIN_JDBC_JAVA_HOME;
const h2 = process.env.ROCKETBRAIN_H2_TEST_JAR, hsqldb = process.env.ROCKETBRAIN_HSQLDB_TEST_JAR, derby = process.env.ROCKETBRAIN_DERBY_TEST_LIB;
const needs = (...values) => javaHome && values.every(Boolean) ? false : 'Provide the drivers and a JDK.';
const NAME = 'db.example.test', OTHER = 'other.example.test';

async function world(t, kind, jars, { tls = false } = {}) {
  // What was started last ends first: the database has its files until it is gone.
  const ends = [], after = work => { ends.unshift(work); };
  t.after(async () => { for (const end of ends) await end(); });
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-network-')), password = secret(), sshPassword = secret(), authority = testAuthority();
  after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }));
  const file = async (name, text) => { const at = path.join(folder, name); await fs.writeFile(at, text); return at; };
  const issued = authority.issue({ subject: NAME, names: [NAME] }), ca = await file('ca ก.pem', authority.cert), otherCa = await file('other-ca.pem', testAuthority().cert);
  const certificate = tls ? { cert: await file('server.pem', issued.cert), key: await file('server.key', issued.key) } : {};
  const database = await startJavaDatabase({ javaHome, kind, jars, folder: path.join(folder, 'data'), password, ...certificate });
  after(() => database.close());
  const server = await startSshServer({ users: { me: { password: sshPassword } }, names: { [NAME]: database.port, [OTHER]: database.port, localhost: database.port, '10.20.30.40': database.port } });
  after(() => server.close());
  const state = memento(), secrets = secretStorage(), ssh = createSshConfigurations({ state, secrets, askHostKey: async () => true }), configuration = randomUUID();
  await ssh.apply({ rows: [{ id: configuration, host: '127.0.0.1', port: server.port, user: 'me' }], secrets: { [configuration]: sshPassword } });
  const tunnels = createSshTunnels({ configurations: ssh }), network = createSourceNetwork({ state, secrets, tunnels, configurations: ssh });
  const sources = createJdbcSources({ getJavaHome: () => javaHome });
  after(async () => { await sources.dispose(); await tunnels.dispose(); });
  const id = randomUUID(), tunnel = { on: true, configuration, localPort: 0 };
  return { after, folder, password, sshPassword, database, server, state, secrets, ssh, tunnels, network, sources, id, ca, otherCa, tunnel, asked: [],
    options: { state, isTrusted: () => true, getJavaHome: () => javaHome, approve: async () => true, routed: network.routed } };
}
const BOOKS = [['1', 'One'], ['2', 'Two']];
const messageOf = error => [error.message, engineSentenceOf(error), saidBy(error)].filter(Boolean).join('\n');

for (const [kind, jars, make, open] of [
  ['h2', [h2], createH2DialogAdapter, 'run'], ['hsqldb', [hsqldb], createHSQLDBDialogAdapter, 'run'],
  ['derby', derby && ['derbytools', 'derby', 'derbyshared', 'derbynet'].map(name => path.join(derby, `${name}.jar`)), createDerbyDialogAdapter, 'openSession']
]) test(`${kind} is reached through an SSH tunnel by everything that connects, and goes on after the tunnel broke`, { skip: needs(...jars || [undefined]), timeout: 170000 }, async t => {
  const w = await world(t, kind, jars), { network, sources, server, tunnels, id } = w;
  const adapter = make({ ...w.options, ...(open === 'run' ? { run: sources.run } : { open: sources.openSession }), approveSource: async source => { w.asked.push(source); return true; } });
  w.after(() => adapter.dispose());
  const password = kind === 'hsqldb' ? '' : w.password;
  const profile = { id, name: 'Books', connectionType: 'remote', host: NAME, port: 5000, database: 'books', user: kind === 'derby' ? 'APP' : 'SA', jar: jars[0] };
  // Test Connection with settings of the window that nobody kept yet.
  await assert.rejects(adapter.test({ profile, password }));
  assert.equal(server.forwards.length, 0);
  assert.ok((await network.trying(id, { settings: { tunnel: w.tunnel } }, () => adapter.test({ profile, password }))).serverVersion);
  assert.deepEqual([server.forwards, network.get(id).tunnel.on, tunnels.count()], [[`${NAME}:5000`], false, 0]);
  const saved = await adapter.save({ profile });
  await network.set(id, { tunnel: w.tunnel }, { engine: kind });
  await adapter.openSaved({ id, revision: saved.revision, password });
  // The connected source holds its tunnel, and the console joins it.
  assert.deepEqual([tunnels.count(), server.connections()], [1, 1]);
  const session = adapter.session(id), index = session.objects.findIndex(object => object.name === 'BOOKS');
  const route = adapter.consoleRoute({ id, revision: saved.revision }), source = sources.source({ engine: kind, ...route }), lost = [];
  assert.ok(route.credential.url.includes(`${NAME}:5000`), 'the source keeps the real address');
  const connection = await source.connect({});
  connection.onLost(error => lost.push(error));
  const rows = async from => (await from.run('SELECT ID, TITLE FROM BOOKS ORDER BY ID')).results[0].rows;
  assert.deepEqual(await rows(connection), BOOKS);
  const target = { profileId: id, revision: saved.revision, connectionId: session.connectionId, objectIndex: index, object: session.objects[index] };
  assert.deepEqual((await adapter.objectRequest(target).load()).rows, BOOKS);
  assert.equal(server.connections(), 1);
  server.interrupt();
  await until(() => lost.length, 'the word of the tunnel');
  assert.deepEqual([lost[0].code, connection.closed()], ['ROCKETBRAIN_SSH', true]);
  await assert.rejects(connection.run('VALUES 1'), { code: 'ROCKETBRAIN_SSH' });
  await connection.close();
  // Database Explorer and the next console open it again.
  assert.deepEqual((await adapter.objectRequest(target).load()).rows, BOOKS);
  const again = await source.connect({});
  assert.deepEqual(await rows(again), BOOKS);
  assert.deepEqual([server.connections(), tunnels.count()], [1, 1]);
  await again.close();
  assert.equal(tunnels.count(), 1);
  await adapter.closeSaved(id);
  await until(() => server.connections() === 0 && tunnels.count() === 0, 'the end of the tunnel');
  // The SSH server knows this address, but there is no database.
  server.names[NAME] = undefined;
  const nowhere = await adapter.openSaved({ id, revision: saved.revision, password }).catch(error => error);
  assert.match(messageOf(nowhere), /The SSH server could not connect to db\.example\.test:5000/u);
  assert.equal(tunnels.count(), 0);
  for (const text of [w.state.dump(), messageOf(nowhere)]) for (const hidden of [w.sshPassword, password].filter(Boolean)) assert.ok(!text.includes(hidden));
});

test('H2 on this name of the SSH server is not made read-only for the others there', { skip: needs(h2), timeout: 120000 }, async t => {
  const w = await world(t, 'h2', [h2]), { network, sources, id } = w;
  const adapter = createH2DialogAdapter({ ...w.options, run: sources.run, approveSource: async () => true });
  w.after(() => adapter.dispose());
  const profile = { id, name: 'Books', connectionType: 'remote', host: 'localhost', port: 5000, database: 'books', user: 'SA', jar: h2 };
  await network.set(id, { tunnel: w.tunnel }, { engine: 'h2' });
  const saved = await adapter.save({ profile });
  await adapter.openSaved({ id, revision: saved.revision, password: w.password });
  const connection = await sources.source({ engine: 'h2', ...adapter.consoleRoute({ id, revision: saved.revision }) }).connect({});
  w.after(() => connection.close());
  assert.equal((await connection.run("INSERT INTO BOOKS VALUES (3, 'Three')")).results[0].updated, 1);
});

for (const [kind, jars, make, open, modes] of [
  ['h2', [h2], createH2DialogAdapter, 'run', { 'verify-ca': [true, false, true] }], ['hsqldb', [hsqldb], createHSQLDBDialogAdapter, 'run', { 'verify-full': [true, false, false] }],
  ['derby', derby && ['derbytools', 'derby', 'derbyshared', 'derbynet'].map(name => path.join(derby, `${name}.jar`)), createDerbyDialogAdapter, 'openSession', { require: [true, true, true], 'verify-ca': [true, false, true] }]
]) test(`${kind} with SSL through a tunnel checks what its mode says`, { skip: needs(...jars || [undefined]), timeout: 170000 }, async t => {
  const w = await world(t, kind, jars, { tls: true }), { network, sources, id } = w;
  const adapter = make({ ...w.options, ...(open === 'run' ? { run: sources.run } : { open: sources.openSession }), approveSource: async () => true });
  w.after(() => adapter.dispose());
  const password = kind === 'hsqldb' ? '' : w.password;
  const attempt = (host, tls) => network.trying(id, { settings: { tunnel: w.tunnel, tls } }, () => adapter.test({ profile: { id, name: 'Books', connectionType: 'remote', host, port: 5000, database: 'books', user: kind === 'derby' ? 'APP' : 'SA', jar: jars[0] }, password }))
    .then(() => true, error => { t.diagnostic(`${kind} ${host} ${JSON.stringify(tls.mode)}: ${messageOf(error).split('\n').at(-1).slice(0, 200)}`); return false; });
  for (const [mode, [right, wrongAuthority, wrongName]] of Object.entries(modes)) {
    assert.equal(await attempt(NAME, { mode, ca: w.ca }), right, `${mode} with the right authority`);
    assert.equal(await attempt(NAME, { mode, ca: w.otherCa }), wrongAuthority, `${mode} with another authority`);
    assert.equal(await attempt(OTHER, { mode, ca: w.ca }), wrongName, `${mode} with another name`);
  }
  assert.equal(await attempt(NAME, { mode: '' }), false, 'without SSL');
  if (kind === 'hsqldb') await assert.rejects(network.trying(id, { settings: { tunnel: w.tunnel, tls: { mode: 'verify-full', ca: w.ca } } }, async () => network.way(id, 'jdbc:hsqldb:hsql://10.20.30.40:9001/books')), /Enter the name of the server as Host\.$/u);
});
