'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { validateCloneRequest, validationFailureMessage, runGitClone, progressFromLine,
  summarizeGitConfigEnvironment, prepareGitConfigEnvironment } = require('../src/git/clone-core');

test('Git config environment summary reveals only bounded count and pair completeness', () => {
  const complete = { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'http.secret.example.extraHeader',
    GIT_CONFIG_VALUE_0: '', GIT_CONFIG_KEY_1: 'credential.helper', GIT_CONFIG_VALUE_1: 'manager' };
  assert.deepEqual(summarizeGitConfigEnvironment(complete), { count: 2, complete: true });
  assert.deepEqual(summarizeGitConfigEnvironment({ ...complete, GIT_CONFIG_COUNT: '3' }),
    { count: 3, complete: false });
  assert.deepEqual(summarizeGitConfigEnvironment({ ...complete, GIT_CONFIG_COUNT: 'secret' }),
    { count: -1, complete: false });
  assert.deepEqual(prepareGitConfigEnvironment(complete), complete);
  const incomplete = { ...complete, GIT_CONFIG_COUNT: '3',
    GIT_CONFIG_GLOBAL: 'C:/private/gitconfig', GIT_CONFIG_PARAMETERS: 'safe-user-override' };
  const repaired = prepareGitConfigEnvironment(incomplete);
  assert.deepEqual(summarizeGitConfigEnvironment(repaired), { count: 0, complete: true });
  assert.equal(repaired.GIT_CONFIG_GLOBAL, incomplete.GIT_CONFIG_GLOBAL);
  assert.equal(repaired.GIT_CONFIG_PARAMETERS, incomplete.GIT_CONFIG_PARAMETERS);
  assert.equal(incomplete.GIT_CONFIG_COUNT, '3');
});
const { tokenGitEnvironment } = require('../src/git/clone-auth');

test('WSL Git selection rejects a Windows clone destination before creating a staging folder', async () => {
  const destination = path.join(os.tmpdir(), `rocketbrain-wsl-git-path-mismatch-${randomUUID()}`);
  const result = await runGitClone({ provider: 'url',
    url: 'https://example.invalid/team/repository.git', destination }, {
    gitPath: String.raw`\\wsl$\Ubuntu\usr\bin\git`, gitPlatform: 'win32'
  });
  assert.deepEqual(result, { status: 'failed', code: 'wsl-destination-required',
    message: 'Choose a destination in the selected WSL distribution.' });
  await assert.rejects(fs.stat(destination), { code: 'ENOENT' });
});

function git(args, cwd, env = process.env) {
  const result = spawnSync('git', args, { cwd, env, encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, `Git test setup failed: ${args[0]} (${result.status})`);
  return result.stdout.trim();
}

test('clone validation never forwards unrecognized exception messages', () => {
  assert.equal(validationFailureMessage(Error('private-test-token https://ghe.example.invalid/private.git')),
    'Enter a valid repository URL and destination.');
  assert.equal(validationFailureMessage(Error('Choose an absolute destination folder.')),
    'Choose an absolute destination folder.');
});

async function sandbox() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-clone-test-'));
  return {
    root,
    async dispose() {
      assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
      assert.match(path.basename(root), /^rocketbrain-clone-test-/);
      await fs.rm(root, { recursive: true, force: true });
    }
  };
}

async function makeRemote(root, name = 'main') {
  const source = path.join(root, `${name}-source`);
  const remote = path.join(root, `${name}.git`);
  await fs.mkdir(source);
  git(['init', '-q'], source);
  git(['config', 'user.email', 'test@example.invalid'], source);
  git(['config', 'user.name', 'Rocketbrain Test'], source);
  await fs.writeFile(path.join(source, 'README.md'), 'one\n');
  git(['add', '.'], source);
  git(['commit', '-qm', 'first'], source);
  await fs.writeFile(path.join(source, 'README.md'), 'two\n');
  git(['add', '.'], source);
  git(['commit', '-qm', 'second'], source);
  git(['clone', '--bare', '-q', source, remote], root);
  return { source, remote, url: pathToFileURL(remote).href };
}

