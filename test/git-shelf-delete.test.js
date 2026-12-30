'use strict';

// Delete, Undo, Restore and Rename of the Shelf tab, and Unstash… of the Stash tab (docs/desktop-05450-stash-shelf.md) on small repositories.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const shelf = require('../src/vcs/git-shelf');
const { repository } = require('./helpers/git-repository');

const actions = createActions();
const runner = root => (args, options) => actions.git(root, args, options);
const FILES = [{ status: 'M', path: 'a.txt' }, { status: 'M', path: 'b.txt' }, { status: 'A', path: 'c.txt' }];

async function shelved(t, message = 'Three') {
  const repo = await repository(t), git = runner(repo.root), write = (file, text) => fs.writeFile(path.join(repo.root, file), text);
  await repo.commit('Start', { 'a.txt': 'a\n', 'b.txt': 'b\n' });
  await write('a.txt', 'a two\n'); await write('b.txt', 'b two\n'); await write('c.txt', 'c\n'); repo.git('add', 'c.txt');
  const { id } = await shelf.shelve(git, repo.root, { files: FILES, message, now: 1000 });
  const list = async () => (await shelf.list(git, repo.root)).map(item => [item.message, item.date, item.recycled ? 'back' : item.deleted ? 'deleted' : '', item.files.map(file => file.path).join()]);
  return { repo, git, write, id, list, folder: path.join(repo.root, '.git', shelf.FOLDER) };
}

test('a deleted shelf waits, and Undo gives it the time it had', async t => {
  const { repo, git, id, list, folder } = await shelved(t);
  const { back } = await shelf.remove(git, repo.root, { items: [{ id }], now: 5000 });
  assert.deepEqual(await list(), [['Three', 5000, 'deleted', 'a.txt,b.txt,c.txt']]);
  await shelf.takeBack(git, repo.root, { back }); assert.deepEqual(await list(), [['Three', 1000, '', 'a.txt,b.txt,c.txt']]);
  // Twice Undo changes nothing more. Restore is for deleted ones and gives the time of now.
  await shelf.rename(git, repo.root, { id, message: '  Named  ' }); await shelf.takeBack(git, repo.root, { back }); assert.deepEqual(await list(), [['Named', 1000, '', 'a.txt,b.txt,c.txt']]);
  await assert.rejects(shelf.restore(git, repo.root, { ids: [id] }), /deleted shelf/); await assert.rejects(shelf.rename(git, repo.root, { id, message: ' ' }), /name of the shelf/);
  await shelf.remove(git, repo.root, { items: [{ id }], now: 6000 }); await shelf.restore(git, repo.root, { ids: [id], now: 7000 }); assert.deepEqual(await list(), [['Named', 7000, '', 'a.txt,b.txt,c.txt']]);
  // What waits already goes for good, with its folder, and there is nothing to undo.
  await shelf.remove(git, repo.root, { items: [{ id }], now: 8000 }); assert.deepEqual(await shelf.remove(git, repo.root, { items: [{ id }] }), { back: [] });
  assert.deepEqual([await list(), await fs.readdir(folder)], [[], []]);
  await assert.rejects(shelf.remove(git, repo.root, { items: [{ id: '../x' }] }), /Select a shelf/); await assert.rejects(shelf.remove(git, repo.root, { items: [] }), /Select a shelf/);
});

test('a file deleted from a shelf waits in a shelf of its own and comes back to its place', async t => {
  const { repo, git, id, list } = await shelved(t);
  const { back } = await shelf.remove(git, repo.root, { items: [{ id, paths: ['b.txt'] }], now: 5000 });
  assert.deepEqual(await list(), [['Three', 5000, 'deleted', 'b.txt'], ['Three', 1000, '', 'a.txt,c.txt']]);
  // The patch of each shelf has its own files only, and so has what they bring back.
  const [gone] = await shelf.list(git, repo.root), files = async id => (await shelf.shelfPatch(git, repo.root, { id })).text.match(/^diff --git a\/(\S+)/gm).map(line => line.slice(13));
  assert.deepEqual([await files(gone.id), await files(id), (await shelf.patchOf(git, repo.root, { id })).match(/^diff --git a\/(\S+)/gm).length], [['b.txt'], ['a.txt', 'c.txt'], 2]);
  await shelf.takeBack(git, repo.root, { back }); assert.deepEqual(await list(), [['Three', 1000, '', 'a.txt,b.txt,c.txt']]);
  await shelf.unshelve(git, repo.root, { id }); assert.deepEqual([await repo.read('a.txt'), await repo.read('b.txt'), await repo.read('c.txt')], ['a two\n', 'b two\n', 'c\n']);
});

