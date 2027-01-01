'use strict';

// A MySQL source behind an SSH server and with TLS (docs/desktop-05780-ssh-tunnels.md). Runs with ROCKETBRAIN_DDL_DISPLAY_LIVE=1.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { MysqlService } = require('../src/db/mysql');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { createNativeDumps } = require('../src/db/native-dump');
const { createSourceNetwork } = require('../src/db/source-network');
const { createSshTunnels } = require('../src/db/ssh-tunnels');
const { createSshConfigurations } = require('../src/remote/ssh-configurations');
const { failureOf } = require('../src/db/source-failure');
const { testAuthority } = require('./helpers/test-authority');
const { memento, secret, secretStorage, startSshServer, until } = require('./helpers/ssh-server');

const NAME = 'db.example.test', OTHER = 'other.example.test';

test('mysql: a source is reached through an SSH tunnel by everything that connects, and its TLS modes check what they say', { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async t => {
  const ends = [], after = work => { ends.unshift(work); };
  t.after(async () => { for (const end of ends) await end(); });
  const authority = testAuthority(), issued = authority.issue({ subject: NAME, names: [NAME] }), keySecret = secret(), own = authority.issue({ subject: 'client', passphrase: keySecret });
  const fixture = await require('../scripts/integration-mysql').startMysqlFixture({ tls: { ca: authority.cert, cert: issued.cert, key: issued.key } });
  after(() => fixture.stop());
  // The folder has a letter that is in no code page of Windows.
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-mysql-ก-'));
  after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 3 }));
  const file = async (name, text) => { const at = path.join(folder, name); await fs.writeFile(at, text); return at; };
  const ca = await file('ca.pem', authority.cert), otherCa = await file('other.pem', testAuthority().cert), cert = await file('client.pem', own.cert), key = await file('client.key', own.key);
  const { port, user, password, database } = fixture.config, sshPassword = secret();
  const server = await startSshServer({ users: { me: { password: sshPassword } }, names: { [NAME]: port, [OTHER]: port, '10.20.30.40': port } });
  after(() => server.close());
  const state = memento(), secrets = secretStorage(), ssh = createSshConfigurations({ state, secrets, askHostKey: async () => true }), configuration = randomUUID();
  await ssh.apply({ rows: [{ id: configuration, host: '127.0.0.1', port: server.port, user: 'me' }], secrets: { [configuration]: sshPassword } });
  const tunnels = createSshTunnels({ configurations: ssh }), network = createSourceNetwork({ state, secrets, tunnels, configurations: ssh });
  after(() => tunnels.dispose());
  let service;
  const disconnect = async () => { const before = service; service = undefined; await before?.dispose(); };
  const profiles = createConnectionProfiles({ state, secrets, network, isTrusted: () => true, createService: config => new MysqlService(config),
    connect: async config => { await disconnect(); service = new MysqlService(config); await service.metadata(); }, disconnect });
  after(async () => { await disconnect(); await profiles.dispose(); });
  const id = randomUUID(), profile = { id, name: 'Books', provider: 'mysql', host: NAME, port: 3306, database, user, tls: { mode: 'disabled' } }, tunnel = { on: true, configuration, localPort: 0 };

  // Test Connection with settings of the window that nobody kept yet.
  await assert.rejects(profiles.test({ profile, password }));
  assert.equal(server.forwards.length, 0);
  const tried = await network.trying(id, { settings: { tunnel } }, () => profiles.test({ profile, password }));
  assert.deepEqual([tried.connected, tried.ssh, tried.tls, network.get(id).tunnel.on], [true, true, false, false]);
  await until(() => tunnels.count() === 0 && server.connections() === 0, 'the end of the tunnel of the test');

  // Saving tries the connection first, with the settings that are kept after it.
  await network.trying(id, { settings: { tunnel } }, () => profiles.save({ profile, password, passwordPolicy: 'forever', rememberPassword: true }));
  await network.set(id, { tunnel }, { engine: 'mysql' });
  await profiles.connect({ id });
  await service.openSession('one', { readOnly: false });
  const value = async (sql, sessionId = 'one') => (await service.query(sql, { sessionId, allowUnboundedDml: true })).rows[0]?.[0];
  assert.equal(await value('SELECT DATABASE()'), database);
  assert.deepEqual([tunnels.count(), server.connections()], [1, 1]);
  assert.ok(server.channels() >= 2, 'the console and the catalog have a connection each, and one tunnel');

  // The programs of the vendor take the same way, and the review shows the address of the source.
  const dumps = createNativeDumps(memento(), work => work({ db: service, guard: () => true, epoch: 1 }));
  assert.ok((await dumps.listTables()).tables.includes('transaction_probe'));
  const target = path.join(folder, 'dump.sql');
  const dumped = await dumps.dump({ tools: path.join(fixture.runtime.home, 'bin'), file: target, tables: ['transaction_probe'], connectionEpoch: 1 });
  assert.ok(dumped.bytes > 0 && (await fs.readFile(target, 'utf8')).includes('CREATE TABLE'));
  assert.equal(server.connections(), 1);

  // The tunnel breaks. The sessions hear why, and the next connection opens it again.
  server.interrupt();
  await until(() => !service.getSessionState('one').connected, 'the end of the session');
  const lost = await service.query('SELECT 1', { sessionId: 'one' }).catch(error => error);
  assert.equal(lost.code, 'ROCKETBRAIN_RECONNECT_REQUIRED');
  await service.openSession('two', { readOnly: false });
  assert.equal(String(await value('SELECT 41 + 1', 'two')), '42');
  assert.deepEqual([tunnels.count(), server.connections()], [1, 1]);
  await disconnect();
  await until(() => tunnels.count() === 0 && server.connections() === 0, 'the end of the tunnel');

  // Without a database behind the address the SSH server knows, the error says so.
  server.names[NAME] = undefined;
  const nowhere = failureOf(await profiles.connect({ id }).catch(error => error));
  assert.equal(nowhere.kind, 'ssh');
  assert.match(nowhere.text, /The SSH server could not connect to db\.example\.test:3306/u);
  server.names[NAME] = port;

  // TLS through the tunnel checks the real name and never 127.0.0.1.
  const attempt = (host, tls, more = {}) => network.trying(id, { settings: { tunnel, tls }, ...more }, () => profiles.test({ profile: { ...profile, host, ...more.profile }, password: more.password ?? password })).then(result => Boolean(result.cipher), error => failureOf(error).text);
  assert.equal(await attempt(NAME, { mode: 'verify-full', ca }), true);
  assert.match(await attempt(NAME, { mode: 'verify-full', ca: otherCa }), /certificate/u);
  assert.match(await attempt(OTHER, { mode: 'verify-full', ca }), /certificate/u);
  assert.equal(await attempt(OTHER, { mode: 'verify-ca', ca }), true);
  assert.match(await attempt(OTHER, { mode: 'verify-ca', ca: otherCa }), /certificate/u);
  assert.equal(await attempt(OTHER, { mode: 'require' }), true);
  assert.match(await attempt('10.20.30.40', { mode: 'verify-full', ca }), /numeric database address/u);
  assert.equal(await attempt('10.20.30.40', { mode: 'verify-ca', ca }), true);
  assert.equal(await attempt('10.20.30.40', { mode: 'verify-full', ca, serverName: NAME }), true);
  assert.match(await attempt('10.20.30.40', { mode: 'verify-full', ca, serverName: OTHER }), /certificate/u);

  // A user that must show a certificate, with a key that has a password.
  const certified = secret();
  await fixture.withAdmin(async admin => { await admin.query('CREATE USER ?@? IDENTIFIED BY ? REQUIRE X509', ['certified', '127.0.0.1', certified]); await admin.query(`GRANT SELECT ON ${database}.* TO ?@?`, ['certified', '127.0.0.1']); });
  const as = { profile: { user: 'certified' }, password: certified };
  assert.match(await attempt(NAME, { mode: 'verify-full', ca }, as), /user name or password/u);
  assert.equal(await attempt(NAME, { mode: 'verify-full', ca, cert, key }, { ...as, keyPassword: keySecret }), true);
  assert.match(await attempt(NAME, { mode: 'verify-full', ca, cert, key }, { ...as, keyPassword: `${keySecret}x` }), /passphrase/u);

  await until(() => tunnels.count() === 0, 'the end of the last tunnel');
  assert.deepEqual(server.failures, []);
  for (const hidden of [sshPassword, password, keySecret, certified]) for (const text of [state.dump(), JSON.stringify(nowhere)]) assert.ok(!text.includes(hidden));
});
