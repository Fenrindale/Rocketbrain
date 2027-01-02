'use strict';

// While a Git rebase stops on its way: the branch widget with Continue Rebase and Abort Rebase, the Rebase submenu of the Git menus,
// the rows of the Branches popup and the Commit tool window (docs/desktop-03850-git-rebase-state.md).
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { createActions } = require('../src/vcs/git-log-actions');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime();
const actions = createActions();

test('while a rebase runs the branch widget says Rebasing with the branch and Continue Rebase and Abort Rebase stand after it', async () => {
  const calls = [];
  // HEAD is detached during a rebase, so the branch command has no branch to give.
  let branch = { label: 'main', available: true };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.desktop.gitBranch': () => branch,
    'rocketbrain.desktop.git': (...args) => { calls.push(args); } } });
  await flush();
  workbench.updateContext('rocketbrain.git.rebasing', false);
  await flush(); await flush();
  const widget = workbench.button('main'), buttons = ['Resolve Conflicts…', 'Abort Merge', 'Continue Rebase', 'Abort Rebase'].map(label => workbench.button(label));
  assert.deepEqual(buttons.map(button => button.hidden), [true, true, true, true]);
  branch = { label: 'Git', available: false };
  workbench.updateContext('rocketbrain.git.rebasingBranch', 'main');
  workbench.updateContext('rocketbrain.git.rebasing', true);
  await flush(); await flush();
  assert.equal(widget.attributes.get('aria-label'), 'Rebasing main');
  assert.equal(widget.children[0].className, 'codicon codicon-warning');
  assert.equal(widget.disabled, false, 'the widget still opens the Branches popup');
  assert.deepEqual(buttons.map(button => button.hidden), [true, true, false, false]);
  const header = widget.parentElement.children, [, , proceed, abort] = buttons;
  assert.deepEqual([header.indexOf(widget), header.indexOf(proceed), header.indexOf(abort)], [0, 3, 4], 'the two buttons follow the widget and the hidden merge buttons');
  assert.deepEqual([proceed.classList.contains('rb-header-merge-resolve'), abort.classList.contains('rb-header-merge-abort')], [true, true]);
  proceed.click(); await flush(); await flush();
  abort.click(); await flush(); await flush();
  assert.deepEqual(calls, [['continueRebase'], ['abortRebase']]);
  branch = { label: 'main', available: true };
  workbench.updateContext('rocketbrain.git.rebasing', false);
  await flush(); await flush();
  assert.equal(widget.attributes.get('aria-label'), 'main');
  assert.deepEqual(buttons.map(button => button.hidden), [true, true, true, true]);
  workbench.dispose();
});

