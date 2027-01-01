'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createPrivateKey, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createJdbcProfiles } = require('../src/db/jdbc-profiles');
const { engineSentenceOf, saidBy } = require('../src/db/jdbc-safe-error');
const { createJdbcSources } = require('../src/db/live/jdbc-source');
const { createSourceNetwork } = require('../src/db/source-network');
const { createSshTunnels } = require('../src/db/ssh-tunnels');
const { createSshConfigurations } = require('../src/remote/ssh-configurations');
const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture');
const { testAuthority } = require('./helpers/test-authority');
const { memento, secret, secretStorage, sshKey, startSshServer, until } = require('./helpers/ssh-server');

// A real PostgreSQL with SSL behind a real SSH server (docs/desktop-05780-ssh-tunnels.md). The names of the server are known to the SSH server only: what
// answers here has come through the tunnel.
const javaHome = process.env.ROCKETBRAIN_JDBC_JAVA_HOME, bin = process.env.ROCKETBRAIN_POSTGRES_TEST_BIN, jar = process.env.ROCKETBRAIN_POSTGRES_TEST_JAR;
const skip = javaHome && bin && jar ? false : 'Provide PostgreSQL, its driver and a JDK.';
const NAME = 'db.example.test', OTHER = 'other.example.test', ADDRESS = '10.20.30.40', SSH_USER = 'reader-ก', ROLE = 'leser_ก', CERTIFIED = 'certified';
/** The driver refuses a private key that another account of this computer can read, as a file in a folder for temporary files often is. */
const onlyMine = file => { if (process.platform === 'win32') execFileSync('icacls.exe', [file, '/inheritance:r', '/grant:r', `${os.userInfo().username}:(F)`], { stdio: 'ignore', windowsHide: true }); else execFileSync('chmod', ['600', file]); };
const messageOf = error => [error.message, engineSentenceOf(error), saidBy(error)].filter(Boolean).join('\n');

async function world(t) {
  const ends = [], after = work => { ends.unshift(work); };
  t.after(async () => { for (const end of ends) await end(); });
  const database = await startPostgreSqlFixture(bin); after(() => database.close());
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-ก-')); after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }));
  const file = async (name, text) => { const at = path.join(folder, name); await fs.writeFile(at, text); return at; };
  const authority = testAuthority(), issued = authority.issue({ subject: NAME, names: [NAME] }), data = path.join(database.folder, 'data'), password = secret(), keyPassword = secret(), passphrase = secret();
  for (const [name, text] of [['server.crt', issued.cert], ['server.key', issued.key], ['root.crt', authority.cert]]) await fs.writeFile(path.join(data, name), text);
  const rules = path.join(data, 'pg_hba.conf');
  await fs.writeFile(rules, `hostssl all ${CERTIFIED} 127.0.0.1/32 scram-sha-256 clientcert=verify-ca\nhost all ${CERTIFIED} 127.0.0.1/32 reject\n${await fs.readFile(rules, 'utf8')}`);
  await database.ownerQuery(`${[ROLE, CERTIFIED].map(role => `CREATE ROLE "${role}" LOGIN PASSWORD '${password}' IN ROLE rb_fixture;`).join('\n')}
    GRANT MAINTAIN ON pilot.events TO rb_fixture;\n    ALTER SYSTEM SET ssl_ca_file = 'root.crt';\nALTER SYSTEM SET ssl = on;\nSELECT pg_reload_conf();`);
  await until(async () => (await database.ownerQuery('SHOW ssl;')).trim() === 'on', 'SSL of the server');
  const client = authority.issue({ subject: CERTIFIED }), locked = authority.issue({ subject: CERTIFIED, passphrase: keyPassword });
  const files = { ca: await file('ca ก.pem', authority.cert), otherCa: await file('other.pem', testAuthority().cert), cert: await file('client ก.pem', client.cert), key: await file('client ก.key', client.key),
    der: await file('client ก.pk8', createPrivateKey(client.key).export({ type: 'pkcs8', format: 'der' })), lockedCert: await file('locked.pem', locked.cert),
    lockedDer: await file('locked.pk8', createPrivateKey({ key: locked.key, passphrase: keyPassword }).export({ type: 'pkcs8', format: 'der', cipher: 'aes-256-cbc', passphrase: keyPassword })) };
  for (const key of [files.key, files.der, files.lockedDer]) onlyMine(key);
  const pair = sshKey('ed25519', { passphrase, cipher: 'aes256-ctr' }), privateKeyPath = await file('id ก', pair.private), { port } = database.route;
  const users = { [SSH_USER]: { key: pair.public } }, names = { [NAME]: port, [OTHER]: port, [ADDRESS]: port }, server = await startSshServer({ users, names }); after(() => server.close());
  const state = memento(), secrets = secretStorage(), asked = [], ssh = createSshConfigurations({ state, secrets, askHostKey: async question => { asked.push(question); return true; } }), configuration = randomUUID();
  const row = { id: configuration, host: '127.0.0.1', port: server.port, user: SSH_USER, authentication: 'key', privateKeyPath };
  await ssh.apply({ rows: [row], secrets: { [configuration]: passphrase } });
  const tunnels = createSshTunnels({ configurations: ssh }), network = createSourceNetwork({ state, secrets, tunnels, configurations: ssh }), sources = createJdbcSources({ getJavaHome: () => javaHome });
  const api = createJdbcProfiles({ state, isTrusted: () => true, getJavaHome: () => javaHome, read: sources.run, isShared: sources.isShared, routed: network.routed });
  after(async () => { api.dispose(); await sources.dispose(); await tunnels.dispose(); });
  const tunnel = { on: true, configuration, localPort: 0 }, route = (host, tls, ca) => ({ host, port: 5432, database: database.route.database, schema: 'pilot', tls, ...(ca && { ca }) });
  const prepare = (name, postgresql, user = ROLE) => api.prepare({ name, jar, driverClass: 'org.postgresql.Driver', user, postgresql, postgresqlGridEditing: true });
  return { after, database, files, server, users, names, state, secrets, ssh, row, tunnels, network, sources, api, tunnel, route, prepare, password, keyPassword, passphrase, asked, hidden: [password, keyPassword, passphrase] };
}

