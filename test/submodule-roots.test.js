'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { discoverSubmoduleRoots } = require('../src/vcs/submodule-roots');
const { workspaceRepositories } = require('../src/vcs/git-tool-window-model');
const { registerIdeaDirectoryMappings } = require('../src/vcs/idea-directory-mappings-vscode');

const run = promisify(execFile);
const gitEnvironment = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))),
  GIT_ALLOW_PROTOCOL: 'file' };

async function fixture() {
  const parent = await fs.realpath(os.tmpdir());
  const sandbox = await fs.mkdtemp(path.join(parent, 'rocketbrain-submodule-roots-'));
  const grand = path.join(sandbox, 'grand'), child = path.join(sandbox, 'child'), root = path.join(sandbox, 'root');
  const git = (cwd, ...args) => run('git', ['-c', 'commit.gpgsign=false', ...args],
    { cwd, windowsHide: true, timeout: 30000, env: gitEnvironment });
  const create = async (directory, name) => {
    await fs.mkdir(directory);
    await git(directory, 'init', '--initial-branch=main');
    await git(directory, 'config', 'user.name', 'Rocketbrain fixture');
    await git(directory, 'config', 'user.email', 'fixture@example.invalid');
    await fs.writeFile(path.join(directory, `${name}.java`), `class ${name} {}\n`);
    await git(directory, 'add', '.');
    await git(directory, 'commit', '-m', `${name} fixture`);
  };
  const close = async () => {
    const resolved = await fs.realpath(sandbox);
    if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('rocketbrain-submodule-roots-')) {
      throw Error('Unexpected temporary submodule fixture path.');
    }
    await fs.rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  try {
    await create(grand, 'Grand');
    await create(child, 'Child');
    await git(child, 'submodule', 'add', '--quiet', grand, 'nested/grand');
    await git(child, 'commit', '-am', 'Add nested submodule');
    await create(root, 'Root');
    await git(root, 'submodule', 'add', '--quiet', child, 'modules/child');
    await git(root, 'commit', '-am', 'Add child submodule');
    await git(root, 'submodule', 'update', '--init', '--recursive');
    return { root, childRoot: path.join(root, 'modules', 'child'),
      grandRoot: path.join(root, 'modules', 'child', 'nested', 'grand'), git, close };
  } catch (error) { await close(); throw error; }
}

test('initialized nested submodules become default Git and Directory Mapping roots; explicit mappings still govern selection', async () => {
  const item = await fixture();
  try {
    const roots = await discoverSubmoduleRoots(item.root);
    assert.deepEqual(roots, [item.childRoot, item.grandRoot]);
    const folder = { uri: { scheme: 'file', fsPath: item.root } };
    assert.deepEqual((await workspaceRepositories([folder])).map(row => row.root), [item.root, ...roots]);
    assert.deepEqual((await workspaceRepositories([folder], [item.root])).map(row => row.root), [item.root]);

    const state = new Map();
    const vscode = { workspace: { isTrusted: true, workspaceFolders: [folder] },
      extensions: { getExtension: () => ({ isActive: true, exports: { getAPI: () => ({ repositories: [] }) } }) },
      commands: { registerCommand: () => ({ dispose() {} }), async executeCommand() {} } };
    const context = { workspaceState: { get: key => state.get(key),
      async update(key, value) { state.set(key, value); } } };
    const service = registerIdeaDirectoryMappings(context, vscode);
    assert.deepEqual((await service.directoryMappings()).mappings.map(row => [row.directory, row.vcs]),
      [item.root, ...roots].map(directory => [directory, 'Git']));
    await service.applyDirectoryMappings({ mappings: [{ directory: item.root, vcs: 'Git' }],
      ignoredRoots: [item.childRoot] });
    assert.deepEqual(service.mappedGitRoots(), [item.root]);
    assert.deepEqual((await service.directoryMappings()).unregisteredRoots, [item.grandRoot]);
    service.dispose();

    vscode.workspace.isTrusted = false;
    const untrusted = registerIdeaDirectoryMappings(context, vscode);
    assert.equal((await untrusted.directoryMappings()).mappings.length, 1);
    untrusted.dispose();

    await fs.appendFile(path.join(item.root, '.gitmodules'), '\n[submodule "outside"]\n\tpath = ../child\n');
    assert.deepEqual(await discoverSubmoduleRoots(item.root), roots);
    await item.git(item.root, 'submodule', 'deinit', '-f', '--', 'modules/child');
    assert.deepEqual(await discoverSubmoduleRoots(item.root), []);
    assert.deepEqual((await workspaceRepositories([folder])).map(row => row.root), [item.root]);
  } finally { await item.close(); }
});
