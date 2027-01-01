'use strict';

// Merge conflicts in a real repository (src/vcs/git-conflicts.js through the Git window actions; docs/desktop-03820-git-conflicts.md).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const { unmergedOf } = require('../src/vcs/git-conflicts');
const { repository } = require('./helpers/git-repository');

const actions = createActions();

// main and long change the same files: a line that both changed, a word that each changed, a file one side deleted and a file both added.
async function conflicted(t) {
  const repo = await repository(t);
  await repo.commit('Start', { 'src/Dates.java': 'class Dates {\n  int fifth = 5;\n  int sixth = 6;\n}\n', 'src/Gone.java': 'class Gone {}\n', 'web/words.txt': 'one two three\n' });
  repo.git('checkout', '-q', '-b', 'long');
  await repo.commit('Long', { 'src/Dates.java': 'class Dates {\n  int fifth = 50;\n  int sixth = 6;\n}\n', 'src/Gone.java': 'class Gone { int kept; }\n', 'web/words.txt': 'one two THREE\n', 'web/new.txt': 'theirs\n' });
  repo.git('checkout', '-q', 'main');
  await repo.commit('Main', { 'src/Dates.java': 'class Dates {\n  int fifth = 55;\n  int sixth = 6;\n}\n', 'src/Gone.java': null, 'web/words.txt': 'ONE two three\n', 'web/new.txt': 'ours\n' });
  const merged = await actions.merge(repo.root, { name: 'long', options: [] }).catch(error => error);
  return { repo, merged };
}

test('the unmerged files are read with the stages Git keeps', () => {
  const out = ['100644 aaa 1\tsrc/A.java', '100644 bbb 2\tsrc/A.java', '100644 ccc 3\tsrc/A.java', '100644 ddd 2\tnew.txt', '100644 eee 3\tnew.txt', ''].join('\x00');
  assert.deepEqual(unmergedOf(out).map(item => [item.path, Object.keys(item.stages).join('')]), [['new.txt', '23'], ['src/A.java', '123']]);
});

test('Conflicts lists the files with each side, and the sides, the merge window and simple conflicts resolve them', async t => {
  const { repo } = await conflicted(t);
  const read = () => actions.conflicts(repo.root);
  const first = await read();
  assert.deepEqual([first.during, first.ours, first.theirs], ['merge', 'main', { kind: 'branch', name: 'long' }]);
  assert.deepEqual(first.files, [
    { path: 'src/Dates.java', base: true, ours: 'Modified', theirs: 'Modified' },
    { path: 'src/Gone.java', base: true, ours: 'Deleted', theirs: 'Modified' },
    { path: 'web/new.txt', base: false, ours: 'Modified', theirs: 'Modified' },
    { path: 'web/words.txt', base: true, ours: 'Modified', theirs: 'Modified' }]);
  // The Commit tool window reads the unmerged files and the message Git keeps for the merge (docs/desktop-03830-git-merge-state.md).
  const state = await actions.mergeState(repo.root);
  assert.deepEqual(state.conflicts, ['src/Dates.java', 'src/Gone.java', 'web/new.txt', 'web/words.txt']);
  assert.match(state.message, /^Merge branch 'long'/);
  // A commit while files are unmerged is refused before anything is added.
  await assert.rejects(actions.commitFiles(repo.root, { paths: ['src/Dates.java'], message: 'Merge' }), /unmerged files/);
  assert.equal(repo.git('ls-files', '-u').split('\n').filter(Boolean).length, 10);
  // The three versions of a file; a file that both added takes the lines common to both as its base.
  const dates = await actions.mergeVersions(repo.root, { path: 'src/Dates.java' });
  assert.deepEqual([dates.base, dates.ours, dates.theirs, dates.added], ['class Dates {\n  int fifth = 5;\n  int sixth = 6;\n}\n', 'class Dates {\n  int fifth = 55;\n  int sixth = 6;\n}\n', 'class Dates {\n  int fifth = 50;\n  int sixth = 6;\n}\n', false]);
  assert.deepEqual(dates.chunks, [{ kind: 'conflict', base: [1, 2], ours: [1, 2], theirs: [1, 2], text: { base: '  int fifth = 5;\n', ours: '  int fifth = 55;\n', theirs: '  int fifth = 50;\n' },
    words: { base: [[14, 15]], ours: [[14, 16]], theirs: [[14, 16]] } }]);
  assert.deepEqual([dates.revision, dates.hasDetails], [repo.git('rev-parse', 'long').trim(), true]);
  const words = await actions.mergeVersions(repo.root, { path: 'web/words.txt' });
  assert.equal(words.chunks[0].simple, 'ONE two THREE\n');
  const added = await actions.mergeVersions(repo.root, { path: 'web/new.txt' });
  assert.deepEqual({ ...added, chunks: added.chunks.map(chunk => chunk.kind) }, { path: 'web/new.txt', base: '', added: true, ours: 'ours\n', theirs: 'theirs\n', chunks: ['conflict'], revision: dates.revision, hasDetails: true });
  await assert.rejects(actions.mergeVersions(repo.root, { path: 'src/Gone.java' }), /deleted on one side/);
  // Accept: theirs brings the file back, ours keeps it deleted. The files stay unmerged until the window finishes.
  await actions.acceptConflict(repo.root, { paths: ['src/Gone.java'], side: 'theirs' });
  assert.equal(await repo.read('src/Gone.java'), 'class Gone { int kept; }\n');
  await actions.acceptConflict(repo.root, { paths: ['web/new.txt'], side: 'ours' });
  assert.equal(await repo.read('web/new.txt'), 'ours\n');
  await actions.writeMerge(repo.root, { path: 'web/words.txt', text: 'ONE two THREE\n' });
  await actions.writeMerge(repo.root, { path: 'src/Dates.java', text: 'class Dates {\n  int fifth = 105;\n  int sixth = 6;\n}\n' });
  assert.equal(await repo.read('src/Dates.java'), 'class Dates {\n  int fifth = 105;\n  int sixth = 6;\n}\n');
  assert.equal((await read()).files.length, 4);
  // Close with some files resolved puts those into the index; the others stay in conflict.
  assert.deepEqual(await actions.finishConflicts(repo.root, { paths: ['src/Gone.java', 'web/new.txt', 'other.txt'] }), { paths: ['src/Gone.java', 'web/new.txt'] });
  assert.deepEqual((await read()).files.map(file => file.path), ['src/Dates.java', 'web/words.txt']);
  await actions.finishConflicts(repo.root, { paths: ['src/Dates.java', 'web/words.txt'] });
  assert.deepEqual((await read()).files, []);
  assert.match(repo.git('status', '--porcelain'), /^M {2}src\/Dates\.java/m);
  await assert.rejects(actions.writeMerge(repo.root, { path: 'src/Dates.java', text: 'x' }), /no conflict any more/);
  await assert.rejects(actions.finishConflicts(repo.root, {}), /Choose a file/);
  await assert.rejects(actions.acceptConflict(repo.root, { paths: ['src/Dates.java'], side: 'both' }), /yours or theirs/);
  // Git cannot commit a part of a merge: the commit holds all that the merge put in the index, with both parents.
  const head = repo.git('rev-parse', 'HEAD').trim();
  await actions.commitFiles(repo.root, { paths: ['src/Dates.java'], message: state.message });
  assert.deepEqual(repo.git('log', '-1', '--format=%P').trim().split(' ')[0], head);
  assert.equal(repo.git('log', '-1', '--format=%P').trim().split(' ').length, 2);
  assert.equal(repo.git('status', '--porcelain'), '');
  assert.deepEqual(await actions.mergeState(repo.root), { conflicts: [], message: null });
});

