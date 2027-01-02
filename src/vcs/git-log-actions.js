'use strict';

// The actions of the Git tool window: what its branch, tag, commit and file menus run. Every command is written to the Console
// tab through `report`. Names and commits come from the window and are checked again before Git sees them.

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const conflicts = require('./git-conflicts');
const changelists = require('./git-changelists');
const shelf = require('./git-shelf');
const { parseFiles } = require('./git-log-data');
const { gitProgram, missingGit, notStarted } = require('./git-program');
const { DEFAULTS, certificateFlags, isProtectedBranch, pullTagFlags, tagFlags } = require('./git-settings');

const ID = /^[0-9a-f]{40,64}$/;
const STASHES_CHANGED = 'The stashes changed. Look at the list again.';
const LIMIT = 4 * 1024 * 1024, LINE = 2000;
// Without the settings of the Git windows, Git puts changes aside in its own way.
const PLAIN = Object.freeze({ ...DEFAULTS, cleanWorkingTree: 'stash' });
const two = number => String(number).padStart(2, '0');
const clockOf = time => `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())} ${time.getHours() % 12 || 12}:${two(time.getMinutes())} ${time.getHours() < 12 ? 'AM' : 'PM'}`;
// The options of the Git menu's Pull… and Merge… dialogs and the pairs that do not go together (desktop/workbench/rocketbrainGitMenus.ts).
const PULL = Object.freeze({ options: ['--rebase', '--ff-only', '--no-ff', '--squash', '--no-commit', '--no-verify'],
  apart: [['--rebase', '--ff-only'], ['--rebase', '--no-ff'], ['--rebase', '--squash'], ['--rebase', '--no-commit'], ['--no-ff', '--ff-only'], ['--no-ff', '--squash']] });
const MERGE = Object.freeze({ options: ['--no-ff', '--ff-only', '--squash', '-m', '--no-commit', '--no-verify', '--allow-unrelated-histories'],
  apart: [['--no-ff', '--ff-only'], ['--no-ff', '--squash'], ['-m', '--no-commit']] });
const REBASE = Object.freeze({ options: ['--rebase-merges', '--keep-empty', '--root', '--interactive', '--update-refs', '--autosquash', '--no-autosquash'], apart: [['--autosquash', '--no-autosquash'], ['--interactive', '--rebase-merges']] });

class GitFailure extends Error {
  constructor(message, details = {}) { super(message); this.name = 'GitFailure'; Object.assign(this, details); }
}

// Options from a dialog: each one known, once, and none with an option it does not go with.
function chosenOptions(options, { options: known, apart }) {
  if (!Array.isArray(options) || options.some(option => !known.includes(option)) || new Set(options).size !== options.length) throw new GitFailure('Unknown option');
  const pair = apart.find(([one, other]) => options.includes(one) && options.includes(other));
  if (pair) throw new GitFailure(`${pair[0]} does not go with ${pair[1]}`);
  return known.filter(option => options.includes(option));
}

/** The files Git names when it does not overwrite them: changes that are not committed, or files it does not know. */
/** Whether Git tells that the changes it put aside by itself (--autostash) stayed in the stash. Git 2.56 has other words for it than the versions before. */
const isLeftInStash = text => /autostash resulted in conflicts|however applying them\s+resulted in conflicts|could not apply autostash/iu.test(text);
function blockedIn(text) {
  const files = new Set(); let isUntracked = false;
  for (const found of String(text).matchAll(/^error: (Your local changes to the following files|The following untracked working tree files) would be (?:overwritten|removed) by \w+:\r?\n((?:\t[^\r\n]*(?:\r?\n|$))+)/gmu)) {
    if (!found[1].startsWith('Your')) isUntracked = true; for (const line of found[2].split(/\r?\n/u)) if (line.trim()) files.add(line.slice(1));
  }
  return files.size ? { files: [...files], isUntracked } : undefined;
}

