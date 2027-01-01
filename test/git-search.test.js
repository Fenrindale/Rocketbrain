'use strict';

// What Search Everywhere finds in Git, over real repositories (src/vcs/git-search.js).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { repository } = require('./helpers/git-repository');
const { createGitSearch } = require('../src/vcs/git-search');
const { git } = require('../src/vcs/git-log-data');

const commit = (item, message, name = 'a.txt') => { item.tick(); fs.appendFileSync(path.join(item.root, name), `${message}\n`); item.git('add', '.'); item.git('commit', '-q', '-m', message); return item.git('rev-parse', 'HEAD'); };
const brief = list => list.map(item => [item.kind, item.name]);

test('branches and tags come before the commits, and every word has to be there', async t => {
  const item = await repository(t), first = commit(item, 'First shelf'); item.git('branch', 'shelf-feature'); item.git('branch', 'a-shelf'); item.git('tag', '-a', 'shelf-1.0', '-m', 'One'); const second = commit(item, 'Give tables shelf legs\n\nThe body names the Carpenter.');
  item.git('update-ref', 'refs/remotes/origin/shelf-far', first); item.git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/shelf-far');
  const find = createGitSearch({ git, repositories: async () => [{ root: item.root }] }), found = await find({ text: 'SHELF' });
  assert.deepEqual(brief(found), [['local', 'shelf-feature'], ['local', 'a-shelf'], ['remote', 'origin/shelf-far'], ['tag', 'shelf-1.0'], ['message', 'Give tables shelf legs'], ['message', 'First shelf']]);
  // The tag has the commit it stands at, not its own object.
  assert.equal(found.find(row => row.kind === 'tag').commit, first); assert.ok(found.every(row => row.repository === item.root));
  assert.deepEqual(brief(await find({ text: 'legs give' })), [['message', 'Give tables shelf legs']]); assert.deepEqual(brief(await find({ text: 'carpenter' })), [['message', 'Give tables shelf legs']]);
  assert.deepEqual(await find({ text: 'shelf.*' }), []); assert.deepEqual(await find({ text: 's' }), []); assert.deepEqual(await find({ text: '--all' }), []);
  // A hash is found from seven letters on, once, also in capitals.
  assert.deepEqual((await find({ text: second.slice(0, 7).toUpperCase() })).map(row => [row.kind, row.commit]), [['hash', second]]); assert.deepEqual(await find({ text: second.slice(0, 6) }), []); assert.deepEqual(brief(await find({ text: second })), [['hash', 'Give tables shelf legs']]);
  assert.deepEqual(brief(await find({ text: 'shelf', kinds: ['tag', 'remote'] })), [['remote', 'origin/shelf-far'], ['tag', 'shelf-1.0']]); assert.deepEqual(await find({ text: 'shelf', kinds: [] }), []); assert.deepEqual(brief(await find({ text: 'shelf', kinds: ['message', 'other'] })), [['message', 'Give tables shelf legs'], ['message', 'First shelf']]);
});

test('a repository without a commit, and one that is gone, leave the others their rows', async t => {
  const item = await repository(t), gone = path.join(item.root, 'gone'), empty = path.join(item.root, 'empty'); commit(item, 'Shelf'); fs.mkdirSync(empty); item.git('init', '-q', empty);
  const find = createGitSearch({ git, repositories: async () => [{ root: gone }, { root: empty }, { root: item.root }] });
  assert.deepEqual(brief(await find({ text: 'shelf' })), [['message', 'Shelf']]);
  assert.deepEqual(await createGitSearch({ git, repositories: async () => [] })({ text: 'shelf' }), []);
});
