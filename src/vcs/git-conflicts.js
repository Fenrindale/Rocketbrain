'use strict';

// The merge conflicts of a repository: the files Git left unmerged, the three versions of one, taking one side, saving a merged
// result and resolving the simple conflicts (docs/desktop-03820-git-conflicts.md). `git` is the runner of the Git window
// actions: (root, args, options) => Promise<{ out }>.

const fs = require('node:fs/promises');
const path = require('node:path');
const { commonBase, merge3, resolveSimple, resolveWords } = require('./merge3');

const LIMIT = 4 * 1024 * 1024;

class ConflictFailure extends Error {
  constructor(message) { super(message); this.name = 'GitFailure'; }
}

const read = (git, root, args) => git(root, args, { quiet: true }).then(result => result.out);

// `git ls-files -u -z`: "<mode> <object> <stage>\t<path>" for every stage of every unmerged path.
function unmergedOf(out) {
  const files = new Map();
  for (const entry of String(out).split('\0')) {
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const [mode, id, stage] = entry.slice(0, tab).split(' '), file = entry.slice(tab + 1);
    if (!/^[123]$/.test(stage) || !file) continue;
    const item = files.get(file) ?? { path: file, stages: {} };
    item.stages[stage] = { mode, id };
    files.set(file, item);
  }
  return [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
}

const sideOf = present => present ? 'Modified' : 'Deleted';

// The unmerged files with what each side did to them.
async function conflictFiles(git, root) {
  return unmergedOf(await read(git, root, ['ls-files', '-u', '-z'])).map(({ path: file, stages }) =>
    ({ path: file, base: !!stages[1], ours: sideOf(!!stages[2]), theirs: sideOf(!!stages[3]) }));
}

// The branch that is merged in, from the message Git keeps for the merge; else the short name of the commit.
async function mergedName(git, root) {
  const file = (await read(git, root, ['rev-parse', '--git-path', 'MERGE_MSG'])).trim();
  const first = (await fs.readFile(path.resolve(root, file), 'utf8').catch(() => '')).split(/\r?\n/)[0];
  const named = /^Merge (?:remote-tracking )?branch '([^']+)'/.exec(first);
  if (named) return { kind: 'branch', name: named[1] };
  const id = (await read(git, root, ['rev-parse', '--short', 'MERGE_HEAD']).catch(() => '')).trim();
  return id ? { kind: 'commit', name: id } : null;
}

// The Commit tool window while a merge runs: the unmerged files, and the message Git keeps for the merge.
async function mergeState(git, root) {
  const files = [...new Set(unmergedOf(await read(git, root, ['ls-files', '-u', '-z'])).map(entry => entry.path))];
  const head = (await read(git, root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).catch(() => '')).trim();
  // A rebase stopped at a conflict leaves the message of the commit it was applying, with the files of the conflict, in MERGE_MSG too.
  if (!head && !await rebasing(git, root)) return { conflicts: files, message: null };
  const file = (await read(git, root, ['rev-parse', '--git-path', 'MERGE_MSG'])).trim();
  const message = (await fs.readFile(path.resolve(root, file), 'utf8').catch(() => '')).replace(/\r\n/g, '\n').replace(/\s+$/, '');
  return { conflicts: files, message: message || null };
}

async function rebasing(git, root) {
  for (const name of ['rebase-merge', 'rebase-apply']) {
    const folder = (await read(git, root, ['rev-parse', '--git-path', name])).trim();
    if (await fs.access(path.resolve(root, folder)).then(() => true, () => false)) return true;
  }
  return false;
}

// The branch a rebase works on, without refs/heads/; HEAD when the rebase started from a detached HEAD, null when no rebase runs.
async function rebaseBranch(git, root) {
  for (const name of ['rebase-merge', 'rebase-apply']) {
    const file = (await read(git, root, ['rev-parse', '--git-path', name + '/head-name'])).trim();
    const text = (await fs.readFile(path.resolve(root, file), 'utf8').catch(() => null))?.trim();
    if (text) return text.startsWith('refs/heads/') ? text.slice('refs/heads/'.length) : 'HEAD';
  }
  return await rebasing(git, root) ? 'HEAD' : null;
}

