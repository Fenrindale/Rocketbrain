'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { connectionProtection } = require('../src/db/connection-protection');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { OLDER, createNetworkPage } = require('../src/db/data-source-network-page');
const { postgresqlRoute } = require('../src/db/postgresql-jdbc');
const { createSourceNetwork } = require('../src/db/source-network');
const { serverOf, stageJava, tlsProblem, tlsUrl } = require('../src/db/source-tls');
const { memento, secret, secretStorage } = require('./helpers/ssh-server');

// The settings of the page SSH/SSL and what they mean to each driver (docs/desktop-05780-ssh-tunnels.md). The servers are in source-network-*.integration.test.js.
const file = name => path.resolve('certificates', `ก ${name}`), configuration = randomUUID(), tunnel = { on: true, configuration, localPort: 0 };
function world({ configurations = { markOf: () => 'mark', rows: () => [{ id: configuration, label: 'Gate' }] } } = {}) {
  const state = memento(), global = memento(), secrets = secretStorage(), leases = [];
  const tunnels = { async lease(passage) { const lease = { passage, isOpen: true }; leases.push(lease); return { endpoint: { host: '127.0.0.1', port: 40001 }, explain: error => error, async release() { lease.isOpen = false; } }; } };
  return { state, global, secrets, leases, configurations, network: createSourceNetwork({ state, global, secrets, tunnels, configurations }) };
}

test('the server of a JDBC URL is found where it is one host and one port, and nowhere else', () => {
  const found = url => { const server = serverOf(url); return server && [server.engine, server.host, server.port]; };
  for (const [url, expected] of [
    ['jdbc:postgresql://db.example.test/app?sslmode=require', ['postgresql', 'db.example.test', 5432]], ['jdbc:postgresql://[::1]:5433/app', ['postgresql', '::1', 5433]],
    ['jdbc:sqlserver://db.example.test:1444;databaseName=app', ['sqlserver', 'db.example.test', 1444]], ['jdbc:oracle:thin:@//db.example.test:1521/app', ['oracle', 'db.example.test', 1521]],
    ['jdbc:oracle:thin:@db.example.test:1521:XE', ['oracle', 'db.example.test', 1521]], ['jdbc:h2:tcp://db.example.test/~/books;ACCESS_MODE_DATA=r', ['h2', 'db.example.test', 9092]],
    ['jdbc:hsqldb:hsql://db.example.test/books', ['hsqldb', 'db.example.test', 9001]], ['jdbc:derby://db.example.test:1527/books', ['derby', 'db.example.test', 1527]],
    ['jdbc:firebirdsql://db.example.test/books', ['firebirdsql', 'db.example.test', 3050]], ['jdbc:clickhouse://db.example.test:8443/default', ['clickhouse', 'db.example.test', 8443]],
    ['jdbc:vendor://db.example.test:7000/x', ['vendor', 'db.example.test', 7000]], ['jdbc:vendor://db.example.test/x', undefined], ['jdbc:sqlserver://db.example.test\\SALES;databaseName=app', undefined],
    ['jdbc:postgresql://one.test:5432,two.test:5432/app', undefined], ['jdbc:h2:file:C:/books', undefined], ['jdbc:hsqldb:mem:books', undefined], ['jdbc:sqlite:C:/books.db', undefined], [undefined, undefined]
  ]) assert.deepEqual(found(url), expected, url);
});

