'use strict';

// What the Git menu, the branch widget and the banner of an editor follow in a repository: its newest stash, whether a merge, a
// cherry-pick or a revert runs, the branch a rebase works on, and the files left unmerged. Each question starts a program, and the Git extension
// tells of every saved file, which changes none of the answers. So Git is asked again only when the files it keeps an answer in are others.

const fs = require('node:fs/promises');
const path = require('node:path');

const isMissing = error => ['ENOENT', 'ENOTDIR'].includes(error.code);
// A repository keeps its references in files, which Git packs into one now and then, or in tables.
const TABLES = 'reftable/tables.list';

/** The folder where Git keeps what belongs to a worktree, and the one all worktrees of the repository share. Their names count from the real place of the other. */
async function foldersOf(root) {
  const place = await fs.realpath(root), link = path.join(place, '.git');
  const own = await fs.realpath((await fs.stat(link)).isDirectory() ? link : path.resolve(place, /^gitdir: (.+)$/m.exec(await fs.readFile(link, 'utf8'))[1].trim()));
  const common = await fs.readFile(path.join(own, 'commondir'), 'utf8').catch(error => { if (isMissing(error)) return undefined; throw error; });
  return { own, shared: common === undefined ? own : await fs.realpath(path.resolve(own, common.trim())) };
}

/** Another text for every other file that was put in this place, or for the same one written again. */
async function markOf(file) {
  const found = await fs.stat(file, { bigint: true }).catch(error => { if (isMissing(error)) return undefined; throw error; });
  return [file, ...found ? [found.ino, found.size, found.mtimeNs, found.ctimeNs] : []].join('|');
}

/** Answers `read(root)`: { stash, isMerging, isPicking, isReverting, rebasing, unmerged } of a repository as it is now. `actions`: the ones of the Git window. */
function keepGitState({ git, rebaseBranch }) {
  const kept = new Map();
  // Git ends with 1 where there is no such commit; every other end is no answer.
  const commit = (root, name) => git(root, ['rev-parse', '-q', '--verify', name], { allow: [1], quiet: true }).then(({ out }) => out.trim());
  const questions = {
    stash: { files: ({ shared }) => ['refs/stash', 'packed-refs', TABLES].map(name => path.join(shared, name)), ask: root => commit(root, 'refs/stash'), none: '' },
    isMerging: { files: ({ own }) => ['MERGE_HEAD', TABLES].map(name => path.join(own, name)), ask: async root => !!await commit(root, 'MERGE_HEAD'), none: false },
    rebasing: { files: ({ own }) => ['rebase-merge', 'rebase-apply'].flatMap(name => [path.join(own, name), path.join(own, name, 'head-name')]), ask: rebaseBranch, none: null },
    isPicking: { files: ({ own }) => ['CHERRY_PICK_HEAD', TABLES].map(name => path.join(own, name)), ask: async root => !!await commit(root, 'CHERRY_PICK_HEAD'), none: false },
    isReverting: { files: ({ own }) => ['REVERT_HEAD', TABLES].map(name => path.join(own, name)), ask: async root => !!await commit(root, 'REVERT_HEAD'), none: false },
    unmerged: { files: ({ own }) => [path.join(own, 'index')], none: [], async ask(root) {
      const { out } = await git(root, ['ls-files', '-u', '-z'], { quiet: true });
      return [...new Set(out.split('\0').filter(entry => entry.includes('\t')).map(entry => entry.slice(entry.indexOf('\t') + 1)))];
    } }
  };
  return async function read(root) {
    const folders = await foldersOf(root).catch(() => undefined), before = kept.get(root), now = {};
    for (const [name, { files, ask, none }] of Object.entries(questions)) {
      // The files are looked at first: what changes while Git answers is another file the next time.
      const mark = folders && await Promise.all(files(folders).map(markOf)).then(marks => marks.join('\n'), () => undefined);
      if (mark !== undefined && before?.[name].mark === mark) { now[name] = before[name]; continue; }
      // Where the files cannot be seen or Git gave no answer, it is asked again the next time.
      now[name] = await ask(root).then(value => ({ value, mark }), () => ({ value: none }));
    }
    kept.set(root, now);
    return Object.fromEntries(Object.entries(now).map(([name, { value }]) => [name, value]));
  };
}

module.exports = { foldersOf, keepGitState };
