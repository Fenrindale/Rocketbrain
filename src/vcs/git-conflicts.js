'use strict';

// The merge conflicts of a repository: the files Git left unmerged, the three versions of one, taking one side, saving a merged
// result, the commits that each side brought and marking files resolved (docs/desktop-03820-git-conflicts.md,
// docs/desktop-05890-merge-window.md). `git` is the runner of the Git window actions: (root, args, options) => Promise<{ out }>.

const fs = require('node:fs/promises');
const path = require('node:path');
const { changedWords, commonBase, merge3, resolveWords } = require('./merge3');
const { resolveImports } = require('./merge-imports');
const { makeFolder, versionName } = require('../external-diff');

const LIMIT = 4 * 1024 * 1024, MOST_COMMITS = 1000, AT_ONCE = 100;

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

// The stages of Yours and Theirs. While a rebase runs, IntelliJ IDEA 2026.3 named the branch being rebased Yours and the branch it
// goes onto Theirs (docs/desktop-03860-git-branch-arrows.md), the other way round from Git's ours and theirs then.
async function sides(git, root) {
  return await rebasing(git, root) ? { ours: 3, theirs: 2 } : { ours: 2, theirs: 3 };
}

// The unmerged files with what each side did to them.
async function conflictFiles(git, root) {
  const stage = await sides(git, root);
  return unmergedOf(await read(git, root, ['ls-files', '-u', '-z'])).map(({ path: file, stages }) =>
    ({ path: file, base: !!stages[1], ours: sideOf(!!stages[stage.ours]), theirs: sideOf(!!stages[stage.theirs]) }));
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
  // The five readings run together: the Commit window reads them each time the changes are read.
  const [unmerged, merging, pick, undone, rebase] = await Promise.all([read(git, root, ['ls-files', '-u', '-z']), read(git, root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).catch(() => ''), picked(git, root), reverted(git, root), rebasing(git, root)]);
  const files = [...new Set(unmergedOf(unmerged).map(entry => entry.path))], head = merging.trim();
  // A rebase, a cherry-pick or a revert stopped at a conflict leaves the message of the commit it was applying, with the files of the conflict,
  // in MERGE_MSG too.
  if (!head && !pick && !undone && !rebase) return { conflicts: files, message: null };
  const file = (await read(git, root, ['rev-parse', '--git-path', 'MERGE_MSG'])).trim();
  const message = (await fs.readFile(path.resolve(root, file), 'utf8').catch(() => '')).replace(/\r\n/g, '\n').replace(/\s+$/, '');
  return { conflicts: files, message: message || null };
}

// One Git call for both folders: the sides of every file ask it.
const picked = async (git, root) => (await read(git, root, ['rev-parse', '-q', '--verify', 'CHERRY_PICK_HEAD^{commit}']).catch(() => '')).trim() || null;
// The commit that a stopped revert takes back.
const reverted = async (git, root) => (await read(git, root, ['rev-parse', '-q', '--verify', 'REVERT_HEAD^{commit}']).catch(() => '')).trim() || null;

// The commit a stopped cherry-pick was applying (docs/desktop-03890-git-cherry-pick-state.md).
const cherryPickInfo = async (git, root) => commitInfo(git, root, await picked(git, root));
const revertInfo = async (git, root) => commitInfo(git, root, await reverted(git, root));
async function commitInfo(git, root, id) {
  if (!id) return null;
  const [author, subject] = (await read(git, root, ['show', '-s', '--format=%an%x00%s', id])).replace(/\n$/, '').split('\0');
  return { id, author, subject };
}

async function rebasing(git, root) {
  const folders = (await read(git, root, ['rev-parse', '--git-path', 'rebase-merge', '--git-path', 'rebase-apply'])).split(/\r?\n/).filter(Boolean);
  for (const folder of folders) if (await fs.access(path.resolve(root, folder)).then(() => true, () => false)) return true;
  return false;
}

