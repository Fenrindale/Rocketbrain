'use strict';

const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { gitRead, inspectRepository, observeChanges, inside, supportedPath } = require('./vcs/changelist-git');

const listCommand = 'rocketbrain.desktop.listRecentWorkingTreeChanges';
const compareCommand = 'rocketbrain.desktop.compareRecentWorkingTreeChange';
const scheme = 'rocketbrain-recent-change';
const gitOptions = { localOnly: true };
const maxFileBytes = 1024 * 1024;
const maxRepositories = 12;
const maxChanges = 128;
const maxSnapshots = 8;
const listingLifetime = 2 * 60 * 1000;
const objectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const comparisonChanged = 'The working tree changed. Open Recent Changes again.';

const local = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment &&
  typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);
const samePath = (a, b) => path.relative(a, b) === '';
const sameFile = (a, b) => ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].every(key => a[key] === b[key]);
const changedText = change => !change.previousPath && change.statuses.some(status => /^[M ]{2}$/.test(status) && status.includes('M')) &&
  change.statuses.every(status => /^[M ]{2}$/.test(status));
const text = bytes => {
  if (bytes.includes(0)) throw Error('Recent Changes compares regular UTF-8 text files.');
  try { return decoder.decode(bytes); }
  catch { throw Error('Recent Changes compares regular UTF-8 text files.'); }
};

async function headOf(repo) {
  const value = (await gitRead(repo.root, ['rev-parse', '--verify', 'HEAD'], gitOptions))?.toString('ascii').trim();
  if (!objectId.test(value ?? '')) throw Error('The repository has no available committed file version.');
  return value;
}

async function inspectWorkingFile(repo, folder, relative) {
  if (!supportedPath(relative)) return;
  const file = path.resolve(repo.root, ...relative.split('/'));
  if (!inside(repo.root, file) || !inside(folder, file)) return;
  try {
    const actual = await fs.realpath(file);
    const stat = await fs.lstat(file, { bigint: true });
    if (samePath(actual, file) && stat.isFile() && !stat.isSymbolicLink() && stat.size <= BigInt(maxFileBytes)) {
      return { file, stat };
    }
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) throw error;
  }
}

async function blobOf(repo, head, relative) {
  const entry = (await gitRead(repo.root, ['ls-tree', '-z', '--full-tree', head, '--', relative], gitOptions)).toString('utf8');
  const match = /^(?:100644|100755) blob ([a-f0-9]+)\t([^\0]+)\0$/.exec(entry);
  if (!match || match[2] !== relative || !objectId.test(match[1])) throw Error('The committed version is not a regular local file.');
  const object = match[1];
  const size = (await gitRead(repo.root, ['cat-file', '-s', object], gitOptions)).toString('ascii').trim();
  if (!/^\d+$/.test(size) || Number(size) > maxFileBytes) throw Error('Recent Changes compares files up to 1 MiB per version.');
  const bytes = await gitRead(repo.root, ['cat-file', 'blob', object], gitOptions);
  if (bytes.length !== Number(size)) throw Error('The committed file version changed while it was read.');
  return bytes;
}

async function fileBytes(entry) {
  const expected = await inspectWorkingFile(entry.repo, entry.folder, entry.relative);
  if (!expected || !samePath(expected.file, entry.file) || !sameFile(expected.stat, entry.stat)) throw Error(comparisonChanged);
  const descriptor = await fs.open(expected.file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const opened = await descriptor.stat({ bigint: true });
    if (!opened.isFile() || !sameFile(entry.stat, opened)) throw Error(comparisonChanged);
    const bytes = Buffer.alloc(Number(opened.size));
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await descriptor.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw Error(comparisonChanged);
      offset += bytesRead;
    }
    const final = await inspectWorkingFile(entry.repo, entry.folder, entry.relative);
    if (!final || !sameFile(entry.stat, final.stat) || !sameFile(entry.stat, await descriptor.stat({ bigint: true }))) {
      throw Error(comparisonChanged);
    }
    return bytes;
  } finally { await descriptor.close(); }
}

