'use strict';

// The changelists of the Commit tool window (src/vcs/git-changelists.js; docs/desktop-04570-commit-changelists.md) on small repositories.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const changelists = require('../src/vcs/git-changelists');
const { repository } = require('./helpers/git-repository');

const actions = createActions();
const files = (...paths) => paths.map(path => ({ path }));
const brief = lists => lists.map(list => `${list.active ? '*' : ''}${list.name}${list.comment ? ` (${list.comment})` : ''}: ${list.paths.join(' ')}`);
async function project(t) {
  const repo = await repository(t); await repo.commit('Start', { 'Plan.txt': 'one\n' });
  const git = (args, options) => actions.git(repo.root, args, options), file = path.join(repo.root, '.git', changelists.FILE);
  const call = name => request => changelists[name](git, repo.root, request);
  return { ...repo, file, kept: () => fs.readFile(file, 'utf8').then(JSON.parse, () => null), read: (...paths) => changelists.read(git, repo.root, files(...paths)), raw: (list, at) => changelists.read(git, repo.root, list, at), began: () => changelists.began(repo.root),
    create: call('create'), edit: call('edit'), activate: call('activate'), remove: call('remove'), move: call('move') };
}

test('a repository starts with the one list Changes and no file for it', async t => {
  const repo = await project(t);
  assert.deepEqual(await repo.read('a.txt', 'b.txt'), [{ id: 'default', name: 'Changes', comment: '', active: true, paths: ['a.txt', 'b.txt'] }]);
  assert.equal(await repo.kept(), null);
  // The comment is kept, the files of the only list are not.
  await repo.edit({ id: 'default', comment: 'Half done' });
  assert.deepEqual((await repo.kept()).lists, [{ id: 'default', name: 'Changes', comment: 'Half done', paths: [] }]);
  assert.deepEqual(brief(await repo.read('a.txt')), ['*Changes (Half done): a.txt']);
  await repo.edit({ id: 'default', comment: '' });
  assert.equal(await repo.kept(), null);
});

test('new changes go to the active list, known ones stay, and gone ones leave', async t => {
  const repo = await project(t); await repo.read('a.txt', 'b.txt');
  // The changes from before stay in their list although the new one is active at once.
  const { id } = await repo.create({ name: 'Lamps', comment: 'Bulbs', active: true });
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt')), ['*Lamps (Bulbs): ', 'Changes: a.txt b.txt']);
  assert.deepEqual(brief(await repo.read('b.txt', 'c.txt')), ['*Lamps (Bulbs): c.txt', 'Changes: b.txt']);
  // a.txt was gone; it comes back as a new change.
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt', 'c.txt')), ['*Lamps (Bulbs): c.txt a.txt', 'Changes: b.txt']);
  await repo.activate({ id: 'default' });
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt', 'c.txt', 'd.txt')), ['*Changes: b.txt d.txt', 'Lamps (Bulbs): c.txt a.txt']);
  // A renamed file stays in its list.
  assert.deepEqual(brief(await repo.raw([{ path: 'b.txt' }, { path: 'cc.txt', previous: 'c.txt' }])), ['*Changes: b.txt', 'Lamps (Bulbs): cc.txt']);
  assert.equal((await repo.kept()).lists.find(list => list.id === id).name, 'Lamps');
});

test('files move to a list or to a new one, which can become the active one', async t => {
  const repo = await project(t); await repo.read('a.txt', 'b.txt', 'c.txt');
  const { id } = await repo.move({ paths: ['a.txt'], name: 'Lamps', comment: 'Bulbs' });
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt', 'c.txt')), ['*Changes: b.txt c.txt', 'Lamps (Bulbs): a.txt']);
  // A known name, in any case, is that list; its comment changes when one is given.
  assert.equal((await repo.move({ paths: ['b.txt'], name: 'lamps', comment: 'More bulbs', active: true })).id, id);
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt', 'c.txt')), ['*Lamps (More bulbs): a.txt b.txt', 'Changes: c.txt']);
  await repo.move({ paths: ['a.txt', 'b.txt'], name: 'Changes' });
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt', 'c.txt')), ['*Lamps (More bulbs): ', 'Changes: c.txt a.txt b.txt']);
  // A new active list out of the only one takes the moved file alone.
  const other = await project(t); await other.read('a.txt', 'b.txt');
  await other.move({ paths: ['a.txt'], name: 'Lamps', active: true });
  assert.deepEqual(brief(await other.read('a.txt', 'b.txt')), ['*Lamps: a.txt', 'Changes: b.txt']);
});

test('a reading that began before a move leaves the lists as they are', async t => {
  const repo = await project(t);
  await repo.create({ name: 'Rooms' }); await repo.read('a.txt');
  // The changes were read, then b.txt came and went to Rooms, and only then the first reading is settled.
  const at = repo.began(); await repo.move({ paths: ['b.txt'], name: 'Rooms' });
  assert.deepEqual(brief(await repo.raw(files('a.txt', 'c.txt'), at)), ['*Changes: a.txt c.txt', 'Rooms: b.txt']);
  assert.deepEqual((await repo.kept()).lists.map(list => list.paths), [['a.txt'], ['b.txt']]);
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt')), ['*Changes: a.txt', 'Rooms: b.txt']);
  // Two readings that end the other way round: the older one takes nothing away.
  const older = repo.began(), newer = repo.began();
  await repo.raw(files('a.txt', 'b.txt', 'd.txt'), newer); await repo.activate({ id: (await repo.kept()).lists[1].id }); await repo.raw(files('a.txt', 'b.txt'), older);
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt', 'd.txt')), ['*Rooms: b.txt', 'Changes: a.txt d.txt']);
});

test('a deleted list gives its changes away, and the last one stays', async t => {
  const repo = await project(t); await repo.read('a.txt', 'b.txt');
  await assert.rejects(repo.remove({ id: 'default' }), /last changelist/);
  const { id } = await repo.move({ paths: ['a.txt'], name: 'Lamps' }), { id: third } = await repo.create({ name: 'Rooms' });
  await repo.remove({ id });
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt')), ['*Changes: a.txt b.txt', 'Rooms: ']);
  // The active one needs a list for its changes, which becomes the active one.
  await assert.rejects(repo.remove({ id: 'default' }), /Select the changelist/);
  await repo.remove({ id: 'default', to: third });
  assert.deepEqual(brief(await repo.read('a.txt', 'b.txt', 'c.txt')), ['*Rooms: a.txt b.txt c.txt']);
  await assert.rejects(repo.activate({ id }), /not there any more/);
});

test('names are taken once, and a damaged file is put aside', async t => {
  const repo = await project(t); await repo.create({ name: 'Lamps' });
  for (const name of ['lamps', ' Changes ']) await assert.rejects(repo.create({ name }), /already there/);
  await assert.rejects(repo.create({ name: '  ' }), /Enter the name/);
  await repo.edit({ id: 'default', name: 'Base', comment: 'All the rest', active: true });
  assert.deepEqual(brief(await repo.read('a.txt')), ['*Base (All the rest): a.txt', 'Lamps: ']);
  // Many changes at once keep their order, one after the other.
  await Promise.all(['One', 'Two', 'Three'].map(name => repo.create({ name })));
  assert.deepEqual((await repo.kept()).lists.map(list => list.name), ['Base', 'Lamps', 'One', 'Two', 'Three']);
  await fs.writeFile(repo.file, '{ "lists": ');
  assert.deepEqual(brief(await repo.read('a.txt')), ['*Changes: a.txt']);
  assert.equal(await fs.readFile(`${repo.file}.damaged`, 'utf8'), '{ "lists": ');
});
