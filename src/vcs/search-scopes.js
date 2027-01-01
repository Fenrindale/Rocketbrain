'use strict';

// What Git knows about the files of a search (docs/desktop-05850-search-scopes.md): which of them are tracked, which are ignored,
// and the files and the lines that are not committed yet. Git is only read here, and never asks a server.
const fs = require('node:fs/promises');
const path = require('node:path');
const { lineChanges, split } = require('../line-diff');
const changelistGit = require('./changelist-git');
const { changedLines } = require('./commit-checks-vscode');

const MOST_LETTERS = 20_000, MOST_CHANGED = 2000, MOST_DIFF = 64 * 1024 * 1024, EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const key = file => process.platform === 'win32' ? path.normalize(file).toLowerCase() : path.normalize(file);
const namesOf = bytes => String(bytes ?? '').split('\0').filter(Boolean);
const slashed = name => name.split(path.sep).join('/');

/** Names in pieces that fit in one command line. */
function* inPieces(names) {
  let piece = [], letters = 0;
  for (const name of names) {
    if (piece.length && letters + name.length > MOST_LETTERS) { yield piece; piece = []; letters = 0; }
    piece.push(name); letters += name.length + 3;
  }
  if (piece.length) yield piece;
}

function createGitScopes({ git: given, opened = () => [] } = {}) {
  const git = { ...changelistGit, ...given };
  /** The nearest folder above a file or a folder that holds a repository. */
  function rootFinder() {
    const known = new Map();
    const rootOf = folder => {
      if (!known.has(folder)) known.set(folder, fs.stat(path.join(folder, '.git')).then(() => folder, () => path.dirname(folder) === folder ? undefined : rootOf(path.dirname(folder))));
      return known.get(folder);
    };
    return rootOf;
  }
  async function byRoot(files) {
    const rootOf = rootFinder(), roots = new Map();
    for (const file of files) { const root = await rootOf(path.dirname(file)); if (root) roots.set(root, [...roots.get(root) ?? [], file]); }
    return roots;
  }
  /** Whether Git keeps one of the folders, or a folder right below one of them. */
  async function isUsed(folders) {
    const rootOf = rootFinder();
    for (const folder of folders) {
      if (await rootOf(folder)) return true;
      for (const entry of await fs.readdir(folder, { withFileTypes: true }).catch(() => [])) if (entry.isDirectory() && await fs.stat(path.join(folder, entry.name, '.git')).then(() => true, () => false)) return true;
    }
    return false;
  }
  /** The files of the list that Git tracks. */
  async function tracked(files) {
    const held = new Set();
    for (const [root, own] of await byRoot(files)) for (const names of inPieces(own.map(file => slashed(path.relative(root, file))))) {
      for (const name of namesOf(await git.gitRead(root, ['ls-files', '-z', '--', ...names], { localOnly: true }))) held.add(key(path.join(root, name)));
    }
    return files.filter(file => held.has(key(file)));
  }
  /** The files of the list that Git does not ignore. A tracked file is not ignored, whatever .gitignore says; a file of no repository isn't either. */
  async function notIgnored(files) {
    const left = new Set();
    for (const [root, own] of await byRoot(files)) {
      const names = own.map(file => slashed(path.relative(root, file)));
      // Git tells with 1 that it ignores none of them.
      const found = await git.invokeGit(root, ['--no-literal-pathspecs', 'check-ignore', '-z', '--stdin'], names.map(name => `${name}\0`).join(''), { localOnly: true }).then(({ stdout }) => stdout, error => {
        if (error.code === 1) return ''; throw Error('Git could not tell which files it ignores.');
      });
      for (const name of namesOf(found)) left.add(key(path.join(root, name)));
    }
    return files.filter(file => !left.has(key(file)));
  }

  // The repositories of the project folders. A folder that was opened by another name, as by a link, keeps that name in what is found.
  async function repositories(folders) {
    const found = new Map();
    for (const folder of folders) {
      const repository = await git.inspectRepository(folder, folder); if (!repository || found.has(repository.root)) continue;
      const real = await fs.realpath(folder).catch(() => folder), inside = path.relative(real, repository.root);
      found.set(repository.root, { ...repository, shown: inside.startsWith('..') || path.isAbsolute(inside) ? repository.root : path.join(folder, inside) });
    }
    return [...found.values()];
  }
  const isGone = statuses => (statuses ?? []).length > 0 && statuses.every(status => status[1] === 'D' || status === 'D ');
  const listed = async repository => (await git.observeChanges(repository, { trackedOnly: true, localOnly: true })).changes.filter(change => !isGone(change.statuses)).map(change => change.path);
  function counted(files) { if (files.length > MOST_CHANGED) throw Error(`More than ${MOST_CHANGED} files have changed. Choose another scope.`); return files; }
  /** The tracked files that are not as the last commit has them. */
  async function changedFiles(folders) {
    const files = [];
    for (const repository of await repositories(folders)) for (const name of await listed(repository)) files.push(path.join(repository.shown, ...name.split('/')));
    return counted(files);
  }
  const read = (root, args) => git.gitRead(root, args, { localOnly: true, most: MOST_DIFF });
  const baseOf = async root => await read(root, ['rev-parse', '-q', '--verify', 'HEAD^{commit}']).then(text => String(text ?? '').trim(), () => '') || EMPTY_TREE;
  /** The lines of the text in an editor that the last commit does not have. */
  async function linesOf(root, base, name, text) {
    const before = await read(root, ['show', '--no-textconv', `${base}:${name}`]).then(bytes => bytes === null ? '' : String(bytes), () => '');
    return lineChanges(split(before), split(text)).filter(({ left, right }) => right > left).map(({ left, right }) => [left + 1, right]);
  }
  /** What is not committed: { files, lines }, where `lines` has [first, last] for every change, counted from 1. With `only`, of that file alone. */
  async function changes(folders, only) {
    const files = [], lines = {}, texts = new Map(opened().map(document => [key(document.uri.fsPath), document]));
    for (const repository of await repositories(folders)) {
      const { root, shown } = repository, at = name => path.join(shown, ...name.split('/')), base = await baseOf(root), names = new Set(await listed(repository));
      // What is typed and not saved is not known to Git.
      const typed = new Map(); for (const [own, document] of texts) { const name = slashed(path.relative(shown, document.uri.fsPath)); if (!name.startsWith('../') && !path.isAbsolute(name)) typed.set(own, { name, document }); }
      for (const { name } of typed.values()) if (!names.has(name) && (await tracked([at(name)])).length) names.add(name);
      const wanted = counted([...names]).filter(name => !only || key(at(name)) === key(only)), onDisk = wanted.filter(name => !typed.has(key(at(name)))), found = new Map();
      for (const piece of inPieces(onDisk)) {
        const diff = await read(root, ['diff', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', base, '--', ...piece]);
        for (const [name, list] of changedLines(diff ?? '')) found.set(key(at(name)), list);
      }
      for (const name of wanted) {
        const file = at(name), own = typed.get(key(file)), list = own ? await linesOf(root, base, name, own.document.getText()) : found.get(key(file)) ?? [];
        if (list.length) { files.push(file); lines[file] = list; }
      }
    }
    return { files, lines };
  }
  return { changedFiles, changes, isUsed, notIgnored, tracked };
}

/** Whether a place stands on the lines of a scope. Both ends are counted from 1; a scope without lines holds the whole file. */
const onLines = (lines, first, last = first) => !lines || lines.some(([from, to]) => first <= to && last >= from);

module.exports = { createGitScopes, inPieces, key, onLines };
