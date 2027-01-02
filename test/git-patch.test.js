'use strict';

// Git > Patch (src/vcs/git-patch.js) and the patches of the Shelf tab (src/vcs/git-shelf.js; docs/desktop-03810-git-patch.md) on
// small repositories.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const patch = require('../src/vcs/git-patch');
const shelf = require('../src/vcs/git-shelf');
const { repository } = require('./helpers/git-repository');

const actions = createActions();
const runner = root => (args, options) => actions.git(root, args, options);
const status = repo => [...repo.git('diff', '--name-status').split(/\r?\n/).filter(Boolean).map(line => 'w ' + line.replace('\t', ' ')),
  ...repo.git('diff', '--cached', '--name-status').split(/\r?\n/).filter(Boolean).map(line => 'i ' + line.replace('\t', ' ')),
  ...repo.git('ls-files', '--others', '--exclude-standard').split(/\r?\n/).filter(Boolean).map(line => '? ' + line)].sort();

test('the files of a patch come from its headers, and a hunk line that looks like a header is not taken for one', () => {
  const text = ['From 1 Mon Sep 17 00:00:00 2001', 'Subject: [PATCH 1/2] Tidy the plans', '', 'diff --git a/Plan.txt b/Plan.txt', 'index 1..2 100644', '--- a/Plan.txt', '+++ b/Plan.txt',
    '@@ -1,2 +1,2 @@', ' one', '--- two', '+++ two and a half', 'diff --git a/Old.txt b/Old.txt', 'deleted file mode 100644', '--- a/Old.txt', '+++ /dev/null', '@@ -1 +0,0 @@', '-old',
    'diff --git a/New.txt b/New.txt', 'new file mode 100644', '--- /dev/null', '+++ b/New.txt', '@@ -0,0 +1 @@', '+new', 'diff --git a/a.txt b/b.txt', 'similarity index 100%', 'rename from a.txt', 'rename to b.txt',
    'diff --git a/bin/x.dat b/bin/x.dat', 'GIT binary patch', 'literal 3', 'Kc${NkU;qFB0ssI2', '', '--- plain/Loose.txt\t(revision 1)', '+++ plain/Loose.txt\t(date 1)', '@@ -1 +1 @@', '-a', '+b', ''].join('\n');
  assert.deepEqual(patch.patchFiles(text), [{ status: 'M', path: 'Plan.txt' }, { status: 'D', path: 'Old.txt' }, { status: 'A', path: 'New.txt' }, { status: 'R', path: 'b.txt', previous: 'a.txt' },
    { status: 'M', path: 'bin/x.dat' }, { status: 'M', path: 'Loose.txt' }]);
  assert.equal(patch.patchComment(text), 'Tidy the plans');
  assert.equal(patch.patchComment('diff --git a/x b/x\n'), '');
});

