'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { inside, inspectRepository } = require('./changelist-git');
const { discoverSubmoduleRoots } = require('./submodule-roots');
const { gitProgram } = require('./git-program');
const run = promisify(execFile);

const stateKey = 'rocketbrain.ideaVcsDirectoryMappings.v1';
const commands = Object.freeze({
  list: 'rocketbrain.idea.vcs.directoryMappings',
  apply: 'rocketbrain.idea.vcs.applyDirectoryMappings',
  enable: 'rocketbrain.idea.vcs.enableVersionControlIntegration'
});

function registerIdeaDirectoryMappings(context, vscode, {
  getMode = () => 'intellij', fileSystem = fs, inspect = inspectRepository,
  discoverSubmodules = directory => discoverSubmoduleRoots(directory, { fileSystem, inspect }),
  gitInit = directory => run(gitProgram(), ['init'], { cwd: directory, windowsHide: true, timeout: 30000,
    env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))) })
} = {}) {
  let disposed = false;
  const subscriptions = [];
  const ready = () => {
    if (disposed || getMode() !== 'intellij') throw Error('Open IntelliJ IDEA mode to manage version control mappings.');
  };
  const roots = () => (vscode.workspace.workspaceFolders || []).filter(folder =>
    folder.uri?.scheme === 'file' && !folder.uri.authority && path.isAbsolute(folder.uri.fsPath))
    .map(folder => path.resolve(folder.uri.fsPath));
  const saved = () => {
    const value = context.workspaceState?.get(stateKey);
    return value?.version === 1 && Array.isArray(value.mappings) ? value : null;
  };
  const same = (left, right) => process.platform === 'win32'
    ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
    : path.resolve(left) === path.resolve(right);
  const mappedGitRoots = () => {
    if (disposed || getMode() !== 'intellij') return null;
    const state = saved();
    return state ? state.mappings.filter(row => row.vcs === 'Git' && typeof row.directory === 'string')
      .map(row => row.directory) : null;
  };
  const owner = async (directory, workspaceRoots) => {
    const real = await fileSystem.realpath(directory);
    for (const root of workspaceRoots) {
      if (inside(await fileSystem.realpath(root), real)) return root;
    }
    return undefined;
  };
  const gitApi = async () => {
    const extension = vscode.extensions?.getExtension?.('vscode.git');
    if (!extension) return null;
    const exports = extension.isActive ? extension.exports : await extension.activate();
    return exports?.getAPI?.(1) || null;
  };

  async function directoryMappings() {
    ready();
    const workspaceRoots = roots();
    const state = saved();
    const trusted = vscode.workspace.isTrusted;
    const api = trusted ? await gitApi() : null;
    const submoduleCandidates = [];
    if (trusted && api) {
      for (const root of workspaceRoots) {
        try { submoduleCandidates.push(...await discoverSubmodules(root)); }
        catch { /* A damaged submodule cannot prevent the project root from being shown. */ }
      }
    }
    const mappings = state ? state.mappings.map(row => ({ directory: row.directory, vcs: row.vcs })) : [];
    if (!state) {
      for (const root of workspaceRoots) {
        let vcs = 'None';
        const real = await fileSystem.realpath(root);
        if (trusted && api) {
          try {
            const repo = await inspect(root, root);
            if (repo?.root && same(repo.root, real)) vcs = 'Git';
          } catch { /* Keep the root visible; a later explicit mapping reports validation errors. */ }
        }
        mappings.push({ directory: real, vcs });
        if (vcs === 'Git') for (const submodule of submoduleCandidates) {
          if (inside(real, submodule) && !mappings.some(row => same(row.directory, submodule))) {
            mappings.push({ directory: submodule, vcs: 'Git' });
          }
        }
      }
    }
    const listed = [];
    for (const row of mappings) {
      let valid = true;
      if (trusted) {
        try {
          const root = await owner(row.directory, workspaceRoots);
          const stat = root && await fileSystem.stat(row.directory);
          valid = Boolean(root && stat?.isDirectory());
          if (valid && row.vcs === 'Git') {
            const repo = await inspect(row.directory, root);
            valid = Boolean(repo?.root && same(repo.root, row.directory));
          }
        } catch { valid = false; }
      }
      listed.push({ ...row, valid });
    }
    const ignoredRoots = Array.isArray(state?.ignoredRoots) ? state.ignoredRoots.filter(value =>
      typeof value === 'string' && path.isAbsolute(value)) : [];
    const unregisteredRoots = [];
    if (trusted && api) {
      const candidates = [...workspaceRoots, ...submoduleCandidates,
        ...(api.repositories || []).map(repo => repo.rootUri?.fsPath)]
        .filter(value => typeof value === 'string' && path.isAbsolute(value));
      for (const candidate of candidates) {
        try {
          const real = await fileSystem.realpath(candidate);
          if (unregisteredRoots.some(value => same(value, real)) ||
              ignoredRoots.some(value => same(value, real)) ||
              mappings.some(row => row.vcs === 'Git' && same(row.directory, real))) continue;
          const root = await owner(real, workspaceRoots);
          if (!root) continue;
          const repo = await inspect(real, root);
          if (repo?.root && same(repo.root, real)) unregisteredRoots.push(real);
        } catch { /* A stale host repository is not an actionable unregistered root. */ }
      }
    }
    return { status: 'listed', projectRoot: workspaceRoots[0] ? await fileSystem.realpath(workspaceRoots[0]) : null,
      gitAvailable: Boolean(api),
      mappings: listed, unregisteredRoots, ignoredRoots,
      discoveryScope: 'Opened project roots, initialized Git submodules, and repositories detected by the Git extension' };
  }

  async function applyDirectoryMappings(request) {
    ready();
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before changing version control mappings.');
    const workspaceRoots = roots();
    if (!workspaceRoots.length) throw Error('Open a local project before changing version control mappings.');
    if (!request || !Array.isArray(request.mappings) || !Array.isArray(request.ignoredRoots) ||
        request.mappings.length > 100 || request.ignoredRoots.length > 100) {
      throw Error('Directory mappings must contain at most 100 mappings and ignored roots.');
    }
    const api = await gitApi();
    const normalized = [];
    for (const row of request.mappings) {
      if (typeof row?.directory !== 'string' || !path.isAbsolute(row.directory) ||
          !['Git', 'None'].includes(row.vcs)) throw Error('Choose a local directory and Git or None.');
      const directory = path.resolve(row.directory);
      const real = await fileSystem.realpath(directory);
      const root = await owner(real, workspaceRoots);
      if (!root) throw Error('Choose a directory inside an open project.');
      const workspaceReal = await fileSystem.realpath(root);
      if (!inside(workspaceReal, real)) throw Error('The mapped directory leaves the open project.');
      if (normalized.some(item => same(item.directory, real))) throw Error('The same directory is mapped more than once.');
      const stat = await fileSystem.stat(real);
      if (!stat.isDirectory()) throw Error('Choose an existing project directory.');
      if (row.vcs === 'Git') {
        if (!api) throw Error('Git integration is unavailable. Enable the bundled Git extension.');
        const repo = await inspect(real, workspaceReal);
        if (repo?.root && !same(repo.root, real)) {
          throw Error('The mapped directory belongs to another Git root. Select that root or initialize a repository here.');
        }
        if (!repo) throw Error('The mapped directory is not a Git repository. Use Enable Version Control Integration to initialize the project root.');
      }
      normalized.push({ directory: real, vcs: row.vcs });
    }
    const ignoredRoots = [];
    for (const value of request.ignoredRoots) {
      if (typeof value !== 'string' || !path.isAbsolute(value)) throw Error('Choose a local root to ignore.');
      const directory = path.resolve(value);
      const real = await fileSystem.realpath(directory);
      const root = await owner(real, workspaceRoots);
      if (!root) throw Error('The ignored root is outside the open project.');
      const workspaceReal = await fileSystem.realpath(root);
      if (!inside(workspaceReal, real)) throw Error('The ignored root leaves the open project.');
      if (!ignoredRoots.some(item => same(item, real))) ignoredRoots.push(real);
    }
    await context.workspaceState.update(stateKey, { version: 1, mappings: normalized, ignoredRoots });
    try { await vscode.commands.executeCommand('rocketbrain.vcs.mappingsChanged'); }
    catch { /* Git tool windows can activate after the mapping command. */ }
    return { status: 'applied', mappings: normalized, ignoredRoots };
  }

  async function enableVersionControlIntegration() {
    ready();
    if (!vscode.workspace.isTrusted) throw Error('Trust the project before enabling version control integration.');
    const projectRoot = roots()[0];
    if (!projectRoot) throw Error('Open a local project before enabling version control integration.');
    const real = await fileSystem.realpath(projectRoot);
    if (!await gitApi()) throw Error('Git integration is unavailable. Enable the bundled Git extension.');
    const snapshot = await directoryMappings();
    for (const row of snapshot.mappings) {
      if (!['Git', 'None'].includes(row.vcs)) {
        throw Error('Resolve an unsupported VCS mapping in Settings before enabling Git.');
      }
      let candidate;
      try { candidate = await fileSystem.realpath(row.directory); }
      catch { throw Error('Resolve an invalid directory mapping in Settings before enabling Git.'); }
      if (same(candidate, real)) continue;
      const workspace = await owner(candidate, roots());
      if (!workspace) throw Error('Resolve a mapping outside the open project in Settings before enabling Git.');
      let stat;
      try { stat = await fileSystem.stat(candidate); }
      catch { throw Error('Resolve an invalid directory mapping in Settings before enabling Git.'); }
      if (!stat.isDirectory()) throw Error('Resolve a non-directory mapping in Settings before enabling Git.');
      if (row.vcs === 'Git') {
        const repository = await inspect(candidate, workspace);
        if (!repository?.root || !same(repository.root, candidate)) {
          throw Error('Resolve an invalid Git root in Settings before enabling Git.');
        }
      }
    }
    for (const ignored of snapshot.ignoredRoots) {
      let candidate;
      try { candidate = await fileSystem.realpath(ignored); }
      catch { throw Error('Resolve an invalid ignored root in Settings before enabling Git.'); }
      if (!await owner(candidate, roots())) {
        throw Error('Resolve an ignored root outside the open project in Settings before enabling Git.');
      }
    }
    let repo = await inspect(real, real);
    let initialized = false;
    if (!repo) {
      let metadataExists = false;
      try { await fileSystem.stat(path.join(real, '.git')); metadataExists = true; }
      catch (error) { if (error?.code !== 'ENOENT') throw error; }
      if (metadataExists) throw Error('Git metadata exists but the project repository cannot be verified.');
      try { await gitInit(real); }
      catch (error) { throw Error(`Git could not initialize the project repository: ${error.message}`); }
      initialized = true;
      repo = await inspect(real, real);
      if (!repo?.root || !same(repo.root, real)) {
        throw Error('Git initialization finished but the project repository could not be verified.');
      }
    }
    if (!same(repo.root, real)) throw Error('The project is inside another Git repository. Choose its root in Directory Mappings.');
    const mappings = snapshot.mappings.map(row => ({ directory: row.directory, vcs: row.vcs }));
    let existing;
    for (const row of mappings) {
      if (same(await fileSystem.realpath(row.directory), real)) { existing = row; break; }
    }
    if (existing) existing.vcs = 'Git'; else mappings.push({ directory: real, vcs: 'Git' });
    let applied;
    try { applied = await applyDirectoryMappings({ mappings, ignoredRoots: snapshot.ignoredRoots }); }
    catch (error) {
      if (initialized) throw Error(`Git repository was initialized, but its mapping was not saved: ${error.message}. Open Directory Mappings to retry.`);
      throw error;
    }
    return { ...applied, status: 'enabled', initialized, projectRoot: real };
  }

  for (const [name, command] of Object.entries(commands)) subscriptions.push(
    vscode.commands.registerCommand(command, name === 'list' ? directoryMappings :
      name === 'apply' ? applyDirectoryMappings : enableVersionControlIntegration));
  return { directoryMappings, applyDirectoryMappings, enableVersionControlIntegration, mappedGitRoots,
    dispose() { disposed = true; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { commands, stateKey, registerIdeaDirectoryMappings };
