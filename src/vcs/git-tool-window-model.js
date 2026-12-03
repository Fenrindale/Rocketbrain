'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { inspectRepository, observeChanges, gitRead, invokeGit, supportedPath, inside } = require('./changelist-git');
const { discoverSubmoduleRoots } = require('./submodule-roots');

const run = promisify(execFile);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const decode = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
const fullHash = /^[0-9a-f]{40,64}$/;
const samePath = (left, right) => process.platform === 'win32'
  ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
  : path.resolve(left) === path.resolve(right);
const maxCommits = 120;
const maxRefs = 500;

function lines(bytes) { return decode(bytes).split(/\r?\n/).filter(Boolean); }

function parseRefs(bytes) {
  const records = lines(bytes), refs = [];
  for (const record of records) {
    const parts = record.split('\0');
    if (parts.length !== 3 || !/^refs\/(?:heads|remotes)\//.test(parts[0]) || !fullHash.test(parts[1])) {
      throw Error('Git returned an unrecognized branch list. Refresh the Log window.');
    }
    refs.push({ ref: parts[0], head: parts[1], current: parts[2] === '*' });
  }
  return refs;
}

function parseLog(bytes) {
  if (!bytes.length) return [];
  const fields = decode(bytes).split('\0');
  const commits = [];
  for (let index = 0; index < fields.length;) {
    if (fields[index] === '') { index++; continue; }
    if (index + 5 >= fields.length) throw Error('Git returned an incomplete Log record.');
    const [id, parents, author, date, subject, decoration] = fields.slice(index, index + 6);
    if (!fullHash.test(id) || parents && !parents.split(' ').every(value => fullHash.test(value)) ||
        !date) throw Error('Git returned an invalid Log record.');
    commits.push({ id, parents: parents ? parents.split(' ') : [], author, date, subject, decoration });
    index += 6;
  }
  return commits;
}

function parseChangedFiles(bytes) {
  if (!bytes.length) return [];
  const fields = decode(bytes).split('\0');
  if (fields.pop() !== '') throw Error('Git returned incomplete changed-file records.');
  const result = [];
  for (let index = 0; index < fields.length;) {
    const status = fields[index++], file = fields[index++];
    if (!/^[ADMTCUXB]$/.test(status) || !supportedPath(file)) {
      throw Error('Git returned an unsupported changed-file record.');
    }
    result.push({ status, path: file });
    if (result.length > 2000) throw Error('The commit contains too many paths to show safely.');
  }
  return result;
}

async function optionalHead(root) {
  try {
    const { stdout } = await invokeGit(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], undefined, { localOnly: true });
    const value = decode(stdout).trim();
    if (!fullHash.test(value)) throw Error('Git returned an invalid HEAD.');
    return value;
  } catch (error) {
    if (error.code === 1) return null;
    throw Error('Git could not read the current branch head.');
  }
}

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

async function logSnapshot(repo, branchRef = null) {
  const refs = parseRefs(await gitRead(repo.root, ['for-each-ref', '--count=' + maxRefs,
    '--format=%(refname)%00%(objectname)%00%(HEAD)', 'refs/heads', 'refs/remotes'], { localOnly: true }));
  if (branchRef && !refs.some(item => item.ref === branchRef)) throw Error('The selected branch is no longer available.');
  const args = ['log', '--max-count=' + maxCommits,
    '--format=%H%x00%P%x00%an%x00%aI%x00%s%x00%D%x00', '-z', '--no-show-signature',
    ...(branchRef ? [branchRef] : ['--all'])];
  const commits = parseLog(await gitRead(repo.root, args, { localOnly: true }));
  return { repositoryKey: repo.key, branchRef, refs, commits, truncated: commits.length === maxCommits };
}

async function commitDetails(repo, id) {
  if (!fullHash.test(id)) throw Error('Select a commit from the current Log list.');
  const metadata = decode(await gitRead(repo.root, ['show', '-s',
    '--format=%H%x00%P%x00%an%x00%aI%x00%cn%x00%cI%x00%B', id], { localOnly: true }));
  const parts = metadata.split('\0');
  if (parts.length !== 7 || parts[0] !== id) throw Error('Git returned incomplete commit details.');
  const files = parseChangedFiles(await gitRead(repo.root, ['diff-tree', '--root', '-m', '--first-parent',
    '--no-commit-id', '-r', '--name-status', '-z', '--no-renames', id], { localOnly: true }));
  return { id, parents: parts[1].split(' ').filter(Boolean), author: parts[2], authored: parts[3],
    committer: parts[4], committed: parts[5], message: parts[6].trim(), files };
}

async function commitFileDiff(repo, id, file) {
  if (!fullHash.test(id) || !supportedPath(file)) throw Error('Select a changed file from the current commit.');
  const details = await commitDetails(repo, id);
  if (!details.files.some(item => item.path === file)) throw Error('This file is no longer in the selected commit.');
  const bytes = await gitRead(repo.root, ['show', '--format=', '--no-ext-diff', '--no-renames', id, '--', file],
    { localOnly: true });
  if (bytes.length > 1024 * 1024) throw Error('This diff is too large to open in the tool window.');
  return decode(bytes);
}