test('Undo of a file whose shelf is gone brings a shelf of its own back', async t => {
  const { repo, git, id, list, write } = await shelved(t);
  const { back } = await shelf.remove(git, repo.root, { items: [{ id, paths: ['b.txt'] }], now: 5000 });
  await shelf.remove(git, repo.root, { items: [{ id }], now: 6000 }); await shelf.remove(git, repo.root, { items: [{ id }] });
  await shelf.takeBack(git, repo.root, { back }); assert.deepEqual(await list(), [['Three', 1000, '', 'b.txt']]);
  const [left] = await shelf.list(git, repo.root); await shelf.unshelve(git, repo.root, { id: left.id }); assert.deepEqual([await repo.read('b.txt'), await repo.read('a.txt')], ['b two\n', 'a\n']);
  // A file of a waiting shelf goes for good, the others of it stay.
  await write('a.txt', 'a three\n'); await write('b.txt', 'b three\n'); const { id: next } = await shelf.shelve(git, repo.root, { files: FILES.slice(0, 2), message: 'Two', now: 9000 });
  await shelf.remove(git, repo.root, { items: [{ id: next }, { id: left.id }], now: 10000 }); assert.deepEqual(await shelf.remove(git, repo.root, { items: [{ id: next, paths: ['a.txt'] }] }), { back: [] });
  assert.deepEqual((await list()).sort(), [['Three', 10000, 'deleted', 'b.txt'], ['Two', 10000, 'deleted', 'b.txt']]);
});

test('Unshelve that takes files off the shelf keeps them as already unshelved, and leaves a deleted shelf where it is', async t => {
  const { repo, git, id, list } = await shelved(t);
  await shelf.unshelve(git, repo.root, { id, paths: ['a.txt'], remove: true, now: 5000 });
  assert.deepEqual(await list(), [['Three', 5000, 'back', 'a.txt'], ['Three', 1000, '', 'b.txt,c.txt']]);
  await shelf.unshelve(git, repo.root, { id, remove: true, now: 6000 }); assert.deepEqual((await list())[0], ['Three', 6000, 'back', 'b.txt,c.txt']);
  // An already unshelved one can go back once more; it stays what it is, also when it was deleted and Undo brings it back.
  repo.git('reset', '-q', '--hard'); await shelf.unshelve(git, repo.root, { id, remove: true, now: 7000 }); assert.deepEqual((await list())[0], ['Three', 6000, 'back', 'b.txt,c.txt']);
  const { back } = await shelf.remove(git, repo.root, { items: [{ id }], now: 8000 }); assert.equal((await shelf.list(git, repo.root))[0].deleted, true);
  repo.git('reset', '-q', '--hard'); await shelf.unshelve(git, repo.root, { id, remove: true, now: 9000 }); assert.deepEqual([(await shelf.list(git, repo.root))[0].deleted, await repo.read('b.txt')], [true, 'b two\n']);
  await shelf.takeBack(git, repo.root, { back }); assert.deepEqual((await list())[0], ['Three', 6000, 'back', 'b.txt,c.txt']);
});

test('Unstash brings the index back or starts a branch; Drop and Clear notice stashes that changed', async t => {
  const repo = await repository(t), { git } = repo, write = (file, text) => fs.writeFile(path.join(repo.root, file), text), run = (name, args) => actions[name](repo.root, args);
  await repo.commit('Start', { 'a.txt': 'a\n', 'b.txt': 'b\n' });
  for (const text of ['one', 'two', 'three']) { await write('a.txt', `${text}\n`); git('add', 'a.txt'); await write('b.txt', `${text}\n`); git('stash', 'push', '-q', '-m', text); }
  const stash = at => ({ ref: `stash@{${at}}`, id: git('rev-parse', `stash@{${at}}`) }), subjects = () => git('stash', 'list', '--format=%gs').split(/\r?\n/).filter(Boolean).map(line => line.replace('On main: ', ''));
  await run('unstash', stash(0)); assert.equal(git('status', '--porcelain'), 'M a.txt\n M b.txt'); git('reset', '-q', '--hard');
  await run('unstash', { ...stash(0), index: true }); assert.equal(git('status', '--porcelain'), 'M  a.txt\n M b.txt'); git('reset', '-q', '--hard'); assert.deepEqual(subjects(), ['three', 'two', 'one']);
  // The branch starts at the commit of the stash, not at the current one.
  const from = git('rev-parse', 'HEAD'); await repo.commit('Later', { 'c.txt': 'c\n' });
  await run('unstash', { ...stash(1), branch: 'aside' }); assert.deepEqual([git('branch', '--show-current'), git('rev-parse', 'HEAD'), git('status', '--porcelain'), subjects()], ['aside', from, 'M  a.txt\n M b.txt', ['three', 'one']]);
  git('reset', '-q', '--hard'); git('checkout', '-q', 'main');
  await assert.rejects(run('unstash', { ...stash(0), branch: 'aside' }), /exists/); await assert.rejects(run('unstash', { ...stash(0), branch: '-x' }), /Invalid branch name/); assert.deepEqual(subjects(), ['three', 'one']);
  const old = stash(1), ids = [stash(0).id, stash(1).id]; await run('dropStash', stash(0)); assert.deepEqual(subjects(), ['one']);
  await assert.rejects(run('dropStash', old), /stashes changed|needed a single revision|stash/i); await assert.rejects(run('dropStash', { ref: 'stash@{0}', id: ids[0] }), /stashes changed/);
  await assert.rejects(run('clearStashes', { ids }), /stashes changed/); await assert.rejects(run('clearStashes', { ids: [] }), /stashes changed/); assert.deepEqual(subjects(), ['one']);
  await run('clearStashes', { ids: ids.slice(1) }); assert.deepEqual(subjects(), []);
});
