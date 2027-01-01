'use strict';

// Changes that are in the way of a checkout, a merge, a rebase or an update (docs/desktop-04990-git-and-execute.md).
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { fakeVscode, openGitWindow } = require('./helpers/git-window-page');
const { setting } = require('./helpers/history-setting');
const { git } = require('../src/vcs/git-log-data');
const { blockedIn, createActions, isLeftInStash } = require('../src/vcs/git-log-actions');
const { registerGitWindow, REQUEST } = require('../src/vcs/git-window-vscode');

const runtime = browserRuntime(), lines = (first, last) => `${first}\n${Array.from({ length: 12 }, (_, index) => `${index}\n`).join('')}${last}\n`;
// main and side say something else in the first line of a.txt; the last line is what is being changed.
const setUp = async t => {
  const repo = await repository(t), at = name => path.join(repo.root, name), run = async (...args) => (await git(repo.root, args)).trim(), actions = createActions(); await repo.commit('Start', { 'a.txt': lines('one', 'end'), 'b.txt': 'b\n' });
  const main = await run('branch', '--show-current'); await run('checkout', '-q', '-b', 'side'); await repo.commit('Side', { 'a.txt': lines('side', 'end'), 'side.txt': 'side\n' }); await run('checkout', '-q', main);
  return { repo, at, run, actions, main, read: name => fs.readFileSync(at(name), 'utf8').replaceAll('\r\n', '\n'), write: (name, text) => fs.writeFileSync(at(name), text), stashes: () => run('stash', 'list') };
};

test('the files Git names are read from its message', () => {
  assert.deepEqual(blockedIn('error: Your local changes to the following files would be overwritten by checkout:\n\ta b.txt\n\t한글.txt\nPlease commit your changes or stash them before you switch branches.\nAborting'), { files: ['a b.txt', '한글.txt'], isUntracked: false });
  assert.deepEqual(blockedIn('error: The following untracked working tree files would be overwritten by merge:\n\tnew.txt\nPlease move or remove them before you merge.\nAborting'), { files: ['new.txt'], isUntracked: true }); assert.equal(blockedIn('fatal: not something we can merge'), undefined);
});

test('changes that Git left in the stash are known by the words of every version', () => {
  for (const text of ['Applying autostash resulted in conflicts.\nYour changes are safe in the stash.\n', 'Your local changes are stashed, however applying them\nresulted in conflicts.  You can either resolve the conflicts\n', 'error: could not apply autostash; your changes are safe in the stash\n']) assert.equal(isLeftInStash(text), true, text);
  for (const text of ['Created autostash: 1a2b3c4\nApplied autostash.\n', 'Autostash exists; creating a new stash entry.\n', '']) assert.equal(isLeftInStash(text), false, text);
});

test('a checkout puts changes aside, gives them up, or leaves all as it is', async t => {
  const { run, actions, repo, main, read, write, stashes } = await setUp(t), root = repo.root; write('a.txt', lines('one', 'typed'));
  assert.deepEqual(await actions.checkout(root, { kind: 'local', name: 'side' }), { blocked: { files: ['a.txt'], isUntracked: false } }); assert.deepEqual([await run('branch', '--show-current'), read('a.txt')], [main, lines('one', 'typed')]);
  assert.deepEqual(await actions.checkout(root, { kind: 'local', name: 'side', how: 'smart' }), { name: 'side' }); assert.deepEqual([await run('branch', '--show-current'), read('a.txt'), await stashes()], ['side', lines('side', 'typed'), '']);
  assert.deepEqual(await actions.checkout(root, { kind: 'local', name: main, how: 'force' }), { name: main }); assert.deepEqual([await run('branch', '--show-current'), read('a.txt'), await run('status', '--porcelain')], [main, lines('one', 'end'), '']);
  // What was staged stays staged, and a stash that was there before stays where it is.
  write('b.txt', 'kept\n'); await run('stash', 'push', '-q', '-m', 'older'); write('a.txt', lines('one', 'typed')); write('new.txt', 'new\n'); await run('add', 'new.txt');
  assert.deepEqual(await actions.checkout(root, { kind: 'local', name: 'side', how: 'smart' }), { name: 'side' }); assert.match(await stashes(), /^stash@\{0\}: .*older$/u); assert.deepEqual((await git(root, ['status', '--porcelain'])).split('\n').filter(Boolean), [' M a.txt', 'A  new.txt']);
  // A new branch from another one does the same.
  await run('checkout', '-q', '-f', main); write('a.txt', lines('one', 'typed')); const fresh = { name: 'fresh', from: 'side', checkout: true }; assert.ok((await actions.newBranch(root, fresh)).blocked); assert.deepEqual(await actions.newBranch(root, { ...fresh, how: 'smart' }), { name: 'fresh' }); assert.equal(read('a.txt'), lines('side', 'typed'));
});

