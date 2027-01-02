'use strict';

// Apply Patch from Clipboard…, Apply Patch… of a project without Git, and Add to .gitignore of a folder
// (docs/desktop-04990-git-and-execute.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createActions } = require('../src/vcs/git-log-actions');
const { registerGitWindow, REQUEST } = require('../src/vcs/git-window-vscode');
const patch = require('../src/vcs/git-patch');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { fakeVscode, openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime(), actions = createActions();
const crlf = text => text.replace(/\n/g, '\r\n');
const change = ['--- a/Plan.txt', '+++ b/Plan.txt', '@@ -1,2 +1,2 @@', ' one', '-two', '+zwei', '--- /dev/null', '+++ b/src/New.txt', '@@ -0,0 +1 @@', '+new', ''].join('\n');
function folder(t, files) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-plain-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
  return root;
}
// The requests of the Git window over a folder, with this text in the clipboard.
function asked(root, text) {
  const calls = [], vscode = fakeVscode(root, calls); vscode.env.clipboard = { readText: async () => text };
  registerGitWindow({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { gitApi: async () => ({ repositories: [], onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: () => ({ dispose() {} }) }) });
  return { calls, vscode, ask: async (op, details) => { const answer = await vscode.commands.executeCommand(REQUEST, { op, ...details }); if (answer.error) throw Error(answer.error); return answer.value; } };
}

test('the text of the clipboard gets the line ends of the files it changes', async t => {
  const root = folder(t, { 'Plan.txt': 'one\r\ntwo\r\n' }), windows = ['--- a/Plan.txt', '+++ b/Plan.txt', '@@ -1,2 +1,2 @@', ' one\r', '-two\r', '+zwei\r', '--- /dev/null', '+++ b/src/New.txt', '@@ -0,0 +1 @@', '+new', ''].join('\n');
  assert.equal(await patch.clipboardPatch(change, root), windows);
  // A program that turned every line end, or took the last one away.
  assert.equal(await patch.clipboardPatch(crlf(change).trimEnd(), root), windows.replace(/\+new\n$/, '+new\n'));
  fs.writeFileSync(path.join(root, 'Plan.txt'), 'one\ntwo\n');
  assert.equal(await patch.clipboardPatch(crlf(change).trimEnd(), root), change);
  // A file with both kinds, and one that is not there, take the text as it was.
  fs.writeFileSync(path.join(root, 'Plan.txt'), 'one\r\ntwo\n');
  assert.equal(await patch.clipboardPatch(windows, root), windows);
  await assert.rejects(patch.clipboardPatch('no patch at all', root), /clipboard holds no patch/);
  await assert.rejects(patch.clipboardPatch('', root), /clipboard holds no patch/);
});

test('a folder without Git takes a patch, and a patch that does not fit changes nothing', async t => {
  const root = folder(t, { 'Plan.txt': 'one\r\ntwo\r\n' }), { ask, calls } = asked(root, crlf(change)), read = await ask('clipboardPatch', {});
  assert.deepEqual(read.files, [{ status: 'M', path: 'Plan.txt' }, { status: 'A', path: 'src/New.txt' }]);
  await ask('patchDiff', { file: read.file, path: 'Plan.txt' });
  assert.equal(calls.find(call => call[0] === 'vscode.diff')[3], 'Apply Patch: Plan.txt');
  assert.deepEqual(await ask('applyPatch', { file: read.file, paths: ['Plan.txt'], list: { name: 'Changes' } }), { count: 1, conflicts: [] });
  assert.deepEqual([fs.readFileSync(path.join(root, 'Plan.txt'), 'utf8'), fs.existsSync(path.join(root, 'src'))], ['one\r\nzwei\r\n', false]);
  await assert.rejects(ask('applyPatch', { file: read.file }), /does not fit the files as they are/);
  assert.equal(fs.existsSync(path.join(root, 'src')), false);
  await ask('applyPatch', { file: read.file, paths: ['src/New.txt'] });
  assert.equal(fs.readFileSync(path.join(root, 'src', 'New.txt'), 'utf8').trim(), 'new');
  assert.equal(await ask('clipboardPatchDone', { file: read.file }), true);
  assert.equal(fs.existsSync(path.dirname(read.file)), false);
  // Only a file it made itself goes.
  await ask('clipboardPatchDone', { file: path.join(root, 'Plan.txt') });
  assert.equal(fs.existsSync(path.join(root, 'Plan.txt')), true);
});

test('a folder is ignored with a slash at its end, in .gitignore and in .git/info/exclude', async t => {
  const repo = await repository(t); await repo.commit('Start', { 'a.txt': 'a\n' });
  fs.mkdirSync(path.join(repo.root, 'out [1]')); fs.writeFileSync(path.join(repo.root, 'out [1]', 'x.txt'), 'x\n'); fs.mkdirSync(path.join(repo.root, 'tmp')); fs.writeFileSync(path.join(repo.root, 'tmp', 'y.txt'), 'y\n');
  await actions.ignore(repo.root, { path: 'out [1]' }); await actions.ignore(repo.root, { path: 'tmp', exclude: true });
  assert.equal(fs.readFileSync(path.join(repo.root, '.gitignore'), 'utf8'), '/out \\[1\\]/\n');
  assert.equal(repo.git('status', '--porcelain'), '?? .gitignore');
});

test('Apply Patch from Clipboard… shows the window without a file, and a project without Git no shelf and no changelist', { skip: runtime.skip, timeout: 240000 }, async t => {
  const repo = await repository(t); await repo.commit('Start', { 'Plan.txt': 'one\ntwo\n' });
  const plain = folder(t, { 'Plan.txt': 'one\ntwo\n' });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); } t.after(() => browser.close());
  for (const [root, withGit] of [[repo.root, true], [plain, false]]) {
    const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
    const { vscode } = await openGitWindow(page, { root }); let text = 'words'; vscode.env.clipboard = { readText: async () => text };
    if (withGit) await page.waitForFunction(() => window.shown.repo());
    await page.evaluate(() => { window.committing = gitw.createGitCommitWindow(window.host, window.shown); });
    await page.evaluate(() => window.committing.applyPatch(undefined, true));
    assert.deepEqual(await page.evaluate(() => [window.notes.at(-1).title, window.notes.at(-1).text]), ['The patch could not be read', 'The clipboard holds no patch.']);
    text = change; const applying = page.evaluate(() => window.committing.applyPatch(undefined, true));
    await page.waitForSelector('.rb-gitd-apply');
    assert.deepEqual(await page.evaluate(() => [document.querySelector('.rb-gitd .rb-dialog-title').textContent, !!document.querySelector('#rb-gitd-apply-file'), !!document.querySelector('.rb-gitd-unshelve-comment'),
      document.querySelector('.rb-gitd-apply-shelf').disabled, document.querySelector('.rb-gitd .rb-dialog-primary').disabled]), ['Apply Patch', false, withGit, !withGit, false]);
    await page.click('.rb-gitd .rb-dialog-primary'); assert.equal(await applying, undefined);
    assert.equal(fs.readFileSync(path.join(root, 'Plan.txt'), 'utf8').replace(/\r/g, ''), 'one\nzwei\n');
    assert.deepEqual(errors, []); await page.close();
  }
});