test('Create Patch from Local Changes writes the chosen changes; Apply Patch puts them on the working tree, merging when it has to', async t => {
  const repo = await repository(t), git = runner(repo.root);
  await repo.commit('Start', { 'Plan.txt': 'one\ntwo\nthree\nfour\nfive\nsix\n', 'Old.txt': 'old\n', 'Keep.txt': 'keep\n', 'bin/blob.dat': Buffer.from([0, 1, 2, 255]) });
  await fs.writeFile(path.join(repo.root, 'Plan.txt'), 'one\ntwo\nthree\nfour\nfive\nsix\nseven\n');
  await fs.writeFile(path.join(repo.root, 'Keep.txt'), 'keep and more\n');
  await fs.writeFile(path.join(repo.root, 'bin/blob.dat'), Buffer.from([0, 1, 2, 254, 7]));
  await fs.writeFile(path.join(repo.root, 'New.txt'), 'new\n'); repo.git('add', 'New.txt');
  await fs.rm(path.join(repo.root, 'Old.txt'));
  const files = [{ status: 'M', path: 'Plan.txt' }, { status: 'M', path: 'bin/blob.dat' }, { status: 'A', path: 'New.txt' }, { status: 'D', path: 'Old.txt' }];
  const file = path.join(repo.root, '..', `${path.basename(repo.root)}-plans.patch`); t.after(() => fs.rm(file, { force: true }));
  assert.deepEqual(await patch.localPatch(git, { files, file }), { file });
  const read = await patch.readPatch(file);
  assert.deepEqual(read.files.map(item => item.path).sort(), ['New.txt', 'Old.txt', 'Plan.txt', 'bin/blob.dat']);
  // The patch leaves the working tree alone; reversed, it takes the changes out.
  assert.deepEqual(status(repo), ['i A New.txt', 'w D Old.txt', 'w M Keep.txt', 'w M Plan.txt', 'w M bin/blob.dat']);
  const back = (await patch.localPatch(git, { files: [{ status: 'M', path: 'Plan.txt' }], reverse: true })).text;
  assert.match(back, /^-seven$/m);
  await assert.rejects(patch.localPatch(git, { files: [{ status: 'M', path: 'Unknown.txt' }], file }), /nothing to put in the patch/);
  await assert.rejects(fs.stat(file).then(() => fs.stat(file + '.none')), /ENOENT/);

  // Back to HEAD, then Apply Patch with all files but Keep.txt, which was left out of the patch.
  assert.deepEqual(await patch.localPatch(git, { files, file }), { file });
  repo.git('reset', '-q', '--hard'); await fs.rm(path.join(repo.root, 'New.txt'), { force: true });
  assert.deepEqual(await patch.applyPatch(git, { root: repo.root, file }), { count: 4, conflicts: [] });
  assert.deepEqual(status(repo), ['i A New.txt', 'w D Old.txt', 'w M Plan.txt', 'w M bin/blob.dat']);
  assert.deepEqual([...await fs.readFile(path.join(repo.root, 'bin/blob.dat'))], [0, 1, 2, 254, 7]);

  // Only the chosen file; then a file changed since the patch was made is merged.
  repo.git('reset', '-q', '--hard'); await fs.rm(path.join(repo.root, 'New.txt'), { force: true });
  assert.deepEqual(await patch.applyPatch(git, { root: repo.root, file, paths: ['Plan.txt'] }), { count: 1, conflicts: [] });
  assert.deepEqual(status(repo), ['w M Plan.txt']);
  repo.git('reset', '-q', '--hard'); await repo.commit('Earlier lines', { 'Plan.txt': 'zero\none\ntwo\nthree\nfour\nfive\nsix\n' });
  await patch.applyPatch(git, { root: repo.root, file, paths: ['Plan.txt'] });
  assert.equal(await repo.read('Plan.txt'), 'zero\none\ntwo\nthree\nfour\nfive\nsix\nseven\n');
  assert.deepEqual(status(repo), ['w M Plan.txt']);
  // A change that conflicts stays marked until it is solved or taken back, and Show Difference gives the file with the patch of that file.
  repo.git('reset', '-q', '--hard'); await repo.commit('Other end', { 'Plan.txt': 'zero\none\ntwo\nthree\nfour\nfive\nsix\nSEVEN\n' });
  const stopped = await patch.applyPatch(git, { root: repo.root, file, paths: ['Plan.txt'] }); assert.deepEqual(stopped.conflicts, ['Plan.txt']); assert.match(await repo.read('Plan.txt'), /^<<<<<<< /m);
  await patch.putBack(git, repo.root, stopped.kept); assert.deepEqual(status(repo), []);
  repo.git('reset', '-q', '--hard'); repo.git('checkout', '-q', 'HEAD~2', '--', '.');
  const shown = await patch.patchedText(actions.git, { root: repo.root, file, path: 'Plan.txt' });
  // The line ends stay those of the working file.
  assert.deepEqual([shown.before, shown.text.replace(/\r\n/g, '\n')], [path.join(repo.root, 'Plan.txt'), 'one\ntwo\nthree\nfour\nfive\nsix\nseven\n']);
  const added = await patch.patchedText(actions.git, { root: repo.root, file, path: 'New.txt' });
  assert.deepEqual([added.before, added.text.replace(/\r\n/g, '\n')], [null, 'new\n']);
  await assert.rejects(patch.patchedText(actions.git, { root: repo.root, file, path: 'bin/blob.dat' }), /text files only/);
  await assert.rejects(patch.readPatch(path.join(repo.root, 'Keep.txt')), /holds no patch/);
});