test('changes that do not fit any more stay in a stash, and files Git does not know are told apart', async t => {
  const { run, actions, repo, main, write, stashes, read } = await setUp(t), root = repo.root; write('a.txt', lines('mine', 'end'));
  assert.deepEqual(await actions.checkout(root, { kind: 'local', name: 'side', how: 'smart' }), { name: 'side', kept: { conflicts: ['a.txt'] } }); assert.match(await stashes(), /Uncommitted changes before Checkout to side/u); assert.match(read('a.txt'), /<<<<<<< /u);
  await run('checkout', '-q', '-f', main); await run('stash', 'drop', '-q'); write('side.txt', 'my own\n'); assert.deepEqual(await actions.checkout(root, { kind: 'local', name: 'side' }), { blocked: { files: ['side.txt'], isUntracked: true } }); assert.equal(read('side.txt'), 'my own\n');
  // A checkout that fails for another reason gives the changes back.
  write('a.txt', lines('one', 'typed')); await assert.rejects(actions.checkout(root, { kind: 'local', name: 'side', how: 'smart' }), /side\.txt/u); assert.deepEqual([read('a.txt'), await stashes(), await run('branch', '--show-current')], [lines('one', 'typed'), '', main]);
});

test('a merge asks, and a rebase, a pull and an update put changes aside by themselves', async t => {
  const { run, actions, repo, main, write, stashes, read } = await setUp(t), root = repo.root; await repo.commit('Main', { 'b.txt': 'main\n' }); write('a.txt', lines('one', 'typed'));
  assert.deepEqual(await actions.merge(root, { name: 'side' }), { blocked: { files: ['a.txt'], isUntracked: false } }); const merged = await actions.merge(root, { name: 'side', how: 'smart' }); assert.deepEqual([merged.ok, merged.nothing, merged.kept, read('a.txt'), await stashes()], [true, false, undefined, lines('side', 'typed'), '']);
  await run('checkout', '-q', '-f', 'HEAD'); await run('reset', '-q', '--hard', 'HEAD~1'); write('a.txt', lines('one', 'typed')); assert.equal((await actions.rebase(root, { onto: 'side' })).ok, true); assert.deepEqual([read('a.txt'), await run('log', '-1', '--format=%s')], [lines('side', 'typed'), 'Main']);
  // From a remote, once with and once without a rebase.
  const other = path.join(path.dirname(root), 'other'); await run('checkout', '-q', '-f', 'HEAD'); execFileSync('git', ['clone', '-q', root, other], { stdio: 'ignore' }); const there = (...args) => git(other, args); await there('config', 'user.name', 'Solo'); await there('config', 'user.email', 'solo@example.invalid');
  for (const how of ['rebase', 'merge']) {
    const text = lines(`again ${how}`, 'end'); await repo.commit(`Again ${how}`, { 'a.txt': text }); fs.writeFileSync(path.join(other, 'a.txt'), fs.readFileSync(path.join(other, 'a.txt'), 'utf8').replace(/end\s*$/u, 'typed\n')); const done = await actions.updateProject(other, { how });
    assert.deepEqual([done.ok, done.commits, done.kept, fs.readFileSync(path.join(other, 'a.txt'), 'utf8').replaceAll('\r\n', '\n')], [true, 1, undefined, text.replace('end\n', 'typed\n')], how);
  }
  await repo.commit('Last', { 'a.txt': lines('again', 'other end') }); const stuck = await actions.updateProject(other, { how: 'rebase' }); assert.deepEqual([stuck.ok, stuck.kept], [true, { conflicts: ['a.txt'] }]); assert.match((await there('stash', 'list')), /stash@\{0\}/u);
  assert.equal(main, await run('branch', '--show-current'));
  // A merge that stops keeps them until it is committed. A commit that fails stays a failure.
  await run('checkout', '-q', '-f', '-b', 'left', 'side'); await repo.commit('Left', { 'side.txt': 'left\n' }); await run('checkout', '-q', '-b', 'right', 'side'); await repo.commit('Right', { 'side.txt': 'right\n' }); write('a.txt', lines('side', 'typed'));
  const stopped = await actions.merge(root, { name: 'left', how: 'smart' }); assert.deepEqual([stopped.ok, stopped.during, stopped.conflicts], [false, 'merge', ['side.txt']]); write('side.txt', 'both\n'); await run('add', 'side.txt'); assert.equal(read('a.txt'), lines('side', 'end'));
  const hook = path.join(root, '.git', 'hooks', 'pre-commit'); fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 }); await assert.rejects(actions.commitFiles(root, { paths: ['side.txt'], message: 'Both' })); fs.rmSync(hook);
  const both = await actions.commitFiles(root, { paths: ['side.txt'], message: 'Both' }); assert.deepEqual([both.kept, read('a.txt'), await run('log', '-1', '--format=%s')], [undefined, lines('side', 'typed'), 'Both']);
});