test('PostgreSQL behind an SSH tunnel is checked against its real name, and every kind of connection goes there', { skip, timeout: 175000 }, async t => {
  const w = await world(t), { api, network, server, tunnels, files, tunnel, route, sources, password } = w, said = [];
  // Test Connection of a source that is not kept, for each mode: the right authority, another one, and another name of the server.
  const attempt = async (host, tls, ca) => {
    const plan = await w.prepare(`Try ${randomUUID()}`, route(host, tls, ca));
    return network.trying(plan.id, { settings: { tunnel } }, () => api.testPrepared(plan.id, { user: ROLE, password }, true)).then(() => true, error => { said.push(messageOf(error)); t.diagnostic(`${host} ${tls}: ${said.at(-1).split('\n').at(-1).slice(0, 200)}`); return false; });
  };
  for (const [tls, expected] of Object.entries({ 'verify-full': [true, false, false], 'verify-ca': [true, false, true], require: [true, true, true] })) {
    assert.deepEqual([await attempt(NAME, tls, files.ca), await attempt(NAME, tls, files.otherCa), await attempt(OTHER, tls, files.ca)], expected, tls);
  }
  assert.equal(await attempt(NAME, 'disable'), true);
  assert.equal(await attempt(ADDRESS, 'verify-full', files.ca), false); assert.match(said.at(-1), /cannot check a certificate against the address 10\.20\.30\.40\. Enter the name of the server as Host, or choose the mode Verify CA\./u);
  assert.equal(await attempt(ADDRESS, 'verify-ca', files.ca), true);
  assert.deepEqual([tunnels.count(), w.asked.length, w.asked[0].fingerprint], [0, 1, server.fingerprint], 'the key of the SSH server is asked about once');
  await until(() => server.connections() === 0, 'the end of the trials');

  const plan = await w.prepare('Shop', route(NAME, 'verify-full', files.ca)), { id } = await api.save(plan.id, true);
  await assert.rejects(api.open(id, { url: '', user: ROLE, password }), 'nobody else knows the name');
  await network.set(id, { tunnel }, { engine: 'postgresql' });
  const catalog = await api.open(id, { url: '', user: ROLE, password }), events = catalog.objects.findIndex(item => item.name === 'events');
  assert.ok(events >= 0); assert.deepEqual([tunnels.count(), server.connections()], [1, 1]);
  const consoles = () => sources.source({ engine: 'postgresql', ...api.consoleRoute(id) }), connection = await consoles().connect({}), lost = []; connection.onLost(error => lost.push(error));
  const rows = async (from, sql) => (await from.run(sql)).results[0].rows;
  assert.deepEqual(await rows(connection, 'SELECT current_user::text, (SELECT ssl::text FROM pg_stat_ssl WHERE pid = pg_backend_pid())'), [[ROLE, 'true']]);
  // What makes a process or a connection of its own: columns, queries, plans, a measurement and the grid.
  assert.ok((await api.describe(events)).columns.some(column => column.name === 'amount'));
  assert.equal((await api.query('SELECT id FROM pilot.events ORDER BY id')).rows.length, 2);
  assert.match((await api.estimatePostgreSqlPlan('SELECT id FROM pilot.events')).canonicalSql, /events/u);
  const review = await api.reviewPostgreSqlMeasurement('SELECT id FROM pilot.events'); assert.equal((await api.measurePostgreSqlPlan(review.id, true)).measured, true);
  assert.equal((await api.previewPostgreSqlGrid('events')).rows.length, 2);
  assert.deepEqual([tunnels.count(), server.connections(), new Set(server.forwards).has(`${NAME}:5432`)], [1, 1, true], 'they share one tunnel');

  // The tunnel breaks inside a transaction. The session is told, and what connects next opens it again.
  await connection.run('BEGIN'); server.interrupt(); await until(() => lost.length, 'the word of the tunnel');
  assert.deepEqual([lost[0].code, connection.closed()], ['ROCKETBRAIN_SSH', true]); await assert.rejects(connection.run('SELECT 1'), { code: 'ROCKETBRAIN_SSH' }); await connection.close();
  const again = await consoles().connect({}); assert.deepEqual(await rows(again, 'SELECT count(*)::text FROM pilot.events'), [['2']]);
  assert.match((await api.estimatePostgreSqlPlan('SELECT id FROM pilot.events')).canonicalSql, /events/u); assert.deepEqual([tunnels.count(), server.connections()], [1, 1]); await again.close();

  // Another source with the same configuration, to the same server and to another name of it.
  const second = await api.save((await w.prepare('Second', route(NAME, 'verify-ca', files.ca))).id, true), third = await api.save((await w.prepare('Third', route(OTHER, 'verify-ca', files.ca))).id, true);
  for (const other of [second, third]) { await network.set(other.id, { tunnel }, { engine: 'postgresql' }); await api.open(other.id, { url: '', user: ROLE, password }); }
  assert.equal(tunnels.count(), 2); api.close(id); api.close(third.id); await until(() => tunnels.count() === 1, 'the end of one tunnel');
  assert.equal((await api.query('SELECT id FROM pilot.events', { sourceId: second.id })).rows.length, 2, 'the other source goes on'); api.close(second.id);
  await until(() => tunnels.count() === 0 && server.connections() === 0, 'the end of the tunnels');

  // Another key under the same address: nobody signs in, and the source says why.
  const { port } = server; await server.close(); const impostor = await startSshServer({ users: w.users, names: w.names, port }); w.after(() => impostor.close());
  const refused = await api.open(id, { url: '', user: ROLE, password }).catch(error => error); assert.match(messageOf(refused), /is another one than the one that was accepted\. Nobody signed in/u);
  assert.deepEqual([impostor.signedIn, tunnels.count()], [[], 0]);
  for (const text of [w.state.dump(), messageOf(refused), ...said, JSON.stringify(api.list())]) for (const value of w.hidden) assert.ok(!text.includes(value));
});

