'use strict';

// Compare Next File and Compare Previous File: one comparison tab goes through the files of the list it came from
// (docs/desktop-04990-git-and-execute.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { fakeVscode, openGitWindow } = require('./helpers/git-window-page');
const { registerGitWindow, REQUEST } = require('../src/vcs/git-window-vscode');

const runtime = browserRuntime();
const three = async t => {
  const repo = await repository(t); await repo.commit('Start', { 'a.txt': 'a\n', 'b/one.txt': '1\n', 'b/two.txt': '2\n' });
  await repo.commit('Change all', { 'a.txt': 'A\n', 'b/one.txt': 'I\n', 'b/two.txt': 'II\n' }); return repo;
};

test('the keys go through the files behind a comparison, in the same tab or in one that is kept', async t => {
  const repo = await three(t), calls = [], vscode = fakeVscode(repo.root, calls), context = {}, closed = [], listeners = new Set();
  const group = { activeTab: undefined }, turn = tab => { group.activeTab = tab; for (const listener of listeners) listener(); };
  vscode.window.tabGroups = { activeTabGroup: group, onDidChangeTabs: listener => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }, onDidChangeTabGroups: () => ({ dispose() {} }), async close(tab) { closed.push(tab.label); } };
  vscode.window.showErrorMessage = async text => { calls.push(['error', text]); };
  vscode.commands.registerCommand('setContext', (key, value) => { context[key] = value; });
  vscode.commands.registerCommand('vscode.diff', (original, modified, label, { preview }) => turn({ label, isPreview: preview, input: { original, modified } }));
  registerGitWindow({ workspaceState: { get() {}, async update() {} } }, vscode, { getMode: () => 'intellij', gitApi: async () => ({ repositories: [], onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: () => ({ dispose() {} }), toGitUri: (file, ref) => vscode.Uri.from({ ...file, scheme: 'git', ref }) }) });
  const ask = async (op, details) => { const answer = await vscode.commands.executeCommand(REQUEST, { op, ...details }); assert.equal(answer.error, undefined); return answer.value; };
  const { repositories } = await ask('open', {}), key = repositories?.[0]?.key ?? (await ask('open', {})).key;
  const among = ['a.txt', 'b/one.txt', 'b/two.txt'].map(file => ({ file: { status: 'M', path: file }, left: 'HEAD^', right: 'HEAD', title: file }));
  const move = by => vscode.commands.executeCommand(`rocketbrain.vcs.compare${by}File`), now = () => [group.activeTab.label, group.activeTab.isPreview, !!context['rocketbrain.vcs.compareNext'], !!context['rocketbrain.vcs.comparePrevious']];
  await ask('diff', { key, ...among[0], among, at: 0 }); assert.deepEqual(now(), ['a.txt', true, true, false]);
  assert.equal(await move('Previous'), false);
  assert.equal(await move('Next'), true); assert.deepEqual(now(), ['b/one.txt', true, true, true]); assert.equal(context['rocketbrain.vcs.compareFiles'], '2/3 files');
  await move('Next'); assert.deepEqual(now(), ['b/two.txt', true, false, true]); assert.equal(await move('Next'), false); assert.deepEqual(closed, []);
  // Show Diff in a New Tab: the tab stays a kept one, and there is still one of them.
  await ask('diff', { key, ...among[1], among, at: 1, tab: true }); await move('Previous'); assert.deepEqual(now(), ['a.txt', false, true, false]); assert.deepEqual(closed, ['b/one.txt']);
  // Another editor, and a comparison of one file.
  turn({ label: 'x', input: { uri: 'x' } }); await new Promise(setImmediate); assert.deepEqual(now().slice(2), [false, false]); assert.equal(await move('Next'), false);
  await ask('diff', { key, ...among[0] }); assert.deepEqual(now(), ['a.txt', true, false, false]); assert.equal(context['rocketbrain.vcs.compareFiles'], '');
  assert.deepEqual(calls.filter(call => call[0] === 'error'), []);
});

test('Commit, Log and Shelf hand over the files of their lists in the order of the tree', { skip: runtime.skip, timeout: 240000 }, async t => {
  const repo = await three(t); for (const file of ['a.txt', 'b/one.txt', 'b/two.txt']) fs.writeFileSync(path.join(repo.root, file), 'new\n');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); } t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  await openGitWindow(page, { root: repo.root }); await page.waitForFunction(() => window.shown.repo());
  await page.evaluate(() => { const real = window.host.request; window.asked = []; window.host.request = async (op, details) => { if (/diff/i.test(op)) { window.asked.push([op, details.file?.path ?? details.path, details.at, details.among?.map(item => item.file?.path ?? item.path), details.tab]); return true; } return real(op, details); }; });
  const asked = async () => { await page.waitForFunction(() => window.asked.length); return page.evaluate(() => { const list = window.asked; window.asked = []; return list; }); };
  const files = ['b/one.txt', 'b/two.txt', 'a.txt'];
  // The Log: one chosen file has the whole commit behind it, two have each other.
  await page.click('.rb-gitw-commit:has-text("Change all")'); const row = name => page.locator('.rb-gitw-files .rb-gitw-row', { hasText: name });
  await row('two.txt').click(); await page.keyboard.press('Control+d'); const [first] = await asked(); assert.deepEqual([first[1], first[3].slice().sort(), first[3][first[2]]], ['b/two.txt', files.slice().sort(), 'b/two.txt']); const order = first[3];
  await row(order[0].split('/').at(-1)).click(); await row(order[1].split('/').at(-1)).click({ modifiers: ['Control'] }); await page.keyboard.press('Control+d'); assert.deepEqual(await asked(), [['diff', order[0], 0, order.slice(0, 2), undefined]]);
  // The Commit window.
  await page.evaluate(async () => { const body = document.querySelector('.pane-body'); for (const child of [...body.children]) child.remove(); window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.attach(body); await window.committing.reload(); });
  const change = name => page.locator('.rb-gitw-tree[aria-label="Changes"] .rb-gitw-row', { hasText: name });
  await change('one.txt').click(); await page.keyboard.press('Control+d'); const [committed] = await asked(); assert.deepEqual([committed[1], committed[3].slice().sort(), committed[3][committed[2]]], ['b/one.txt', files.slice().sort(), 'b/one.txt']);
  assert.deepEqual(errors, []);
});