test('Local History has the text before a checkout writes over it', async t => {
  const { repo, main, write, read } = await setUp(t), vscode = fakeVscode(repo.root, []), seen = []; write('a.txt', lines('one', 'typed')); vscode.commands.registerCommand('rocketbrain.localHistory.keep', async () => { seen.push(read('a.txt')); });
  const window = registerGitWindow({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { getMode: () => 'intellij', gitApi: async () => ({ repositories: [], onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: () => ({ dispose() {} }) }) }); t.after(() => window?.dispose?.());
  const ask = (op, details = {}) => vscode.commands.executeCommand(REQUEST, { op, ...details }), { value } = await ask('open'), { key } = value.repositories[0], go = args => ask('action', { key, name: 'checkout', args: { kind: 'local', ...args } });
  assert.ok((await go({ name: 'side' })).value.blocked); assert.deepEqual(seen, []); assert.equal((await go({ name: 'side', how: 'force' })).error, undefined); assert.deepEqual([seen, read('a.txt')], [[lines('one', 'typed')], lines('side', 'end')]);
  // Without a history Git works as well.
  vscode.commands.registerCommand('rocketbrain.localHistory.keep', async () => { throw Error('no history'); }); const say = console.error; console.error = () => {}; t.after(() => { console.error = say; }); assert.equal((await go({ name: main, how: 'force' })).error, undefined);
  const rig = await setting(t, { 'a.txt': 'one\n' }), doc = rig.document('a.txt'); let rows; rig.answer(async ({ id }) => { rows = await rig.call('ask', { id, action: 'rows' }); }); doc.text = 'typed\n'; await doc.save(); await rig.call('keep'); rig.put('a.txt', 'one\n'); rig.outside('change', 'a.txt'); await rig.history.flush();
  await rig.call('showProject'); assert.deepEqual(rows.rows.map(({ name }) => name), ['External change', 'Modify a.txt']);
});

test('the window asks what to do with the files, and tells when changes were not put back', { skip: runtime.skip, timeout: 240000 }, async t => {
  const { repo, run, main, write, read } = await setUp(t); write('a.txt', lines('one', 'typed'));
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); } t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); await openGitWindow(page, { root: repo.root }); await page.waitForFunction(() => window.shown.repo());
  const go = name => page.evaluate(name => { window.going = window.shown.actions.checkout('local', name); }, name), done = () => page.evaluate(() => window.going), notes = () => page.evaluate(() => window.notes.splice(0).map(note => [note.kind, note.title, note.links]));
  await go('side'); await page.waitForSelector('[aria-label="Git Checkout Problem"]'); assert.deepEqual(await page.$$eval('[aria-label="Git Checkout Problem"] .rb-dialog-actions button', list => list.map(node => node.textContent)), ['Smart Checkout', 'Force Checkout', "Don't Checkout"]); assert.deepEqual(await page.$$eval('.rb-gitd-blocked > div', list => list.map(node => node.textContent)), ['a.txt']);
  await page.click('button:text-is("Don\'t Checkout")'); assert.equal(await done(), false); assert.deepEqual([await notes(), await run('branch', '--show-current')], [[], main]);
  await go('side'); await page.waitForSelector('[aria-label="Git Checkout Problem"]'); await page.keyboard.press('Enter'); assert.equal(await done(), true); assert.deepEqual([await notes(), read('a.txt')], [[['info', 'Checked out side', []]], lines('side', 'typed')]);
  await go(main); await page.waitForSelector('[aria-label="Git Checkout Problem"]'); await page.click('button:text-is("Force Checkout")'); assert.equal(await done(), true); assert.equal(read('a.txt'), lines('one', 'end')); await notes();
  write('a.txt', lines('mine', 'end')); await go('side'); await page.waitForSelector('[aria-label="Git Checkout Problem"]'); await page.keyboard.press('Enter'); await done(); assert.deepEqual(await notes(), [['warning', 'Local changes were not restored', ['Resolve…']], ['info', 'Checked out side', []]]);
  assert.deepEqual(errors, []);
});