test('each driver gets SSL in its own words, and what it cannot do is said', () => {
  const tls = { mode: 'verify-full', ca: file('ca.pem') }, encrypted = 'jdbc:sqlserver://db.test:1433;encrypt=true;trustServerCertificate=false;databaseName=app';
  assert.equal(tlsUrl('jdbc:h2:tcp://db.test:9092/books', { ...tls, mode: 'verify-ca' }), 'jdbc:h2:ssl://db.test:9092/books');
  assert.equal(tlsUrl('jdbc:hsqldb:hsql://db.test:9001/books', tls), 'jdbc:hsqldb:hsqls://db.test:9001/books');
  assert.deepEqual(['require', 'verify-ca'].map(mode => tlsUrl('jdbc:derby://db.test:1527/books', { mode })), ['jdbc:derby://db.test:1527/books;ssl=basic', 'jdbc:derby://db.test:1527/books;ssl=peerAuthentication']);
  assert.equal(tlsUrl(encrypted, { ...tls, mode: 'off' }), 'jdbc:sqlserver://db.test:1433;encrypt=false;trustServerCertificate=false;databaseName=app'); assert.equal(tlsUrl(encrypted, { mode: '', ca: tls.ca }), encrypted);
  assert.equal(tlsUrl('jdbc:oracle:thin:@//db.test:2484/app', tls), 'jdbc:oracle:thin:@(DESCRIPTION=(ADDRESS=(PROTOCOL=tcps)(HOST=db.test)(PORT=2484))(CONNECT_DATA=(SERVICE_NAME=app))(SECURITY=(SSL_SERVER_DN_MATCH=ON)))');
  assert.match(tlsUrl('jdbc:oracle:thin:@db.test:2484:XE', { mode: 'verify-ca' }), /\(SID=XE\).*DN_MATCH=OFF/u);
  assert.deepEqual([...new URL(tlsUrl('jdbc:clickhouse://db.test:8443/default', tls).slice(5)).searchParams], [['ssl', 'true'], ['sslrootcert', tls.ca]]);
  // Without SSL a client certificate of a data source has no meaning, and it never goes to a driver that would leave the server unchecked for it.
  const client = { cert: file('c.pem'), key: file('c.key') }; assert.equal(tlsUrl('jdbc:postgresql://db.test/app?sslmode=disable', client), 'jdbc:postgresql://db.test/app?sslmode=disable');
  assert.throws(() => tlsUrl('jdbc:postgresql://db.test/app?sslmode=verify-full&sslfactory=x', client), /needs the CA file of the server/u);
  assert.throws(() => tlsUrl('jdbc:vendor://db.test:1/x', { mode: 'require' }), /set in the URL/u);
  assert.match(tlsProblem('postgresql', { cert: file('c.pem') }), /together/u); assert.match(tlsProblem('h2', { mode: 'verify-ca', ...client }), /takes no client certificate/u); assert.match(tlsProblem('h2', { mode: 'verify-full' }), /Choose a mode/u);
  assert.match(tlsProblem('oracle', { mode: 'verify-full', ca: 'ca.pem' }), /whole path of the CA file/u); assert.equal(tlsProblem('mysql', { mode: 'verify-full', ...client }), undefined);
});

test('a CA file that holds no certificate is named, and no process begins', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-ก-')), wrong = path.join(folder, 'wrong.pem'); t.after(() => fs.rm(folder, { recursive: true, force: true })); await fs.writeFile(wrong, 'nothing');
  await assert.rejects(stageJava(folder, { ca: wrong }), /wrong\.pem of the data source holds no certificate/u); await assert.rejects(stageJava(folder, { ca: path.join(folder, 'gone.pem') }), /gone\.pem of the data source could not be read/u);
  assert.deepEqual(await stageJava(folder, { alias: 'DB.example.test' }), ['-Djdk.net.hosts.file=hosts']); assert.match(await fs.readFile(path.join(folder, 'hosts'), 'utf8'), /^127\.0\.0\.1 localhost .*\bdb\.example\.test$/mu);
});

test('an address instead of a name is checked by the driver of SQL Server only, and H2 is not made read-only at its server', async () => {
  const { network, leases } = world(), id = randomUUID(), open = async url => { const way = await network.way(id, url).open(url); await way.release(); return way.url; }; await network.set(id, { tunnel }, { engine: 'sqlserver' });
  assert.equal(await open('jdbc:sqlserver://10.1.2.3:1433;encrypt=true;trustServerCertificate=false'), 'jdbc:sqlserver://127.0.0.1:40001;encrypt=true;trustServerCertificate=false;hostNameInCertificate=10.1.2.3');
  assert.equal(await open('jdbc:sqlserver://db.test:1433;encrypt=true;trustServerCertificate=false'), 'jdbc:sqlserver://db.test:40001;encrypt=true;trustServerCertificate=false');
  assert.equal(await open('jdbc:h2:tcp://db.test:9092/books;ACCESS_MODE_DATA=r;IFEXISTS=TRUE'), 'jdbc:h2:tcp://db.test:40001/books;IFEXISTS=TRUE');
  assert.throws(() => network.way(id, 'jdbc:postgresql://10.1.2.3/app?sslmode=verify-full'), /against the address 10\.1\.2\.3/u); assert.throws(() => network.way(id, 'jdbc:sqlserver://db.test\\SALES'), /one host and one port/u);
  assert.ok(leases.length === 3 && leases.every(lease => !lease.isOpen)); assert.equal(network.way(randomUUID(), 'jdbc:postgresql://db.test/app'), undefined, 'a source without settings goes as before');
});

