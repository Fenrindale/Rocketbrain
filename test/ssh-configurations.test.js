'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createSshConfigurations, normalConfiguration, KEY, HOST_KEYS } = require('../src/remote/ssh-configurations');
const { createSshTunnels } = require('../src/db/ssh-tunnels');
const { greeting, memento, pemKey, secret, secretStorage, sshKey, startEcho, startSshServer, until, writeSecretFile } = require('./helpers/ssh-server');

// The user name and the folder of the key have a letter that no code page of Windows for Korean or Western languages has.
const USER = 'ผู้ใช้ ก';

async function world(t, { answer = async () => true, askSecret, profiles, isTrusted } = {}) {
  const password = secret(), passphrase = secret(), folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-ssh-ก-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const locked = sshKey('ed25519', { passphrase, cipher: 'aes256-ctr', rounds: 16 }), open = sshKey(), pem = pemKey(), echo = await startEcho('database');
  t.after(() => echo.close());
  const names = { 'db.example.test': echo.port }, hostKey = sshKey().private;
  const users = { [USER]: { password }, locked: { key: locked.private.includes('OPENSSH') ? locked.public : '' }, open: { key: open.public }, pem: { key: pem.private } };
  const server = await startSshServer({ users, names, hostKeys: [hostKey] });
  t.after(() => server.close());
  const state = memento(), global = memento(), secrets = secretStorage(), asked = [];
  const ssh = createSshConfigurations({ state, global, secrets, profiles, isTrusted, askSecret, askHostKey: async question => { asked.push(question); return answer(question); } });
  const file = name => path.join(folder, name);
  await writeSecretFile(file('locked ก'), locked.private); await writeSecretFile(file('open'), open.private); await writeSecretFile(file('pem'), pem.private);
  const row = (more = {}) => ({ id: randomUUID(), name: '', host: '127.0.0.1', port: server.port, user: USER, authentication: 'password', projectOnly: false, savePassword: true, ...more });
  const destination = { host: 'db.example.test', port: 5432 };
  return { password, passphrase, folder, file, hostKey, users, names, server, echo, state, global, secrets, asked, ssh, row, destination };
}

test('a configuration needs a host, a user name and a key file where one is used', () => {
  const id = randomUUID(), row = { id, host: ' Bastion.Example.TEST ', port: 22, user: ' me ' };
  assert.deepEqual(normalConfiguration(row), { id, name: '', host: 'bastion.example.test', port: 22, user: 'me', authentication: 'password', projectOnly: false, savePassword: true });
  assert.throws(() => normalConfiguration({ ...row, host: '' }), /Enter the host/u);
  assert.throws(() => normalConfiguration({ ...row, host: '-oProxyCommand=calc' }), /no host name/u);
  assert.throws(() => normalConfiguration({ ...row, user: '' }), /user name/u);
  assert.throws(() => normalConfiguration({ ...row, port: 0 }), /1 to 65535/u);
  assert.throws(() => normalConfiguration({ ...row, authentication: 'key' }), /private key file/u);
  assert.throws(() => normalConfiguration({ ...row, authentication: 'key', privateKeyPath: 'id_ed25519' }), /whole path/u);
  assert.equal(normalConfiguration({ ...row, host: '[::1]' }).host, '::1');
});

test('a password signs in, the host key is asked once, and the password is in the secret storage only', async t => {
  const { ssh, row, server, password, asked, destination, state, global, secrets } = await world(t), item = row({ name: 'Bastion' });
  assert.equal((await ssh.test(item, { secret: password })).ok, true);
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0], { host: '127.0.0.1', port: server.port, type: 'ssh-ed25519', fingerprint: server.fingerprint });
  await ssh.apply({ rows: [item], secrets: { [item.id]: password } });
  const tunnel = await ssh.tunnel(item.id, destination);
  t.after(() => tunnel.dispose());
  assert.equal(await greeting(tunnel.endpoint), 'database');
  assert.deepEqual(server.forwards, ['db.example.test:5432']);
  assert.equal(asked.length, 1);
  assert.equal(ssh.rows()[0].hostKey, server.fingerprint);
  assert.deepEqual([ssh.rows()[0].label, ssh.rows()[0].hasSecret], ['Bastion', true]);
  for (const text of [state.dump(), global.dump(), JSON.stringify(ssh.rows())]) assert.ok(!text.includes(password));
  assert.ok(secrets.dump().includes(password));
  assert.ok(secrets.keys().every(key => key.startsWith('rocketbrain.ssh.secret.')));
});

