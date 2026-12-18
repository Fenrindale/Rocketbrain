'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { inspectRepository, inside } = require('./changelist-git');
const { discoverSubmoduleRoots } = require('./submodule-roots');

const samePath = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);

async function workspaceRepositories(workspaceFolders, mappedRoots = null) {
  const found = new Map();
  const folders = (workspaceFolders || []).filter(folder => folder.uri?.scheme === 'file' &&
    !folder.uri.authority && typeof folder.uri.fsPath === 'string');
  const realFolders = [];
  for (const folder of folders) {
    try { realFolders.push({ folder, real: await fs.realpath(folder.uri.fsPath) }); }
    catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error; }
  }
  const candidates = mappedRoots === null
    ? realFolders.map(item => ({ directory: item.folder.uri.fsPath, folder: item.folder })) : [];
  if (mappedRoots === null) {
    for (const item of realFolders) {
      try {
        for (const directory of await discoverSubmoduleRoots(item.real)) {
          candidates.push({ directory, folder: item.folder });
        }
      } catch { /* Missing or damaged submodules do not hide the main repository. */ }
    }
  }
  if (mappedRoots !== null) {
    for (const directory of mappedRoots) {
      if (typeof directory !== 'string' || !path.isAbsolute(directory)) continue;
      let real;
      try { real = await fs.realpath(directory); }
      catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) continue; throw error; }
      const folder = realFolders.find(item => inside(item.real, real))?.folder;
      if (folder) candidates.push({ directory, folder });
    }
  }
  for (const { directory, folder } of candidates) {
    if (!folder) continue;
    const repo = await inspectRepository(directory, folder.uri.fsPath);
    if (repo && !found.has(repo.key)) found.set(repo.key, { ...repo, workspaceRoot: await fs.realpath(folder.uri.fsPath) });
  }
  return [...found.values()];
}

async function currentRepository(repo, folders, mappedRoots = null) {
  if (!repo?.root || !repo.workspaceRoot || !repo.key) throw Error('Select a current Git repository.');
  if (mappedRoots !== null) {
    let mapped = false;
    for (const root of mappedRoots) {
      if (typeof root !== 'string' || !path.isAbsolute(root)) continue;
      let real;
      try { real = await fs.realpath(root); }
      catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) continue; throw error; }
      if (samePath(real, repo.root)) {
        mapped = true; break;
      }
    }
    if (!mapped) throw Error('The Git repository is no longer mapped to this project.');
  }
  const roots = [];
  for (const folder of folders || []) {
    if (folder.uri?.scheme !== 'file' || folder.uri.authority) continue;
    try { roots.push(await fs.realpath(folder.uri.fsPath)); }
    catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error; }
  }
  if (!roots.some(root => inside(root, repo.root) && inside(root, repo.workspaceRoot))) {
    throw Error('The Git repository is no longer in the open local workspace.');
  }
  const latest = await inspectRepository(repo.root, repo.workspaceRoot);
  if (!latest || latest.key !== repo.key || latest.root !== repo.root) {
    throw Error('The Git worktree changed. Refresh its tool window.');
  }
  return latest;
}

module.exports = { workspaceRepositories, currentRepository };