async function failedCloneFromGitStderr(chunks, exitCode = 128) {
  const box = await sandbox();
  try {
    const destination = path.join(box.root, 'failed-clone');
    function fakeSpawn() {
      const child = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => true;
      setImmediate(() => {
        for (const chunk of chunks) child.stderr.emit('data', chunk);
        child.emit('close', exitCode);
      });
      return child;
    }
    const result = await runGitClone({ provider: 'githubEnterprise',
      server: 'https://ghe.example.invalid',
      url: 'https://ghe.example.invalid/team/private.git', destination }, { spawn: fakeSpawn });
    await assert.rejects(fs.stat(destination), { code: 'ENOENT' });
    return result;
  } finally { await box.dispose(); }
}

test('normal clone lands in final folder with complete history and no staging folder', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'checkout');
    const result = await runGitClone({ provider: 'url', url: remote.url, destination });
    assert.deepEqual(result, { status: 'cloned', destination, opened: false });
    assert.equal(git(['rev-list', '--count', 'HEAD'], destination), '2');
    assert.equal((await fs.readFile(path.join(destination, 'README.md'), 'utf8')).replace(/\r\n/g, '\n'), 'two\n');
    assert.deepEqual((await fs.readdir(box.root)).filter(name => name.includes('.rocketbrain-clone-')), []);
  } finally { await box.dispose(); }
});

test('shallow clone honors numeric depth', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'shallow');
    const result = await runGitClone({ provider: 'url', url: remote.url, destination, shallow: true, depth: 1 });
    assert.equal(result.status, 'cloned');
    assert.equal(git(['rev-list', '--count', 'HEAD'], destination), '1');
    assert.equal(await fs.readFile(path.join(destination, '.git', 'shallow'), 'utf8') !== '', true);
  } finally { await box.dispose(); }
});

test('Windows clone enables long paths for a checkout staged below the final destination', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root, 'longpaths');
    const relative = path.join(...['a', 'b', 'c', 'd'].map(letter => letter.repeat(38)), 'Entry.java');
    const sourceFile = path.join(remote.source, relative);
    await fs.mkdir(path.dirname(sourceFile), { recursive: true });
    await fs.writeFile(sourceFile, 'class Entry {}\n');
    git(['add', '.'], remote.source);
    git(['commit', '-qm', 'long checkout path'], remote.source);
    git(['push', '-q', remote.remote, 'HEAD'], remote.source);

    const destination = path.join(box.root, 'long-checkout');
    if (process.platform === 'win32') {
      assert.ok(path.join(box.root, '.long-checkout.rocketbrain-clone-XXXXXX', relative).length > 260);
      assert.ok(sourceFile.length < 260);
    }
    const launches = [];
    const result = await runGitClone({ provider: 'url', url: remote.url, destination }, {
      gitPlatform: 'win32',
      spawn: (...args) => { launches.push(args[1]); return spawn(...args); }
    });
    assert.equal(result.status, 'cloned');
    assert.deepEqual(launches[0].slice(0, 2), ['-c', 'core.longpaths=true']);
    assert.equal((await fs.readFile(path.join(destination, relative), 'utf8')).replace(/\r\n/g, '\n'),
      'class Entry {}\n');
  } finally { await box.dispose(); }
});

test('completed Git clone survives a transient Windows publish lock', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'delayed-publish');
    let attempts = 0;
    const io = { ...fs, async rename(source, target) {
      attempts++;
      if (attempts < 3) throw Object.assign(Error('simulated Windows lock'), { code: 'EPERM' });
      return fs.rename(source, target);
    } };
    const result = await runGitClone({ provider: 'url', url: remote.url, destination },
      { fs: io, publishRetryDelays: [0, 0] });
    assert.deepEqual(result, { status: 'cloned', destination, opened: false });
    assert.equal(attempts, 3);
    assert.equal(git(['rev-list', '--count', 'HEAD'], destination), '2');
    assert.deepEqual((await fs.readdir(box.root)).filter(name => name.includes('.rocketbrain-clone-')), []);
  } finally { await box.dispose(); }
});

