'use strict';

// Extract Selected Changes to Separate Commit…, Drop Selected Changes, the --interactive of Rebase…, the patches of chosen files and the
// conflicts of Apply Patch (src/vcs/git-log-actions.js, src/vcs/git-patch.js) on small repositories.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const patch = require('../src/vcs/git-patch');
const { repository } = require('./helpers/git-repository');

const actions = createActions();
const runner = root => (args, options) => actions.git(root, args, options);
const subjects = repo => repo.git('log', '--format=%s', '--reverse').split('\n');
const filesOf = (repo, name) => repo.git('show', '--format=', '--name-status', name).split(/\r?\n/u).map(line => line.replace('\t', ' '));

test('chosen changes of a commit become a commit of their own right after it, and the files stay as they are', async t => {
  const repo = await repository(t), { root } = repo;
  await repo.commit('Start', { 'a.txt': 'a\n', 'b.txt': 'b\n', 'old name.txt': 'one\ntwo\nthree\nfour\n' });
  repo.git('mv', 'old name.txt', 'new name.txt');
  const middle = await repo.commit('Three things\n\nWith a body', { 'a.txt': 'a2\n', 'b.txt': 'b2\n', 'deep/c.txt': 'c\n' }, 'Someone Else <else@example.invalid>');
  const last = await repo.commit('Later', { 'b.txt': 'b3\n' });
  // Neither what is staged nor what is only on the disk is touched.
  await fs.writeFile(path.join(root, 'a.txt'), 'typed\n'); await fs.writeFile(path.join(root, 'b.txt'), 'staged\n'); repo.git('add', 'b.txt');
  const before = repo.git('status', '--porcelain'), when = repo.git('log', '-1', '--format=%an %ae %aI', middle);
  const done = await actions.extractChanges(root, { id: middle, files: ['b.txt', 'new name.txt'], message: 'Only b\n\nand a name' });
  assert.deepEqual([done.ok, done.before, done.count], [true, last, 2]); assert.equal(repo.git('rev-parse', 'main'), done.after);
  assert.deepEqual(subjects(repo), ['Start', 'Three things', 'Only b', 'Later']);
  assert.deepEqual(filesOf(repo, 'HEAD~2'), ['M a.txt', 'A deep/c.txt']); assert.deepEqual(filesOf(repo, 'HEAD~1'), ['M b.txt', 'R100 old name.txt\tnew name.txt']);
  assert.equal(repo.git('log', '-1', '--format=%B', 'HEAD~2'), 'Three things\n\nWith a body'); assert.equal(repo.git('log', '-1', '--format=%B', 'HEAD~1'), 'Only b\n\nand a name');
  for (const name of ['HEAD~1', 'HEAD~2']) assert.equal(repo.git('log', '-1', '--format=%an %ae %aI', name), when);
  assert.equal(repo.git('status', '--porcelain'), before); assert.equal(await repo.read('a.txt'), 'typed\n');
  assert.equal(repo.git('diff', last, 'HEAD'), '', 'the files of the last commit are the same');
  // Undo goes back to the commits from before.
  await actions.moveBack(root, { from: done.after, to: done.before }); assert.equal(repo.git('rev-parse', 'HEAD'), last);

  await assert.rejects(actions.extractChanges(root, { id: middle, files: ['a.txt', 'b.txt', 'deep/c.txt', 'new name.txt'], message: 'All' }), /all changes of the commit/u);
  await assert.rejects(actions.extractChanges(root, { id: middle, files: ['unknown.txt'], message: 'x' }), /none of these changes/u);
  await assert.rejects(actions.extractChanges(root, { id: middle, files: ['a.txt'], message: '  ' }), /commit message/u);
  await assert.rejects(actions.extractChanges(root, { id: middle, files: ['../a.txt'], message: 'x' }), /not inside the repository/u);
});

