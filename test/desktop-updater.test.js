'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash } = require('node:crypto');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { makeUpdater, verifyFile } = require('../src/desktop-updater');
const { registerDesktopUpdater, startInstaller } = require('../src/desktop-updater-vscode');

const repo = 'https://github.com/Fenrindale/Rocketbrain';
const assetCdn = 'https://release-assets.githubusercontent.com/github-production-release-asset-2e65be/fake';
const contents = Buffer.from('Windows installer test bytes');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function upload(tag, name, bytes) {
  return {
    name,
    state: 'uploaded',
    size: bytes.length,
    digest: `sha256:${digest(bytes)}`,
    browser_download_url: `${repo}/releases/download/${tag}/${name}`,
  };
}

function release(version, signature = 'unsigned-preview', adjustReceipt = () => {}) {
  const tag = `desktop-v${version}`;
  const assetBase = `RocketbrainDesktop-${version}-win32-x64`;
  const installer = upload(tag, `${assetBase}-setup.exe`, contents);
  const receipt = {
    schemaVersion: 1,
    product: 'Rocketbrain Desktop',
    version,
    target: 'win32-x64',
    installer: {
      name: installer.name,
      size: installer.size,
      sha256: digest(contents),
      authenticode: signature,
    },
  };
  adjustReceipt(receipt);
  const receiptBytes = Buffer.from(JSON.stringify(receipt));
  const receiptAsset = upload(tag, `${assetBase}-update.json`, receiptBytes);
  return {
    installer,
    receipt: receiptAsset,
    receiptBytes,
    metadata: {
      tag_name: tag,
      draft: false,
      prerelease: version.includes('-preview.') || signature === 'unsigned-development',
      published_at: '2026-11-27T12:00:00Z',
      assets: [receiptAsset, installer],
    },
  };
}

function response(body = Buffer.alloc(0), statusCode = 200, headers = {}) {
  return Object.assign(Readable.from([body]), { statusCode, headers });
}

function transport(candidates, options = {}) {
  const requests = [];
  const updater = makeUpdater((url, request) => {
    assert.equal(request.headers.Authorization, undefined);
    assert.equal(request.headers.Cookie, undefined);
    requests.push(url.href);
    if (url.href === 'https://api.github.com/repos/Fenrindale/Rocketbrain/releases?per_page=30&page=1') {
      return response(Buffer.from(JSON.stringify(candidates.map(candidate => candidate.metadata))));
    }
    const receipt = candidates.find(candidate => candidate.receipt.browser_download_url === url.href);
    if (receipt) return response(receipt.receiptBytes);
    if (candidates.some(candidate => candidate.installer.browser_download_url === url.href)) {
      return response(undefined, 302, { location: options.redirect || assetCdn });
    }
    if (url.href === assetCdn) {
      return options.download?.() || response(contents, 200, { 'content-length': String(contents.length) });
    }
    throw new Error(`Unexpected update URL ${url.href}`);
  });
  return { updater, requests };
}

async function stageDirectory(t) {
  const directory = await fsp.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-updater-test-'));
  t.after(async () => fsp.rmdir(directory));
  return directory;
}

function installedDiscoveryHost(t) {
  const directory = String.raw`C:\Isolated Rocketbrain`;
  const appRoot = path.join(directory, 'resources', 'app');
  const commands = new Map(), deadlines = [], messages = [], errors = [], stored = new Map();
  t.mock.method(fsp, 'realpath', filename => Promise.resolve(
    filename === process.execPath ? path.join(directory, 'Rocketbrain.exe') : filename));
  t.mock.method(fsp, 'readFile', async () => JSON.stringify({
    applicationName: 'rocketbrain-desktop', target: 'user',
    win32MutexName: 'rocketbrain-desktop',
    rocketbrainDesktop: { platform: 'win32-x64', version: '0.38.0', updateChannel: 'development' },
  }));
  const context = {
    extensionPath: path.join(appRoot, 'extensions', 'rocketbrain'),
    globalStorageUri: { scheme: 'vscode-userdata' },
    globalStoragePath: path.join(directory, 'User', 'globalStorage', 'rocketbrain-local.rocketbrain'),
    globalState: { get: (key, fallback) => stored.get(key) ?? fallback,
      async update(key, value) { stored.set(key, value); } },
    subscriptions: [],
  };
  const vscode = {
    env: { appRoot }, ProgressLocation: { Notification: 1 },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() {} }; },
      async executeCommand() {} },
    window: {
      async showInformationMessage(message) { messages.push(message); },
      showErrorMessage(message) { errors.push(message); },
      withProgress(_options, run) { return run({ report() {} }, {
        isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} })
      }); }
    }
  };
  const options = { now: () => 1_000_000,
    setTimer(run, delay) { deadlines.push({ run, delay }); return { unref() {} }; },
    clearTimer() {} };
  return { context, vscode, options, commands, deadlines, messages, errors, stored };
}