test('Windows publish waits beyond eight transient directory locks and reports its phase', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'long-delayed-publish');
    let attempts = 0;
    const waits = [], progress = [];
    const io = { ...fs, async rename(source, target) {
      attempts++;
      if (attempts <= 10) throw Object.assign(Error('simulated Windows lock'), { code: 'EPERM' });
      return fs.rename(source, target);
    } };
    const result = await runGitClone({ provider: 'url', url: remote.url, destination }, {
      fs: io, publishPlatform: 'win32', publishDelay: async milliseconds => { waits.push(milliseconds); },
      onProgress: event => progress.push(event)
    });
    assert.deepEqual(result, { status: 'cloned', destination, opened: false });
    assert.equal(attempts, 11);
    assert.equal(waits.length, 10);
    assert.deepEqual(waits.slice(-2), [8000, 8000]);
    assert.equal(progress.filter(event => event.phase === 'publish').length, 11);
    assert.equal(progress.filter(event => event.phase === 'publish').some(event => 'percent' in event), false);
    assert.equal(git(['rev-list', '--count', 'HEAD'], destination), '2');
  } finally { await box.dispose(); }
});

test('publish wait cancels without placing or retaining a partial checkout', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'cancel-publish');
    const controller = new AbortController();
    let attempts = 0;
    const io = { ...fs, async rename() {
      attempts++;
      throw Object.assign(Error('simulated Windows lock'), { code: 'EBUSY' });
    } };
    const result = await runGitClone({ provider: 'url', url: remote.url, destination }, {
      fs: io, signal: controller.signal, publishPlatform: 'win32',
      publishDelay: (_milliseconds, _value, { signal }) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(Object.assign(Error('cancelled'),
          { name: 'AbortError' })), { once: true });
        queueMicrotask(() => controller.abort());
      })
    });
    assert.equal(result.status, 'cancelled');
    assert.equal(attempts, 1);
    await assert.rejects(fs.stat(destination), { code: 'ENOENT' });
    assert.deepEqual((await fs.readdir(box.root)).filter(name => name.includes('.rocketbrain-clone-')), []);
  } finally { await box.dispose(); }
});

test('persistent publish lock returns a safe diagnostic and cleans staging', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'blocked-publish');
    let attempts = 0;
    const io = { ...fs, async rename() {
      attempts++;
      throw Object.assign(Error('private path and credential must not escape'), { code: 'EBUSY' });
    } };
    const result = await runGitClone({ provider: 'url', url: remote.url, destination },
      { fs: io, publishRetryDelays: [0, 0] });
    assert.equal(result.code, 'publish-failed');
    assert.deepEqual(result.diagnostic, { phase: 'publish', category: 'filesystem', code: 'EBUSY' });
    assert.equal(attempts, 3);
    assert.equal(JSON.stringify(result).includes('private path'), false);
    await assert.rejects(fs.stat(destination), { code: 'ENOENT' });
    assert.deepEqual((await fs.readdir(box.root)).filter(name => name.includes('.rocketbrain-clone-')), []);
  } finally { await box.dispose(); }
});

test('clone automatically checks out submodules', async () => {
  const box = await sandbox();
  try {
    const moduleRemote = await makeRemote(box.root, 'module');
    const main = await makeRemote(box.root, 'main');
    git(['-c', 'protocol.file.allow=always', 'submodule', 'add', moduleRemote.url, 'modules/module'], main.source);
    git(['commit', '-qam', 'add module'], main.source);
    git(['push', '-q', main.remote, 'HEAD'], main.source);
    const destination = path.join(box.root, 'with-module');
    const result = await runGitClone({ provider: 'url', url: main.url, destination },
      { env: { GIT_ALLOW_PROTOCOL: 'file' } });
    assert.equal(result.status, 'cloned', `Submodule clone result: ${result.code || result.status}`);
    assert.equal((await fs.readFile(path.join(destination, 'modules/module/README.md'), 'utf8')).replace(/\r\n/g, '\n'), 'two\n');
  } finally { await box.dispose(); }
});