test('the password of a client key is in the secret storage only, and belongs to its file', async () => {
  const { network, state, global, secrets } = world(), id = randomUUID(), password = secret(), tls = { mode: 'verify-full', cert: file('c.pem'), key: file('c.key') };
  await network.set(id, { tls }, { engine: 'mysql', keyPassword: password }); assert.deepEqual([await network.keyPassword(id), network.hasKeyPassword(id)], [password, true]);
  await network.set(id, { tls: { ...tls, mode: 'require' } }, { engine: 'mysql' }); assert.equal(await network.keyPassword(id), password, 'another mode keeps it');
  assert.ok(!state.dump().includes(password) && !global.dump().includes(password));
  // While another file is tried the kept password is not used for it.
  await network.trying(id, { settings: { tls: { ...tls, key: file('other.key') } } }, async () => assert.equal(await network.mysql(id, { host: 'db.test', port: 3306 }).keyPassword(), undefined));
  await network.set(id, { tls: { ...tls, key: file('other.key') } }, { engine: 'mysql' }); assert.deepEqual([await network.keyPassword(id), secrets.keys()], [undefined, []]);
  await network.set(id, { tls }, { engine: 'mysql', keyPassword: password }); await network.forget(id); assert.deepEqual([secrets.keys(), JSON.parse(state.dump())[0][1]], [[], {}]);
});

test('settings are kept where their source is, survive what is broken, and tell when the way changed', async () => {
  const { network, state, global } = world(), [own, all] = [randomUUID(), randomUUID()], changed = []; network.locate(id => id === all); network.onDidChange(id => changed.push(id));
  await Promise.all([own, all].map(id => network.set(id, { tunnel }, { engine: 'h2' }))); assert.ok(state.dump().includes(own) && !state.dump().includes(all) && global.dump().includes(all));
  assert.equal(await network.set(own, { tunnel }, { engine: 'h2' }), false); assert.equal(await network.set(own, { tunnel: { ...tunnel, localPort: 5000 } }, { engine: 'h2' }), true); assert.deepEqual(changed, [own, all, own]);
  await assert.rejects(network.set(own, { tunnel: { on: true } }, { engine: 'h2' }), /Choose or create an SSH configuration/u); await assert.rejects(network.set(own, { tunnel: { ...tunnel, localPort: 70000 } }, { engine: 'h2' }), /from 1 to 65535/u);
  assert.equal(network.get(own).tunnel.localPort, 5000);
  await state.update('rocketbrain.database.sourceNetwork.v1', { [own]: { tunnel: { on: 'yes', localPort: -1 }, tls: 7, accepted: 'all' } }); assert.deepEqual(network.get(own), { tunnel: { on: false, configuration: '', localPort: 0 }, tls: { mode: '', ca: '', cert: '', key: '' } });
});

test('what the window tries is seen by its own source and work only', async () => {
  const { network } = world(), [one, other] = [randomUUID(), randomUUID()], isOn = id => network.get(id).tunnel.on; let go; const wait = new Promise(resolve => { go = resolve; });
  const first = network.trying(one, { settings: { tunnel } }, async () => { await wait; return [isOn(one), isOn(other)]; }), second = network.trying(other, { settings: { tunnel } }, async () => { await wait; return [isOn(one), isOn(other)]; });
  assert.deepEqual([isOn(one), isOn(other)], [false, false]); go(); assert.deepEqual(await Promise.all([first, second]), [[true, false], [false, true]]); assert.equal(isOn(one), false);
});