test('dropped changes leave their commit, the later commits follow, and a commit without changes goes too', async t => {
  const repo = await repository(t), { root } = repo;
  const first = await repo.commit('Start', { 'a.txt': 'a\n', 'b.txt': 'b\n' }), middle = await repo.commit('Two things', { 'a.txt': 'a2\n', 'b.txt': 'b2\n' }), last = await repo.commit('Later', { 'c.txt': 'c\n' });
  await fs.writeFile(path.join(root, 'a.txt'), 'typed\n'); await assert.rejects(actions.dropChanges(root, { id: middle, files: ['b.txt'] }), /local changes first/u); repo.git('checkout', '--', '.');
  const done = await actions.dropChanges(root, { id: middle, files: ['b.txt'] });
  assert.deepEqual([done.ok, done.before, done.count], [true, last, 1]); assert.deepEqual(subjects(repo), ['Start', 'Two things', 'Later']);
  assert.deepEqual(filesOf(repo, 'HEAD~1'), ['M a.txt']); assert.equal(await repo.read('b.txt'), 'b\n'); assert.equal(await repo.read('a.txt'), 'a2\n'); assert.equal(repo.git('status', '--porcelain'), '');
  await actions.moveBack(root, { from: done.after, to: done.before }); assert.equal(repo.git('rev-parse', 'HEAD'), last); assert.equal(await repo.read('b.txt'), 'b2\n');

  // The last commit; then all changes of one; then one that a later commit needs.
  repo.git('reset', '-q', '--hard', middle); const again = await actions.dropChanges(root, { id: middle, files: ['a.txt'] });
  assert.deepEqual(filesOf(repo, 'HEAD'), ['M b.txt']); assert.equal(again.after, repo.git('rev-parse', 'HEAD')); assert.equal(await repo.read('a.txt'), 'a\n');
  repo.git('reset', '-q', '--hard', last); await actions.dropChanges(root, { id: middle, files: ['a.txt', 'b.txt'] }); assert.deepEqual(subjects(repo), ['Start', 'Later']);
  repo.git('reset', '-q', '--hard', middle); await repo.commit('On top', { 'b.txt': 'b3\n' });
  const stopped = await actions.dropChanges(root, { id: middle, files: ['b.txt'] }); assert.deepEqual([stopped.ok, stopped.conflicts, stopped.during], [false, ['b.txt'], 'rebase']);
  await actions.abort(root); assert.deepEqual(subjects(repo), ['Start', 'Two things', 'On top']);
  // The first commit of all.
  repo.git('reset', '-q', '--hard', first); await actions.dropChanges(root, { id: first, files: ['b.txt'] }); assert.deepEqual(filesOf(repo, 'HEAD'), ['A a.txt']);
});

test('the Rebase window with --interactive runs the steps of Rebasing Commits, and moves the branches on the way with --update-refs', async t => {
  const repo = await repository(t), { root } = repo;
  await repo.commit('Start', { 'a.txt': 'a\n' }); repo.git('checkout', '-q', '-b', 'topic');
  await repo.commit('One', { 'one.txt': '1\n' }); repo.git('branch', 'stacked'); const two = await repo.commit('Two', { 'two.txt': '2\n' }); await repo.commit('fixup! One', { 'one.txt': '1b\n' });
  repo.git('checkout', '-q', 'main'); const base = await repo.commit('Main', { 'm.txt': 'm\n' }); repo.git('checkout', '-q', 'topic');
  const line = await actions.rebaseLine(root, { upstream: 'main' }); assert.deepEqual(line.map(item => item.subject), ['One', 'Two', 'fixup! One']);
  const options = ['--interactive', '--update-refs'], pick = (at, action = 'pick') => ({ action, id: line[at].id });
  await assert.rejects(actions.rebaseWith(root, { upstream: 'main', options }), /out of date/u); await assert.rejects(actions.rebaseWith(root, { upstream: 'main', options, steps: [pick(0)] }), /out of date/u);
  await assert.rejects(actions.rebaseWith(root, { upstream: 'main', options: ['--interactive', '--rebase-merges'], steps: [] }), /does not go with/u);
  await fs.writeFile(path.join(root, 'a.txt'), 'typed\n');
  const done = await actions.rebaseWith(root, { upstream: 'main', options, steps: [pick(0), pick(2, 'fixup'), { ...pick(1), message: 'Two, said anew' }] });
  assert.equal(done.ok, true); assert.deepEqual(subjects(repo), ['Start', 'Main', 'One', 'Two, said anew']);
  assert.equal(repo.git('merge-base', 'main', 'topic'), base); assert.equal(repo.git('rev-parse', 'stacked'), repo.git('rev-parse', 'topic~1'), 'the branch on the way stands on the new commit');
  assert.equal(repo.git('show', 'stacked:one.txt'), '1b'); assert.equal(await repo.read('a.txt'), 'typed\n', 'what was typed came back');
  repo.git('checkout', '-q', '--', 'a.txt');

  // Another branch than the current one, with --onto; and every commit with --root.
  repo.git('checkout', '-q', 'main'); repo.git('branch', 'far', two); const far = await actions.rebaseLine(root, { upstream: `${two}~1`, branch: 'far' }); assert.deepEqual(far.map(item => item.subject), ['Two']);
  await actions.rebaseWith(root, { upstream: `${two}~1`, onto: 'main', branch: 'far', options: ['--interactive'], steps: [{ action: 'pick', id: far[0].id }] });
  assert.deepEqual(subjects(repo), ['Start', 'Main', 'Two']);
  const whole = await actions.rebaseLine(root, { whole: true }); assert.equal(whole.length, 3);
  await actions.rebaseWith(root, { options: ['--root', '--interactive'], steps: [{ action: 'pick', id: whole[0].id }, { action: 'drop', id: whole[1].id }, { action: 'pick', id: whole[2].id }] }); assert.deepEqual(subjects(repo), ['Start', 'Two']);
  await assert.rejects(actions.rebaseLine(root, { upstream: 'HEAD' }), /no commit to rebase/u);
});