test('preview check uses only same-channel upgrades and retrieves receipt without downloading installer', async () => {
  const preview10 = release('1.2.0-preview.10');
  const draft = release('3.0.0-preview.1');
  draft.metadata.draft = true;
  const malformed = release('4.0.0-preview.1');
  malformed.metadata.prerelease = false;
  const { updater, requests } = transport([
    release('1.2.0-preview.2'), preview10, draft, malformed, release('5.1.0', 'signed'), release('0.1.0-preview.1'),
  ]);
  const candidate = await updater.check('1.2.0-preview.1');
  assert.equal(candidate.version, '1.2.0-preview.10');
  assert.equal(candidate.installer.authenticode, 'unsigned-preview');
  assert.equal(requests.length, 2);
  assert.equal(requests[1], preview10.receipt.browser_download_url);
  assert.equal(await updater.check('1.2.0-preview.10'), undefined);
});

test('stable updates exclude preview and require a signed Windows installer receipt', async () => {
  const stable = release('1.1.0', 'signed');
  const unsigned = release('1.2.0');
  assert.equal((await transport([release('2.0.0-preview.1'), stable]).updater.check('1.0.0')).version, '1.1.0');
  await assert.rejects(transport([unsigned]).updater.check('1.0.0'), /does not match this desktop release/);
});

test('numeric development releases use their own update channel without a version suffix', async () => {
  const development = release('0.8.0', 'unsigned-development');
  const signedDevelopment = release('0.9.0', 'signed');
  signedDevelopment.metadata.prerelease = true;
  const stable = release('1.0.0', 'signed');
  const legacy = release('1.1.0-preview.1');
  const { updater } = transport([development, stable, legacy]);
  const candidate = await updater.check('0.7.0', undefined, 'development');
  assert.equal(candidate.version, '0.8.0');
  assert.equal(candidate.installer.authenticode, 'unsigned-development');
  assert.equal(await updater.check('0.8.0', undefined, 'development'), undefined);
  assert.equal((await updater.check('0.7.0', undefined, 'stable')).version, '1.0.0');
  assert.equal((await transport([signedDevelopment]).updater.check('0.7.0', undefined, 'development')).version, '0.9.0');
  assert.equal(await transport([development]).updater.check('0.6.0-preview.1'), undefined);
  const mispublished = release('1.0.0', 'unsigned-development');
  mispublished.metadata.prerelease = false;
  await assert.rejects(transport([mispublished]).updater.check('0.7.0', undefined, 'stable'), /does not match this desktop release/);
  await assert.rejects(updater.check('0.7.0', undefined, 'unrecognized'), /update channel could not be verified/);
});

test('the first preview of a higher minor version replaces the previous preview series', async () => {
  const higher = release('0.3.0-preview.1');
  const { updater } = transport([release('0.2.0-preview.27'), higher]);
  assert.equal((await updater.check('0.2.0-preview.4')).version, '0.3.0-preview.1');
  assert.equal(await updater.check('0.3.0-preview.1'), undefined);
});