// IntelliJ IDEA 2026.3 during a rebase stopped at a conflict: Merge… is off and Rebase is a submenu of Abort Rebase, Continue Rebase
// and Skip Commit, in the Git menu and in the Git submenu of a file in the editor.
test('the Git menus show the Rebase submenu while a rebase runs', async () => {
  const tracked = 'file:///c%3A/work/src/App.java';
  for (const mode of ['intellij', 'datagrip']) {
    const calls = [], workbench = createWorkbench(mode, false, 1, [], { externalCommands: { 'rocketbrain.desktop.git': (...args) => { calls.push(args); } } }), registry = workbench.menuRegistry;
    await flush();
    const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
    const value = (values, key) => key in values ? values[key] : workbench.contextValue(key);
    const shown = (id, values) => registry.getMenuItems(id).filter(item => !item.when || item.when.evaluate({ getValue: key => value(values, key) }))
      .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
    const names = (values, id) => { const items = shown(id, values); return items.map((item, index) => index && item.group !== items[index - 1].group ? ['-', item] : [item]).flat()
      .map(item => item === '-' ? '-' : title(item) + (item.submenu ? ' >' : '') + (item.command?.precondition?.evaluate({ getValue: key => value(values, key) }) === false ? ' (off)' : '')); };
    const git = { gitOpenRepositoryCount: 1, 'rocketbrain.git.trackedTabs': [tracked], 'rocketbrain.git.remotes': true, resource: tracked };
    const rebasing = { ...git, 'rocketbrain.git.rebasing': true, 'rocketbrain.git.conflicts': true };
    const fileGit = values => shown('editor-title-context', values).find(item => title(item) === 'Git').submenu;
    const middle = list => list.slice(list.indexOf('Rollback… (off)'), list.indexOf('Branches…'));
    assert.deepEqual(middle(names(git, fileGit(git))), ['Rollback… (off)', '-', 'Push…', 'Pull…', 'Fetch', '-', 'Merge…', 'Rebase…', '-']);
    assert.deepEqual(middle(names(rebasing, fileGit(rebasing))),
      ['Rollback… (off)', '-', 'Resolve Conflicts…', '-', 'Push…', 'Pull…', 'Fetch', '-', 'Merge… (off)', 'Rebase >', '-']);
    const main = names(rebasing, 'RocketbrainGitMenu');
    assert.deepEqual(main.slice(main.indexOf('-') + 1, main.indexOf('Branches…')), ['Merge… (off)', 'Rebase >', 'Resolve Conflicts…', '-']);
    for (const menu of ['RocketbrainGitMenu', fileGit(rebasing)]) {
      const submenu = shown(menu, rebasing).find(item => title(item) === 'Rebase').submenu;
      assert.deepEqual(names(rebasing, submenu), ['Abort Rebase', 'Continue Rebase', 'Skip Commit']);
      for (const item of shown(submenu, rebasing)) await workbench.commands.executeCommand(item.command.id);
    }
    assert.deepEqual(calls.map(call => call[0]), ['abortRebase', 'continueRebase', 'skipCommit', 'abortRebase', 'continueRebase', 'skipCommit']);
    workbench.dispose();
  }
});

// main has two commits after Start: the first changes the line long changed too, the second a file of its own.
async function stopped(t) {
  const repo = await repository(t);
  await repo.commit('Start', { 'src/Dates.java': 'class Dates {\n  int fifth = 5;\n}\n' });
  repo.git('checkout', '-q', '-b', 'long');
  await repo.commit('Long', { 'src/Dates.java': 'class Dates {\n  int fifth = 50;\n}\n' });
  repo.git('checkout', '-q', 'main');
  await repo.commit('Main one', { 'src/Dates.java': 'class Dates {\n  int fifth = 55;\n}\n' });
  await repo.commit('Main two', { 'notes.txt': 'two\n' });
  assert.throws(() => repo.git('rebase', 'long'));
  return repo;
}

