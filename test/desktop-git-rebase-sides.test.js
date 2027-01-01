'use strict';

// The Conflicts dialog while a rebase stops (docs/desktop-03860-git-branch-arrows.md): as in IntelliJ IDEA 2026.3, Yours is the branch
// being rebased and Theirs the branch it goes onto, and the line above the table names both with the commit being applied.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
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

// main has "Main one" over Start, long has "Long"; main is rebased onto long and stops at Main one.
async function stopped(t) {
  const repo = await repository(t);
  await repo.commit('Start', { 'src/Dates.java': 'class Dates {\n  int fifth = 5;\n}\n' });
  repo.git('checkout', '-q', '-b', 'long'); await repo.commit('Long', { 'src/Dates.java': 'class Dates {\n  int fifth = 7;\n}\n' });
  repo.git('checkout', '-q', 'main'); await repo.commit('Main one', { 'src/Dates.java': 'class Dates {\n  int fifth = 9;\n}\n' }, 'Beta Lee <beta@example.invalid>');
  const [long, mainOne] = [repo.git('rev-parse', 'long'), repo.git('rev-parse', 'main')];
  assert.throws(() => repo.git('rebase', 'long'));
  return { repo, long, mainOne };
}

test('while a rebase runs Yours is the branch being rebased and Theirs the branch it goes onto', () => {
  const state = { during: 'rebase', ours: 'main', theirs: { kind: 'branch', name: 'long', id: 'a'.repeat(40) }, applying: { id: 'b'.repeat(40), author: 'Beta Lee', subject: 'Main one' } };
  const names = gitConflictNames(state);
  assert.deepEqual([names.ours, names.theirs, names.line], ['Yours (main)', 'Theirs (long)', undefined]);
  assert.deepEqual(names.rebase, { branch: 'main', onto: state.theirs, applying: state.applying });
  assert.deepEqual(gitConflictNames({ during: 'rebase', ours: null, theirs: null }), { ours: 'Yours', theirs: 'Theirs' });
});

test('the extension gives the sides of a stopped rebase the other way round from Git and takes Yours from the commit being applied', async t => {
  const { repo, long, mainOne } = await stopped(t);
  const state = await actions.conflicts(repo.root);
  assert.deepEqual([state.during, state.ours, state.theirs, state.applying], ['rebase', 'main', { kind: 'branch', name: 'long', id: long }, { id: mainOne, author: 'Beta Lee', subject: 'Main one' }]);
  assert.deepEqual(state.files, [{ path: 'src/Dates.java', base: true, ours: 'Modified', theirs: 'Modified' }]);
  const versions = await actions.mergeVersions(repo.root, { path: 'src/Dates.java' });
  assert.deepEqual([versions.ours.includes('fifth = 9'), versions.theirs.includes('fifth = 7')], [true, true]);
  await actions.acceptConflict(repo.root, { paths: ['src/Dates.java'], side: 'ours' }); await actions.finishConflicts(repo.root, { paths: ['src/Dates.java'] });
  assert.equal((await repo.read('src/Dates.java')).replace(/\r\n/g, '\n'), 'class Dates {\n  int fifth = 9;\n}\n');
  assert.equal(repo.git('ls-files', '-u'), '');
  // A rebase onto a commit no branch points at names the commit.
  repo.git('rebase', '--abort'); repo.git('checkout', '-q', 'long'); await repo.commit('Long two', { 'notes.txt': 'more\n' }); repo.git('checkout', '-q', 'main');
  assert.throws(() => repo.git('rebase', `${repo.git('rev-parse', 'long')}^`));
  assert.deepEqual((await actions.conflicts(repo.root)).theirs, { kind: 'commit', name: long.slice(0, 8), id: long });
});

test('the Conflicts dialog of a stopped rebase names the sides as IntelliJ IDEA does and Accept of Yours keeps the rebased commit', { skip: runtime.skip, timeout: 420000 }, async t => {
  const { repo, long, mainOne } = await stopped(t);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); }
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.waitForSelector('.rb-gitw-commit');
  // One look at the page: $$eval finds the nodes first and reads them in a second step, when the window may have drawn new ones.
  const texts = selector => page.evaluate(selector => [...document.querySelectorAll(selector)].filter(node => node.getClientRects().length).map(node => node.textContent.trim()), selector);
  const dialog = '.rb-gitd[aria-label="Conflicts"]';
  const closed = page.evaluate(() => window.shown.actions.conflicts());
  await page.waitForFunction(dialog => document.querySelectorAll(`${dialog} .rb-gitd-conflicts-row`).length === 1, dialog, { timeout: 60000 });
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-line`), [`Rebasing branch main onto branch long, revision ${long.slice(0, 8)}. Current commit ${mainOne.slice(0, 8)} made by Beta Lee:Main one`]);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-subject`), ['Main one']);
  assert.deepEqual(await texts(`${dialog} .rb-gitd-conflicts-head > div`), ['', 'Yours (main)', 'Theirs (long)']);
  await page.click(`${dialog} .rb-gitd-conflicts-row .rb-gitd-conflicts-side:nth-of-type(2) .rb-gitd-conflicts-accept`);
  await page.locator(`${dialog} .rb-dialog-button:not(:disabled)`, { hasText: 'Accept and Finish' }).click();
  await closed; assert.equal(repo.git('ls-files', '-u'), '');
  assert.equal((await repo.read('src/Dates.java')).replace(/\r\n/g, '\n'), 'class Dates {\n  int fifth = 9;\n}\n');
});