test('the receipt and GitHub asset fingerprint must match the pinned installer path and size', async () => {
  const wrongHash = release('1.0.1-preview.1', 'unsigned-preview', receipt => {
    receipt.installer.sha256 = '0'.repeat(64);
  });
  const offsite = release('1.0.1-preview.2');
  offsite.installer.browser_download_url = 'https://example.com/setup.exe';
  const changedReceipt = release('1.0.1-preview.3');
  changedReceipt.receipt.digest = `sha256:${'0'.repeat(64)}`;
  await assert.rejects(transport([wrongHash]).updater.check('1.0.0-preview.1'), /does not match this desktop release/);
  await assert.rejects(transport([offsite]).updater.check('1.0.0-preview.1'), /invalid release metadata/);
  await assert.rejects(transport([changedReceipt]).updater.check('1.0.0-preview.1'), /did not match its GitHub upload/);
});

test('a checked installer stages via the pinned GitHub CDN and re-verification detects tampering', async t => {
  const directory = await stageDirectory(t);
  const { updater, requests } = transport([release('1.1.0-preview.1')]);
  const candidate = await updater.check('1.0.0-preview.1');
  const staged = await updater.stage(candidate, directory);
  try {
    assert.equal(requests.at(-1), assetCdn);
    assert.deepEqual(await fsp.readFile(staged.file), contents);
    await verifyFile(staged.file, candidate.installer);
    await fsp.writeFile(staged.file, Buffer.alloc(contents.length));
    await assert.rejects(verifyFile(staged.file, candidate.installer), /failed its SHA-256/);
  } finally {
    await staged.cleanup();
  }
  assert.deepEqual(await fsp.readdir(directory), []);
});

test('offsite redirects, oversized files, checksum failures and cancellation never leave an installer', async t => {
  const directory = await stageDirectory(t);
  const cases = [
    [{ redirect: 'https://release-assets.githubusercontent.com.example.org/setup.exe' }, /outside its release asset service/],
    [{ download: () => response(Buffer.alloc(contents.length + 1)) }, /exceeded its release receipt/],
    [{ download: () => response(Buffer.alloc(contents.length)) }, /failed its SHA-256/],
    [{}, /aborted/],
  ];
  const candidateRelease = release('1.1.0-preview.1');
  for (const [options, expected] of cases) {
    const { updater } = transport([candidateRelease], options);
    const candidate = await updater.check('1.0.0-preview.1');
    const controller = new AbortController();
    const progress = Object.keys(options).length ? undefined : () => controller.abort();
    await assert.rejects(updater.stage(candidate, directory, controller.signal, progress), expected);
    assert.deepEqual(await fsp.readdir(directory), []);
  }
});

test('the installed desktop binds the updater when the profile uses the vscode-userdata URI scheme',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const directory = String.raw`C:\Isolated Rocketbrain`;
    const appRoot = path.join(directory, 'resources', 'app');
    const commands = [];
    const contexts = [];
    t.mock.method(fsp, 'realpath', filename => Promise.resolve(
      filename === process.execPath ? path.join(directory, 'Rocketbrain.exe') : filename));
    t.mock.method(fsp, 'readFile', async () => JSON.stringify({
      applicationName: 'rocketbrain-desktop',
      target: 'user',
      win32MutexName: 'rocketbrain-desktop',
      rocketbrainDesktop: { platform: 'win32-x64', version: '1.0.0-preview.1' },
    }));
    const context = {
      extensionPath: path.join(appRoot, 'extensions', 'rocketbrain'),
      globalStorageUri: { scheme: 'vscode-userdata' },
      globalStoragePath: path.join(directory, 'User', 'globalStorage', 'rocketbrain-local.rocketbrain'),
      subscriptions: [],
    };
    const vscode = {
      env: { appRoot },
      commands: {
        registerCommand(id) { commands.push(id); return { dispose() {} }; },
        executeCommand(...args) { contexts.push(args); },
      },
    };
    await registerDesktopUpdater(context, vscode);
    assert.deepEqual(commands, ['rocketbrain.desktop.checkForUpdates']);
    assert.deepEqual(contexts, [['setContext', 'rocketbrain.desktopUpdaterAvailable', true]]);
  });