test('a refused password says which server refused it, without the password', async t => {
  const { ssh, row, server } = await world(t), wrong = secret();
  const error = await ssh.test(row(), { secret: wrong }).catch(cause => cause);
  assert.equal(error.code, 'ROCKETBRAIN_SSH');
  assert.equal(error.reason, 'auth');
  assert.match(error.message, new RegExp(`127\\.0\\.0\\.1:${server.port} did not accept the user name`, 'u'));
  assert.ok(!`${error.stack}${JSON.stringify(error)}`.includes(wrong));
  assert.deepEqual(server.signedIn, []);
});

test('key files with a passphrase, without one and in PEM sign in, also in a folder with a name of another language', async t => {
  const { ssh, row, file, passphrase, server } = await world(t);
  const key = (user, name) => row({ user, authentication: 'key', privateKeyPath: file(name) });
  await ssh.test(key('locked', 'locked ก'), { secret: passphrase });
  await ssh.test(key('open', 'open'));
  await ssh.test(key('pem', 'pem'));
  assert.deepEqual(server.signedIn, ['locked', 'open', 'pem']);
  await assert.rejects(ssh.test(key('locked', 'locked ก')), /has a passphrase/u);
  await assert.rejects(ssh.test(key('locked', 'locked ก'), { secret: 'another one' }), /could not be opened with this passphrase/u);
  await assert.rejects(ssh.test(key('locked', 'missing')), /private key file/u);
  await assert.rejects(ssh.test(key('locked', 'open')), /that the server knows this key/u);
});

test('a server that is not accepted gets no password, and one with another key is refused until its key is forgotten', async t => {
  let answer = false;
  const { ssh, row, server, password, asked, users, names, global } = await world(t, { answer: async () => answer }), item = row();
  await assert.rejects(ssh.test(item, { secret: password }), /was not accepted/u);
  assert.deepEqual([server.signedIn, server.failures], [[], []]);
  answer = true;
  await ssh.test(item, { secret: password });
  await server.close();
  const other = await startSshServer({ users, names, port: server.port });
  t.after(() => other.close());
  const error = await ssh.test(item, { secret: password }).catch(cause => cause);
  assert.equal(error.reason, 'host-key-changed');
  assert.ok(error.message.includes(server.fingerprint) && error.message.includes(other.fingerprint));
  assert.deepEqual([other.signedIn, other.failures, asked.length], [[], [], 2]);
  assert.equal(await ssh.forgetHostKey(item), true);
  assert.deepEqual(global.get(HOST_KEYS), {});
  await ssh.test(item, { secret: password });
  assert.deepEqual([asked.at(-1).fingerprint, other.signedIn], [other.fingerprint, [USER]]);
});

test('a server is known by the kind of key that was accepted, also when it has a new one of another kind', async t => {
  const { ssh, row, server, password, users, names, hostKey, asked } = await world(t), item = row();
  await ssh.test(item, { secret: password });
  await server.close();
  const other = await startSshServer({ users, names, port: server.port, hostKeys: [sshKey('ecdsa', { bits: 256 }).private, hostKey] });
  t.after(() => other.close());
  await ssh.test(item, { secret: password });
  assert.deepEqual([asked.length, other.signedIn], [1, [USER]]);
});

test('two that come to a new server together ask once', async t => {
  const { ssh, row, password, asked } = await world(t), item = row();
  await Promise.all([ssh.test(item, { secret: password }), ssh.test({ ...item, id: randomUUID() }, { secret: password })]);
  assert.equal(asked.length, 1);
});

test('a password that is not kept is asked for once in a window, and again when it was wrong', async t => {
  const answers = [], questions = [];
  const { ssh, row, password, destination, secrets } = await world(t, { askSecret: async question => { questions.push([question.kind, question.row.user]); return answers.shift(); } });
  const item = row({ savePassword: false });
  await ssh.apply({ rows: [item] });
  answers.push('wrong', password);
  await assert.rejects(ssh.tunnel(item.id, destination), /did not accept/u);
  for (let turn = 0; turn < 2; turn++) await (await ssh.tunnel(item.id, destination)).dispose();
  assert.deepEqual(questions, [['password', USER], ['password', USER]]);
  assert.deepEqual(secrets.keys(), []);
  // The user may leave the question.
  const second = row({ savePassword: false });
  await ssh.apply({ rows: [item, second] });
  await assert.rejects(ssh.tunnel(second.id, destination), /was not opened/u);
});