// What a stopped rebase goes onto: the branch at that commit, local ones first, or the commit; and the commit it was applying.
async function rebaseInfo(git, root) {
  const text = async name => {
    for (const folder of ['rebase-merge', 'rebase-apply']) {
      const file = (await read(git, root, ['rev-parse', '--git-path', `${folder}/${name}`])).trim();
      const value = (await fs.readFile(path.resolve(root, file), 'utf8').catch(() => null))?.trim();
      if (value) return value;
    }
    return null;
  };
  const verified = async value => /^[0-9a-f]{7,64}$/i.test(value ?? '') ? (await read(git, root, ['rev-parse', '-q', '--verify', `${value}^{commit}`]).catch(() => '')).trim() || null : null;
  const onto = await verified(await text('onto'));
  const named = onto ? (await read(git, root, ['for-each-ref', '--points-at', onto, '--format=%(refname)', 'refs/heads', 'refs/remotes']).catch(() => '')).split('\n').filter(Boolean) : [];
  const ref = named.find(item => item.startsWith('refs/heads/')) ?? named.find(item => !item.endsWith('/HEAD'));
  const applied = (await verified(await text('stopped-sha'))) ?? ((await read(git, root, ['rev-parse', '-q', '--verify', 'REBASE_HEAD^{commit}']).catch(() => '')).trim() || null);
  const [author, subject] = applied ? (await read(git, root, ['show', '-s', '--format=%an%x00%s', applied])).replace(/\n$/, '').split('\0') : [];
  return {
    onto: onto ? { kind: ref ? 'branch' : 'commit', name: ref ? ref.replace(/^refs\/(?:heads|remotes)\//, '') : onto.slice(0, 8), id: onto } : null,
    applying: applied ? { id: applied, author, subject } : null,
  };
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
// changed with the words that differ, and for a conflict the text it resolves to word by word or as imports, if it does. A file that
// both sides added has no base; the lines common to both stand for it. ignore: none, or trim or all for the blanks that do not count.
async function mergeVersions(git, root, { path: file, ignore = 'none' }) {
  const { stages } = await unmergedFile(git, root, file), stage = await sides(git, root);
  if (!stages[2] || !stages[3]) throw new ConflictFailure(`${file} was deleted on one side. Accept the side to keep.`);
  const blob = async stage => {
    if (!stages[stage]) return null;
    const text = await read(git, root, ['cat-file', '--filters', `--path=${file}`, stages[stage].id]);
    if (text.length >= LIMIT) throw new ConflictFailure(`${file} is too big to merge here.`);
    if (text.includes('\0')) throw new ConflictFailure(`${file} is not a text file.`);
    return text;
  };
  const [base, ours, theirs] = [await blob(1), await blob(stage.ours), await blob(stage.theirs)], common = base ?? commonBase(ours, theirs);
  const chunks = merge3(common, ours, theirs, ignore).chunks.filter(chunk => chunk.kind !== 'same').map(chunk => {
    const isConflict = chunk.kind === 'conflict', simple = isConflict ? resolveWords(chunk.text.base, chunk.text.ours, chunk.text.theirs) : undefined;
    const imports = isConflict ? resolveImports(file, chunk.text) : undefined, words = changedWords(chunk, ignore);
    return { ...chunk, ...simple !== undefined && { simple }, ...imports !== undefined && { imports }, ...words && { words } };
  });
  const parted = await sideRanges(git, root);
  return { path: file, base: common, added: base === null, ours, theirs, chunks, revision: parted?.theirs.tip ?? null, hasDetails: !!parted };
}

// The files of a conflict for a program that merges them (docs/desktop-05900-external-diff-tools.md): yours, theirs and what both come from, as the
// working tree would hold them, and the file itself, which takes the result. A file that both sides added comes from an empty one.
async function mergeFiles(git, root, { path: file }) {
  const { stages } = await unmergedFile(git, root, file), stage = await sides(git, root), result = inside(root, file);
  if (!stages[2] || !stages[3]) throw new ConflictFailure(`${file} was deleted on one side. Accept the side to keep.`);
  if (Object.values(stages).some(({ mode }) => !mode.startsWith('100')) || !(await fs.lstat(result).catch(() => undefined))?.isFile()) throw new ConflictFailure(`${file} is no file that a program could merge.`);
  const folder = await makeFolder(), files = [];
  try {
    for (const [mark, number] of [['left', stage.ours], ['right', stage.theirs], ['base', 1]]) {
      const target = path.join(folder, versionName(file, mark)), place = path.join(folder, mark); files.push(target);
      if (!stages[number]) { await fs.writeFile(target, ''); continue; }
      await git(root, ['checkout-index', `--stage=${number}`, `--prefix=${place.replaceAll('\\', '/')}/`, '--', file], { quiet: true });
      await fs.rename(path.join(place, ...file.split('/')), target); await fs.rm(place, { recursive: true, force: true });
    }
  } catch (error) { await fs.rm(folder, { recursive: true, force: true }).catch(() => {}); throw error; }
  return { files: [...files, result], folder };
}

// The commits that each side brought: those since the two parted, or the one commit that a rebase or a cherry-pick applies. Undefined when
// the conflicts come from something else, such as a stash.
async function sideRanges(git, root) {
  const id = async name => (await read(git, root, ['rev-parse', '-q', '--verify', `${name}^{commit}`]).catch(() => '')).trim() || null;
  const [head, merging, pick, rebase] = await Promise.all([id('HEAD'), id('MERGE_HEAD'), picked(git, root), rebasing(git, root)]);
  const applied = !merging && rebase ? (await rebaseInfo(git, root)).applying?.id : merging ? null : pick, other = merging ?? applied;
  if (!head || !other) return undefined;
  const from = (await read(git, root, ['merge-base', head, other]).catch(() => '')).trim() || null;
  const mine = { tip: head, from }, theirs = merging ? { tip: merging, from } : { tip: other, from: null, single: true };
  // Yours is the commit of the branch while it is rebased; see sides().
  return rebase && !merging ? { ours: theirs, theirs: mine } : { ours: mine, theirs };
}

// Show Details of the merge window: the commits of one side, the newest first, all of them or those that changed the file.
async function mergeCommits(git, root, { side, path: file }) {
  if (side !== 'ours' && side !== 'theirs') throw new ConflictFailure('Choose yours or theirs.');
  const range = (await sideRanges(git, root))?.[side];
  if (!range) return { commits: [], isCut: false };
  const args = ['log', `--format=%x1e%H%x1f%an%x1f%ae%x1f%aI%x1f%B`, ...range.single ? ['-1'] : ['-n', String(MOST_COMMITS + 1)], range.tip, ...!range.single && range.from ? [`^${range.from}`] : [], '--', ...file && !range.single ? [`:(literal,top)${file}`] : []];
  const commits = (await read(git, root, args)).split('\x1e').filter(part => part.trim()).map(part => {
    const [commit, author, email, time, ...message] = part.split('\x1f'), text = message.join('\x1f').replace(/\s+$/, '');
    return { id: commit, author, email, time, message: text, subject: text.split('\n')[0] };
  });
  return { commits: commits.slice(0, MOST_COMMITS), isCut: commits.length > MOST_COMMITS };
}

// Takes one side for each file: its version goes to the working tree; a side that deleted the file deletes it. The file stays unmerged
// until finishConflicts.
async function acceptSide(git, root, { paths, side }) {
  if (side !== 'ours' && side !== 'theirs') throw new ConflictFailure('Choose yours or theirs.');
  if (!Array.isArray(paths) || !paths.length) throw new ConflictFailure('Choose a file.');
  const stage = (await sides(git, root))[side];
  for (const file of paths) {
    const { stages } = await unmergedFile(git, root, file);
    if (stages[stage]) await git(root, ['checkout', stage === 2 ? '--ours' : '--theirs', '--', file]);
    else await fs.rm(inside(root, file), { force: true });
  }
  return { paths };
}

// Apply Changes and Save and Close of the merge window: the merged text goes to the file, which stays unmerged until finishConflicts.
async function writeMerge(git, root, { path: file, text }) {
  if (typeof text !== 'string') throw new ConflictFailure('There is no merged text.');
  await unmergedFile(git, root, file);
  await fs.writeFile(inside(root, file), text);
  return { path: file };
}

// Accept and Finish of the Conflicts window, and Close for the files that are resolved by then: the files go to the index as they stand in
// the working tree. A file that something else has marked resolved in the meantime is left alone.
async function finishConflicts(git, root, { paths }) {
  if (!Array.isArray(paths) || paths.some(file => typeof file !== 'string')) throw new ConflictFailure('Choose a file.');
  const unmerged = new Set(unmergedOf(await read(git, root, ['ls-files', '-u', '-z'])).map(item => item.path)), chosen = paths.filter(file => unmerged.has(file));
  for (let at = 0; at < chosen.length; at += AT_ONCE) await git(root, ['--literal-pathspecs', 'add', '-A', '--', ...chosen.slice(at, at + AT_ONCE)]);
  return { paths: chosen };
}

module.exports = { unmergedOf, conflictFiles, mergedName, mergeState, rebaseBranch, rebaseInfo, cherryPickInfo, revertInfo, mergeVersions, mergeFiles, mergeCommits, acceptSide, writeMerge, finishConflicts };