test('installed desktop discovers a newer release after startup without downloading it',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    const checks = [], candidate = { version: '0.42.0', releaseUrl: `${repo}/releases/tag/desktop-v0.42.0`,
      installer: { bytes: 218516973, authenticode: 'unsigned-development' } };
    host.options.updater = { async check(...args) { checks.push(args); return candidate; },
      async stage() { assert.fail('Background discovery must not download the installer.'); } };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    assert.equal(host.deadlines[0].delay, 15_000);
    await host.deadlines[0].run();
    assert.equal(checks.length, 1);
    assert.equal(checks[0][0], '0.38.0');
    assert.equal(checks[0][2], 'development');
    assert.match(host.messages[0], /0\.42\.0 is available/);
    assert.equal(host.stored.get('rocketbrain.desktop.nextUpdateCheckAt.v1'), 1_000_000 + 24 * 60 * 60 * 1000);
    assert.equal(host.deadlines[1].delay, 24 * 60 * 60 * 1000);
    assert.deepEqual(host.errors, []);
    host.context.subscriptions.forEach(item => item.dispose());
  });

test('Updates settings disable automatic checks while manual checks use the selected channel',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    let automatic = false, channel = 'stable', onChange;
    const checks = [], cleared = [];
    host.options.clearTimer = timer => cleared.push(timer);
    host.vscode.workspace = {
      getConfiguration(section) {
        assert.equal(section, 'rocketbrain.desktop');
        return { get(key) { return key === 'autoCheckUpdates' ? automatic : channel; } };
      },
      onDidChangeConfiguration(listener) { onChange = listener; return { dispose() {} }; },
    };
    host.options.updater = { async check(...args) { checks.push(args); return undefined; },
      async stage() { assert.fail('No release is available.'); } };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    assert.equal(host.deadlines.length, 0, 'automatic checks are not scheduled while disabled');
    await host.commands.get('rocketbrain.desktop.checkForUpdates')();
    assert.equal(checks.length, 1);
    assert.equal(checks[0][2], 'stable', 'manual checks retain the chosen channel');
    automatic = true;
    onChange({ affectsConfiguration: key => key === 'rocketbrain.desktop.autoCheckUpdates' });
    assert.equal(host.stored.get('rocketbrain.desktop.nextUpdateCheckAt.v1'), 0);
    assert.equal(host.deadlines.length, 1);
    await host.deadlines.at(-1).run();
    assert.equal(checks.at(-1)[2], 'stable');
    channel = 'development';
    onChange({ affectsConfiguration: key => key === 'rocketbrain.desktop.updateChannel' });
    assert.equal(host.deadlines.at(-1).delay, 15_000);
    await host.deadlines.at(-1).run();
    assert.equal(checks.at(-1)[2], 'development');
    automatic = false;
    onChange({ affectsConfiguration: key => key === 'rocketbrain.desktop.autoCheckUpdates' });
    assert.ok(cleared.length > 0, 'turning automatic checks off clears the scheduled timer');
    host.context.subscriptions.forEach(item => item.dispose());
  });

test('Remind Me Tomorrow leaves the installer untouched and postpones automatic discovery',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    let stageCount = 0;
    host.vscode.window.showInformationMessage = async (message, ...buttons) => {
      host.messages.push(message);
      if (message.includes('is available on GitHub')) {
        assert.ok(buttons.includes('Remind Me Tomorrow'));
        return 'Remind Me Tomorrow';
      }
    };
    host.options.updater = {
      async check() { return { version: '0.42.0', releaseUrl: `${repo}/releases/tag/desktop-v0.42.0`,
        installer: { bytes: 218516973, authenticode: 'unsigned-development' } }; },
      async stage() { stageCount++; },
    };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    await host.deadlines[0].run();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(stageCount, 0);
    assert.equal(host.stored.get('rocketbrain.desktop.nextUpdateCheckAt.v1'), 1_000_000 + 24 * 60 * 60 * 1000);
    host.context.subscriptions.forEach(item => item.dispose());
  });