test('a kept password is not sent after the server or the user of its configuration changed', async t => {
  const { ssh, row, password, secrets, global, server, destination } = await world(t, { askSecret: async () => undefined }), item = row();
  await ssh.apply({ rows: [item], secrets: { [item.id]: password } });
  // Somebody else changed the record, but cannot change what the password was typed for.
  const [kept] = global.get(KEY);
  await global.update(KEY, [{ ...kept, user: 'open' }]);
  await assert.rejects(ssh.tunnel(item.id, destination), /was not opened/u);
  assert.deepEqual(server.failures, []);
  await global.update(KEY, [kept]);
  await ssh.apply({ rows: [{ ...item, user: 'other' }] });
  assert.deepEqual([secrets.keys(), ssh.rows()[0].hasSecret], [[], false]);
});

test('the page keeps, moves and removes configurations with their secrets, and checks all of them first', async t => {
  const { ssh, row, password, state, global, secrets } = await world(t), one = row({ name: 'One' }), two = row({ name: 'Two' });
  await ssh.apply({ rows: [one, two], secrets: { [one.id]: password, [two.id]: password } });
  assert.equal(secrets.keys().length, 2);
  const error = await ssh.apply({ rows: [{ ...one, name: 'Changed' }, { ...two, host: '' }] }).catch(cause => cause);
  assert.deepEqual([error.configurationId, ssh.get(one.id).name], [two.id, 'One']);
  // "Visible only for this project" moves it, with its password.
  await ssh.apply({ rows: [{ ...one, projectOnly: true }, two] });
  assert.deepEqual([state.get(KEY).length, global.get(KEY).length, secrets.keys().length, ssh.get(one.id).projectOnly], [1, 1, 2, true]);
  await ssh.apply({ rows: [two] });
  assert.deepEqual([state.get(KEY), ssh.list().length, secrets.keys().length], [undefined, 1, 1]);
  // An emptied password is not kept any more.
  await ssh.apply({ rows: [two], secrets: { [two.id]: '' } });
  assert.deepEqual([secrets.keys(), ssh.rows()[0].hasSecret], [[], false]);
});

test('the profiles of the remote workspaces are part of the list and keep what the page does not show', async t => {
  let setting = [{ id: 'build', host: 'build.example.test', user: 'me', root: '/srv/app', python: 'python3', knownHostsPath: path.resolve('known_hosts') }, { id: 'odd', host: 5 }];
  const profiles = { read: () => structuredClone(setting), async write(next) { setting = next; } };
  const { ssh, row } = await world(t, { profiles }), item = row();
  const [profile] = ssh.rows();
  assert.deepEqual([profile.id, profile.label, profile.authentication, profile.root], ['workspace:build', 'me@build.example.test:22', 'agent', '/srv/app']);
  await ssh.apply({ rows: [profile, item] });
  assert.equal(setting.length, 2);
  await ssh.apply({ rows: [{ ...profile, port: 2200, authentication: 'key', privateKeyPath: path.resolve('id_test') }, item] });
  assert.deepEqual(setting, [{ id: 'build', host: 'build.example.test', user: 'me', root: '/srv/app', python: 'python3', knownHostsPath: path.resolve('known_hosts'), port: 2200, privateKeyPath: path.resolve('id_test') }, { id: 'odd', host: 5 }]);
  await assert.rejects(ssh.apply({ rows: [{ ...profile, authentication: 'password' }, item] }), /key file or with the agent/u);
  // What nobody could read stays, and only the removed one goes.
  await ssh.apply({ rows: [item] });
  assert.deepEqual(setting, [{ id: 'odd', host: 5 }]);
});

test('the ssh program gets the accepted key in a file of its own that is gone afterwards', async t => {
  const { row, server, password } = await world(t), seen = [];
  const ssh = createSshConfigurations({ state: memento(), secrets: secretStorage(), askHostKey: async () => true, open: async target => {
    seen.push([target, await fs.readFile(target.knownHostsPath, 'utf8')]); return { endpoint: { host: '127.0.0.1', port: 1 }, async dispose() {} };
  } });
  await ssh.test(row({ authentication: 'agent' }), { secret: password });
  const [[target, text]] = seen;
  assert.match(text, new RegExp(`^\\[127\\.0\\.0\\.1\\]:${server.port} ssh-ed25519 [A-Za-z0-9+/=]+\\n$`, 'u'));
  assert.deepEqual([target.user, target.authentication, target.privateKeyPath], [USER, undefined, undefined]);
  await assert.rejects(fs.stat(path.dirname(target.knownHostsPath)), { code: 'ENOENT' });
});

test('nothing is opened in a workspace that is not trusted, and a server that is not there is named', async t => {
  let trusted = false;
  const { ssh, row, password, server, asked } = await world(t, { isTrusted: () => trusted }), item = row();
  await assert.rejects(ssh.test(item, { secret: password }), /Trust this workspace/u);
  await assert.rejects(ssh.apply({ rows: [item] }), /Trust this workspace/u);
  trusted = true;
  await server.close();
  await assert.rejects(ssh.test(item, { secret: password }), error => error.reason === 'ECONNREFUSED' && error.message.includes(`127.0.0.1:${server.port} refused`));
  assert.equal(asked.length, 0);
});