async function workingFileDiff(repo, expected, file, staged) {
  const now = await commitSnapshot(repo);
  if (now.fingerprint !== expected?.fingerprint || !supportedPath(file) ||
      !(staged ? now.staged : now.unstaged).some(item => item.path === file)) {
    throw Error('The selected changed file is stale. Refresh the Commit window.');
  }
  const bytes = await gitRead(repo.root, ['diff', ...(staged ? ['--cached'] : []), '--no-ext-diff',
    '--no-renames', '--', file], { localOnly: true });
  if (bytes.length > 1024 * 1024) throw Error('This diff is too large to open in the tool window.');
  return decode(bytes);
}

async function commitSnapshot(repo) {
  const head = await optionalHead(repo.root);
  const observed = await observeChanges(repo, { localOnly: true });
  const staged = observed.changes.filter(item => item.statuses.some(status => status !== '??' && status[0] !== ' '));
  const unstaged = observed.changes.filter(item => item.statuses.some(status => status === '??' || status[1] !== ' '));
  const stagedRaw = await gitRead(repo.root, ['diff', '--cached', '--raw', '-z', '--no-ext-diff', '--no-renames'],
    { localOnly: true });
  const statusRaw = await gitRead(repo.root, ['status', '--porcelain=v1', '-z', '--untracked-files=all',
    '--ignore-submodules=all', '--renames'], { localOnly: true });
  const branch = decode(await gitRead(repo.root, ['branch', '--show-current'], { localOnly: true })).trim();
  const fingerprint = hash(Buffer.from(JSON.stringify([repo.key, head, branch, hash(statusRaw), hash(stagedRaw)])));
  return { repositoryKey: repo.key, head, branch, staged, unstaged, omitted: observed.omitted,
    fingerprint, canCommit: staged.length > 0 && Boolean(branch) };
}

function writeEnvironment() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  env.GIT_TERMINAL_PROMPT = '0';
  env.GIT_NO_LAZY_FETCH = '1';
  env.GIT_ALLOW_PROTOCOL = '';
  env.LC_ALL = 'C';
  return env;
}

async function gitWrite(repo, args) {
  try {
    await run('git', ['--literal-pathspecs', '-c', 'core.fsmonitor=false', ...args], {
      cwd: repo.root, env: writeEnvironment(), windowsHide: true, timeout: 60000,
      maxBuffer: 1024 * 1024, encoding: 'buffer'
    });
  } catch (error) {
    if (error.code === 'ENOENT') throw Error('Install Git on the extension host PATH.');
    if (error.killed) throw Error('Git did not finish within 60 seconds. Refresh and check repository state.');
    throw Error('Git could not complete the selected action. Check hooks, permissions and repository state.');
  }
}

async function verifiedSnapshot(repo, folders, expected) {
  await currentRepository(repo, folders);
  const now = await commitSnapshot(repo);
  if (!expected || now.fingerprint !== expected.fingerprint || now.repositoryKey !== expected.repositoryKey) {
    throw Error('The Git changes changed after this view was rendered. Refresh before acting.');
  }
  return now;
}

async function stageFile(repo, folders, expected, file) {
  const now = await verifiedSnapshot(repo, folders, expected);
  const selected = now.unstaged.find(item => item.path === file);
  if (!selected || !supportedPath(file)) throw Error('Select a current unstaged file.');
  const paths = selected.previousPath && supportedPath(selected.previousPath)
    ? [file, selected.previousPath] : [file];
  await gitWrite(repo, ['add', '-A', '--', ...paths]);
  return commitSnapshot(repo);
}

async function unstageFile(repo, folders, expected, file) {
  const now = await verifiedSnapshot(repo, folders, expected);
  const selected = now.staged.find(item => item.path === file);
  if (!selected || !supportedPath(file)) {
    throw Error('Select a current staged file.');
  }
  const paths = selected.previousPath && supportedPath(selected.previousPath)
    ? [file, selected.previousPath] : [file];
  if (now.head) await gitWrite(repo, ['reset', '--quiet', 'HEAD', '--', ...paths]);
  else await gitWrite(repo, ['rm', '--cached', '--ignore-unmatch', '--', ...paths]);
  return commitSnapshot(repo);
}

async function commitStaged(repo, folders, expected, message) {
  const now = await verifiedSnapshot(repo, folders, expected);
  const clean = typeof message === 'string' && message.trim();
  if (!now.canCommit || !clean || clean.length > 10000 || /\0/.test(clean)) {
    throw Error('Select staged changes on a branch and enter a commit message.');
  }
  const check = await gitRead(repo.root, ['diff', '--cached', '--check'], { localOnly: true });
  if (check.length) throw Error('Git reported whitespace errors in the staged diff. Review them before committing.');
  await verifiedSnapshot(repo, folders, expected);
  await gitWrite(repo, ['commit', '-m', clean]);
  return { head: await optionalHead(repo.root), snapshot: await commitSnapshot(repo) };
}

module.exports = { parseRefs, parseLog, parseChangedFiles, workspaceRepositories, currentRepository,
  logSnapshot, commitDetails, commitFileDiff, workingFileDiff, commitSnapshot, stageFile, unstageFile, commitStaged };
