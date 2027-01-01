'use strict';

// A cherry-pick stopped at a conflict (docs/desktop-03890-git-cherry-pick-state.md): the branch widget, the Git menus, what the
// extension reads, the Commit tool window, Abort Cherry-Pick, the Conflicts dialog and the Branches popup.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { buildSync } = require('esbuild');
const { createActions } = require('../src/vcs/git-log-actions');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime();
const actions = createActions();
const module_ = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export * from './rocketbrainGitConflicts';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const { gitConflictNames } = module_.exports;

test('while a cherry-pick runs the branch widget says Cherry-picking in the branch, keeps its arrows and has Resolve Conflicts… and Abort Cherry-Pick after it', async () => {
  const calls = [], branch = { label: 'main', available: true, ahead: 3 };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.desktop.gitBranch': () => branch,
    'rocketbrain.desktop.git': (...args) => { calls.push(args); } } });
  await flush();
  workbench.updateContext('rocketbrain.git.cherryPicking', false);
  await flush(); await flush();
  const widget = workbench.button('main'), buttons = ['Resolve Conflicts…', 'Abort Merge', 'Continue Rebase', 'Abort Rebase', 'Abort Cherry-Pick'].map(label => workbench.button(label));
  assert.deepEqual(buttons.map(button => button.hidden), [true, true, true, true, true]);
  workbench.updateContext('rocketbrain.git.cherryPicking', true);
  await flush(); await flush();
  assert.equal(widget.attributes.get('aria-label'), 'Cherry-picking in main');
  assert.equal(widget.children[0].className, 'codicon codicon-warning');
  assert.equal(widget.children.at(-1).children[0].textContent, '↗', 'the arrow of the outgoing commits stays');
  assert.deepEqual(buttons.map(button => button.hidden), [false, true, true, true, false]);
  const header = widget.parentElement.children, [resolve, , , , abort] = buttons;
  assert.deepEqual([header.indexOf(widget), header.indexOf(resolve), header.indexOf(abort)], [0, 1, 5]);
  assert.deepEqual([resolve.classList.contains('rb-header-merge-resolve'), abort.classList.contains('rb-header-merge-abort')], [true, true]);
  resolve.click(); await flush(); await flush();
  abort.click(); await flush(); await flush();
  assert.deepEqual(calls, [['conflicts'], ['abortCherryPick']]);
  workbench.updateContext('rocketbrain.git.cherryPicking', false);
  await flush(); await flush();
  assert.equal(widget.attributes.get('aria-label'), 'main');
  assert.deepEqual(buttons.map(button => button.hidden), [true, true, true, true, true]);
  workbench.dispose();
});

// IntelliJ IDEA 2026.3 during a cherry-pick stopped at a conflict: Merge… and Rebase… are off and Abort Cherry-Pick ends the Git menu.
test('the Git menus turn Merge… and Rebase… off while a cherry-pick runs and the Git menu ends with Abort Cherry-Pick', async () => {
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
    const picking = { ...git, 'rocketbrain.git.cherryPicking': true, 'rocketbrain.git.conflicts': true };
    const main = names(picking, 'RocketbrainGitMenu');
    assert.deepEqual(main.slice(main.indexOf('-') + 1, main.indexOf('Branches…')), ['Merge… (off)', 'Rebase… (off)', 'Resolve Conflicts…', '-']);
    assert.deepEqual(main.slice(-3), ['VCS Operations Popup…', '-', 'Abort Cherry-Pick']);
    assert.deepEqual(names(git, 'RocketbrainGitMenu').slice(-1), ['VCS Operations Popup…']);
    const fileGit = shown('editor-title-context', picking).find(item => title(item) === 'Git').submenu, file = names(picking, fileGit);
    assert.deepEqual(file.slice(file.indexOf('Merge… (off)'), file.indexOf('Branches…')), ['Merge… (off)', 'Rebase… (off)', '-']);
    await workbench.commands.executeCommand(shown('RocketbrainGitMenu', picking).find(item => title(item) === 'Abort Cherry-Pick').command.id);
    assert.deepEqual(calls, [['abortCherryPick']]);
    workbench.dispose();
  }
});

// main and long both change the line of Start; main picks long's commit and stops.
async function stopped(t) {
  const repo = await repository(t);
  await repo.commit('Start', { 'src/Dates.java': 'class Dates {\n  int fifth = 5;\n}\n', 'notes.txt': 'one\n' });
  repo.git('checkout', '-q', '-b', 'long');
  await repo.commit('Long one', { 'src/Dates.java': 'class Dates {\n  int fifth = 50;\n}\n' }, 'Beta Lee <beta@example.invalid>');
  const picked = repo.git('rev-parse', 'HEAD');
  repo.git('checkout', '-q', 'main');
  await repo.commit('Main one', { 'src/Dates.java': 'class Dates {\n  int fifth = 55;\n}\n' });
  const tip = repo.git('rev-parse', 'HEAD');
  assert.throws(() => repo.git('cherry-pick', picked));
  return { repo, picked, tip };
}

