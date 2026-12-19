'use strict';

// The Worktrees tab of the Git tool window (src/vcs/git-log-actions.js; docs/desktop-03820-git-worktrees.md) on a small repository.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const { repository } = require('./helpers/git-repository');

const actions = createActions();
const shape = list => list.map(item => [item.name, item.branch, item.main, item.current, item.locked, item.prunable]);
const named = (list, name) => list.find(item => item.name === name);

test('the worktrees are listed with the current one, and the others can be locked, deleted and pruned', async t => {
  const repo = await repository(t);
  await repo.commit('Start', { 'a.txt': 'a\n' });
  const base = path.basename(repo.root), other = path.join(path.dirname(repo.root), `${base}-other`), gone = path.join(path.dirname(repo.root), `${base}-gone`);
  t.after(() => Promise.all([fs.rm(other, { recursive: true, force: true }), fs.rm(gone, { recursive: true, force: true })]));
  await actions.addWorktree(repo.root, { folder: other, from: 'HEAD', branch: 'other' });
  await actions.addWorktree(repo.root, { folder: gone, from: 'HEAD', branch: 'gone' });
  const main = repo.git('branch', '--show-current');
  // The main worktree first, then the others in the order Git keeps them.
  assert.deepEqual(shape(await actions.worktrees(repo.root)), [[base, main, true, true, false, false], [`${base}-gone`, 'gone', false, false, false, false], [`${base}-other`, 'other', false, false, false, false]]);
  // From the other worktree, that one is the current one.
  assert.deepEqual((await actions.worktrees(other)).map(item => item.current), [false, false, true]);
  // Lock and unlock; the main and the current worktree are refused.
  await actions.lockWorktree(repo.root, { folder: other, lock: true });
  assert.equal(named(await actions.worktrees(repo.root), `${base}-other`).locked, true);
  await actions.lockWorktree(repo.root, { folder: other, lock: false });
  assert.equal(named(await actions.worktrees(repo.root), `${base}-other`).locked, false);
  await assert.rejects(actions.lockWorktree(repo.root, { folder: repo.root, lock: true }), /cannot be locked/);
  await assert.rejects(actions.removeWorktree(other, { folder: other }), /cannot be deleted/);
  // A worktree whose folder went away is prunable until Prune.
  await fs.rm(gone, { recursive: true, force: true });
  assert.equal(named(await actions.worktrees(repo.root), `${base}-gone`).prunable, true);
  await actions.pruneWorktrees(repo.root);
  assert.equal((await actions.worktrees(repo.root)).length, 2);
  // Delete removes the folder of a worktree.
  await actions.removeWorktree(repo.root, { folder: other });
  assert.deepEqual(shape(await actions.worktrees(repo.root)), [[base, main, true, true, false, false]]);
  await assert.rejects(fs.stat(other), /ENOENT/);
  await assert.rejects(actions.removeWorktree(repo.root, { folder: other }), /not there any more/);
});