test('a connection that others can read or that checks nobody is asked about once for a source and its address', async () => {
  const { network, state } = world(), id = randomUUID(); let answer = false, asked = 0; const ask = async () => { asked++; return answer; }, accepts = (host, level, more) => network.accepts(id, { host, port: 5432, level, ...more }, ask);
  assert.deepEqual([await accepts('db.test', 'unchecked'), await accepts('db.test', 'unchecked'), asked], [false, false, 2], 'a refusal is no answer for ever'); answer = true;
  assert.deepEqual([await Promise.all([accepts('db.test', 'unchecked'), accepts('DB.test', 'unchecked')]), asked], [[true, true], 3], 'two at a time ask once'); assert.deepEqual([await accepts('db.test', 'unchecked'), asked], [true, 3]);
  await accepts('db.test', 'open'); assert.equal(asked, 4, 'more than was allowed is asked again'); await accepts('db.test', 'unchecked'); assert.equal(asked, 4); await accepts('other.test', 'open'); assert.equal(asked, 5);
  assert.equal(await network.accepts(randomUUID(), { host: 'other.test', port: 5432, level: 'open' }, ask) && asked, 6, 'another source'); assert.ok(state.dump().includes('other.test:5432'));
  // Changed settings keep the answer. A try of a source that is not kept yet hands it over.
  await network.set(id, { tunnel: { ...tunnel, on: false } }, { engine: 'h2' }); await accepts('other.test', 'open'); assert.equal(asked, 6);
  const fresh = randomUUID(), heard = []; await network.trying(fresh, { settings: {}, onAccepted: value => heard.push(value) }, () => network.accepts(fresh, { host: 'new.test', port: 1, level: 'open' }, ask)); assert.deepEqual(heard, [{ address: 'new.test:1', level: 'open' }]); assert.ok(!state.dump().includes('new.test'));
});

test('the page says of every engine and mode what is protected', () => {
  const level = (engine, profile, network) => connectionProtection(engine, { host: 'db.test', ...profile }, network)?.level, on = mode => ({ tls: { mode } });
  assert.deepEqual([level('h2'), level('h2', {}, on('verify-ca')), level('derby', {}, on('require')), level('hsqldb', {}, on('verify-full')), level('oracle'), level('firebird'), level('clickhouse')], ['open', 'checked', 'unchecked', 'checked', 'open', 'open', 'open']);
  assert.deepEqual([level('mysql'), level('mysql', { tls: { mode: 'verify' } }), level('mariadb', {}, on('require')), level('mysql', { host: 'localhost' })], ['open', 'checked', 'unchecked', undefined]);
  assert.deepEqual([level('sqlserver'), level('sqlserver', { trustServerCertificate: true }), level('sqlserver', {}, on('off'))], ['checked', 'unchecked', 'open']); assert.match(connectionProtection('sqlserver', { host: 'db.test' }, { tls: { mode: '', ca: file('ca.pem') } }).text, /that the CA file vouches for/u);
  assert.deepEqual([level('postgresql', { postgresqlTls: 'loopback' }), level('postgresql', { postgresqlTls: 'loopback' }, { tunnel }), level('h2', { host: 'localhost' }, { tunnel })], ['choose', 'checked', 'checked']);
  assert.match(connectionProtection('h2', { host: 'localhost' }, { tunnel }).text, /From there to the database it is not protected by SSL/u);
});