function registerRecentWorkingTreeChanges(vscode) {
  const entries = new Map();
  const snapshots = new Map();
  let revision = 0, listing = 0, disposed = false;

  const current = generation => !disposed && vscode.workspace.isTrusted && generation === revision;

  function knownGitRoots() {
    const extension = vscode.extensions?.getExtension('vscode.git');
    if (!extension?.isActive) return [];
    try {
      return (extension.exports.getAPI(1).repositories || []).slice(0, maxRepositories).map(repository => repository.rootUri).filter(local);
    } catch { return []; }
  }

  async function list() {
    const generation = revision, ticket = ++listing;
    entries.clear();
    if (!current(generation)) return [];
    const folders = (vscode.workspace.workspaceFolders || []).filter(folder => local(folder.uri));
    const roots = [...folders.slice(0, maxRepositories).map(folder => folder.uri), ...knownGitRoots()].filter((uri, index, values) =>
      values.findIndex(other => samePath(uri.fsPath, other.fsPath)) === index);
    const candidateRoots = roots.filter(uri => folders.some(folder => inside(folder.uri.fsPath, uri.fsPath))).slice(0, maxRepositories);
    const repositories = new Map();
    const stillListing = () => current(generation) && listing === ticket;
    const probes = await Promise.allSettled(candidateRoots.map(async uri => {
      const folder = vscode.workspace.getWorkspaceFolder(uri);
      if (!local(folder?.uri)) return;
      const [folderPath, candidate] = await Promise.all([fs.realpath(folder.uri.fsPath), fs.realpath(uri.fsPath)]);
      if (!inside(folderPath, candidate) || !stillListing()) return;
      const repo = await inspectRepository(candidate, folderPath);
      if (!repo || !samePath(repo.root, candidate)) return;
      return { repo, folderPath, workspacePath: folder.uri.fsPath };
    }));
    for (const result of probes) {
      if (result.status === 'fulfilled' && result.value) {
        const { repo } = result.value;
        repositories.set(repo.key, result.value);
      }
    }
    if (!stillListing()) return [];
    const observed = await Promise.allSettled([...repositories.values()].map(async ({ repo, folderPath, workspacePath }) => {
      const head = await headOf(repo);
      const { changes } = await observeChanges(repo, { trackedOnly: true, localOnly: true });
      if (!stillListing() || await headOf(repo) !== head) return [];
      return changes.filter(changedText).slice(0, maxChanges).map(change => ({
        repo, folder: folderPath, workspacePath, relative: change.path, head
      }));
    }));
    if (!stillListing()) return [];
    const candidates = observed.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    const files = new Map();
    for (let index = 0; index < candidates.length && stillListing(); index += 12) {
      const results = await Promise.allSettled(candidates.slice(index, index + 12).map(async entry => {
        const observedFile = await inspectWorkingFile(entry.repo, entry.folder, entry.relative);
        return observedFile && { ...entry, ...observedFile };
      }));
      for (const result of results) {
        if (result.status !== 'fulfilled' || !result.value) continue;
        const entry = result.value;
        const key = process.platform === 'win32' ? entry.file.toLowerCase() : entry.file;
        files.set(key, entry);
      }
    }
    if (!stillListing()) return [];
    const selected = [...files.values()].sort((left, right) =>
      Number(right.stat.mtimeNs - left.stat.mtimeNs) || left.file.localeCompare(right.file)).slice(0, maxChanges);
    const expiry = Date.now() + listingLifetime;
    return selected.map(entry => {
      const id = randomUUID();
      entries.set(id, { ...entry, generation, expiry });
      return { id, label: path.basename(entry.file), detail: path.relative(entry.folder, entry.file).split(path.sep).join('/') };
    });
  }

  async function compare(id) {
    const entry = entries.get(id);
    if (!entry || entry.expiry < Date.now() || !current(entry.generation)) throw Error(comparisonChanged);
    const folder = (vscode.workspace.workspaceFolders || []).find(item => local(item.uri) && samePath(item.uri.fsPath, entry.workspacePath));
    if (!folder || !samePath(await fs.realpath(folder.uri.fsPath), entry.folder)) throw Error(comparisonChanged);
    const repo = await inspectRepository(entry.repo.root, entry.folder);
    if (!repo || repo.key !== entry.repo.key || await headOf(repo) !== entry.head || !current(entry.generation)) {
      throw Error(comparisonChanged);
    }
    const before = await blobOf(repo, entry.head, entry.relative);
    const after = await fileBytes(entry);
    if (await headOf(repo) !== entry.head || !current(entry.generation)) throw Error(comparisonChanged);
    if (before.equals(after)) throw Error('The saved file already matches its committed version.');
    const left = text(before), right = text(after);
    const snapshot = randomUUID(), filename = path.basename(entry.file);
    const makeUri = side => vscode.Uri.from({ scheme, path: '/' + snapshot + '/' + side + '/' + filename });
    while (snapshots.size >= maxSnapshots) snapshots.delete(snapshots.keys().next().value);
    snapshots.set(snapshot, { filename, left, right, generation: entry.generation });
    try {
      await vscode.commands.executeCommand('vscode.diff', makeUri('left'), makeUri('right'),
        filename + ' (Committed ↔ Working Tree)', { preview: true });
    } catch (error) {
      snapshots.delete(snapshot);
      throw error;
    }
  }

  const provider = vscode.workspace.registerTextDocumentContentProvider(scheme, {
    provideTextDocumentContent(uri) {
      const [snapshot, side, filename, ...extra] = uri.path.slice(1).split('/');
      const saved = snapshots.get(snapshot);
      if (!saved || !current(saved.generation) || extra.length || saved.filename !== filename ||
          (side !== 'left' && side !== 'right')) return 'This comparison is no longer available. Open Recent Changes again.';
      return saved[side];
    }
  });
  const workspaceChange = vscode.workspace.onDidChangeWorkspaceFolders(() => { revision++; entries.clear(); snapshots.clear(); });
  const registrations = [
    provider, workspaceChange,
    vscode.commands.registerCommand(listCommand, list),
    vscode.commands.registerCommand(compareCommand, compare)
  ];
  return { dispose() {
    if (disposed) return;
    disposed = true;
    for (const item of registrations) item.dispose();
    entries.clear();
    snapshots.clear();
  } };
}

module.exports = { registerRecentWorkingTreeChanges, listCommand, compareCommand };