test('deselecting submodules clones the parent when automatic submodule checkout fails', async () => {
  const box = await sandbox();
  try {
    const moduleRemote = await makeRemote(box.root, 'module');
    const main = await makeRemote(box.root, 'main');
    git(['-c', 'protocol.file.allow=always', 'submodule', 'add', moduleRemote.url, 'modules/module'], main.source);
    const inaccessible = pathToFileURL(path.join(box.root, 'inaccessible-module.git')).href;
    git(['config', '-f', '.gitmodules', 'submodule.modules/module.url', inaccessible], main.source);
    git(['add', '.gitmodules'], main.source);
    git(['commit', '-qam', 'add inaccessible module'], main.source);
    git(['push', '-q', main.remote, 'HEAD'], main.source);

    const requiredDestination = path.join(box.root, 'module-required');
    const required = await runGitClone({ provider: 'url', url: main.url,
      destination: requiredDestination },
    { env: { GIT_ALLOW_PROTOCOL: 'file' } });
    assert.equal(required.code, 'submodule-failed');
    assert.equal(required.diagnostic.category, 'submodule');
    assert.equal(JSON.stringify(required).includes(inaccessible), false);
    await assert.rejects(fs.stat(requiredDestination), { code: 'ENOENT' });
    assert.deepEqual((await fs.readdir(box.root)).filter(name => name.includes('.rocketbrain-clone-')), []);

    const baseDestination = path.join(box.root, 'base-only');
    const base = await runGitClone({ provider: 'url', url: main.url,
      destination: baseDestination, recurseSubmodules: false }, { env: { GIT_ALLOW_PROTOCOL: 'file' } });
    assert.equal(base.status, 'cloned');
    assert.match(await fs.readFile(path.join(baseDestination, '.gitmodules'), 'utf8'), /inaccessible-module\.git/);
    assert.equal((await fs.readFile(path.join(baseDestination, 'README.md'), 'utf8')).replace(/\r\n/g, '\n'), 'two\n');
    await assert.rejects(fs.stat(path.join(baseDestination, 'modules/module/README.md')), { code: 'ENOENT' });
  } finally { await box.dispose(); }
});

test('existing destination and clone failure preserve final path and clean staging', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'existing');
    await fs.mkdir(destination);
    await fs.writeFile(path.join(destination, 'sentinel'), 'keep');
    const collision = await runGitClone({ provider: 'url', url: remote.url, destination });
    assert.equal(collision.code, 'destination-exists');
    assert.equal(await fs.readFile(path.join(destination, 'sentinel'), 'utf8'), 'keep');
    const missing = path.join(box.root, 'missing');
    const failure = await runGitClone({ provider: 'url', url: pathToFileURL(path.join(box.root, 'absent.git')).href,
      destination: missing });
    assert.equal(failure.status, 'failed');
    await assert.rejects(fs.stat(missing), { code: 'ENOENT' });
    assert.deepEqual((await fs.readdir(box.root)).filter(name => name.includes('.rocketbrain-clone-')), []);
  } finally { await box.dispose(); }
});