function environment({ network = false, extra = {} } = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  Object.assign(env, { GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true', GIT_SEQUENCE_EDITOR: 'true', GIT_MERGE_AUTOEDIT: 'no', LC_ALL: 'C' });
  if (!network) Object.assign(env, { GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' });
  return { ...env, ...extra };
}

// settings: what Settings > Version Control > Git says now (git-settings.js).
function createActions({ report = () => {}, timeout = 10 * 60 * 1000, settings = () => PLAIN } = {}) {
  const hooks = () => settings().skipHooks === true ? ['--no-verify'] : [];
  function git(root, args, { network = false, allow = [], input, extra, quiet = false } = {}) {
    const started = new Date();
    return new Promise((resolve, reject) => {
      const refuse = error => reject(new GitFailure(notStarted(error) ? missingGit() : error.message));
      let child;
      // A file that is no program throws here instead of telling later.
      try { child = spawn(gitProgram(), ['-c', 'core.quotepath=false', ...(network ? certificateFlags(settings()) : []), ...args], { cwd: root, env: environment({ network, extra }), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (error) { refuse(error); return; }
      let out = '', err = '', killed = false;
      const timer = setTimeout(() => { killed = true; child.kill(); }, timeout);
      child.stdout.setEncoding('utf8').on('data', text => { if (out.length < LIMIT) out += text; });
      child.stderr.setEncoding('utf8').on('data', text => { if (err.length < LIMIT) err += text; });
      child.stdin.on('error', () => {});
      child.stdin.end(input ?? '');
      child.on('error', error => {
        clearTimeout(timer); refuse(error);
      });
      child.on('close', code => {
        clearTimeout(timer);
        if (!quiet) report({ time: started, root, args, output: (out + err).trim(), code });
        if (code === 0 || allow.includes(code)) { resolve({ out, err, code }); return; }
        reject(new GitFailure(killed ? 'Git did not finish in time.' : (err || out).trim() || `Git ended with code ${code}.`, { code, out, err }));
      });
    });
  }
  const read = (root, args, options) => git(root, args, { ...options, quiet: true }).then(result => result.out.trim());
  // The worktrees of the repository, the main one first (docs/desktop-03811-git-worktrees.md); current is the one this window has open.
  const samePlace = (one, other) => { const a = path.resolve(one), b = path.resolve(other); return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b; };
  async function listWorktrees(root) {
    const out = await read(root, ['worktree', 'list', '--porcelain']), here = await fs.realpath(root).catch(() => root);
    return out.split(/\r?\n\s*\r?\n/).map(block => block.split(/\r?\n/)).filter(lines => lines[0]?.startsWith('worktree ')).map((lines, index) => {
      const value = name => lines.find(line => line === name || line.startsWith(name + ' '));
      const folder = path.resolve(lines[0].slice(9)), branch = value('branch')?.slice(7).replace(/^refs\/heads\//, '') ?? null;
      return { folder, name: path.basename(folder), head: value('HEAD')?.slice(5) ?? null, branch, detached: !!value('detached'), bare: !!value('bare'),
        locked: !!value('locked'), prunable: !!value('prunable'), main: index === 0, current: samePlace(folder, here) || samePlace(folder, root) };
    });
  }
  async function worktreeAt(root, folder) {
    const found = typeof folder === 'string' ? (await listWorktrees(root)).find(item => samePlace(item.folder, folder)) : undefined;
    if (!found) throw new GitFailure('The worktree is not there any more.');
    return found;
  }
  // Files given from the root of the repository, with forward slashes, that stay inside it.
  const rootPaths = (root, paths) => {
    if (!Array.isArray(paths) || !paths.length || paths.length > 1000) throw new GitFailure('No files were given.');
    return paths.map(item => {
      if (typeof item !== 'string' || !item || item.includes('\0') || path.isAbsolute(item)) throw new GitFailure('A file is not inside the repository.');
      const relative = path.relative(root, path.resolve(root, item));
      if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new GitFailure('A file is not inside the repository.');
      return relative.split(path.sep).join('/');
    });
  };

  async function branchName(root, name) {
    if (typeof name !== 'string' || !name || name.startsWith('-') || name.length > 250) throw new GitFailure('Invalid branch name');
    const { code } = await git(root, ['check-ref-format', '--branch', name], { allow: [1, 128], quiet: true });
    if (code) throw new GitFailure(`Invalid branch name: ${name}`);
    return name;
  }
  async function tagName(root, name) {
    if (typeof name !== 'string' || !name || name.startsWith('-') || name.length > 250) throw new GitFailure('Invalid tag name');
    const { code } = await git(root, ['check-ref-format', 'refs/tags/' + name], { allow: [1, 128], quiet: true });
    if (code) throw new GitFailure(`Invalid tag name: ${name}`);
    return name;
  }
  // A stash is named by its place and its commit, so that a list that changed meanwhile is noticed.
  async function stashAt(root, ref, id) {
    if (typeof ref !== 'string' || !/^stash@\{\d{1,6}\}$/.test(ref) || typeof id !== 'string' || !ID.test(id)) throw new GitFailure('Select a stash');
    const { out } = await git(root, ['rev-parse', '-q', '--verify', ref], { allow: [1, 128], quiet: true });
    if (out.trim() !== id) throw new GitFailure(STASHES_CHANGED);
  }
  // A branch, a tag, HEAD or a commit that exists. Returns its commit.
  async function commitOf(root, revision) {
    if (typeof revision !== 'string' || !revision || revision.startsWith('-') || /[\0\r\n]/.test(revision)) throw new GitFailure('Select a commit or a branch.');
    const { out, code } = await git(root, ['rev-parse', '-q', '--verify', revision + '^{commit}'], { allow: [1, 128], quiet: true });
    if (code || !ID.test(out.trim())) throw new GitFailure(`Can't find ${revision}`);
    return out.trim();
  }
  async function remoteName(root, name) {
    const names = (await read(root, ['remote'])).split(/\r?\n/);
    if (!names.includes(name)) throw new GitFailure(`There is no remote ${name}`);
    return name;
  }
  // refs/remotes/origin/feature/login -> origin and feature/login
  async function remoteBranch(root, name) {
    const names = (await read(root, ['remote'])).split(/\r?\n/).filter(item => name.startsWith(item + '/')).sort((a, b) => b.length - a.length);
    if (!names.length) throw new GitFailure(`There is no remote for ${name}`);
    await commitOf(root, 'refs/remotes/' + name);
    return { remote: names[0], branch: name.slice(names[0].length + 1) };
  }
  const currentBranch = root => git(root, ['symbolic-ref', '-q', '--short', 'HEAD'], { allow: [1], quiet: true }).then(result => result.out.trim() || null);
  async function unmerged(root) {
    const text = await read(root, ['diff', '--name-only', '--diff-filter=U', '-z']);
    return text.split('\0').filter(Boolean);
  }
  // What Git is in the middle of, from the files it keeps for it.
  async function state(root) {
    const has = async name => fs.access(path.resolve(root, await read(root, ['rev-parse', '--git-path', name]))).then(() => true, () => false);
    if (await has('rebase-merge') || await has('rebase-apply')) return 'rebase';
    if (await has('CHERRY_PICK_HEAD')) return 'cherry-pick';
    if (await has('REVERT_HEAD')) return 'revert';
    if (await has('MERGE_HEAD')) return 'merge';
    return null;
  }
  /** What Git put aside by itself (--autostash) did not fit any more: it keeps it as a stash then. */
  const keptBy = async (root, { out = '', err = '' }) => isLeftInStash(out + err) ? { kept: { conflicts: await unmerged(root).catch(() => []) } } : {};
  // Runs a command that can stop at conflicts; those are an answer, every other failure is one.
  async function stopping(root, args, options) {
    try {
      const result = await git(root, args, options);
      return { ok: true, ...result, ...await keptBy(root, result) };
    }
    catch (error) {
      const files = await unmerged(root).catch(() => []), during = await state(root).catch(() => null);
      if (files.length || during) return { ok: false, conflicts: files, during, message: error.message };
      throw error;
    }
  }

  /** Every change of a tracked file, on the shelf, those of each changelist by themselves. They wait there until they are brought back. */
  async function shelveAll(root, title, files) {
    const run = (args, options) => git(root, args, options), lists = await changelists.read(run, root, files), made = clockOf(new Date()), waiting = [];
    try {
      for (const list of lists) {
        const own = files.filter(file => list.paths.includes(file.path)); if (!own.length) continue;
        const { id } = await shelf.shelve(run, root, { files: own, message: `Uncommitted changes before ${title} at ${made} [${list.name}]` }); waiting.push({ id, list: list.id, paths: own.map(file => file.path) });
      }
    } finally { await shelf.setWaiting(run, root, waiting); }
  }
  /** The changes that wait on the shelf go back, each to its changelist. While Git is in the middle of something they stay there. */
  async function bringBack(root) {
    const run = (args, options) => git(root, args, options), waiting = await shelf.waiting(run, root); if (!waiting.length) return {};
    if (await state(root) || (await unmerged(root)).length) return { waits: true };
    await shelf.setWaiting(run, root, []); let kept;
    for (const { id, list, paths } of waiting) {
      // Conflicts stay marked in the files, and the shelf keeps all of its files then.
      try { await shelf.unshelve(run, root, { id, remove: true }); } catch { kept = { shelf: true, conflicts: await unmerged(root).catch(() => []) }; continue; }
      await changelists.move(run, root, { id: list, paths }).catch(() => {});
    }
    return kept ? { kept } : {};
  }
  /**
   * Runs `work` with the changes that stand in its way put aside (Clean working tree using). A stash is made by Git itself, which gets the flag for it. The
   * shelf takes them before the work where that needs a clean working tree, otherwise only when Git would not overwrite them.
   */
  async function aside(root, title, work, { isClean = false } = {}) {
    if (settings().cleanWorkingTree !== 'shelve') return work(['--autostash']);
    if (!isClean) { try { return await work([]); } catch (error) { if (!/^error: Your local changes to the following files would be overwritten/mu.test(error.message)) throw error; } }
    const files = parseFiles((await git(root, ['diff', '--name-status', '-z', '--find-renames', '--no-ext-diff', '--ignore-submodules=all', 'HEAD', '--'], { quiet: true })).out).map(file => file.status === 'T' ? { ...file, status: 'M' } : file);
    if (!files.length || (await unmerged(root)).length) return work([]);
    let result;
    try { await shelveAll(root, title, files); result = await work([]); }
    catch (error) { if ((await bringBack(root)).kept) error.message += '\nThe local changes are kept on the shelf.'; throw error; }
    return { ...result, ...await bringBack(root) };
  }

  /** Puts the changes of a stash back and drops it. Those that do not fit stay on the stash. */
  async function restore(root, id) {
    const at = (await read(root, ['stash', 'list', '--format=%H'])).split(/\r?\n/u).indexOf(id), ref = `stash@{${at}}`; if (at < 0) return { kept: { conflicts: [] } };
    // First with what was staged; Git refuses that before it touches a file.
    try { await git(root, ['stash', 'pop', '--index', ref]); return {}; } catch (error) { if (!/without --index/iu.test(error.message)) return { kept: { conflicts: await unmerged(root).catch(() => []) } }; }
    try { await git(root, ['stash', 'pop', ref]); return {}; } catch { return { kept: { conflicts: await unmerged(root).catch(() => []) } }; }
  }
  /** Git does not overwrite changes that are not committed: the files are the answer then. how: smart stashes the changes meanwhile, force gives them up. */
  async function around(root, title, how, work) {
    if (how !== 'smart') { try { return await work(how === 'force'); } catch (error) { const blocked = how ? undefined : blockedIn(error.message); if (!blocked) throw error; return { blocked }; } }
    if (settings().cleanWorkingTree === 'shelve') return aside(root, title, () => work(false), { isClean: true });
    const { stashed } = await api.stash(root, { message: `Uncommitted changes before ${title}` }), id = stashed && await read(root, ['rev-parse', 'refs/stash']); let result;
    try { result = await work(false); } catch (error) { if (id && (await restore(root, id)).kept) error.message += '\nThe local changes are kept in a stash.'; throw error; }
    return { ...result, ...id ? await restore(root, id) : {} };
  }

  // Interactive rebase with a list that is already written. steps: [{ action: 'pick'|'edit'|'drop'|'fixup', id, message }], oldest
  // first; a message replaces the one of the commit that the step leaves behind.
  // how: what Git gets in place of the base, and the branches to move, by the commit they stand on.
  async function rebaseSteps(root, onto, steps, { args = onto ? [onto] : ['--root'], flags = ['--no-autostash'], marks } = {}) {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-rebase-'));
    const shell = file => `'${file.replace(/\\/g, '/').replace(/'/g, `'\\''`)}'`;
    try {
      const list = [];
      for (const [index, step] of steps.entries()) {
        if (!ID.test(step.id) || !['pick', 'edit', 'drop', 'fixup'].includes(step.action)) throw new GitFailure('The list of commits is out of date.');
        list.push(`${step.action} ${step.id}`);
        if (step.message !== undefined && step.action !== 'drop') {
          const file = path.join(folder, `message-${index}`);
          await fs.writeFile(file, step.message.trim() + '\n');
          list.push(`exec git commit --amend --no-verify --allow-empty-message --cleanup=whitespace -F ${shell(file)}`);
        }
        // A branch goes along with the last step of its commit.
        if (!steps[index + 1] || steps[index + 1].action !== 'fixup') for (const name of steps.slice(0, index + 1).flatMap(({ id }) => marks?.get(id) ?? [])) { list.push(`update-ref ${name}`); for (const names of marks.values()) { const at = names.indexOf(name); if (at >= 0) names.splice(at, 1); } }
      }
      const todo = path.join(folder, 'todo');
      await fs.writeFile(todo, list.join('\n') + '\n');
      const result = await stopping(root, ['rebase', '-i', '--no-autosquash', ...flags, '--empty=keep', ...args],
        { extra: { GIT_SEQUENCE_EDITOR: `cp ${shell(todo)}` } });
      // Messages of steps behind a conflict are still needed when the rebase goes on.
      if (result.ok) await fs.rm(folder, { recursive: true, force: true });
      return result;
    } catch (error) { await fs.rm(folder, { recursive: true, force: true }); throw error; }
  }

  // The commits from `id` to HEAD, oldest first. Rewriting needs a plain line: no merges on the way.
  async function lineFrom(root, id) {
    const text = await read(root, ['rev-list', '--reverse', '--parents', `${id}..HEAD`]);
    const commits = text.split(/\r?\n/).filter(Boolean).map(line => line.split(' '));
    if (commits.some(list => list.length !== 2) || commits[0] && commits[0][1] !== id) throw new GitFailure('The commits between the selected one and HEAD contain a merge.');
    const parents = (await read(root, ['rev-list', '--parents', '-1', id])).split(' ').slice(1);
    if (parents.length > 1) throw new GitFailure('The selected commit is a merge.');
    return { onto: parents[0] ?? null, ids: [id, ...commits.map(list => list[0])] };
  }
  async function clean(root) {
    const text = await read(root, ['status', '--porcelain', '--untracked-files=no', '--ignore-submodules=all']);
    if (text) throw new GitFailure('Commit, shelve or roll back the local changes first.');
  }

  /** The local branches beside `but`, by the commit they stand on. */
  async function marksOf(root, but) {
    const marks = new Map(), used = new Set((await listWorktrees(root)).filter(item => !item.current).map(item => item.branch));
    for (const line of (await read(root, ['for-each-ref', '--format=%(objectname) %(refname)', 'refs/heads'])).split(/\r?\n/u).filter(Boolean)) {
      const [id, name] = [line.slice(0, line.indexOf(' ')), line.slice(line.indexOf(' ') + 1)], short = name.slice('refs/heads/'.length); if (short === but || used.has(short)) continue;
      marks.set(id, [...marks.get(id) ?? [], name]);
    }
    return marks;
  }
  // A commit as it is written again: its tree, its parents, its message and its author. The committer is who does it now.
  async function partsOf(root, id) {
    const [tree, parents, name, email, date, ...rest] = (await git(root, ['show', '-s', '--no-show-signature', '--format=%T%x00%P%x00%an%x00%ae%x00%aI%x00%B', id], { quiet: true })).out.split('\0');
    return { tree, parents: parents ? parents.split(' ') : [], message: rest.join('\0').replace(/\r?\n$/u, ''), author: { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date } };
  }
  async function writeCommit(root, { tree, parents, message, author }) {
    const isSigned = (await git(root, ['config', '--type=bool', '--get', 'commit.gpgsign'], { allow: [1], quiet: true })).out.trim() === 'true';
    return (await git(root, ['commit-tree', ...isSigned ? ['-S'] : [], tree, ...parents.flatMap(id => ['-p', id]), '-F', '-'], { input: message, extra: author })).out.trim();
  }
  // The commit without the changes of some files: where they stood in its parent they are again. all: nothing is left of the commit.
  async function without(root, id, files) {
    const { ids } = await lineFrom(root, id), whole = await partsOf(root, id), [parent] = whole.parents;
    const changed = parseFiles((await git(root, ['diff-tree', '-r', '--root', '--no-commit-id', '--name-status', '-z', '--find-renames', id], { quiet: true })).out);
    const wanted = new Set(rootPaths(root, files)), chosen = changed.filter(file => wanted.has(file.path)); if (!chosen.length) throw new GitFailure('The commit has none of these changes.');
    const names = [...new Set(chosen.flatMap(file => file.previous ? [file.previous, file.path] : [file.path]))], folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-commit-')), extra = { GIT_INDEX_FILE: path.join(folder, 'index') };
    try {
      await git(root, ['read-tree', id], { extra, quiet: true });
      const old = parent ? (await git(root, ['--literal-pathspecs', 'ls-tree', '-r', '-z', parent, '--', ...names], { quiet: true })).out.split('\0').filter(Boolean) : [];
      // mode SP type SP object TAB path, and the same with the stage in place of the type. A path of mode 0 goes.
      const entries = [...names.map(name => `0 ${'0'.repeat(id.length)}\t${name}`), ...old.map(entry => entry.replace(/^(\d+) \w+ ([0-9a-f]+)\t/u, '$1 $2 0\t'))];
      await git(root, ['update-index', '-z', '--index-info'], { extra, quiet: true, input: entries.map(entry => entry + '\0').join('') });
      const tree = (await git(root, ['write-tree'], { extra, quiet: true })).out.trim();
      return { ids, whole, tree, all: chosen.length === changed.length, count: chosen.length };
    } finally { await fs.rm(folder, { recursive: true, force: true }); }
  }

  /** Whether a protected branch of a remote has the commit. */
  async function isPublished(root, id) {
    const patterns = settings().protectedBranches, remotes = (await read(root, ['remote'])).split(/\r?\n/u).filter(Boolean).sort((a, b) => b.length - a.length);
    return (await read(root, ['for-each-ref', '--contains', id, '--format=%(refname:lstrip=2)%00%(symref)', 'refs/remotes'])).split(/\r?\n/u).some(line => {
      const [name, symbolic] = line.split('\0'), remote = remotes.find(item => name.startsWith(item + '/')); return !symbolic && !!remote && isProtectedBranch(name.slice(remote.length + 1), patterns);
    });
  }

  const api = {
    git, state, unmerged, currentBranch, commitOf,

    async checkout(root, { kind, name, how }) {
      return around(root, `Checkout to ${name}`, how, async isForced => {
        const go = (...args) => git(root, ['checkout', ...isForced ? ['--force'] : [], ...args]);
        if (kind === 'local') await go(await branchName(root, name), '--');
        else if (kind === 'remote') {
          const { branch } = await remoteBranch(root, name);
          const exists = await git(root, ['show-ref', '--verify', '--quiet', 'refs/heads/' + branch], { allow: [1], quiet: true });
          if (exists.code === 0) await go(branch, '--');
          else await go('-b', branch, '--track', 'refs/remotes/' + name);
          return { name: branch };
        } else {
          const commit = await commitOf(root, kind === 'tag' ? 'refs/tags/' + name : name);
          await go(kind === 'tag' ? 'refs/tags/' + name : commit, '--');
        }
        return { name };
      });
    },
    async newBranch(root, { name, from, checkout, overwrite, how }) {
      await branchName(root, name);
      const start = from || 'HEAD';
      await commitOf(root, start);
      if (checkout) return around(root, `Checkout to ${name}`, how, async isForced => { await git(root, ['checkout', ...isForced ? ['--force'] : [], overwrite ? '-B' : '-b', name, start]); return { name }; });
      else await git(root, ['branch', ...(overwrite ? ['-f'] : []), name, start]);
      return { name };
    },
    async renameBranch(root, { name, to, unsetUpstream }) {
      await branchName(root, to);
      await git(root, ['branch', '-m', await branchName(root, name), to]);
      if (unsetUpstream) await git(root, ['branch', '--unset-upstream', to], { allow: [1, 128] });
      return { name: to };
    },
    // A branch with commits of its own goes too; the answer names its commit, so that it can come back.
    async deleteBranch(root, { name }) {
      const commit = await commitOf(root, 'refs/heads/' + await branchName(root, name));
      const upstream = await read(root, ['for-each-ref', '--format=%(upstream:short)', 'refs/heads/' + name]);
      const { code } = await git(root, ['merge-base', '--is-ancestor', commit, upstream || 'HEAD'], { allow: [1, 128], quiet: true });
      await git(root, ['branch', '-D', name]);
      return { name, commit, upstream: upstream || null, discarded: code !== 0 };
    },
    async restoreBranch(root, { name, commit, upstream }) {
      await git(root, ['branch', await branchName(root, name), await commitOf(root, commit)]);
      if (upstream) await git(root, ['branch', '--set-upstream-to=' + upstream, name], { allow: [1, 128] });
      return { name };
    },
    async deleteRemoteBranch(root, { name }) {
      const { remote, branch } = await remoteBranch(root, name);
      await git(root, ['push', '--porcelain', remote, ':refs/heads/' + branch], { network: true });
      return { name };
    },
    async newTag(root, { name, commit, message, force }) {
      await git(root, ['tag', ...(message?.trim() ? ['-a', '-m', message.trim()] : []), ...(force ? ['-f'] : []), await tagName(root, name),
        await commitOf(root, commit || 'HEAD')]);
      return { name };
    },
    async deleteTag(root, { name }) {
      const object = await read(root, ['rev-parse', '-q', '--verify', 'refs/tags/' + await tagName(root, name)]);
      await git(root, ['tag', '-d', name]);
      return { name, object };
    },
    async restoreTag(root, { name, object }) {
      if (!ID.test(object)) throw new GitFailure('The tag can\'t be restored.');
      await git(root, ['update-ref', 'refs/tags/' + await tagName(root, name), object, '']);
      return { name };
    },
    async pushTag(root, { name, remote }) {
      const ref = 'refs/tags/' + await tagName(root, name);
      await git(root, ['push', '--porcelain', await remoteName(root, remote), `${ref}:${ref}`], { network: true });
      return { name, remote };
    },

    async merge(root, { name, how }) {
      await commitOf(root, name);
      const before = await commitOf(root, 'HEAD');
      const result = await around(root, 'Merge', how === 'smart' ? undefined : how, () => {
        const go = flags => stopping(root, ['merge', ...flags, '--no-edit', name]); return how === 'smart' ? aside(root, 'Merge', go, { isClean: true }) : go([]);
      });
      if (result.blocked) return result;
      return { ...result, name, branch: await currentBranch(root), nothing: result.ok && before === await commitOf(root, 'HEAD') };
    },
    async rebase(root, { onto, branch }) {
      await commitOf(root, onto);
      const last = branch ? [await branchName(root, branch)] : [], result = await aside(root, 'Rebase', flags => stopping(root, ['rebase', ...flags, onto, ...last]), { isClean: true });
      return { ...result, onto, branch: branch ?? await currentBranch(root) };
    },
    async checkoutRebase(root, { kind, name, onto, how }) {
      const made = kind === 'remote' ? await api.checkout(root, { kind, name, how }) : { name }, target = made.name; if (made.blocked) return made;
      // With conflicts of what was put aside there is no rebase.
      if (made.kept) return { ...made, ok: false, conflicts: made.kept.conflicts, during: null, message: 'The local changes do not fit any more.' };
      return api.rebase(root, { onto, branch: target });
    },
    async pull(root, { name, rebase }) {
      const { remote, branch } = await remoteBranch(root, name);
      const before = await commitOf(root, 'HEAD');
      const result = await aside(root, 'Pull', flags => stopping(root, ['pull', rebase ? '--rebase' : '--no-rebase', ...flags, ...pullTagFlags[settings().fetchTags], '--no-edit', remote, branch], { network: true }), { isClean: rebase === true });
      return { ...result, nothing: result.ok && before === await commitOf(root, 'HEAD') };
    },
    // Pull… of the Git menu: a branch of a remote into the current branch.
    async pullWith(root, { remote, branch, options = [] }) {
      const flags = chosenOptions(options, PULL);
      const args = [...pullTagFlags[settings().fetchTags], '--no-edit', ...flags, await remoteName(root, remote), await branchName(root, branch)], isRebase = flags.includes('--rebase');
      const before = await commitOf(root, 'HEAD');
      const result = await aside(root, 'Pull', own => stopping(root, ['pull', ...isRebase ? [] : ['--no-rebase'], ...own, ...args], { network: true }), { isClean: isRebase });
      return { ...result, nothing: result.ok && before === await commitOf(root, 'HEAD') };
    },
    // Merge… of the Git menu. -m takes the message the dialog shows for it.
    async mergeWith(root, { name, options = [], message, how }) {
      const flags = chosenOptions(options, MERGE), text = typeof message === 'string' ? message.trim() : '';
      if (flags.includes('-m') && (!text || text.includes('\0'))) throw new GitFailure('Enter the message of the merge commit.');
      await commitOf(root, name);
      const before = await commitOf(root, 'HEAD');
      const result = await around(root, 'Merge', how === 'smart' ? undefined : how, () => {
        const go = own => stopping(root, ['merge', ...own, ...flags.filter(flag => flag !== '-m'), ...(flags.includes('-m') ? ['-m', text] : ['--no-edit']), name]); return how === 'smart' ? aside(root, 'Merge', go, { isClean: true }) : go([]);
      });
      if (result.blocked) return result;
      return { ...result, name, branch: await currentBranch(root), nothing: result.ok && before === await commitOf(root, 'HEAD') };
    },
    // Rebase… of the Git menu. --root takes no base; --onto moves the commits after the base onto another one.
    // steps: what Rebasing Commits says, for --interactive.
    async rebaseWith(root, { upstream, onto, branch, options = [], steps }) {
      const flags = chosenOptions(options, REBASE), whole = flags.includes('--root');
      if (!whole) await commitOf(root, upstream);
      if (onto !== undefined) await commitOf(root, onto);
      const places = [...(onto !== undefined ? ['--onto', onto] : []), ...(whole ? ['--root'] : [upstream]), ...(branch !== undefined ? [await branchName(root, branch)] : [])];
      if (flags.includes('--interactive')) {
        const known = new Set((await api.rebaseLine(root, { upstream, branch, whole })).map(({ id }) => id)), isMoving = flags.includes('--update-refs');
        if (!Array.isArray(steps) || !steps.length || steps.length !== known.size || steps.some(step => !known.has(step?.id))) throw new GitFailure('The list of commits is out of date.');
        const marks = isMoving ? await marksOf(root, branch ?? await currentBranch(root)) : undefined;
        const result = await aside(root, 'Rebase', own => rebaseSteps(root, null, steps, { args: places, flags: [...own.length ? own : ['--no-autostash'], ...isMoving ? ['--update-refs'] : []], marks }), { isClean: true });
        return { ...result, branch: branch ?? await currentBranch(root) };
      }
      const args = [...flags.filter(flag => flag !== '--root'), ...places];
      const result = await aside(root, 'Rebase', own => stopping(root, ['rebase', ...own, ...args]), { isClean: true });
      return { ...result, branch: branch ?? await currentBranch(root) };
    },
    // The commits that Rebase… would move, oldest first, for Rebasing Commits: those that the base does not have, without the merges, and
    // without those whose change is there already.
    async rebaseLine(root, { upstream, branch, whole = false }) {
      const tip = branch !== undefined ? 'refs/heads/' + await branchName(root, branch) : 'HEAD'; await commitOf(root, tip); if (!whole) await commitOf(root, upstream);
      const text = await read(root, ['log', '--topo-order', '--reverse', '--no-merges', '--no-show-signature', '--max-count=' + LINE, ...whole ? [] : ['--right-only', '--cherry-pick'], '--format=%x1e%H%x00%an%x00%B', whole ? tip : `${upstream}...${tip}`, '--']);
      const list = text.split('\x1e').slice(1).map(record => { const [id, author, ...rest] = record.split('\0'), message = rest.join('\0').replace(/\s+$/u, ''); return { id, author, message, subject: message.split('\n')[0] }; });
      if (!list.length) throw new GitFailure('There is no commit to rebase.');
      if (list.length >= LINE) throw new GitFailure(`Rebasing Commits takes fewer than ${LINE} commits.`);
      return list;
    },
    // Stash Changes… of the Git menu. stashed is false when there was nothing to stash.
    async stash(root, { message = '', keepIndex = false, untracked = false }) {
      const text = typeof message === 'string' ? message.trim() : '';
      if (text.includes('\0')) throw new GitFailure('The message cannot hold a NUL character.');
      const top = () => git(root, ['rev-parse', '-q', '--verify', 'refs/stash'], { allow: [1, 128], quiet: true }).then(result => result.out.trim());
      const before = await top();
      await git(root, ['stash', 'push', ...(keepIndex === true ? ['--keep-index'] : []), ...(untracked === true ? ['--include-untracked'] : []), ...(text ? ['-m', text] : [])]);
      return { stashed: before !== await top() };
    },
    // Apply and Pop of the Stash tab of the Commit tool window: the changes of the stash go back to the working tree, and Pop
    // drops the stash afterwards. Unstash… also brings the index back, or checks a new branch out where the stash was made; Git drops the stash then.
    async unstash(root, { ref, id, pop = false, index = false, branch }) {
      await stashAt(root, ref, id);
      if (branch !== undefined) await git(root, ['stash', 'branch', await branchName(root, branch), ref]);
      else await git(root, ['stash', pop === true ? 'pop' : 'apply', ...index === true ? ['--index'] : [], ref]);
      return {};
    },
    async dropStash(root, { ref, id }) { await stashAt(root, ref, id); await git(root, ['stash', 'drop', ref]); return {}; },
    // Clear drops the stashes that were shown, not one that was made since.
    async clearStashes(root, { ids }) {
      const now = (await git(root, ['stash', 'list', '--format=%H'], { quiet: true })).out.split('\n').filter(Boolean);
      if (!Array.isArray(ids) || !ids.length || ids.length > now.length || ids.some((id, at) => id !== now[at])) throw new GitFailure(STASHES_CHANGED);
      await git(root, ['stash', 'clear']); return {};
    },
    // Git ▸ Add and Add to .gitignore of a file (docs/desktop-03720-git-add-ignore.md). Paths are the files' from the root.
    // Add of a folder (under: the folder from the root, '' for the root) takes the files below it that Git does not know yet.
    // force: files that Git ignores too, which it takes only when it is told to.
    async add(root, { paths, under, force }) {
      if (typeof under === 'string') {
        const unknown = (await read(root, ['--literal-pathspecs', 'ls-files', '-z', '--others', '--exclude-standard', '--', ...under ? rootPaths(root, [under]) : []])).split('\0').filter(Boolean);
        for (let at = 0; at < unknown.length; at += 500) await git(root, ['--literal-pathspecs', 'add', '--', ...unknown.slice(at, at + 500)]);
        return { count: unknown.length };
      }
      const files = rootPaths(root, paths);
      await git(root, ['--literal-pathspecs', 'add', ...(force === true ? ['-f'] : []), '--', ...files]);
      return { count: files.length };
    },
    // One line with the file from the root and a leading slash, at the end of the .gitignore of the root or of .git/info/exclude,
    // as IntelliJ IDEA 2026.3 wrote it. Signs a pattern would read are escaped (a Rocketbrain decision; a plain name was observed).
    // The line of a folder ends with a slash, so it means only a folder.
    async ignore(root, { path: file, exclude = false }) {
      const [relative] = rootPaths(root, [file]);
      const target = exclude === true ? path.resolve(root, await read(root, ['rev-parse', '--git-path', 'info/exclude'])) : path.join(root, '.gitignore');
      const before = await fs.readFile(target, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error; });
      const isFolder = await fs.stat(path.join(root, relative)).then(found => found.isDirectory(), () => false);
      const line = '/' + relative.replace(/[\\*?[\]]/g, '\\$&').replace(/ $/, '\\ ') + (isFolder ? '/' : '');
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.appendFile(target, (before && !before.endsWith('\n') ? '\n' : '') + line + '\n');
      return { file: target };
    },
    // Show Current Revision (docs/desktop-03730-git-revision-rollback.md): the last commit that changed the file.
    async currentRevision(root, { path: file }) {
      const [relative] = rootPaths(root, [file]);
      const text = (await git(root, ['--literal-pathspecs', 'log', '-1', '--format=%H%x00%an%x00%at%x00%s', '--', relative], { quiet: true, allow: [128] })).out.trim();
      if (!text) return null;
      const [id, author, time, subject] = text.split('\0');
      return { id, author, date: Number(time) * 1000, subject };
    },
    // Rollback…: a file of HEAD gets its content and index entry back; a file HEAD does not have leaves the index, and with
    // deleteAdded the disk too.
    async rollback(root, { paths, deleteAdded = false }) {
      const files = [...new Set(rootPaths(root, paths))];
      const head = (await git(root, ['rev-parse', '-q', '--verify', 'HEAD^{commit}'], { allow: [1, 128], quiet: true })).out.trim();
      const known = new Set(head ? (await git(root, ['--literal-pathspecs', 'ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', ...files], { quiet: true })).out.split('\0').filter(Boolean) : []);
      const restore = files.filter(file => known.has(file)), added = files.filter(file => !known.has(file));
      if (restore.length) await git(root, ['--literal-pathspecs', 'restore', '--source=HEAD', '--staged', '--worktree', '--', ...restore]);
      if (added.length) await git(root, ['--literal-pathspecs', 'rm', '--cached', '-q', '--ignore-unmatch', '--', ...added]);
      if (added.length && deleteAdded === true) for (const file of added) await fs.rm(path.join(root, file), { force: true });
      return { restored: restore.length, removed: added.length };
    },
    // Commit and Commit and Push… of the Commit tool window (docs/desktop-03740-git-commit-window.md): only the checked files go
    // into the commit, the unversioned ones among them are added first. With Amend and no file, only the message changes.
    // Author and Sign-off commit come from Show Commit Options.
    async commitFiles(root, { paths = [], add = [], message, amend = false, author, signoff = false }) {
      if (typeof message !== 'string' || !message.trim() || message.includes('\0')) throw new GitFailure('Specify commit message');
      if (author !== undefined && (typeof author !== 'string' || !author.trim() || author.length > 400 || /[\0\r\n]/.test(author))) throw new GitFailure('The author is not valid');
      const files = paths.length ? [...new Set(rootPaths(root, paths))] : [], fresh = add.length ? rootPaths(root, add) : [];
      if (!files.length && amend !== true) throw new GitFailure('Select files to commit');
      // Git cannot commit a part of a merge, of a stopped rebase, cherry-pick or revert: the checked files join what Git put in the
      // index, and all of it is committed. Unmerged files stop the commit before anything is added, so a file with conflict markers is
      // never marked resolved.
      if (['merge', 'rebase', 'cherry-pick', 'revert'].includes(await state(root))) {
        if ((await read(root, ['ls-files', '-u', '-z'])).length) throw new GitFailure('Committing is not possible because you have unmerged files.');
        if (fresh.length) await git(root, ['--literal-pathspecs', 'add', '--', ...fresh]);
        if (files.length) await git(root, ['--literal-pathspecs', 'add', '-A', '--', ...files]);
        // What a merge put aside comes back with its commit.
        const result = await git(root, ['commit', ...hooks(), ...(amend === true ? ['--amend'] : []), ...(author !== undefined ? ['--author=' + author.trim()] : []), ...(signoff === true ? ['--signoff'] : []), '-F', '-'], { input: message });
        return { ...await keptBy(root, result), ...await bringBack(root), id: await commitOf(root, 'HEAD') };
      }
      if (fresh.length) await git(root, ['--literal-pathspecs', 'add', '--', ...fresh]);
      await git(root, ['--literal-pathspecs', 'commit', '--only', ...hooks(), ...(amend === true ? ['--amend'] : []), ...(author !== undefined ? ['--author=' + author.trim()] : []),
        ...(signoff === true ? ['--signoff'] : []), '-F', '-', '--', ...files], { input: message });
      return { id: await commitOf(root, 'HEAD') };
    },
    async fetch(root) {
      const remotes = (await read(root, ['remote'])).split(/\r?\n/).filter(Boolean);
      for (const remote of remotes) await git(root, ['fetch', remote, '--recurse-submodules=no', '--prune', ...tagFlags[settings().fetchTags]], { network: true });
      return { count: remotes.length };
    },
    // Update Selected and Update of one branch: the current branch pulls, another one moves forward when it can.
    async update(root, { names }) {
      const current = await currentBranch(root);
      const tags = pullTagFlags[settings().fetchTags]; let changed = 0, kept;
      for (const name of names) {
        const upstream = await read(root, ['for-each-ref', '--format=%(upstream:remotename)%00%(upstream:remoteref)', 'refs/heads/' + await branchName(root, name)]);
        const [remote, ref] = upstream.split('\0');
        if (!remote || !ref) throw new GitFailure(`Tracked branch is not configured for '${name}'`);
        const before = await commitOf(root, 'refs/heads/' + name);
        if (name === current) {
          const result = await aside(root, 'Update', flags => stopping(root, ['pull', '--no-rebase', ...flags, ...tags, '--no-edit', remote, ref], { network: true }));
          if (!result.ok) return result; ({ kept } = result);
        } else await git(root, ['fetch', remote, '--recurse-submodules=no', ...tags, `${ref}:refs/heads/${name}`], { network: true });
        if (before !== await commitOf(root, 'refs/heads/' + name)) changed++;
      }
      return { ok: true, ...kept ? { kept } : {}, count: names.length, changed };
    },

    // Update Project: the current branch takes what its remote branch has, by a merge, by a rebase, or becomes it. from: { remote, branch }, the branch
    // that refused a push. before and after: the commits HEAD stood on.
    async updateProject(root, { how, from }) {
      const branch = await currentBranch(root);
      if (!branch) throw new GitFailure('There is no current branch to update.');
      const [remote, ref] = from ? [await remoteName(root, from.remote), 'refs/heads/' + await branchName(root, from.branch)]
        : (await read(root, ['for-each-ref', '--format=%(upstream:remotename)%00%(upstream:remoteref)', 'refs/heads/' + branch])).split('\0');
      if (!remote || !ref) throw new GitFailure(`No tracked branch configured for branch ${branch}.`);
      const before = await commitOf(root, 'HEAD'), tags = settings().fetchTags;
      let result;
      if (how === 'reset') {
        await git(root, ['fetch', remote, '--recurse-submodules=no', ...tagFlags[tags]], { network: true });
        result = { ok: true, ...await git(root, ['reset', '--hard', '@{upstream}']) };
      } else result = await aside(root, 'Update', flags => stopping(root, ['pull', how === 'rebase' ? '--rebase' : '--no-rebase', ...flags, ...pullTagFlags[tags], '--no-edit', remote, ref], { network: true }), { isClean: how === 'rebase' });
      if (!result.ok) return result;
      const count = async args => (await read(root, args)).split(/\r?\n/).filter(Boolean).length;
      // What came in: neither the merge commit made here nor the own commits a rebase wrote anew.
      const after = await commitOf(root, 'HEAD'), came = how === 'reset' ? after : await commitOf(root, 'FETCH_HEAD').catch(() => after);
      return { ok: true, ...result.kept ? { kept: result.kept } : {}, before, after: came, commits: await count(['rev-list', `${before}..${came}`]), files: await count(['diff', '--name-only', `${before}...${came}`, '--']) };
    },

    // Oldest first, as the commits came to be.
    async cherryPick(root, { ids }) {
      const groups = [], isNamed = settings().cherryPickSuffix;
      // Those a protected branch of a remote has get a line that names them (-x). One call of Git treats all of its commits alike.
      for (const id of ids) { const on = isNamed && await isPublished(root, await commitOf(root, id)); if (groups.at(-1)?.on === on) groups.at(-1).ids.push(id); else groups.push({ on, ids: [id] }); }
      let result; for (const [at, { on, ids: own }] of groups.entries()) { result = await stopping(root, ['cherry-pick', ...on ? ['-x'] : [], ...own]); if (!result.ok) return { ...result, ids, left: groups.slice(at + 1).flatMap(group => group.ids) }; }
      return { ...result, ids };
    },
    async revert(root, { ids }) {
      for (const id of ids) await commitOf(root, id);
      const result = await stopping(root, ['revert', '--no-edit', ...ids]);
      return { ...result, ids };
    },
    async reset(root, { id, mode }) {
      if (!['soft', 'mixed', 'hard', 'keep'].includes(mode)) throw new GitFailure('Select a reset mode.');
      await git(root, ['reset', '--' + mode, await commitOf(root, id)]);
      return { id, mode };
    },
    // Undo Commit: the commit goes, its changes stay in the working tree.
    async undoCommit(root, { id }) {
      if (await commitOf(root, 'HEAD') !== await commitOf(root, id)) throw new GitFailure('Only the last commit can be undone.');
      const parents = (await read(root, ['rev-list', '--parents', '-1', id])).split(' ').slice(1);
      if (parents.length !== 1) throw new GitFailure('The selected commit can\'t be undone.');
      const message = await read(root, ['show', '-s', '--format=%B', id]);
      await git(root, ['reset', '--soft', parents[0]]);
      return { id, message };
    },
    async reword(root, { id, message }) {
      if (typeof message !== 'string' || !message.trim()) throw new GitFailure('Enter a commit message.');
      if (await commitOf(root, 'HEAD') === await commitOf(root, id)) {
        await git(root, ['commit', '--amend', '--only', '--no-verify', '-F', '-'], { input: message });
        return { ok: true, id: await commitOf(root, 'HEAD') };
      }
      await clean(root);
      const { onto, ids } = await lineFrom(root, id);
      return rebaseSteps(root, onto, ids.map((item, index) => ({ action: 'pick', id: item, ...(index ? {} : { message }) })));
    },
    async drop(root, { ids }) {
      await clean(root);
      const before = await commitOf(root, 'HEAD'), order = (await read(root, ['rev-list', '--topo-order', 'HEAD'])).split(/\r?\n/);
      const oldest = [...ids].sort((a, b) => order.indexOf(b) - order.indexOf(a))[0];
      if (ids.some(id => !order.includes(id))) throw new GitFailure('The selected commits are not in the current branch.');
      const line = await lineFrom(root, oldest);
      if (line.onto === null && ids.length === line.ids.length) throw new GitFailure('A branch can\'t lose all its commits.');
      const result = await rebaseSteps(root, line.onto, line.ids.map(id => ({ action: ids.includes(id) ? 'drop' : 'pick', id })));
      return { ...result, before, after: result.ok ? await commitOf(root, 'HEAD') : null };
    },
    // The commit keeps its other changes, and one with the chosen files follows it, by the same author and of the same time. The files of every
    // later commit stay as they are, so each is only written again on top, and neither the index nor the working tree changes.
    async extractChanges(root, { id, files, message }) {
      if (typeof message !== 'string' || !message.trim() || message.includes('\0')) throw new GitFailure('Enter a commit message.');
      if (await state(root)) throw new GitFailure('Finish what Git is in the middle of first.');
      const before = await commitOf(root, 'HEAD'), part = await without(root, await commitOf(root, id), files); if (part.all) throw new GitFailure('These are all changes of the commit.');
      let last = await writeCommit(root, { ...part.whole, tree: part.tree });
      last = await writeCommit(root, { ...part.whole, parents: [last], message: message.trim() });
      for (const next of part.ids.slice(1)) last = await writeCommit(root, { ...await partsOf(root, next), parents: [last] });
      await git(root, ['update-ref', '-m', 'rebase: changes of ' + id.slice(0, 8) + ' in a commit of their own', 'HEAD', last, before]);
      return { ok: true, before, after: last, count: part.count };
    },
    // The chosen changes leave the commit, and the later commits go on top of what is left. A commit without changes goes too.
    async dropChanges(root, { id, files }) {
      await clean(root);
      const before = await commitOf(root, 'HEAD'), part = await without(root, await commitOf(root, id), files), [parent] = part.whole.parents;
      if (part.all) return { ...await api.drop(root, { ids: [part.ids[0]] }), count: part.count };
      const left = await writeCommit(root, { ...part.whole, tree: part.tree, parents: parent ? [parent] : [] });
      if (part.ids.length === 1) { await git(root, ['reset', '--keep', left]); return { ok: true, before, after: left, count: part.count }; }
      const result = await rebaseSteps(root, null, part.ids.slice(1).map(next => ({ action: 'pick', id: next })), { args: ['--onto', left, part.ids[0]] });
      return { ...result, before, after: result.ok ? await commitOf(root, 'HEAD') : null, count: part.count };
    },
    // Squash Commits: the selected commits become one, at the place of the oldest, with one message.
    async squash(root, { ids, message }) {
      await clean(root);
      const order = (await read(root, ['rev-list', '--topo-order', 'HEAD'])).split(/\r?\n/);
      if (ids.length < 2 || ids.some(id => !order.includes(id))) throw new GitFailure('The selected commits are not in the current branch.');
      const chosen = [...ids].sort((a, b) => order.indexOf(b) - order.indexOf(a)), line = await lineFrom(root, chosen[0]);
      const rest = line.ids.filter(id => !chosen.includes(id));
      return rebaseSteps(root, line.onto, [{ action: 'pick', id: chosen[0] },
        ...chosen.slice(1).map((id, index) => ({ action: 'fixup', id, ...(index === chosen.length - 2 ? { message } : {}) })),
        ...rest.map(id => ({ action: 'pick', id }))]);
    },
    async rebaseFrom(root, { id, steps }) {
      await clean(root);
      const line = await lineFrom(root, id);
      if (steps.length !== line.ids.length || steps.some(step => !line.ids.includes(step.id))) throw new GitFailure('The list of commits is out of date.');
      const result = await rebaseSteps(root, line.onto, steps);
      return { ...result, count: line.ids.length };
    },
    // Moves the branch back after a rewrite, as long as nothing else has moved it.
    async moveBack(root, { from, to }) {
      if (await commitOf(root, 'HEAD') !== from) throw new GitFailure('The branch has changed since then.');
      await git(root, ['reset', '--keep', await commitOf(root, to)]);
      return { id: to };
    },
    async abort(root) {
      const during = await state(root);
      if (during) await git(root, [during, '--abort']);
      return { during, ...during ? await bringBack(root) : {} };
    },
    async proceed(root) {
      const during = await state(root);
      if (!during) return { ok: true, during };
      const result = await stopping(root, [during, '--continue']); return { during, ...result, ...result.ok ? await bringBack(root) : {} };
    },
    // Skip Commit of a stopped rebase: the commit it was applying is left out and the rebase goes on.
    async skip(root) {
      const during = await state(root);
      if (during !== 'rebase') return { ok: true, during };
      const result = await stopping(root, ['rebase', '--skip']); return { during, ...result, ...result.ok ? await bringBack(root) : {} };
    },

    async pushInfo(root, { name, remote, target, upTo }) {
      const branch = name ? await branchName(root, name) : await currentBranch(root);
      const source = await commitOf(root, upTo || (branch ? 'refs/heads/' + branch : 'HEAD'));
      const remotes = (await read(root, ['remote'])).split(/\r?\n/).filter(Boolean);
      const [tracked, ref] = branch ? (await read(root, ['for-each-ref', '--format=%(upstream:remotename)%00%(upstream:remoteref)', 'refs/heads/' + branch])).split('\0') : [];
      const to = remote || tracked || (remotes.includes('origin') ? 'origin' : remotes[0]) || null;
      const into = target || (ref && to === tracked ? ref.replace(/^refs\/heads\//, '') : branch) || null;
      const exists = !!to && !!into && (await git(root, ['show-ref', '--verify', '--quiet', `refs/remotes/${to}/${into}`], { allow: [1], quiet: true })).code === 0;
      return { branch, source, remotes, remote: to, target: into, isNew: !exists, tracked: tracked || null, isProtected: !!into && isProtectedBranch(into, settings().protectedBranches) };
    },
    async push(root, { source, branch, remote, target, force, tags, setUpstream }) {
      const commit = await commitOf(root, source), ref = await branchName(root, target);
      if (force && isProtectedBranch(ref, settings().protectedBranches)) throw new GitFailure(`${ref} is a protected branch, so nothing is forced on it (Settings > Version Control > Git).`);
      const spec = branch && commit === await commitOf(root, 'refs/heads/' + branch) ? 'refs/heads/' + await branchName(root, branch) : commit;
      const send = () => git(root, ['push', '--porcelain', ...(force ? [settings().safeForcePush === false ? '--force' : '--force-with-lease'] : []), ...(tags === 'all' ? ['--tags'] : tags === 'branch' ? ['--follow-tags'] : []),
        ...(setUpstream && branch ? ['--set-upstream'] : []), to, `${spec}:refs/heads/${ref}`], { network: true }), to = await remoteName(root, remote);
      try { await send(); } catch (error) {
        // The branch of the remote has commits that are not here. What a rule or a hook of the server refuses is a failure.
        if (force || !/^!\t\S+\t\[rejected\] \((?:fetch first|non-fast-forward)\)/mu.test(error.out ?? '')) throw error;
        return { remote, target, isRejected: true, isCurrent: !!branch && branch === await currentBranch(root) && commit === await commitOf(root, 'HEAD') };
      }
      return { remote, target };
    },

    async remotes(root) {
      const names = (await read(root, ['remote'])).split(/\r?\n/).filter(Boolean);
      return Promise.all(names.map(async name => ({ name, url: await read(root, ['config', '--get', `remote.${name}.url`], { allow: [1] }) })));
    },
    async addRemote(root, { name, url, fetch }) {
      if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name ?? '')) throw new GitFailure('Invalid remote name');
      if (!url?.trim() || url.trim().startsWith('-')) throw new GitFailure('Enter the URL of the remote.');
      await git(root, ['remote', 'add', name, url.trim()]);
      if (fetch) await git(root, ['fetch', name, '--recurse-submodules=no'], { network: true });
      return { name };
    },
    async editRemote(root, { name, to, url, fetch }) {
      await remoteName(root, name);
      if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(to ?? '')) throw new GitFailure('Invalid remote name');
      if (!url?.trim() || url.trim().startsWith('-')) throw new GitFailure('Enter the URL of the remote.');
      if (to !== name) await git(root, ['remote', 'rename', name, to]);
      if (url.trim() !== await read(root, ['config', '--get', `remote.${to}.url`], { allow: [1] })) await git(root, ['remote', 'set-url', to, url.trim()]);
      if (fetch) await git(root, ['fetch', to, '--recurse-submodules=no'], { network: true });
      return { name: to };
    },
    async removeRemote(root, { name }) { await git(root, ['remote', 'remove', await remoteName(root, name)]); return { name }; },

    async addWorktree(root, { folder, from, branch }) {
      if (typeof folder !== 'string' || !path.isAbsolute(folder)) throw new GitFailure('Enter the location of the worktree.');
      await commitOf(root, from);
      await git(root, ['worktree', 'add', ...(branch ? ['-b', await branchName(root, branch)] : []), folder, from]);
      return { folder };
    },
    // Merge conflicts (docs/desktop-03820-git-conflicts.md).
    async conflicts(root) {
      const during = await state(root);
      // While a rebase runs, Yours is the branch being rebased and Theirs what it goes onto, with the commit being applied.
      if (during === 'rebase') { const { onto, applying } = await conflicts.rebaseInfo(git, root); return { files: await conflicts.conflictFiles(git, root), during, ours: await conflicts.rebaseBranch(git, root), theirs: onto, applying }; }
      // While a cherry-pick runs, Theirs is the commit being picked.
      if (during === 'cherry-pick') return { files: await conflicts.conflictFiles(git, root), during, ours: await currentBranch(root), theirs: { kind: 'cherry-pick', name: 'cherry-pick' }, applying: await conflicts.cherryPickInfo(git, root) };
      // While a revert runs, Theirs is the state before the commit that is taken back.
      if (during === 'revert') return { files: await conflicts.conflictFiles(git, root), during, ours: await currentBranch(root), theirs: { kind: 'revert', name: 'revert' }, applying: await conflicts.revertInfo(git, root) };
      return { files: await conflicts.conflictFiles(git, root), during, ours: await currentBranch(root), theirs: during === 'merge' ? await conflicts.mergedName(git, root) : null };
    },
    mergeVersions: (root, args) => conflicts.mergeVersions(git, root, args),
    mergeFiles: (root, args) => conflicts.mergeFiles(git, root, args),
    mergeCommits: (root, args) => conflicts.mergeCommits(git, root, args),
    acceptConflict: (root, args) => conflicts.acceptSide(git, root, args),
    writeMerge: (root, args) => conflicts.writeMerge(git, root, args),
    finishConflicts: (root, args) => conflicts.finishConflicts(git, root, args),
    mergeState: root => conflicts.mergeState(git, root),
    rebaseBranch: root => conflicts.rebaseBranch(git, root),
    worktrees: root => listWorktrees(root),
    async removeWorktree(root, { folder }) {
      const found = await worktreeAt(root, folder);
      if (found.main || found.current) throw new GitFailure(`The worktree ${found.name} cannot be deleted.`);
      await git(root, ['worktree', 'remove', found.folder]);
      return { folder: found.folder };
    },
    async lockWorktree(root, { folder, lock }) {
      const found = await worktreeAt(root, folder);
      if (found.main || found.current) throw new GitFailure(`The worktree ${found.name} cannot be locked.`);
      await git(root, ['worktree', lock === false ? 'unlock' : 'lock', found.folder]);
      return { folder: found.folder, locked: lock !== false };
    },
    async pruneWorktrees(root) { await git(root, ['worktree', 'prune']); return {}; },
    // files: only these. flags: how the names in the patch start (patchPlaces of git-patch.js). file: where it goes, byte by byte; the text is the answer without one.
    async patch(root, { ids, reverse, files, flags = [], file }) {
      const parts = [], only = Array.isArray(files) ? ['--', ...rootPaths(root, files)] : [], folder = file && await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-patch-'));
      try {
        for (const [at, id] of ids.entries()) {
          const to = folder ? [`--output=${path.join(folder, String(at))}`] : [], commit = await commitOf(root, id);
          const { out } = await git(root, ['--literal-pathspecs', ...reverse ? ['diff-tree', '-p', '--root', '--binary', '-R', '--no-commit-id', ...flags, ...to, commit] : ['format-patch', ...folder ? [] : ['--stdout'], '--root', '-1', ...flags, ...to, commit], ...only], { quiet: true });
          parts.push(folder ? await fs.readFile(path.join(folder, String(at))) : reverse ? out.trim() : out);
        }
        if (!parts.some(part => part.length)) throw new GitFailure('There is nothing to put in the patch.');
        if (folder) { await fs.writeFile(file, Buffer.concat(parts.flatMap((part, at) => at ? [Buffer.from('\n'), part] : [part]))); return { file }; }
        return parts.join('\n');
      } finally { if (folder) await fs.rm(folder, { recursive: true, force: true }); }
    },
  };
  return api;
}

module.exports = { blockedIn, createActions, GitFailure, isLeftInStash };
