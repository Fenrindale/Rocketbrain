'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { COMMANDS, registerNewProject } = require('./new-project-vscode');

function fakeVscode() {
  const commands = new Map();
  const vscode = { commands: { registerCommand(id, handler) {
    commands.set(id, handler);
    return { dispose() { commands.delete(id); } };
  } }, window: { async showOpenDialog() { return []; } } };
  return { vscode, commands };
}

test('reviewed creation is callable through the desktop command contract and exposes progress', async () => {
  const { vscode, commands } = fakeVscode();
  const request = { kind: 'empty' };
  const calls = [];
  const controller = registerNewProject(vscode, {
    review: async input => { calls.push(['review', input]); return { status: 'ready', reviewId: 'review-1' }; },
    create: async (input, options) => {
      calls.push(['create', input, options.reviewId]);
      options.onProgress({ phase: 'writing', file: '.gitignore' });
      assert.deepEqual(await commands.get(COMMANDS.status)(), { phase: 'writing', file: '.gitignore' });
      return { status: 'created', location: 'D:\\Workspace\\Demo' };
    }
  });
  assert.deepEqual(await commands.get(COMMANDS.review)(request), { status: 'ready', reviewId: 'review-1' });
  assert.equal((await commands.get(COMMANDS.create)({ request, reviewId: 'review-1' })).status, 'created');
  assert.deepEqual(calls.map(item => item[0]), ['review', 'create']);
  assert.deepEqual(await commands.get(COMMANDS.status)(), { phase: 'created' });
  controller.dispose();
  assert.equal(commands.size, 0);
});

test('missing review is rejected and cancellation reaches the active creation signal', async () => {
  const { vscode, commands } = fakeVscode();
  const controller = registerNewProject(vscode, { create: async (_input, options) => new Promise(resolve => {
    options.signal.addEventListener('abort', () => resolve({ status: 'cancelled' }), { once: true });
  }) });
  assert.equal((await commands.get(COMMANDS.create)({ request: {} })).code, 'review-required');
  const pending = commands.get(COMMANDS.create)({ request: {}, reviewId: 'review-1' });
  assert.equal((await commands.get(COMMANDS.create)({ request: {}, reviewId: 'review-1' })).code, 'creation-in-progress');
  assert.equal((await commands.get(COMMANDS.cancel)()).status, 'cancel-requested');
  assert.equal((await pending).status, 'cancelled');
  assert.deepEqual(await commands.get(COMMANDS.status)(), { phase: 'cancelled' });
  controller.dispose();
});

test('wizard defaults report a detected JDK and opening preserves Safe Mode and import outcomes', async () => {
  const { vscode, commands } = fakeVscode();
  const events = [];
  const folder = process.cwd();
  let imported = { status: 'observed-sources' };
  vscode.workspace = { getConfiguration: () => ({ get: () => undefined }) };
  vscode.Uri = { file: fsPath => ({ fsPath }) };
  vscode.commands.executeCommand = async (id, ...args) => {
    events.push([id, ...args]);
    return id === 'rocketbrain.java.importProject' ? imported : undefined;
  };
  const controller = registerNewProject(vscode, {
    context: { globalStoragePath: path.join(folder, '.global-storage-test') },
    detectJdk: () => ({ path: path.join(folder, 'jdk'), version: 25 })
  });
  const defaults = await commands.get(COMMANDS.defaults)();
  assert.ok(path.isAbsolute(defaults.parent));
  assert.equal(defaults.jdkHome, path.join(folder, 'jdk'));
  assert.equal(defaults.javaVersion, 25);
  assert.equal((await commands.get(COMMANDS.open)({ path: folder, safeMode: true, openInNewWindow: true })).status,
    'opening');
  assert.deepEqual(events.at(-1), ['vscode.openFolder', { fsPath: folder }, { forceNewWindow: true }]);
  assert.equal(events.some(event => event[0] === 'rocketbrain.java.importProject'), false);
  assert.equal((await commands.get(COMMANDS.open)({ path: folder, safeMode: false })).status,
    'observed-sources');
  assert.equal(events.at(-1)[0], 'rocketbrain.java.importProject');
  imported = { status: 'not-discovered' };
  assert.equal((await commands.get(COMMANDS.open)({ path: folder })).status, 'not-discovered');
  imported = { status: 'unsupported' };
  assert.equal((await commands.get(COMMANDS.open)({ path: folder })).status, 'opening');
  assert.equal(events.at(-1)[0], 'vscode.openFolder');
  assert.equal((await commands.get(COMMANDS.open)({ path: path.parse(folder).root })).code,
    'invalid-project');
  controller.dispose();
});