test('a patch has the chosen files of a commit or of a comparison, with names below its base path', async t => {
  const repo = await repository(t), { root } = repo, git = runner(root);
  const first = await repo.commit('Start', { 'docs/a.txt': 'a\n', 'src/b.txt': 'b\n' }), second = await repo.commit('Both', { 'docs/a.txt': 'a2\n', 'src/b.txt': 'b2\n' });
  const made = await actions.patch(root, { ids: [second], files: ['docs/a.txt'], flags: patch.basePath(root, path.join(root, 'docs'), ['docs/a.txt']) });
  assert.match(made, /^Subject: \[PATCH\] Both/mu); assert.match(made, /^diff --git a\/a\.txt b\/a\.txt$/mu); assert.doesNotMatch(made, /b\.txt/u);
  // Above the repository, the folders between them stand in front. The bytes go to the file as Git wrote them.
  const file = path.join(repo.folder, 'made.patch'); await actions.patch(root, { ids: [first, second], files: ['src/b.txt'], flags: patch.basePath(root, repo.folder), file });
  const text = await fs.readFile(file, 'utf8'); assert.equal(text.match(/^diff --git a\/work\/src\/b\.txt b\/work\/src\/b\.txt$/gmu).length, 2); assert.doesNotMatch(text, /a\.txt/u);
  const between = (await patch.localPatch(git, { files: [{ status: 'M', path: 'src/b.txt' }], between: [second, first] })).text; assert.match(between, /^-b2\n\+b$/mu);
  await fs.writeFile(path.join(root, 'src/b.txt'), 'b3\n'); assert.match((await patch.localPatch(git, { files: [{ status: 'M', path: 'src/b.txt' }], between: [first, null] })).text, /^-b\n\+b3$/mu);

  assert.deepEqual(patch.basePath(root, root), []); assert.deepEqual(patch.basePath(root, ''), []);
  assert.throws(() => patch.basePath(root, path.join(root, 'docs'), ['src/b.txt']), /src\/b\.txt is not below the base path docs\//u);
  assert.throws(() => patch.basePath(root, path.join(repo.folder, 'beside')), /has to be a folder of the repository/u); assert.throws(() => patch.basePath(root, 'docs'), /whole path/u);
  await assert.rejects(actions.patch(root, { ids: [second], files: ['none.txt'] }), /nothing to put in the patch/u);
});

test('files of Apply Patch go to other places, new ones into the index, and what does not fit is in conflict until it is taken back', async t => {
  const repo = await repository(t), { root } = repo, git = runner(root), file = path.join(repo.folder, 'x.patch');
  await repo.commit('Start', { 'app/deep/a.txt': 'one\ntwo\nthree\n', 'b.txt': 'b\n' });
  // A patch made elsewhere: its names start with a folder that is not here.
  await fs.writeFile(file, ['diff --git a/other/a.txt b/other/a.txt', '--- a/other/a.txt', '+++ b/other/a.txt', '@@ -1,3 +1,3 @@', ' one', '-two', '+TWO', ' three', 'diff --git a/other/n.txt b/other/n.txt', 'new file mode 100644', '--- /dev/null', '+++ b/other/n.txt', '@@ -0,0 +1 @@', '+new', ''].join('\n'));
  const places = [{ path: 'other/a.txt', strip: 1, base: 'app/deep' }, { path: 'other/n.txt', strip: 1 }];
  await assert.rejects(patch.applyPatch(git, { root, file }), /could not be applied/u); assert.equal(repo.git('status', '--porcelain'), '');
  assert.deepEqual(await patch.applyPatch(git, { root, file, places }), { count: 2, conflicts: [] });
  assert.equal(await repo.read('app/deep/a.txt'), 'one\nTWO\nthree\n'); assert.deepEqual(repo.git('status', '--porcelain').split(/\r?\n/u).map(line => line.trim()).sort(), ['A  n.txt', 'M app/deep/a.txt']);
  for (const wrong of [[{ path: 'other/a.txt', strip: 2 }], [{ path: 'other/a.txt', base: '../x' }], [{ path: 'other/a.txt', base: path.resolve(root) }]]) await assert.rejects(patch.applyPatch(git, { root, file, places: wrong }), /not valid/u);
  const shown = await patch.patchedText(actions.git, { root, file, path: 'other/a.txt', place: places[0] }).catch(error => error); assert.match(shown.message ?? '', /does not fit/u, 'it is applied already');
  repo.git('reset', '-q', '--hard'); assert.equal((await patch.patchedText(actions.git, { root, file, path: 'other/a.txt', place: places[0] })).text.replace(/\r\n/g, '\n'), 'one\nTWO\nthree\n');

  // The same line was changed here, on the disk only: a conflict with the local text, while the other file goes in.
  await fs.writeFile(path.join(root, 'b.txt'), 'theirs\n'); const made = await patch.localPatch(git, { files: [{ status: 'M', path: 'b.txt' }], file }); await fs.appendFile(made.file, (await fs.readFile(file, 'utf8')) && 'diff --git a/n.txt b/n.txt\nnew file mode 100644\n--- /dev/null\n+++ b/n.txt\n@@ -0,0 +1 @@\n+new\n');
  await fs.writeFile(path.join(root, 'b.txt'), 'mine\n'); repo.git('add', 'b.txt'); await fs.writeFile(path.join(root, 'b.txt'), 'mine, typed\n'); const before = repo.git('status', '--porcelain'), staged = repo.git('ls-files', '-s');
  const stopped = await patch.applyPatch(git, { root, file }); assert.deepEqual([stopped.count, stopped.conflicts], [2, ['b.txt']]);
  assert.match(await repo.read('b.txt'), /^<<<<<<< .*\nmine, typed\n=======\ntheirs\n>>>>>>> /u); assert.equal(await repo.read('n.txt'), 'new\n'); assert.match(repo.git('status', '--porcelain'), /^A {2}n\.txt$/mu);
  const versions = await actions.mergeVersions(root, { path: 'b.txt' }); assert.deepEqual([versions.base, versions.ours, versions.theirs], ['b\n', 'mine, typed\n', 'theirs\n']);
  await patch.putBack(git, root, stopped.kept);
  assert.equal(repo.git('status', '--porcelain'), before); assert.equal(repo.git('ls-files', '-s'), staged); assert.equal(await repo.read('b.txt'), 'mine, typed\n'); await assert.rejects(repo.read('n.txt'), /ENOENT/u);
  await assert.rejects(fs.stat(stopped.kept.folder), /ENOENT/u);
});

test('a revert that stops at a conflict is a state of its own, with its message, and the commit of the Commit window ends it', async t => {
  const repo = await repository(t), { root } = repo;
  await repo.commit('Start', { 'a.txt': 'a\n' }); const second = await repo.commit('Second', { 'a.txt': 'a2\n' }); await repo.commit('Third', { 'a.txt': 'a3\n' });
  const stopped = await actions.revert(root, { ids: [second] }); assert.deepEqual([stopped.ok, stopped.during, stopped.conflicts], [false, 'revert', ['a.txt']]);
  const state = await actions.conflicts(root); assert.deepEqual([state.during, state.ours, state.theirs, state.applying.subject, state.applying.id], ['revert', 'main', { kind: 'revert', name: 'revert' }, 'Second', second]);
  assert.match((await actions.mergeState(root)).message, /^Revert "Second"/u);
  await assert.rejects(actions.commitFiles(root, { paths: ['a.txt'], message: 'x' }), /unmerged files/u);
  await actions.acceptConflict(root, { paths: ['a.txt'], side: 'theirs' }); await actions.finishConflicts(root, { paths: ['a.txt'] });
  await actions.commitFiles(root, { paths: ['a.txt'], message: 'Taken back' }); assert.equal(await actions.state(root), null); assert.deepEqual(subjects(repo), ['Start', 'Second', 'Third', 'Taken back']);
  await actions.revert(root, { ids: [second] }).catch(() => {}); if (await actions.state(root)) assert.equal((await actions.abort(root)).during, 'revert'); assert.equal(await actions.state(root), null);
});