test('Git failure returns only safe categories and exit code, never raw stderr or private URLs', async () => {
  const secret = 'fake-personal-token-only-in-stderr';
  const auth = await failedCloneFromGitStderr([
    `remote: HTTP Basic: Access denied for ${secret}\n`,
    'fatal: Authentication failed for https://ghe.example.invalid/team/private.git\n'
  ]);
  assert.equal(auth.code, 'authentication-failed');
  assert.deepEqual(auth.diagnostic, { phase: 'git-clone', category: 'authentication', exitCode: 128 });
  assert.match(auth.message, /Sign in|token/);
  assert.equal(JSON.stringify(auth).includes(secret), false);
  assert.equal(JSON.stringify(auth).includes('ghe.example.invalid'), false);

  const sso = await failedCloneFromGitStderr([
    'remote: The organization requires SAML SSO for https://hidden.example.invalid/team/private.git\n',
    'fatal: unable to access a private repository: HTTP 403\n'
  ]);
  assert.equal(sso.code, 'sso-authorization-required');
  assert.deepEqual(sso.diagnostic, { phase: 'git-clone', category: 'sso-authorization', exitCode: 128 });
  assert.match(sso.message, /authorize.*SSO/i);
  assert.equal(JSON.stringify(sso).includes('hidden.example.invalid'), false);

  const submoduleSso = await failedCloneFromGitStderr([
    'remote: SAML SSO authorization required for a private submodule\n',
    'fatal: Failed to clone submodule a second time, aborting\n'
  ]);
  assert.equal(submoduleSso.code, 'sso-authorization-required');

  const transport = await failedCloneFromGitStderr([
    'fatal: unable to access a private repository: Could not resolve host: hidden.example.invalid\n'
  ]);
  assert.equal(transport.code, 'network-error');
  assert.equal(transport.diagnostic.category, 'transport');
  assert.match(transport.message, /network|proxy|server address/);
  assert.equal(JSON.stringify(transport).includes('hidden.example.invalid'), false);

  const submodule = await failedCloneFromGitStderr([
    'fatal: clone of https://hidden.example.invalid/secret.git into submodule path modules/private failed\n',
    'fatal: Failed to clone submodule a second time, aborting\n'
  ]);
  assert.equal(submodule.code, 'submodule-failed');
  assert.equal(submodule.diagnostic.category, 'submodule');
  assert.match(submodule.message, /submodule.*access/);
  assert.equal(JSON.stringify(submodule).includes('hidden.example.invalid'), false);

  const unknown = await failedCloneFromGitStderr([
    'fatal: unexpected private message with credential secret123\n'
  ], 7);
  assert.equal(unknown.code, 'clone-failed');
  assert.deepEqual(unknown.diagnostic, { phase: 'git-clone', category: 'unknown', exitCode: 7 });
  assert.match(unknown.message, /code 7/);
  assert.doesNotMatch(unknown.message, /Git output/);
  assert.equal(JSON.stringify(unknown).includes('secret123'), false);

  const httpStatus = await failedCloneFromGitStderr([
    "fatal: unable to access 'https://ghe.example.invalid/team/private.git': The requested URL returned error: 403\n"
  ]);
  assert.equal(httpStatus.diagnostic.category, 'authentication');
  const config = await failedCloneFromGitStderr([
    'fatal: bad config line 2 in file C:/private/config-with-secret\n'
  ]);
  assert.equal(config.diagnostic.category, 'unknown');
  assert.equal(config.diagnostic.detail, 'git-config-file');
  assert.equal(typeof config.diagnostic.gitConfigEnvironment.complete, 'boolean');
  assert.ok(Number.isInteger(config.diagnostic.gitConfigEnvironment.count));
  assert.equal(JSON.stringify(config).includes('config-with-secret'), false);
  const environment = await failedCloneFromGitStderr([
    'error: missing config value GIT_CONFIG_VALUE_7\n'
  ]);
  assert.equal(environment.diagnostic.detail, 'git-config-environment');
  const helper = await failedCloneFromGitStderr([
    'fatal: cannot run git-credential-manager: No such file or directory\n'
  ]);
  assert.equal(helper.diagnostic.detail, 'credential-helper');
  const checkout = await failedCloneFromGitStderr([
    'fatal: unable to checkout working tree: filename too long\n'
  ]);
  assert.equal(checkout.diagnostic.detail, 'checkout-path');
});

test('clone child repairs only an incomplete inherited counted Git config bundle', async () => {
  const box = await sandbox();
  try {
    let childEnv;
    function fakeSpawn(_file, _args, options) {
      childEnv = options.env;
      const child = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => true;
      setImmediate(() => child.emit('close', 128));
      return child;
    }
    await runGitClone({ provider: 'url', url: 'https://example.invalid/repo.git',
      destination: path.join(box.root, 'failed-clone') }, {
      spawn: fakeSpawn,
      env: { GIT_CONFIG_COUNT: '3', GIT_CONFIG_KEY_0: 'credential.helper',
        GIT_CONFIG_VALUE_0: 'manager', GIT_CONFIG_GLOBAL: 'C:/private/gitconfig' }
    });
    assert.deepEqual(summarizeGitConfigEnvironment(childEnv), { count: 0, complete: true });
    assert.equal(childEnv.GIT_CONFIG_GLOBAL, 'C:/private/gitconfig');
    assert.equal(Object.keys(childEnv).some(key => /^GIT_CONFIG_(?:KEY|VALUE)_\d+$/.test(key)), false);
  } finally { await box.dispose(); }
});