test('the page has the modes of each driver, and takes over the older tunnel and SSL of MySQL', () => {
  const rows = [], page = createNetworkPage({ network: world().network, configurations: { rows: () => [{ id: configuration, label: 'Gate' }] }, rows: () => rows });
  const row = (engine, profile = {}) => { const item = { engine, created: true, profile: { id: randomUUID(), name: engine, host: 'db.test', port: 1, ...profile } }; rows.push(item); return item; }, modes = item => page.view(item, `jdbc:${item.engine}://db.test:1/x`).tls?.modes.map(mode => mode.value);
  assert.deepEqual(['h2', 'hsqldb', 'derby', 'oracle', 'sqlserver', 'clickhouse', 'postgresql', 'cockroach', 'mysql', 'firebird', 'custom-jdbc'].map(engine => modes(row(engine))), [['verify-ca'], ['verify-full'], ['require', 'verify-ca'], ['verify-ca', 'verify-full'], ['require', 'verify-full'], ['require', 'verify-full'],
    ...Array(3).fill(['require', 'verify-ca', 'verify-full']), undefined, undefined]);
  assert.equal(page.takes(row('sqlite')), false); assert.deepEqual([page.view(row('h2', { connectionType: 'embedded' }), 'jdbc:h2:file:C:/x'), page.view(row('mysql', { transport: { kind: 'named-pipe' } }))], [{ applies: false }, { applies: false }]);
  assert.match(page.view(row('sqlserver', { instance: 'SALES' }), 'jdbc:sqlserver://db.test\\SALES').tunnel.problem, /Enter the port of the instance/u);
  const ssh = { host: 'gate.test', user: 'me' }, older = row('mysql', { ssh, tls: { mode: 'verify', caPath: file('ca.pem') } }), seen = page.view(older);
  assert.deepEqual([seen.tunnel.configuration, seen.configurations[0], seen.tls.mode, seen.tls.ca, seen.tls.fixed], [OLDER, { id: OLDER, label: 'me@gate.test:22 (older settings)' }, 'verify-full', file('ca.pem'), []]);
  // A port alone changes nothing of the older tunnel. Another configuration takes its place, and so does no tunnel at all.
  assert.deepEqual(page.edit(older, { tunnel: { configuration: OLDER } }), {}); assert.deepEqual(page.edit(older, { tunnel: { configuration } }), { ssh: null }); older.profile.ssh = null; assert.deepEqual(page.view(older).tunnel, { on: true, configuration, localPort: 0 });
  assert.deepEqual(page.edit(row('mysql', { ssh }), { tunnel: { on: false } }), { ssh: null }); assert.deepEqual(page.edit(older, { tls: { mode: 'require' } }), { tls: { mode: 'disabled' } }); older.profile.tls = { mode: 'disabled' }; assert.equal(page.view(older).tls.mode, 'require');
  // What the page cannot show stays in use, and can be dropped.
  const more = row('mariadb', { tls: { mode: 'verify', serverTrust: 'jks' } }); assert.deepEqual([page.view(more).tls.on, page.view(more).tls.fixed], [true, ['mode', 'ca', 'cert', 'key']]); assert.throws(() => page.edit(more, { tls: { mode: 'require' } }), /older SSL settings/u);
  assert.deepEqual(page.edit(more, { tls: { on: false } }), { tls: { mode: 'disabled' } }); more.profile.tls = { mode: 'disabled' }; assert.deepEqual([page.view(more).tls.on, page.view(more).tls.fixed], [false, []]);
  // PostgreSQL keeps its mode in the profile. The URL may decide it, and a tunnel settles what nobody chose.
  const postgres = row('postgresql', { postgresqlTls: 'loopback' }); assert.equal(page.view(postgres).tls.on, false); assert.deepEqual(page.edit(postgres, { tls: { on: true } }), { postgresqlTls: 'verify-full' }); assert.deepEqual(page.edit(postgres, { tls: { on: false } }), { postgresqlTls: 'disable' });
  assert.deepEqual(page.view(postgres, 'jdbc:postgresql://db.test/app', ['postgresqlTls']).tls.fixed, ['on', 'mode']); page.edit(postgres, { tunnel }); page.settle(postgres); assert.equal(postgres.profile.postgresqlTls, 'disable');
});

test('a MySQL server that is entered by its address is checked by the name on its certificate', async () => {
  const { network } = world(), page = createNetworkPage({ network }), row = (host, more) => ({ engine: 'mysql', created: true, profile: { id: randomUUID(), name: 'Books', host, port: 3306, ...more } }), nameOf = item => page.view(item).tls.serverName;
  const byName = row('db.test'), byAddress = row('10.1.2.3'); for (const item of [byName, byAddress]) page.edit(item, { tls: { on: true } }); assert.deepEqual([nameOf(byName), nameOf(byAddress)], [undefined, '']);
  page.check(byName); assert.throws(() => page.check(byAddress), /Enter the Certificate DNS name/u); page.edit(byAddress, { tls: { serverName: 'not a name' } }); assert.throws(() => page.check(byAddress), /DNS name that is on the certificate/u);
  page.edit(byAddress, { tls: { serverName: ' db.test ' } }); page.check(byAddress); await page.keep(byAddress, byAddress.profile.id); assert.equal(network.mysql(byAddress.profile.id, { host: '10.1.2.3', port: 3306 }).tls.serverName, 'db.test');
  assert.match(connectionProtection('mysql', byAddress.profile, network.get(byAddress.profile.id)).text, /10\.1\.2\.3 has to show a certificate of the name db\.test/u);
  // Only this mode checks a name. The one of the older settings moves with them.
  page.edit(byAddress, { tls: { mode: 'verify-ca' } }); assert.equal(nameOf(byAddress), undefined); page.check(byAddress);
  const older = row('10.1.2.3', { tls: { mode: 'verify', serverName: 'old.test' } }); assert.deepEqual([nameOf(older), page.view(older).tls.fixed], ['old.test', []]); assert.deepEqual(page.edit(older, { tls: { ca: file('ca.pem') } }), { tls: { mode: 'disabled' } }); older.profile.tls = { mode: 'disabled' }; assert.equal(nameOf(older), 'old.test');
  assert.equal(nameOf(row('db.test', { tls: { mode: 'verify', serverName: 'DB.test' } })), undefined, 'the name of the host is nothing to ask for');
});