test('Accept of the side that deleted a file takes it out of the working tree, and finishing takes it out of the index', async t => {
  const { repo } = await conflicted(t);
  await actions.acceptConflict(repo.root, { paths: ['src/Gone.java'], side: 'ours' });
  await assert.rejects(repo.read('src/Gone.java'), /ENOENT/);
  assert.ok((await actions.conflicts(repo.root)).files.some(file => file.path === 'src/Gone.java'));
  await actions.finishConflicts(repo.root, { paths: ['src/Gone.java'] });
  assert.equal(repo.git('ls-files', '--', 'src/Gone.java'), '');
});

test('blanks are passed over on request, and Show Details lists the commits of each side', async t => {
  const repo = await repository(t);
  await repo.commit('Start', { 'a.txt': 'left + right\n', 'b.txt': 'one\n' });
  repo.git('checkout', '-q', '-b', 'long');
  await repo.commit('Other place', { 'b.txt': 'two\n' });
  await repo.commit('Long turns it\n\nA longer text.', { 'a.txt': 'right + left\n' });
  repo.git('checkout', '-q', 'main');
  await repo.commit('Main spreads it', { 'a.txt': 'left  +  right\n' });
  try { repo.git('merge', '-q', 'long'); } catch { /* It stops at the conflict. */ }
  const kinds = async ignore => (await actions.mergeVersions(repo.root, { path: 'a.txt', ignore })).chunks.map(chunk => chunk.kind);
  assert.deepEqual([await kinds(), await kinds('trim'), await kinds('all')], [['conflict'], ['conflict'], ['theirs']]);
  const subjects = async args => (await actions.mergeCommits(repo.root, args)).commits.map(commit => commit.subject);
  assert.deepEqual([await subjects({ side: 'ours' }), await subjects({ side: 'theirs' }), await subjects({ side: 'theirs', path: 'a.txt' })], [['Main spreads it'], ['Long turns it', 'Other place'], ['Long turns it']]);
  const [first] = (await actions.mergeCommits(repo.root, { side: 'theirs', path: 'a.txt' })).commits;
  assert.deepEqual([first.id, first.message], [repo.git('rev-parse', 'long').trim(), 'Long turns it\n\nA longer text.']);
  await assert.rejects(actions.mergeCommits(repo.root, { side: 'both' }), /yours or theirs/);
  // A cherry-pick brings one commit; the side of the branch has what came since the two parted.
  repo.git('merge', '--abort');
  try { repo.git('cherry-pick', 'long'); } catch { /* It stops at the conflict. */ }
  assert.deepEqual([await subjects({ side: 'ours' }), await subjects({ side: 'theirs', path: 'a.txt' })], [['Main spreads it'], ['Long turns it']]);
  repo.git('cherry-pick', '--abort');
  // While main is rebased, Yours is its commit and Theirs what it goes onto.
  try { repo.git('rebase', 'long'); } catch { /* It stops at the conflict. */ }
  assert.deepEqual([await subjects({ side: 'ours', path: 'a.txt' }), await subjects({ side: 'theirs' })], [['Main spreads it'], ['Long turns it', 'Other place']]);
});