test('cancellation removes staging and never creates final path', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'cancelled');
    const controller = new AbortController();
    let launched = false;
    function fakeSpawn() {
      launched = true;
      const child = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => { setImmediate(() => child.emit('close', null)); return true; };
      setImmediate(() => controller.abort());
      return child;
    }
    const result = await runGitClone({ provider: 'url', url: remote.url, destination },
      { spawn: fakeSpawn, signal: controller.signal });
    assert.equal(launched, true);
    assert.equal(result.status, 'cancelled');
    await assert.rejects(fs.stat(destination), { code: 'ENOENT' });
    assert.deepEqual((await fs.readdir(box.root)).filter(name => name.includes('.rocketbrain-clone-')), []);
  } finally { await box.dispose(); }
});

test('server-scoped token cannot apply to another host and never enters argv', () => {
  const token = 'example-token-only-for-test';
  const { env, gitPrefixArgs } = tokenGitEnvironment({ provider: 'githubEnterprise',
    server: 'https://enterprise.example.invalid', token });
  assert.equal(gitPrefixArgs.join(' ').includes(token), false);
  const same = spawnSync('git', [...gitPrefixArgs, 'config', '--get-urlmatch', 'http.extraHeader',
    'https://enterprise.example.invalid/team/repo'], { env, encoding: 'utf8', windowsHide: true });
  assert.equal(same.status, 0);
  assert.match(same.stdout, /^AUTHORIZATION: Basic /);
  const other = spawnSync('git', [...gitPrefixArgs, 'config', '--get-urlmatch', 'http.extraHeader',
    'https://other.example.invalid/team/repo'], { env, encoding: 'utf8', windowsHide: true });
  assert.notEqual(other.status, 0);
  assert.equal(other.stdout, '');
});