test('a channel change during a manual check discards the old channel result',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    let channel = 'development', onChange, finishCheck, stageCount = 0;
    host.vscode.workspace = {
      getConfiguration: () => ({ get(key) { return key === 'updateChannel' ? channel : true; } }),
      onDidChangeConfiguration(listener) { onChange = listener; return { dispose() {} }; },
    };
    host.options.updater = { check() { return new Promise(resolve => { finishCheck = resolve; }); },
      async stage() { stageCount++; } };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    const pending = host.commands.get('rocketbrain.desktop.checkForUpdates')();
    channel = 'stable';
    onChange({ affectsConfiguration: key => key === 'rocketbrain.desktop.updateChannel' });
    finishCheck({ version: '0.42.0', releaseUrl: `${repo}/releases/tag/desktop-v0.42.0`,
      installer: { bytes: 218516973, authenticode: 'unsigned-development' } });
    await pending;
    assert.equal(stageCount, 0);
    assert.ok(host.messages.some(message => message.includes('Update settings changed')));
    assert.equal(host.messages.some(message => message.includes('0.42.0 is available')), false);
    host.context.subscriptions.forEach(item => item.dispose());
  });

test('background metadata failure stays quiet and retries later; manual check still reports a release',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    let failing = true, checks = 0;
    host.options.updater = { async check() {
      checks++;
      if (failing) throw Error('Temporary network failure');
      return { version: '0.42.0', releaseUrl: `${repo}/releases/tag/desktop-v0.42.0`,
        installer: { bytes: 218516973, authenticode: 'unsigned-development' } };
    }, async stage() { assert.fail('Dismissed updates must not download.'); } };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    await host.deadlines[0].run();
    assert.equal(checks, 1);
    assert.deepEqual(host.messages, []);
    assert.deepEqual(host.errors, []);
    assert.equal(host.stored.get('rocketbrain.desktop.nextUpdateCheckAt.v1'), 1_000_000 + 6 * 60 * 60 * 1000);
    failing = false;
    await host.commands.get('rocketbrain.desktop.checkForUpdates')();
    assert.equal(checks, 2);
    assert.match(host.messages[0], /0\.42\.0 is available/);
    assert.equal(host.stored.get('rocketbrain.desktop.nextUpdateCheckAt.v1'), 1_000_000 + 24 * 60 * 60 * 1000);
    host.context.subscriptions.forEach(item => item.dispose());
  });

test('closing the desktop cancels an in-flight automatic check without a stale update prompt',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    let finishCheck, signal;
    host.options.updater = { check(_version, cancellation) {
      signal = cancellation;
      return new Promise(resolve => { finishCheck = resolve; });
    }, async stage() { assert.fail('A closed desktop must not download an update.'); } };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    const pending = host.deadlines[0].run();
    assert.equal(signal.aborted, false);
    host.context.subscriptions.forEach(item => item.dispose());
    assert.equal(signal.aborted, true);
    finishCheck({ version: '0.42.0', releaseUrl: `${repo}/releases/tag/desktop-v0.42.0`,
      installer: { bytes: 218516973, authenticode: 'unsigned-development' } });
    await pending;
    assert.deepEqual(host.messages, []);
    assert.deepEqual(host.errors, []);
    assert.equal(host.deadlines.length, 1);
  });

test('an unanswered update notification does not hold the scheduler or start installation after disposal',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    let answer, stages = 0;
    host.vscode.window.showInformationMessage = message => {
      host.messages.push(message);
      if (message.includes('is available on GitHub')) return new Promise(resolve => { answer = resolve; });
      return Promise.resolve();
    };
    host.options.updater = {
      async check() { return { version: '0.42.0', releaseUrl: `${repo}/releases/tag/desktop-v0.42.0`,
        installer: { bytes: 218516973, authenticode: 'unsigned-development' } }; },
      async stage() { stages++; },
    };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    await host.deadlines[0].run();
    assert.equal(host.deadlines.length, 2);
    assert.equal(host.deadlines[1].delay, 24 * 60 * 60 * 1000);
    await host.commands.get('rocketbrain.desktop.checkForUpdates')();
    assert.match(host.messages[1], /already available in the update notification/);
    host.context.subscriptions.forEach(item => item.dispose());
    answer('Download Update');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(stages, 0);
    assert.deepEqual(host.errors, []);
  });

