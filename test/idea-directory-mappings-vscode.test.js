'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { commands, stateKey, registerIdeaDirectoryMappings } = require('../src/vcs/idea-directory-mappings-vscode');

function host({ trusted = true, gitAvailable = true } = {}) {
  const root = path.resolve('IdeaVcsFixture');
  const nested = path.join(root, 'module');
  const outside = path.resolve('OutsideIdeaVcsFixture');
  const repositories = new Set([root, nested]);
  const state = new Map(), registered = new Map(), refreshed = [], initialized = [];
  let mode = 'intellij';
  const uri = fsPath => ({ scheme: 'file', fsPath });
  const vscode = {
    workspace: { isTrusted: trusted, workspaceFolders: [{ uri: uri(root), name: 'IdeaVcsFixture' }] },
    extensions: { getExtension(id) {
      if (id !== 'vscode.git' || !gitAvailable) return;
      return { isActive: true, exports: { getAPI: () => ({ repositories: [...repositories].map(value =>
        ({ rootUri: uri(value) })) }) } };
    } },
    commands: {
      registerCommand(id, handler) { registered.set(id, handler); return { dispose() { registered.delete(id); } }; },
      async executeCommand(id) { refreshed.push(id); }
    }
  };
  const context = { workspaceState: {
    get(key) { return state.get(key); },
    async update(key, value) { state.set(key, value); }
  } };
  const fileSystem = {
    async realpath(value) { return path.resolve(value); },
    async stat(value) {
      if (![root, nested].includes(value)) throw Object.assign(Error('missing'), { code: 'ENOENT' });
      return { isDirectory: () => true };
    }
  };
  const inspect = async value => repositories.has(value) ? { root: value } : null;
  const gitInit = async value => { initialized.push(value); repositories.add(value); };
  const api = registerIdeaDirectoryMappings(context, vscode, { getMode: () => mode, fileSystem, inspect, gitInit });
  return { root, nested, outside, repositories, state, registered, refreshed, initialized, vscode, context, fileSystem,
    inspect, api, setMode(value) { mode = value; } };
}

test('IntelliJ Git mappings apply atomically and None removes the repository from the tool-window selection', async () => {
  const ui = host();
  assert.deepEqual([...ui.registered.keys()].sort(), Object.values(commands).sort());
  const initial = await ui.api.directoryMappings();
  assert.equal(initial.projectRoot, ui.root);
  assert.deepEqual(initial.mappings.map(row => [row.directory, row.vcs]), [[ui.root, 'Git']]);
  assert.equal(ui.api.mappedGitRoots(), null, 'an existing workspace keeps its legacy Git discovery until edited');
  await ui.api.applyDirectoryMappings({ mappings: [{ directory: ui.root, vcs: 'None' }], ignoredRoots: [] });
  assert.deepEqual(ui.api.mappedGitRoots(), []);
  assert.deepEqual((await ui.api.directoryMappings()).unregisteredRoots.sort(), [ui.root, ui.nested].sort());
  assert.deepEqual(ui.refreshed, ['rocketbrain.vcs.mappingsChanged']);
  assert.deepEqual(ui.state.get(stateKey).mappings, [{ directory: ui.root, vcs: 'None' }]);
  await ui.api.applyDirectoryMappings({ mappings: [
    { directory: ui.root, vcs: 'None' }, { directory: ui.nested, vcs: 'Git' }
  ], ignoredRoots: [ui.root] });
  assert.deepEqual(ui.api.mappedGitRoots(), [ui.nested]);
  assert.deepEqual((await ui.api.directoryMappings()).unregisteredRoots, []);
  ui.api.dispose();
  assert.deepEqual([...ui.registered], []);
  const reopened = registerIdeaDirectoryMappings(ui.context, ui.vscode,
    { fileSystem: ui.fileSystem, inspect: ui.inspect });
  assert.deepEqual(reopened.mappedGitRoots(), [ui.nested]);
  assert.deepEqual((await reopened.directoryMappings()).mappings.map(row => row.vcs), ['None', 'Git']);
  reopened.dispose();
});

test('invalid, duplicate, unavailable, untrusted and wrong-mode mappings never overwrite saved project state', async () => {
  const ui = host();
  const before = { mappings: [{ directory: ui.root, vcs: 'Git' }], ignoredRoots: [] };
  await ui.api.applyDirectoryMappings(before);
  const persisted = ui.state.get(stateKey);
  await assert.rejects(ui.api.applyDirectoryMappings({ mappings: [{ directory: ui.outside, vcs: 'Git' }],
    ignoredRoots: [] }), /inside an open project/);
  await assert.rejects(ui.api.applyDirectoryMappings({ mappings: [
    { directory: ui.root, vcs: 'Git' }, { directory: ui.root, vcs: 'None' }
  ], ignoredRoots: [] }), /more than once/);
  await assert.rejects(ui.api.applyDirectoryMappings({ mappings: [{ directory: ui.root, vcs: 'Mercurial' }],
    ignoredRoots: [] }), /Git or None/);
  assert.strictEqual(ui.state.get(stateKey), persisted);
  ui.setMode('datagrip');
  assert.equal(ui.api.mappedGitRoots(), null);
  await assert.rejects(ui.api.directoryMappings(), /IntelliJ IDEA mode/);
  await assert.rejects(ui.api.applyDirectoryMappings(before), /IntelliJ IDEA mode/);
  assert.strictEqual(ui.state.get(stateKey), persisted);
  const untrusted = host({ trusted: false });
  await assert.rejects(untrusted.api.applyDirectoryMappings(before), /Trust the project/);
  const noGit = host({ gitAvailable: false });
  await assert.rejects(noGit.api.applyDirectoryMappings(before), /Git integration is unavailable/);
  assert.equal(noGit.state.has(stateKey), false);
});