async function unmergedFile(git, root, file) {
  if (typeof file !== 'string' || !file) throw new ConflictFailure('Choose a file.');
  const [item] = unmergedOf(await read(git, root, ['ls-files', '-u', '-z', '--', file])).filter(entry => entry.path === file);
  if (!item) throw new ConflictFailure(`${file} has no conflict any more.`);
  return item;
}

const inside = (root, file) => {
  const full = path.resolve(root, file), relative = path.relative(root, full);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new ConflictFailure(`${file} is not in the repository.`);
  return full;
};

// The three versions of a file as the working tree would hold them, and the changes of the merge window: every chunk that a side
// changed, and for a conflict the text it resolves to word by word, if it does. A file that both sides added has no base; the
// lines common to both stand for it.
async function mergeVersions(git, root, { path: file }) {
  const { stages } = await unmergedFile(git, root, file);
  if (!stages[2] || !stages[3]) throw new ConflictFailure(`${file} was deleted on one side. Accept the side to keep.`);
  const blob = async stage => {
    if (!stages[stage]) return null;
    const text = await read(git, root, ['cat-file', '--filters', `--path=${file}`, stages[stage].id]);
    if (text.length >= LIMIT) throw new ConflictFailure(`${file} is too big to merge here.`);
    if (text.includes('\0')) throw new ConflictFailure(`${file} is not a text file.`);
    return text;
  };
  const [base, ours, theirs] = [await blob(1), await blob(2), await blob(3)], common = base ?? commonBase(ours, theirs);
  const chunks = merge3(common, ours, theirs).chunks.filter(chunk => chunk.kind !== 'same').map(chunk => {
    const simple = chunk.kind === 'conflict' ? resolveWords(chunk.text.base, chunk.text.ours, chunk.text.theirs) : undefined;
    return simple === undefined ? chunk : { ...chunk, simple };
  });
  return { path: file, base: common, added: base === null, ours, theirs, chunks };
}

// Takes one side for each file: its version goes to the working tree and the index; a side that deleted the file deletes it.
async function acceptSide(git, root, { paths, side }) {
  if (side !== 'ours' && side !== 'theirs') throw new ConflictFailure('Choose yours or theirs.');
  if (!Array.isArray(paths) || !paths.length) throw new ConflictFailure('Choose a file.');
  for (const file of paths) {
    const { stages } = await unmergedFile(git, root, file);
    if (stages[side === 'ours' ? 2 : 3]) {
      await git(root, ['checkout', `--${side}`, '--', file]);
      await git(root, ['add', '--', file]);
    } else await git(root, ['rm', '-q', '--', file]);
  }
  return { paths };
}

// Writes the merged text of a file and marks it resolved.
async function saveMerge(git, root, { path: file, text }) {
  if (typeof text !== 'string') throw new ConflictFailure('There is no merged text.');
  await unmergedFile(git, root, file);
  await fs.writeFile(inside(root, file), text);
  await git(root, ['add', '--', file]);
  return { path: file };
}

// Save and Close of the merge window: the merged text goes to the file, which stays unmerged.
async function writeMerge(git, root, { path: file, text }) {
  if (typeof text !== 'string') throw new ConflictFailure('There is no merged text.');
  await unmergedFile(git, root, file);
  await fs.writeFile(inside(root, file), text);
  return { path: file };
}

// Resolve All Simple Conflicts: each text file whose conflicts all resolve word by word is written and marked resolved; the
// others stay as they are.
async function resolveSimpleConflicts(git, root, { paths } = {}) {
  const files = await conflictFiles(git, root), chosen = Array.isArray(paths) ? files.filter(file => paths.includes(file.path)) : files;
  const resolved = [], left = [];
  for (const file of chosen) {
    const versions = await mergeVersions(git, root, file).catch(() => null);
    const merged = versions && resolveSimple(versions.base, versions.ours, versions.theirs);
    if (!merged || merged.left) { left.push(file.path); continue; }
    await fs.writeFile(inside(root, file.path), merged.text);
    await git(root, ['add', '--', file.path]);
    resolved.push(file.path);
  }
  return { resolved, left };
}

module.exports = { unmergedOf, conflictFiles, mergedName, mergeState, rebaseBranch, mergeVersions, acceptSide, saveMerge, writeMerge, resolveSimpleConflicts };