test('connections of one or several sources share a tunnel, which ends with the last of them', async t => {
  const { ssh, row, password, server, destination } = await world(t), item = row(), tunnels = createSshTunnels({ configurations: ssh });
  t.after(() => tunnels.dispose());
  await ssh.apply({ rows: [item], secrets: { [item.id]: password } });
  const way = { configuration: item.id, ...destination };
  const [one, two] = await Promise.all([tunnels.lease(way), tunnels.lease(way)]);
  assert.deepEqual([one.endpoint, server.connections(), tunnels.count()], [two.endpoint, 1, 1]);
  assert.equal(await greeting(one.endpoint), 'database');
  await one.release();
  assert.equal(await greeting(two.endpoint), 'database');
  await two.release();
  await until(() => server.connections() === 0, 'the end of the tunnel');
  assert.equal(tunnels.count(), 0);
  await assert.rejects(greeting(two.endpoint));
  // A source that is connected keeps it open between its connections.
  const leave = await tunnels.hold(way), before = (await tunnels.lease(way));
  await before.release();
  assert.equal(tunnels.count(), 1);
  assert.deepEqual((await tunnels.lease(way)).endpoint, before.endpoint);
  await leave();
  assert.equal(tunnels.count(), 1);
});

test('a tunnel that breaks tells its connections, and the next one opens it again to stay', async t => {
  const { ssh, row, password, server, destination } = await world(t), item = row(), tunnels = createSshTunnels({ configurations: ssh }), told = [];
  t.after(() => tunnels.dispose());
  await ssh.apply({ rows: [item], secrets: { [item.id]: password } });
  const way = { configuration: item.id, ...destination }, leave = await tunnels.hold(way);
  await tunnels.lease(way, { onLost: error => told.push(error) });
  server.interrupt();
  await until(() => told.length === 1, 'the word of the tunnel');
  assert.deepEqual([told[0].code, told[0].reason, tunnels.count()], ['ROCKETBRAIN_SSH', 'broken', 0]);
  const again = await tunnels.lease(way);
  assert.equal(await greeting(again.endpoint), 'database');
  await again.release();
  assert.equal(tunnels.count(), 1);
  await leave();
  await until(() => server.connections() === 0, 'the end of the tunnel');
});

test('a tunnel can begin at a port of its own, which another program may have', async t => {
  const { ssh, row, password, destination, echo } = await world(t), item = row(), tunnels = createSshTunnels({ configurations: ssh });
  t.after(() => tunnels.dispose());
  await ssh.apply({ rows: [item], secrets: { [item.id]: password } });
  const free = await startEcho(), localPort = free.port;
  await free.close();
  const way = { configuration: item.id, localPort, ...destination };
  for (let turn = 0; turn < 3; turn++) {
    const lease = await tunnels.lease(way);
    assert.deepEqual(lease.endpoint, { host: '127.0.0.1', port: localPort });
    // The next one waits for the end of this one, which has the port.
    void lease.release();
  }
  await assert.rejects(tunnels.lease({ ...way, localPort: echo.port }), new RegExp(`Another program uses the local port ${echo.port}`, 'u'));
});

test('a cancelled connection leaves a tunnel to the others, and an address the server cannot reach is named', async t => {
  let ask;
  const { ssh, row, password, destination } = await world(t, { answer: () => new Promise(resolve => { ask = resolve; }) }), item = row(), tunnels = createSshTunnels({ configurations: ssh });
  t.after(() => tunnels.dispose());
  await ssh.apply({ rows: [item], secrets: { [item.id]: password } });
  const way = { configuration: item.id, ...destination }, stop = new AbortController();
  const cancelled = tunnels.lease(way, { signal: stop.signal }), other = tunnels.lease(way);
  await until(() => ask, 'the question');
  stop.abort();
  await assert.rejects(cancelled, { reason: 'cancelled' });
  ask(true);
  assert.equal(await greeting((await other).endpoint), 'database');
  const nowhere = await tunnels.lease({ configuration: item.id, host: 'nowhere.example.test', port: 5432 });
  assert.equal(await greeting(nowhere.endpoint), '');
  const { engineSentenceOf } = require('../src/db/jdbc-safe-error');
  assert.match(engineSentenceOf(nowhere.explain(Error('The connection was closed.'))), /closed\.\nThe SSH server could not connect to nowhere\.example\.test:5432/u);
  await assert.rejects(tunnels.lease({ ...way, configuration: randomUUID() }), /configuration of this data source is missing/u);
});