test('Settings never initializes a missing repository; explicit Enable does so only after the confirmation command', async () => {
  const ui = host();
  ui.repositories.delete(ui.root);
  const before = await ui.api.directoryMappings();
  assert.equal(before.mappings[0].vcs, 'None');
  await assert.rejects(ui.api.applyDirectoryMappings({ mappings: [{ directory: ui.root, vcs: 'Git' }],
    ignoredRoots: [] }), /Use Enable Version Control Integration/);
  assert.deepEqual(ui.initialized, []);
  assert.equal(ui.state.has(stateKey), false);
  const enabled = await ui.api.enableVersionControlIntegration();
  assert.equal(enabled.status, 'enabled');
  assert.equal(enabled.initialized, true);
  assert.deepEqual(ui.initialized, [ui.root]);
  assert.deepEqual(ui.api.mappedGitRoots(), [ui.root]);
  assert.equal((await ui.api.directoryMappings()).mappings[0].valid, true);
});

test('an aliased workspace stores and lists the real Git root without losing project ownership', async () => {
  const ui = host();
  const alias = path.resolve('AliasIdeaVcsFixture');
  ui.vscode.workspace.workspaceFolders = [{ uri: { scheme: 'file', fsPath: alias }, name: 'AliasIdeaVcsFixture' }];
  ui.fileSystem.realpath = async value => path.resolve(value) === alias ? ui.root : path.resolve(value);
  const listing = await ui.api.directoryMappings();
  assert.equal(listing.projectRoot, ui.root);
  assert.deepEqual(listing.mappings.map(row => row.directory), [ui.root]);
  assert.equal((await ui.api.applyDirectoryMappings({ mappings: [{ directory: ui.root, vcs: 'Git' }],
    ignoredRoots: [] })).status, 'applied');
  assert.deepEqual(ui.api.mappedGitRoots(), [ui.root]);
});

test('Enable initializes an owned project with real Git only after the confirmation command', async () => {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rocketbrain-idea-vcs-'));
  try {
    const state = new Map(), registered = new Map();
    const vscode = {
      workspace: { isTrusted: true, workspaceFolders: [{ uri: { scheme: 'file', fsPath: root } }] },
      extensions: { getExtension: () => ({ isActive: true, exports: { getAPI: () => ({ repositories: [] }) } }) },
      commands: { registerCommand(id, handler) {
        registered.set(id, handler); return { dispose() { registered.delete(id); } };
      }, async executeCommand() {} }
    };
    const context = { workspaceState: { get: key => state.get(key),
      update: async (key, value) => { state.set(key, value); } } };
    const api = registerIdeaDirectoryMappings(context, vscode);
    const before = await api.directoryMappings();
    assert.equal(before.mappings[0].vcs, 'None');
    await assert.rejects(fs.stat(path.join(root, '.git')), { code: 'ENOENT' });
    assert.equal(state.has(stateKey), false);
    const result = await registered.get(commands.enable)();
    assert.equal(result.initialized, true);
    assert.equal((await fs.stat(path.join(root, '.git'))).isDirectory(), true);
    assert.equal((await api.directoryMappings()).mappings[0].valid, true);
    assert.deepEqual(api.mappedGitRoots(), [root]);
    api.dispose();
  } finally {
    const resolved = await fs.realpath(root);
    if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('rocketbrain-idea-vcs-')) {
      throw Error('Unexpected temporary IntelliJ Git fixture path.');
    }
    await fs.rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('a stale existing mapping stops Git initialization before touching the project', async () => {
  const ui = host();
  ui.repositories.delete(ui.root);
  const previous = { version: 1, mappings: [{ directory: path.join(ui.root, 'moved'), vcs: 'Git' }],
    ignoredRoots: [] };
  ui.state.set(stateKey, previous);
  assert.equal((await ui.api.directoryMappings()).mappings[0].valid, false);
  await assert.rejects(ui.api.enableVersionControlIntegration(), /Resolve an invalid directory mapping/);
  assert.deepEqual(ui.initialized, []);
  assert.strictEqual(ui.state.get(stateKey), previous);
});
