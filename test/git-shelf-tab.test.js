'use strict';

// The Shelf tab of the Commit tool window (src/vcs/git-shelf.js; docs/desktop-03800-git-shelf.md) on small repositories.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const shelf = require('../src/vcs/git-shelf');
const { repository } = require('./helpers/git-repository');

const actions = createActions();
const runner = root => (args, options) => actions.git(root, args, options);
// The changes of the working tree (w) and of the index (i).
const status = repo => [...repo.git('diff', '--name-status').split(/\r?\n/).filter(Boolean).map(line => 'w ' + line.replace('\t', ' ')),
  ...repo.git('diff', '--cached', '--name-status').split(/\r?\n/).filter(Boolean).map(line => 'i ' + line.replace('\t', ' '))].sort();

test('Shelve Changes keeps the chosen changes apart and gives the files of HEAD back; Unshelve brings them back', async t => {
  const repo = await repository(t), git = runner(repo.root);
  await repo.commit('Start', { 'Plan.txt': 'one\ntwo\n', 'Old.txt': 'old\n', 'Keep.txt': 'keep\n', 'bin/blob.dat': Buffer.from([0, 1, 2, 255]) });
  await fs.writeFile(path.join(repo.root, 'Plan.txt'), 'one\ntwo\nthree\n');
  await fs.writeFile(path.join(repo.root, 'Keep.txt'), 'keep and more\n');
  await fs.writeFile(path.join(repo.root, 'bin/blob.dat'), Buffer.from([0, 1, 2, 254, 7]));
  await fs.writeFile(path.join(repo.root, 'New.txt'), 'new\n'); repo.git('add', 'New.txt');
  await fs.rm(path.join(repo.root, 'Old.txt'));
  const files = [{ status: 'M', path: 'Plan.txt' }, { status: 'M', path: 'bin/blob.dat' }, { status: 'A', path: 'New.txt' }, { status: 'D', path: 'Old.txt' }];
  const made = await shelf.shelve(git, repo.root, { files, message: 'Plans for later', now: Date.UTC(2026, 0, 3) });
  assert.equal(made.count, 4);
  // Only the change left out stays in the working tree.
  assert.deepEqual(status(repo), ['w M Keep.txt']);
  assert.equal(await repo.read('Plan.txt'), 'one\ntwo\n');
  const [one] = await shelf.list(git, repo.root);
  assert.deepEqual({ ...one, id: typeof one.id }, { id: 'string', message: 'Plans for later', date: Date.UTC(2026, 0, 3), files, recycled: false, deleted: false });
  // The shelf is in the Git folder, out of the working tree.
  assert.ok((await fs.stat(path.join(repo.root, '.git', shelf.FOLDER, one.id, 'changes.patch'))).size > 0);
  // The kept copy of a file and the commit it stands beside.
  const kept = await shelf.fileOf(git, repo.root, { id: one.id, path: 'Plan.txt' });
  assert.deepEqual([kept.base, kept.status, await shelf.readKept(kept.after)], [repo.git('rev-parse', 'HEAD'), 'M', 'one\ntwo\nthree\n']);
  assert.equal((await shelf.fileOf(git, repo.root, { id: one.id, path: 'Old.txt' })).after, null);
  await assert.rejects(shelf.readKept(path.join(repo.root, 'Plan.txt')), /not a file of a shelf/);
  // The patch of one file of the shelf.
  const part = await shelf.patchOf(git, repo.root, { id: one.id, paths: ['Plan.txt'] });
  assert.match(part, /^diff --git a\/Plan.txt b\/Plan.txt/); assert.doesNotMatch(part, /New\.txt/);
  // Unshelve of some files keeps the shelf as it is; the rest comes back later and the shelf is already unshelved.
  assert.deepEqual(await shelf.unshelve(git, repo.root, { id: one.id, paths: ['Plan.txt', 'New.txt'] }), { count: 2 });
  assert.deepEqual(status(repo), ['i A New.txt', 'w M Keep.txt', 'w M Plan.txt']);
  assert.equal((await shelf.list(git, repo.root))[0].files.length, 4);
  await shelf.unshelve(git, repo.root, { id: one.id, paths: ['bin/blob.dat', 'Old.txt'], remove: true });
  assert.deepEqual(status(repo), ['i A New.txt', 'w D Old.txt', 'w M Keep.txt', 'w M Plan.txt', 'w M bin/blob.dat']);
  assert.deepEqual([...await fs.readFile(path.join(repo.root, 'bin/blob.dat'))], [0, 1, 2, 254, 7]);
  // The two files that went back are in a shelf of their own now, already unshelved; the first one keeps its time.
  const both = await shelf.list(git, repo.root);
  assert.deepEqual(both.map(item => [item.message, item.recycled, item.deleted, item.files.map(file => file.path)]), [['Plans for later', true, false, ['bin/blob.dat', 'Old.txt']], ['Plans for later', false, false, ['Plan.txt', 'New.txt']]]);
  assert.deepEqual([both[1].id, both[1].date], [one.id, Date.UTC(2026, 0, 3)]);
  // With those two given back to HEAD, the rest comes back too and the shelf is already unshelved as a whole.
  repo.git('rm', '-q', '-f', '--', 'New.txt'); repo.git('checkout', 'HEAD', '--', 'Plan.txt');
  await shelf.unshelve(git, repo.root, { id: one.id, remove: true });
  assert.deepEqual([(await shelf.list(git, repo.root)).map(item => item.recycled), await repo.read('New.txt')], [[true, true], 'new\n']);
});

