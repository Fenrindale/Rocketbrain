'use strict';

// A revert stopped at a conflict (docs/desktop-05990-git-details.md): the branch widget, the Git menu, what the extension reads, the Conflicts
// dialog, the Branches popup and Abort Revert.
const assert = require('node:assert/strict');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { createActions } = require('../src/vcs/git-log-actions');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime(), actions = createActions(), module_ = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export * from './rocketbrainGitConflicts';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const { gitConflictNames } = module_.exports;

test('while a revert runs the branch widget says Reverting in the branch, with Resolve Conflicts… as long as there are conflicts and Abort Revert', async () => {
  const calls = [], workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.desktop.gitBranch': () => ({ label: 'main', available: true, ahead: 2 }),
    'rocketbrain.desktop.git': (...args) => { calls.push(args); } } });
  await flush();
  const set = async values => { for (const [key, value] of Object.entries(values)) workbench.updateContext(key, value); await flush(); await flush(); };
  await set({ 'rocketbrain.git.reverting': false });
  const widget = workbench.button('main'), buttons = ['Resolve Conflicts…', 'Abort Merge', 'Abort Cherry-Pick', 'Abort Revert'].map(label => workbench.button(label)), hidden = () => buttons.map(button => button.hidden);
  assert.deepEqual(hidden(), [true, true, true, true]);
  await set({ 'rocketbrain.git.conflicts': true, 'rocketbrain.git.reverting': true });
  assert.deepEqual([widget.attributes.get('aria-label'), widget.children[0].className, hidden()], ['Reverting in main', 'codicon codicon-warning', [false, true, true, false]]);
  buttons[0].click(); await flush(); await flush(); buttons[3].click(); await flush(); await flush();
  assert.deepEqual(calls, [['conflicts'], ['abortRevert']]);
  // With the conflicts solved there is nothing to resolve; the revert still waits for its commit.
  await set({ 'rocketbrain.git.conflicts': false }); assert.deepEqual(hidden(), [true, true, true, false]);
  await set({ 'rocketbrain.git.reverting': false }); assert.deepEqual([widget.attributes.get('aria-label'), hidden()], ['main', [true, true, true, true]]);
  workbench.dispose();
});

test('the Git menu ends with Abort Revert while a revert runs', async () => {
  for (const mode of ['intellij', 'datagrip']) {
    const calls = [], workbench = createWorkbench(mode, false, 1, [], { externalCommands: { 'rocketbrain.desktop.git': (...args) => { calls.push(args); } } });
    await flush();
    const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value), value = (values, key) => key in values ? values[key] : workbench.contextValue(key);
    const shown = values => workbench.menuRegistry.getMenuItems('RocketbrainGitMenu').filter(item => !item.when || item.when.evaluate({ getValue: key => value(values, key) }))
      .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
    const git = { gitOpenRepositoryCount: 1, 'rocketbrain.git.remotes': true }, reverting = { ...git, 'rocketbrain.git.reverting': true };
    assert.deepEqual([shown(git).map(title).includes('Abort Revert'), title(shown(reverting).at(-1))], [false, 'Abort Revert']);
    await workbench.commands.executeCommand(shown(reverting).at(-1).command.id);
    assert.deepEqual(calls, [['abortRevert']]);
    workbench.dispose();
  }
});

// Main changes the line that is to be reverted once more, so that the revert stops.
async function stopped(t) {
  const repo = await repository(t);
  await repo.commit('Start', { 'src/Dates.java': 'class Dates {\n  int fifth = 5;\n}\n' });
  const reverted = await repo.commit('Ten times', { 'src/Dates.java': 'class Dates {\n  int fifth = 50;\n}\n' }, 'Beta Lee <beta@example.invalid>');
  const tip = await repo.commit('Main one', { 'src/Dates.java': 'class Dates {\n  int fifth = 55;\n}\n' });
  assert.throws(() => repo.git('revert', '--no-edit', reverted));
  return { repo, reverted, tip };
}

test('a stopped revert keeps its message and knows its sides, and Abort puts the branch back', async t => {
  const applying = { id: 'b'.repeat(40), author: 'Beta Lee', subject: 'Ten times' };
  assert.deepEqual(gitConflictNames({ during: 'revert', ours: 'main', theirs: { kind: 'revert', name: 'revert' }, applying }), { ours: 'Yours (main)', theirs: 'Theirs (revert)', reverting: applying });
  const { repo, reverted, tip } = await stopped(t); assert.equal(await actions.state(repo.root), 'revert');
  const { during, ours, theirs, applying: by, files } = await actions.conflicts(repo.root);
  assert.deepEqual([during, ours, theirs, by, files.map(file => file.path)], ['revert', 'main', { kind: 'revert', name: 'revert' }, { id: reverted, author: 'Beta Lee', subject: 'Ten times' }, ['src/Dates.java']]);
  const kept = await actions.mergeState(repo.root); assert.deepEqual(kept.conflicts, ['src/Dates.java']); assert.match(kept.message, new RegExp(`^Revert "Ten times"\\n\\nThis reverts commit ${reverted}\\.`));
  await actions.abort(repo.root); assert.deepEqual([await actions.state(repo.root), repo.git('rev-parse', 'HEAD'), repo.git('status', '--porcelain')], [null, tip, '']);
});

test('the Conflicts dialog and the Branches popup of a stopped revert', { skip: runtime.skip, timeout: 420000 }, async t => {
  const { repo, reverted, tip } = await stopped(t), browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  const until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 }), dialog = '.rb-gitd[aria-label="Conflicts"]';
  const closed = page.evaluate(() => window.shown.actions.conflicts());
  await until(dialog => document.querySelectorAll(`${dialog} .rb-gitd-conflicts-row`).length === 1, dialog);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-line`), [`Conflicts during reverting commit ${reverted.slice(0, 8)} made by Beta LeeTen times`]);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-head > div`), ['', 'Yours (main)', 'Theirs (revert)']);
  await page.locator(`${dialog} .rb-dialog-actions .rb-dialog-button`, { hasText: 'Close' }).click(); await closed;
  await page.evaluate(() => window.shown.reload()); await page.evaluate('window.branchesPopup().then(() => 0)');
  const rows = await texts('.rb-gitb .rb-gitw-text'); assert.deepEqual(rows.slice(0, 4), ['Commit…', 'Push…', 'Abort Revert', 'New Branch…']);
  await page.locator('.rb-gitb .rb-gitw-row', { hasText: 'Abort Revert' }).first().click();
  await until(() => document.querySelector('.rb-gitd .rb-dialog-title')?.textContent === 'Abort Revert'); assert.deepEqual(await texts('.rb-gitd .rb-dialog-button'), ['Abort', 'Cancel']);
  await page.click('.rb-gitd .rb-dialog-primary'); await until(() => window.notes.some(note => /abort/i.test(note.title)));
  assert.deepEqual([repo.git('rev-parse', 'HEAD'), await actions.state(repo.root)], [tip, null]);
});