test('a stopped rebase names its branch, keeps the message for the Commit tool window and refuses a commit with unmerged files', async t => {
  const repo = await stopped(t);
  assert.equal(await actions.rebaseBranch(repo.root), 'main');
  const state = await actions.mergeState(repo.root);
  assert.deepEqual(state.conflicts, ['src/Dates.java']);
  assert.match(state.message, /^Main one\n\n# Conflicts:\n#\tsrc\/Dates\.java$/);
  await assert.rejects(actions.commitFiles(repo.root, { paths: ['src/Dates.java'], message: 'Main one' }), /Committing is not possible because you have unmerged files\./);
  // Skip Commit leaves Main one out and applies Main two; the rebase ends.
  const skipped = await actions.skip(repo.root);
  assert.equal(skipped.ok, true);
  assert.equal(await actions.rebaseBranch(repo.root), null);
  assert.deepEqual(repo.git('log', '--format=%s').split('\n'), ['Main two', 'Long', 'Start']);
  assert.equal(repo.git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
});

test('the Branches popup shows the rows of a stopped rebase, and they go on, stop or end it', { skip: runtime.skip, timeout: 420000 }, async t => {
  const repo = await stopped(t);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  // One look at the page: $$eval finds the nodes first and reads them in a second step, when the window may have drawn new ones.
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  const until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 });
  const popupRow = async text => { await page.evaluate('window.branchesPopup().then(() => 0)'); await page.locator('.rb-gitb .rb-gitw-row', { hasText: text }).first().click(); };
  await page.evaluate('window.branchesPopup().then(() => 0)');
  const rows = await texts('.rb-gitb .rb-gitw-text');
  assert.deepEqual(rows.slice(0, rows.indexOf('Checkout Tag or Revision…') + 1),
    ['Commit…', 'Push…', 'Abort Rebase', 'Continue Rebase', 'Skip Commit', 'New Branch…', 'New Worktree…', 'Checkout Tag or Revision…']);
  await page.keyboard.press('Escape');
  // Continue Rebase with the conflict left: the rebase stays where it stopped.
  await popupRow('Continue Rebase');
  // Conflicts opens by itself; closed with a file left, it says what to do next.
  const conflicts = page.getByRole('dialog', { name: 'Conflicts', exact: true }); await conflicts.getByRole('button', { name: 'Close', exact: true }).click(); await conflicts.waitFor({ state: 'detached' });
  await until(() => window.notes.some(note => note.title === 'Rebase stopped'));
  assert.deepEqual(await page.evaluate(() => window.notes.find(note => note.title === 'Rebase stopped')), { kind: 'warning', title: 'Rebase stopped', text: 'Conflicts in src/Dates.java', links: ['Resolve…', 'Continue', 'Abort'] });
  // The Commit tool window shows Merge Conflicts and the message of the commit the rebase was applying.
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  await until(() => [...document.querySelectorAll('.rb-gitc-page .rb-gitw-row .rb-gitw-text')].some(node => node.textContent === 'Merge Conflicts'));
  assert.match(await page.$eval('.rb-gitc-message', node => node.value), /^Main one\n\n# Conflicts:/);
  // With the file merged by hand, the Commit tool window commits it and Continue Rebase applies Main two.
  await require('node:fs/promises').writeFile(require('node:path').join(repo.root, 'src/Dates.java'), 'class Dates {\n  int fifth = 555;\n}\n');
  repo.git('add', 'src/Dates.java');
  await page.evaluate(() => window.committing.changed({ what: 'changes' }));
  await until(() => ![...document.querySelectorAll('.rb-gitc-page .rb-gitw-row .rb-gitw-text')].some(node => node.textContent === 'Merge Conflicts'));
  if (!await page.$eval('.rb-gitc-page .rb-gitw-row[data-key="changes"] .rb-gitw-check', node => node.checked)) await page.click('.rb-gitc-page .rb-gitw-row[data-key="changes"] .rb-gitw-check');
  // A commit while a rebase waits asks once more, as its button says (Settings > Version Control > Git).
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await until(() => document.querySelector('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary').textContent === 'Commit Anyway');
  await page.click('.rb-gitc-page .rb-gitc-buttons .rb-dialog-primary');
  await until(() => window.notes.some(note => note.kind === 'info' && /committed$/.test(note.title) && note.text === 'Main one'));
  await popupRow('Continue Rebase');
  await until(() => window.notes.some(note => note.title === 'Rebase successful'));
  assert.deepEqual(repo.git('log', '--format=%s').split('\n'), ['Main two', 'Main one', 'Long', 'Start']);
  assert.equal(repo.git('rev-parse', '--abbrev-ref', 'HEAD'), 'main');
  assert.equal(await repo.read('src/Dates.java'), 'class Dates {\n  int fifth = 555;\n}\n');
  // Abort Rebase asks first, then puts the branch back where it was.
  repo.git('checkout', '-q', 'long'); await repo.commit('Long two', { 'src/Dates.java': 'class Dates {\n  int fifth = 5000;\n}\n' }); repo.git('checkout', '-q', 'main');
  const tip = repo.git('rev-parse', 'HEAD');
  assert.throws(() => repo.git('rebase', 'long'));
  await page.evaluate(() => window.shown.reload());
  await popupRow('Abort Rebase');
  await until(() => document.querySelector('.rb-gitd .rb-dialog-title')?.textContent === 'Abort Rebase');
  assert.deepEqual(await texts('.rb-gitd .rb-dialog-button'), ['Abort', 'Cancel']);
  await page.click('.rb-gitd .rb-dialog-primary');
  await until(() => window.notes.some(note => note.title === 'Aborted the rebase'));
  assert.equal(repo.git('rev-parse', 'HEAD'), tip);
  assert.equal(await actions.rebaseBranch(repo.root), null);
});

test('a rebase that stops again puts the message of the next commit in the Commit tool window unless the box was changed', { skip: runtime.skip, timeout: 420000 }, async t => {
  const repo = await repository(t);
  await repo.commit('Start', { 'a.txt': 'a\n', 'b.txt': 'b\n', 'c.txt': 'c\n' });
  repo.git('checkout', '-q', '-b', 'long');
  await repo.commit('Long', { 'a.txt': 'A long\n', 'b.txt': 'B long\n', 'c.txt': 'C long\n' });
  repo.git('checkout', '-q', 'main');
  for (const [subject, file] of [['Main one', 'a.txt'], ['Main two', 'b.txt'], ['Main three', 'c.txt']]) await repo.commit(subject, { [file]: `${subject}\n` });
  assert.throws(() => repo.git('rebase', 'long'));
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  const until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 });
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  const message = () => page.$eval('.rb-gitc-message', node => node.value);
  await until(() => /^Main one\n/.test(document.querySelector('.rb-gitc-message')?.value ?? ''));
  // The next stop: Git keeps the message of Main two, and it takes the place of Main one's.
  const next = async file => {
    await require('node:fs/promises').writeFile(require('node:path').join(repo.root, file), 'merged\n');
    repo.git('add', file); assert.throws(() => repo.git('-c', 'core.editor=true', 'rebase', '--continue'));
    await page.evaluate(() => window.committing.changed({ what: 'changes' }));
  };
  await next('a.txt');
  await until(() => /^Main two\n\n# Conflicts:/.test(document.querySelector('.rb-gitc-message')?.value ?? ''));
  // Words of one's own stay at the stop after.
  await page.fill('.rb-gitc-message', 'Own words');
  await next('b.txt');
  await until(() => [...document.querySelectorAll('.rb-gitc-page .rb-gitw-row .rb-gitw-text')].some(node => node.textContent === 'c.txt'));
  assert.equal(await message(), 'Own words');
  repo.git('rebase', '--abort');
});

test('the Branches popup shows Abort Merge while a merge runs', { skip: runtime.skip, timeout: 420000 }, async t => {
  const repo = await repository(t);
  await repo.commit('Start', { 'a.txt': 'a\n' });
  repo.git('checkout', '-q', '-b', 'long'); await repo.commit('Long', { 'a.txt': 'long\n' });
  repo.git('checkout', '-q', 'main'); await repo.commit('Main', { 'a.txt': 'main\n' });
  assert.throws(() => repo.git('merge', '--no-edit', 'long'));
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  await page.evaluate('window.branchesPopup().then(() => 0)');
  const rows = await page.$$eval('.rb-gitb .rb-gitw-text', list => list.map(node => node.textContent.trim()));
  assert.deepEqual(rows.slice(0, rows.indexOf('Checkout Tag or Revision…') + 1), ['Commit…', 'Push…', 'Abort Merge', 'New Branch…', 'New Worktree…', 'Checkout Tag or Revision…']);
  assert.deepEqual(await page.$$eval('.rb-gitb .rb-gitw-row', list => list.slice(2, 4).map(row => row.classList.contains('rb-gitw-gap'))), [true, false]);
});