test('a shelf comes back on a file that changed since, and refuses what conflicts', async t => {
  const repo = await repository(t), git = runner(repo.root);
  await repo.commit('Start', { 'List.txt': 'a\nb\nc\nd\ne\nf\n' });
  await fs.writeFile(path.join(repo.root, 'List.txt'), 'a\nb\nc\nd\ne\nf\ng\n');
  const { id } = await shelf.shelve(git, repo.root, { files: [{ status: 'M', path: 'List.txt' }], message: 'Add g' });
  // A change at the other end of the file meanwhile: the shelf still goes on.
  await repo.commit('Top line', { 'List.txt': 'top\na\nb\nc\nd\ne\nf\n' });
  await shelf.unshelve(git, repo.root, { id });
  assert.equal(await repo.read('List.txt'), 'top\na\nb\nc\nd\ne\nf\ng\n');
  assert.deepEqual(status(repo), ['w M List.txt']);
  // The same lines changed in another way: the shelf says so and keeps its file.
  repo.git('checkout', '--', 'List.txt');
  await repo.commit('Other end', { 'List.txt': 'top\na\nb\nc\nd\ne\nF\n' });
  await assert.rejects(shelf.unshelve(git, repo.root, { id, remove: true }), /without conflicts/);
  assert.equal((await shelf.list(git, repo.root))[0].files.length, 1);
});

test('what Shelve Changes refuses', async t => {
  const repo = await repository(t), git = runner(repo.root);
  await assert.rejects(shelf.shelve(git, repo.root, { files: [], message: 'x' }), /Select the changes/);
  await assert.rejects(shelf.shelve(git, repo.root, { files: [{ status: 'A', path: 'a.txt' }], message: ' ' }), /name of the shelf/);
  await assert.rejects(shelf.shelve(git, repo.root, { files: [{ status: 'A', path: 'a.txt' }], message: 'x' }), /commit to start from/);
  await repo.commit('Start', { 'a.txt': 'a\n' });
  await assert.rejects(shelf.shelve(git, repo.root, { files: [{ status: 'M', path: 'a.txt' }], message: 'x' }), /nothing to shelve/);
  assert.deepEqual(await shelf.list(git, repo.root), []);
  await assert.rejects(shelf.unshelve(git, repo.root, { id: '../x' }), /Select a shelf/);
});