test('PostgreSQL gets the certificate of the client through the tunnel', { skip, timeout: 175000 }, async t => {
  const w = await world(t), { api, network, files, tunnel, password, keyPassword } = w, said = [];
  const plan = await w.prepare('Certified', w.route(NAME, 'verify-full', files.ca), CERTIFIED);
  const attempt = (tls, keyPassword) => network.trying(plan.id, { settings: { tunnel, tls }, keyPassword }, () => api.testPrepared(plan.id, { user: CERTIFIED, password }, true)).then(() => true, error => { said.push(messageOf(error)); t.diagnostic(said.at(-1).replaceAll('\n', ' | ').slice(0, 260)); return false; });
  const results = {};
  for (const [name, tls, typed] of [['none', {}], ['pem', { cert: files.cert, key: files.key }], ['der', { cert: files.cert, key: files.der }], ['locked', { cert: files.lockedCert, key: files.lockedDer }, keyPassword], ['wrong password', { cert: files.lockedCert, key: files.lockedDer }, 'not this one']]) results[name] = await attempt(tls, typed);
  assert.deepEqual(results, { none: false, pem: true, der: true, locked: true, 'wrong password': false });
  // The password is kept in the secret storage and only there.
  const { id } = await api.save(plan.id, true); await network.set(id, { tunnel, tls: { cert: files.lockedCert, key: files.lockedDer } }, { engine: 'postgresql', keyPassword });
  assert.ok((await api.open(id, { url: '', user: CERTIFIED, password })).objects.length); assert.equal((await api.query('SELECT id FROM pilot.events')).rows.length, 2);
  for (const text of [w.state.dump(), ...said, JSON.stringify(api.list())]) for (const value of [...w.hidden, 'not this one']) assert.ok(!text.includes(value));
  assert.ok(w.secrets.dump().includes(keyPassword));
});