test('while a cherry-pick runs Yours is the current branch and Theirs the commit being picked', () => {
  const applying = { id: 'b'.repeat(40), author: 'Beta Lee', subject: 'Long one' };
  assert.deepEqual(gitConflictNames({ during: 'cherry-pick', ours: 'main', theirs: { kind: 'cherry-pick', name: 'cherry-pick' }, applying }),
    { ours: 'Yours (main)', theirs: 'Theirs (cherry-pick)', picking: applying });
  assert.deepEqual(gitConflictNames({ during: 'cherry-pick', ours: null, theirs: null }), { ours: 'Yours (HEAD)', theirs: 'Theirs (cherry-pick)', picking: null });
});

test('a stopped cherry-pick keeps its message, refuses a commit with unmerged files and commits the whole result once resolved', async t => {
  const { repo, picked } = await stopped(t);
  assert.equal(await actions.state(repo.root), 'cherry-pick');
  const state = await actions.conflicts(repo.root);
  assert.deepEqual([state.during, state.ours, state.theirs, state.applying], ['cherry-pick', 'main', { kind: 'cherry-pick', name: 'cherry-pick' }, { id: picked, author: 'Beta Lee', subject: 'Long one' }]);
  assert.deepEqual(state.files, [{ path: 'src/Dates.java', base: true, ours: 'Modified', theirs: 'Modified' }]);
  const kept = await actions.mergeState(repo.root);
  assert.deepEqual(kept.conflicts, ['src/Dates.java']);
  assert.match(kept.message, /^Long one\n\n# Conflicts:\n#\tsrc\/Dates\.java$/);
  await assert.rejects(actions.commitFiles(repo.root, { paths: ['src/Dates.java'], message: 'Long one' }), /Committing is not possible because you have unmerged files\./);
  // Yours keeps the line of main.
  await actions.acceptConflict(repo.root, { paths: ['src/Dates.java'], side: 'ours' }); await actions.finishConflicts(repo.root, { paths: ['src/Dates.java'] });
  assert.equal((await repo.read('src/Dates.java')).replace(/\r\n/g, '\n'), 'class Dates {\n  int fifth = 55;\n}\n');
  // One checked file of several: Git commits the cherry-pick as a whole.
  await fs.writeFile(path.join(repo.root, 'notes.txt'), 'two\n');
  await actions.commitFiles(repo.root, { paths: ['notes.txt'], message: 'Long one' });
  assert.equal(await actions.state(repo.root), null);
  assert.deepEqual(repo.git('log', '--format=%s').split('\n'), ['Long one', 'Main one', 'Start']);
  assert.deepEqual(repo.git('show', '--name-only', '--format=', 'HEAD').split('\n').sort(), ['notes.txt']);
});

test('Abort Cherry-Pick puts the branch back where it was', async t => {
  const { repo, tip } = await stopped(t);
  await actions.abort(repo.root);
  assert.equal(await actions.state(repo.root), null);
  assert.equal(repo.git('rev-parse', 'HEAD'), tip);
  assert.equal(repo.git('status', '--porcelain'), '');
});

test('the Conflicts dialog and the Branches popup of a stopped cherry-pick show it as IntelliJ IDEA does', { skip: runtime.skip, timeout: 420000 }, async t => {
  const { repo, picked, tip } = await stopped(t);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  // One look at the page: $$eval finds the nodes first and reads them in a second step, when the window may have drawn new ones.
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  const until = (run, argument) => page.waitForFunction(run, argument, { timeout: 60000 });
  const dialog = '.rb-gitd[aria-label="Conflicts"]';
  const closed = page.evaluate(() => window.shown.actions.conflicts());
  await until(dialog => document.querySelectorAll(`${dialog} .rb-gitd-conflicts-row`).length === 1, dialog);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-line`), [`Conflicts during cherry-picking commit ${picked.slice(0, 8)} made by Beta LeeLong one`]);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-subject`), ['Long one']);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-head > div`), ['', 'Yours (main)', 'Theirs (cherry-pick)']);
  await page.locator(`${dialog} .rb-dialog-actions .rb-dialog-button`, { hasText: 'Close' }).click();
  await closed;
  // The Branches popup: Abort Cherry-Pick first in the group of New Branch…; it asks, then ends the cherry-pick.
  await page.evaluate(() => window.shown.reload());
  await page.evaluate('window.branchesPopup().then(() => 0)');
  const rows = await texts('.rb-gitb .rb-gitw-text');
  assert.deepEqual(rows.slice(0, rows.indexOf('Checkout Tag or Revision…') + 1), ['Commit…', 'Push…', 'Abort Cherry-Pick', 'New Branch…', 'New Worktree…', 'Checkout Tag or Revision…']);
  await page.locator('.rb-gitb .rb-gitw-row', { hasText: 'Abort Cherry-Pick' }).first().click();
  await until(() => document.querySelector('.rb-gitd .rb-dialog-title')?.textContent === 'Abort Cherry-Pick');
  assert.deepEqual(await texts('.rb-gitd .rb-dialog-button'), ['Abort', 'Cancel']);
  await page.click('.rb-gitd .rb-dialog-primary');
  await until(() => window.notes.some(note => /abort/i.test(note.title)));
  assert.equal(repo.git('rev-parse', 'HEAD'), tip);
  assert.equal(await actions.state(repo.root), null);
});