test('Quit & Install asks about running programs before it starts the installer, and Cancel throws the download away',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    // Windows really looks for the signature. Of a text it only says that there is none when the name is one of a script. Nothing runs it.
    const folder = await stageDirectory(t), file = path.join(folder, 'setup.ps1'), candidate = { version: '0.42.0', releaseUrl: `${repo}/releases/tag/desktop-v0.42.0`,
      installer: { bytes: contents.length, sha256: digest(contents), authenticode: 'unsigned-development' } };
    for (const answer of [false, true]) {
      const host = installedDiscoveryHost(t), done = [];
      host.vscode.window.showInformationMessage = async (message, ...buttons) => buttons.find(button => button === 'Download Update');
      host.vscode.window.showWarningMessage = async (_message, _options, button) => button;
      host.vscode.commands.executeCommand = async id => { if (id !== 'setContext') done.push(id); return id === 'rocketbrain.desktop.endPrograms' ? answer : undefined; };
      host.options.updater = { async check() { return candidate; },
        async stage() { await fsp.writeFile(file, contents); return { file, cleanup: async () => { done.push('thrown away'); await fsp.rm(file, { force: true }); } }; } };
      host.options.startInstaller = async (started, _directory, onExit) => { assert.equal(started, file); done.push('installer'); await onExit(); return true; };
      await registerDesktopUpdater(host.context, host.vscode, host.options);
      await host.commands.get('rocketbrain.desktop.checkForUpdates')();
      assert.deepEqual(host.errors, []);
      assert.deepEqual(done, answer ? ['rocketbrain.desktop.endPrograms', 'installer', 'thrown away', 'workbench.action.quit']
        : ['rocketbrain.desktop.endPrograms', 'thrown away']);
      host.context.subscriptions.forEach(item => item.dispose());
      t.mock.restoreAll();
    }
  });

test('a newer release supersedes an unanswered notification and invalidates its old choice',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    const answers = [];
    let latest = '0.42.0', stages = 0;
    host.vscode.window.showInformationMessage = message => {
      host.messages.push(message);
      return new Promise(resolve => { answers.push(resolve); });
    };
    host.options.updater = {
      async check() { return { version: latest, releaseUrl: `${repo}/releases/tag/desktop-v${latest}`,
        installer: { bytes: 218516973, authenticode: 'unsigned-development' } }; },
      async stage() { stages++; },
    };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    await host.deadlines[0].run();
    latest = '0.43.0';
    const manual = host.commands.get('rocketbrain.desktop.checkForUpdates')();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(answers.length, 2);
    assert.match(host.messages[0], /0\.42\.0 is available/);
    assert.match(host.messages[1], /0\.43\.0 is available/);
    answers[0]('Download Update');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(stages, 0);
    assert.match(host.messages[2], /newer Rocketbrain Desktop release/);
    answers[1](undefined);
    await manual;
    host.context.subscriptions.forEach(item => item.dispose());
  });

test('installer launch rechecks extension lifetime after asynchronous directory inspection', async t => {
  let finishInspection, active = true;
  t.mock.method(fsp, 'lstat', () => new Promise(resolve => { finishInspection = resolve; }));
  const pending = startInstaller('C:\\test-setup.exe', 'C:\\Rocketbrain', () => {}, () => active);
  active = false;
  finishInspection({});
  assert.equal(await pending, false);
});

test('manual update check shares a pending background result and reports it to the user',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, async t => {
    const host = installedDiscoveryHost(t);
    let finishCheck, checks = 0;
    host.options.updater = { check() {
      checks++;
      return new Promise(resolve => { finishCheck = resolve; });
    } };
    await registerDesktopUpdater(host.context, host.vscode, host.options);
    const background = host.deadlines[0].run();
    const manual = host.commands.get('rocketbrain.desktop.checkForUpdates')();
    finishCheck(undefined);
    await Promise.all([background, manual]);
    assert.equal(checks, 1);
    assert.match(host.messages[0], /0\.38\.0 is up to date/);
    assert.equal(host.deadlines.length, 2);
    host.context.subscriptions.forEach(item => item.dispose());
  });