test('the window keeps the settings with Apply, copies them with a source, and drops them with Cancel and Remove', async () => {
  const { network, configurations, state, secrets } = world(), saved = new Map(), keyPassword = secret(), seen = [];
  const jdbcAdapter = { list: () => [...saved.values()].map(row => structuredClone(row)), async open() {}, normalize: profile => postgresqlRoute({ ...profile, tls: profile.postgresqlTls, jdbcUrl: undefined }), async remove({ id }) { saved.delete(id); },
    async test({ profile }) { seen.push(network.get(profile.id)); return { database: 'app', serverVersion: '18' }; },
    // Like the profiles of PostgreSQL: the kept source has another id than its draft.
    async save({ profile }) { const id = saved.has(profile.id) ? profile.id : randomUUID(), row = { id, profile: { ...structuredClone(profile), id }, revision: randomUUID(), engine: 'postgresql', driverStatus: 'ready' }; saved.set(id, row); return structuredClone(row); } };
  const manager = { list: () => [], async test() { assert.fail('MySQL was used'); }, async save() { assert.fail('MySQL was used'); }, async remove() {} }, begin = options => createDataSourceDialogSession(manager, { jdbcAdapter, sourceNetwork: network, sshConfigurations: configurations, ...options });
  let session = begin({ engine: 'PostgreSQL' }); const edit = values => session.dispatch({ action: 'edit', values }), apply = async () => { const next = await session.dispatch({ action: 'apply', connect: false }); assert.equal(next.problem, null); return next; };
  await edit({ name: 'Shop', host: 'db.test', jar: path.resolve('approved.jar'), user: 'app', network: { tunnel, tls: { on: true, mode: 'verify-ca', cert: file('c.pem'), key: file('c.key'), keyPassword } } });
  const typed = session.snapshot(); assert.deepEqual([typed.selected.profile.postgresqlTls, typed.selected.network.tls.hasKeyPassword, JSON.stringify(typed).includes(keyPassword)], ['verify-ca', true, false]);
  await session.dispatch({ action: 'test' }); assert.deepEqual([seen[0].tunnel, network.get(typed.selectedId).tunnel.on], [tunnel, false], 'a test uses what the window has, and keeps nothing');
  const first = (await apply()).selectedId; assert.notEqual(first, typed.selectedId); assert.deepEqual([network.get(first).tunnel, await network.keyPassword(first)], [tunnel, keyPassword]);
  await session.dispatch({ action: 'duplicate' }); const second = (await apply()).selectedId; assert.deepEqual([network.get(second).tunnel, network.get(second).tls.key, await network.keyPassword(second)], [tunnel, file('c.key'), keyPassword]); assert.notEqual(network.get(second).tls.keyMark, network.get(first).tls.keyMark);
  await edit({ network: { tunnel: { localPort: 5000 } } }); assert.equal(session.snapshot().dataSources.find(row => row.id === second).dirty, true); await session.dispatch({ action: 'cancel' }).catch(() => session.dispose()); assert.equal(network.get(second).tunnel.localPort, 0);
  session = begin({ selectedId: second }); await assert.rejects(edit({ network: { tunnel: { localPort: 99999 } } }), /from 1 to 65535/u); await edit({ network: { tls: { key: '' } } }); assert.match((await session.dispatch({ action: 'apply', connect: false })).problem.message, /together/u);
  await edit({ network: { tls: { cert: '' } } }); await apply(); assert.deepEqual([network.get(second).tls.key, network.hasKeyPassword(second)], ['', false]);
  await session.dispatch({ action: 'select', id: first }); await session.dispatch({ action: 'remove' }); await apply(); assert.deepEqual([network.get(first).tunnel.on, state.dump().includes(first), secrets.keys()], [false, false, []]);
});