test('Import to Shelf makes a shelf of a patch without touching the working tree; Create Patch of a shelf writes its patch', async t => {
  const repo = await repository(t), git = runner(repo.root);
  await repo.commit('Start', { 'Plan.txt': 'one\ntwo\n', 'Old.txt': 'old\n', 'bin/blob.dat': Buffer.from([0, 1, 2, 255]) });
  await fs.writeFile(path.join(repo.root, 'Plan.txt'), 'one\ntwo\nthree\n');
  await fs.writeFile(path.join(repo.root, 'bin/blob.dat'), Buffer.from([0, 1, 2, 254, 7]));
  await fs.writeFile(path.join(repo.root, 'New.txt'), 'new\n'); repo.git('add', 'New.txt');
  await fs.rm(path.join(repo.root, 'Old.txt'));
  const file = path.join(repo.root, '..', `${path.basename(repo.root)}-later.patch`), again = file.replace(/later/, 'again'); t.after(() => Promise.all([fs.rm(file, { force: true }), fs.rm(again, { force: true })]));
  const files = [{ status: 'M', path: 'Plan.txt' }, { status: 'M', path: 'bin/blob.dat' }, { status: 'A', path: 'New.txt' }, { status: 'D', path: 'Old.txt' }];
  await patch.localPatch(git, { files, file });
  repo.git('reset', '-q', '--hard'); await fs.rm(path.join(repo.root, 'New.txt'), { force: true });
  await fs.writeFile(path.join(repo.root, 'Plan.txt'), 'one\ntwo\nmine\n');
  const made = await shelf.importPatch(git, repo.root, { file, message: '', now: Date.UTC(2026, 0, 5) });
  assert.equal(made.count, 4);
  assert.deepEqual(status(repo), ['w M Plan.txt']);
  const [one] = await shelf.list(git, repo.root);
  assert.deepEqual([one.message, one.files.map(item => `${item.status} ${item.path}`).sort()], [`${path.basename(repo.root)}-later`, ['A New.txt', 'D Old.txt', 'M Plan.txt', 'M bin/blob.dat']]);
  const kept = await shelf.fileOf(git, repo.root, { id: one.id, path: 'Plan.txt' });
  assert.equal(await shelf.readKept(kept.after), 'one\ntwo\nthree\n');
  // Some of the files, with the name given.
  const part = await shelf.importPatch(git, repo.root, { file, paths: ['New.txt'], message: 'Only the new file', now: Date.UTC(2026, 0, 6) });
  assert.deepEqual((await shelf.list(git, repo.root)).find(item => item.id === part.id).files, [{ status: 'A', path: 'New.txt' }]);
  // Create Patch… of the shelf: the same changes, and turned around for Reverse patch.
  await shelf.shelfPatch(git, repo.root, { id: one.id, file: again });
  repo.git('checkout', '-q', '--', 'Plan.txt');
  assert.deepEqual(await patch.applyPatch(git, { root: repo.root, file: again }), { count: 4, conflicts: [] });
  assert.deepEqual(status(repo), ['i A New.txt', 'w D Old.txt', 'w M Plan.txt', 'w M bin/blob.dat']);
  const reverse = (await shelf.shelfPatch(git, repo.root, { id: one.id, paths: ['Plan.txt'], reverse: true })).text;
  assert.match(reverse, /^-three$/m); assert.doesNotMatch(reverse, /New\.txt/);
  // A patch that does not fit HEAD is refused.
  repo.git('reset', '-q', '--hard'); await fs.rm(path.join(repo.root, 'New.txt'), { force: true }); await repo.commit('Moved on', { 'Plan.txt': 'zero\n' });
  await assert.rejects(shelf.importPatch(git, repo.root, { file, paths: ['Plan.txt'], message: 'x' }), /does not fit HEAD/);
  assert.equal((await shelf.list(git, repo.root)).length, 2);
});