test('account token adds its explicit Git header after repairing incomplete inherited config', async () => {
  const token = 'synthetic-token-only-for-test';
  const base = { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'credential.helper',
    GIT_CONFIG_VALUE_0: 'manager', GIT_CONFIG_KEY_1: 'http.invalid.extraHeader',
    GIT_CONFIG_GLOBAL: 'C:/private/gitconfig' };
  const { env } = tokenGitEnvironment({ provider: 'githubEnterprise',
    server: 'https://enterprise.example.invalid', token }, base);
  assert.deepEqual(summarizeGitConfigEnvironment(env), { count: 1, complete: true });
  assert.equal(env.GIT_CONFIG_GLOBAL, base.GIT_CONFIG_GLOBAL);
  assert.equal(env.GIT_CONFIG_KEY_1, undefined);
  assert.match(env.GIT_CONFIG_KEY_0, /^http\.https:\/\/enterprise\.example\.invalid\//);
  assert.ok(!JSON.stringify({ ...env, GIT_CONFIG_VALUE_0: '[redacted]' }).includes(token));
  const box = await sandbox();
  try {
    let childEnv;
    function fakeSpawn(_file, _args, options) {
      childEnv = options.env;
      const child = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => true;
      setImmediate(() => child.emit('close', 128));
      return child;
    }
    await runGitClone({ provider: 'githubEnterprise',
      server: 'https://enterprise.example.invalid',
      url: 'https://enterprise.example.invalid/team/repo.git',
      destination: path.join(box.root, 'failed-clone') }, { env, spawn: fakeSpawn });
    assert.deepEqual(summarizeGitConfigEnvironment(childEnv), { count: 1, complete: true });
    assert.equal(childEnv.GIT_CONFIG_KEY_0, env.GIT_CONFIG_KEY_0);
    assert.equal(childEnv.GIT_CONFIG_VALUE_0, env.GIT_CONFIG_VALUE_0);
  } finally { await box.dispose(); }
});

test('account URL, destination, depth and progress validation are explicit', () => {
  const destination = path.join(os.tmpdir(), 'rocketbrain-destination');
  assert.throws(() => validateCloneRequest({ provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
    url: 'https://other.example.invalid/a.git', destination }), /selected account server/);
  assert.throws(() => validateCloneRequest({ provider: 'url', url: 'https://user:secret@example.invalid/a.git',
    destination }), /without embedded credentials/);
  assert.throws(() => validateCloneRequest({ provider: 'url', url: 'https://example.invalid/a.git?token=secret',
    destination }), /without embedded credentials/);
  assert.throws(() => validateCloneRequest({ provider: 'github', server: 'https://ghe.example.invalid',
    url: 'https://ghe.example.invalid/a.git', destination }), /GitHub Enterprise/);
  assert.throws(() => validateCloneRequest({ provider: 'url', url: 'https://example.invalid/a.git',
    destination, shallow: true, depth: 0 }), /1 to 1000000/);
  assert.throws(() => validateCloneRequest({ provider: 'url', url: 'https://example.invalid/a.git',
    destination, recurseSubmodules: 'true' }), /whether to clone submodules/);
  assert.equal(validateCloneRequest({ provider: 'url', url: 'https://example.invalid/a.git',
    destination }).recurseSubmodules, true);
  assert.equal(validateCloneRequest({ provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
    url: 'ssh://git@ghe.example.invalid/team/repo.git', destination }).url,
  'ssh://git@ghe.example.invalid/team/repo.git');
  for (const url of ['octocorp@octocorp.ghe.com:team/repo.git',
    'ssh://octocorp@octocorp.ghe.com/team/repo.git']) {
    assert.equal(validateCloneRequest({ provider: 'githubEnterprise',
      server: 'https://octocorp.ghe.com', url, destination }).url, url);
  }
  assert.equal(validateCloneRequest({ provider: 'url',
    url: 'ssh://git-alias.example.invalid/team/repo.git', destination }).url,
  'ssh://git-alias.example.invalid/team/repo.git');
  assert.equal(validateCloneRequest({ provider: 'url',
    url: 'ssh://octocorp.ghe.com/team/repo.git', destination }).url,
  'ssh://octocorp.ghe.com/team/repo.git');
  assert.equal(validateCloneRequest({ provider: 'url',
    url: 'ssh://octocorp@octocorp.ghe.com/team/repo.git', destination }).url,
  'ssh://octocorp@octocorp.ghe.com/team/repo.git');
  assert.throws(() => validateCloneRequest({ provider: 'url',
    url: 'ssh://git@octocorp.ghe.com/team/repo.git', destination }),
  /without embedded credentials/);
  assert.equal(validateCloneRequest({ provider: 'githubEnterprise',
    server: 'https://ghe.example.invalid',
    url: 'ssh://ghe.example.invalid/team/repo.git', destination }).url,
  'ssh://ghe.example.invalid/team/repo.git');
  assert.throws(() => validateCloneRequest({ provider: 'githubEnterprise',
    server: 'https://octocorp.ghe.com',
    url: 'git@octocorp.ghe.com:team/repo.git', destination }), /HTTPS or SSH/);
  assert.throws(() => validateCloneRequest({ provider: 'githubEnterprise',
    server: 'https://octocorp.ghe.com',
    url: 'ssh://octocorp.ghe.com/team/repo.git', destination }), /HTTPS or SSH/);
  assert.throws(() => validateCloneRequest({ provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
    url: 'ssh://user:secret@ghe.example.invalid/team/repo.git', destination }), /without embedded credentials/);
  assert.throws(() => validateCloneRequest({ provider: 'githubEnterprise', server: 'https://ghe.example.invalid',
    url: 'http://ghe.example.invalid/team/repo.git', destination }), /HTTPS or SSH/);
  assert.deepEqual(progressFromLine('Receiving objects: 42% (42/100)'), { phase: 'receiving', percent: 42 });
});

test('ordinary URL clone leaves installed Git Credential Manager available', async () => {
  const box = await sandbox();
  try {
    const remote = await makeRemote(box.root);
    const destination = path.join(box.root, 'gcm-path');
    let observed;
    function fakeSpawn(_program, args, options) {
      observed = { args, env: options.env };
      const child = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => true;
      setImmediate(() => child.emit('close', 1));
      return child;
    }
    await runGitClone({ provider: 'url', url: remote.url, destination }, { spawn: fakeSpawn });
    assert.equal(observed.args.includes('credential.helper='), false);
    assert.equal(observed.env.GCM_INTERACTIVE, process.env.GCM_INTERACTIVE);
    assert.equal(observed.env.GIT_TERMINAL_PROMPT, process.env.GIT_TERMINAL_PROMPT);
  } finally { await box.dispose(); }
});
