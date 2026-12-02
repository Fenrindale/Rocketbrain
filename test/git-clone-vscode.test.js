'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { registerCloneRepository } = require('../src/git/clone-vscode');

function harness(options = {}) {
  const commands = new Map();
  const secrets = options.secrets || new Map();
  const globalValues = options.globalValues || new Map();
  const calls = [];
  const context = { secrets: {
    get: async key => secrets.get(key),
    store: async (key, value) => { secrets.set(key, value); },
    delete: async key => { secrets.delete(key); }
  }, globalState: {
    get: (key, fallback) => globalValues.get(key) ?? fallback,
    update: async (key, value) => { globalValues.set(key, value); }
  } };
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    commands: {
      registerCommand: (name, fn) => { commands.set(name, fn); return { dispose() { commands.delete(name); } }; },
      executeCommand: async (...args) => { calls.push(args); return options.commandResult?.(...args); }
    },
    window: { showOpenDialog: async () => [{ fsPath: path.join(os.tmpdir(), 'projects') }] },
    authentication: { getSession: options.getSession || (async () => undefined) }
  };
  const registration = registerCloneRepository(context, vscode, options);
  return { commands, secrets, globalValues, calls, registration, execute: (name, ...args) => commands.get(name)(...args) };
}

test('account authentication and repository listing use token only in headers and SecretStorage', async () => {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url, init });
    const value = String(url).endsWith('/user') ? { login: 'tester' } :
      [{ full_name: 'team/project', clone_url: 'https://ghe.example.invalid/team/project.git' }];
    return { ok: true, status: 200, json: async () => value };
  };
  const app = harness({ fetch });
  try {
    const auth = await app.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid', token: 'test-secret', rememberToken: true
    });
    assert.deepEqual(auth, { status: 'connected', accountLabel: 'tester' });
    assert.equal([...app.secrets.values()][0], 'test-secret');
    const listed = await app.execute('rocketbrain.cloneListRepositories',
      { provider: 'githubEnterprise', server: 'https://ghe.example.invalid' });
    assert.equal(listed.status, 'listed');
    assert.deepEqual(listed.repositories, [{ name: 'team/project', url: 'https://ghe.example.invalid/team/project.git' }]);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].init.headers.Authorization, 'Bearer test-secret');
    assert.equal(requests[0].init.redirect, 'error');
    assert.equal(requests[1].init.headers.Authorization, 'Bearer test-secret');
    assert.equal(JSON.stringify(auth).includes('test-secret'), false);
    assert.equal(JSON.stringify(listed).includes('test-secret'), false);
  } finally { app.registration.dispose(); }
});

test('saved Enterprise accounts restore after a new window without exposing tokens', async () => {
  const secrets = new Map(), globalValues = new Map();
  const fetch = async () => ({ ok: true, status: 200, json: async () => ({ login: 'tester' }) });
  const first = harness({ fetch, secrets, globalValues });
  try {
    assert.equal((await first.execute('rocketbrain.cloneAuthenticate', {
      provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
      token: 'saved-test-secret', rememberToken: true
    })).status, 'connected');
  } finally { first.registration.dispose(); }
  const next = harness({ secrets, globalValues });
  try {
    const result = await next.execute('rocketbrain.cloneKnownAccounts');
    assert.deepEqual(result, { status: 'listed', accounts: [{ provider: 'githubEnterprise',
      server: 'https://ghe.example.invalid', accountLabel: 'tester' }] });
    assert.equal(JSON.stringify(result).includes('saved-test-secret'), false);
    secrets.clear();
    assert.deepEqual((await next.execute('rocketbrain.cloneKnownAccounts')).accounts, []);
  } finally { next.registration.dispose(); }
});

test('cancelled browser sign-in is not reported as connected', async () => {
  const app = harness({ getSession: async (_provider, _scopes, options) => {
    if (options.createIfNone) throw Error('cancelled');
    return undefined;
  } });
  try {
    const result = await app.execute('rocketbrain.cloneAuthenticate', { provider: 'github' });
    assert.deepEqual(result, { status: 'cancelled' });
  } finally { app.registration.dispose(); }
});

test('missing GitHub browser authentication provider offers token fallback', async () => {
  const app = harness({ getSession: async () => {
    throw Error('No authentication provider github is currently registered.');
  } });
  try {
    const result = await app.execute('rocketbrain.cloneAuthenticate', { provider: 'github' });
    assert.equal(result.code, 'browser-auth-unavailable');
  } finally { app.registration.dispose(); }
});

test('clone cancellation and status stay distinct from successful clone', async () => {
  const destination = path.join(os.tmpdir(), 'rocketbrain-test-clone-destination');
  const app = harness({ runClone: async (request, options) => new Promise(resolve => {
    options.signal.addEventListener('abort', () => resolve({ status: 'cancelled' }), { once: true });
  }) });
  try {
    const pending = app.execute('rocketbrain.cloneRepository', {
      provider: 'url', url: 'https://example.invalid/repo.git', destination
    });
    assert.equal((await app.execute('rocketbrain.cloneStatus')).phase, 'starting');
    assert.deepEqual(await app.execute('rocketbrain.cancelClone'), { status: 'cancel-requested' });
    assert.deepEqual(await pending, { status: 'cancelled' });
    assert.equal((await app.execute('rocketbrain.cloneStatus')).phase, 'cancelled');
  } finally { app.registration.dispose(); }
});

test('open handoff uses Java Import for trusted projects and plain folder for Safe Mode or unsupported Java', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-clone-open-test-'));
  try {
    await fs.mkdir(path.join(root, '.git'));
    let response = { status: 'opened', requiresContinuation: true };
    const app = harness({ commandResult: name => name === 'rocketbrain.java.importProject' ? response : undefined });
    try {
      const imported = await app.execute('rocketbrain.openClonedProject', { path: root, openInNewWindow: true });
      assert.equal(imported.status, 'opening');
      assert.equal(imported.requiresContinuation, true);
      assert.deepEqual(app.calls[0], ['rocketbrain.java.importProject',
        { uri: { fsPath: root }, openInNewWindow: true }]);
      app.calls.length = 0;
      const safe = await app.execute('rocketbrain.openClonedProject', { path: root, safeMode: true });
      assert.equal(safe.status, 'opening');
      assert.equal(safe.safeMode, true);
      assert.deepEqual(app.calls[0], ['vscode.openFolder', { fsPath: root }, { forceNewWindow: true }]);
      app.calls.length = 0;
      response = { status: 'unsupported' };
      await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.equal(app.calls[0][0], 'rocketbrain.java.importProject');
      assert.equal(app.calls[1][0], 'vscode.openFolder');
      app.calls.length = 0;
      response = { status: 'setup-needed' };
      const setup = await app.execute('rocketbrain.openClonedProject', { path: root });
      assert.equal(setup.status, 'setup-needed');
      assert.equal(app.calls.length, 1);
      app.calls.length = 0;
      const rejected = await app.execute('rocketbrain.openClonedProject', { path: root, trust: 'trust' });
      assert.equal(rejected.code, 'trust-managed-by-desktop');
      assert.equal(app.calls.length, 0);
    } finally { app.registration.dispose(); }
  } finally {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^rocketbrain-clone-open-test-/);
    await fs.rm(root, { recursive: true, force: true });
  }
});
