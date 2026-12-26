'use strict';

// Show Diff Preview of the Log tab (docs/desktop-05010-git-and-execute.md). The one of the History tabs is in desktop-git-window.test.js.
const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');
const { git } = require('../src/vcs/git-log-data');

const runtime = browserRuntime();

test('the files of a commit stand beside the log in a diff preview', { skip: runtime.skip, timeout: 300000 }, async t => {
  const repo = await repository(t), id = async name => (await git(repo.root, ['rev-parse', name])).trim(); await repo.commit('Start', { 'src/a.txt': 'one\n', 'b.txt': 'b\n' }); await repo.commit('Change', { 'src/a.txt': 'two\n', 'new.txt': 'new\n' }); const [last, first] = [await id('HEAD'), await id('HEAD~1')];
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); } t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message)); await openGitWindow(page, { root: repo.root }); await page.waitForSelector('.rb-gitw-commit');
  // The diff editor of Code OSS comes a moment later than the window. Here one that tells what it was given stands for it.
  await page.evaluate(() => { window.seen = { shown: [], steps: [], made: 0 }; window.host.diff = (container, changed) => { window.seen.made++; return { show: async (left, right) => { window.seen.shown.push([left, right].map(side => [side.state, side.text, side.name])); changed(); }, clear() { window.seen.cleared = true; }, layout() {}, options() {}, step: by => window.seen.steps.push(by), count: () => 1, line: () => 1, find() {}, focus() {}, dispose() {} }; }; });
  const seen = () => page.evaluate(() => window.seen), until = async count => { await page.waitForFunction(count => window.seen.shown.length >= count, count); return (await seen()).shown.at(-1); };
  const option = async (name, ...more) => { await page.click('.rb-gitw-right [aria-label="View Options"]'); await page.locator('[role=menu] [role^=menuitem]', { hasText: name }).click(); await page.keyboard.press('Escape'); }, titles = () => page.$$eval('.rb-gitw-preview .rb-lh-title', list => list.filter(node => !node.hidden).map(node => node.textContent));
  const file = name => page.locator('.rb-gitw-right .rb-gitw-tree .rb-gitw-row', { hasText: name }), commit = title => page.locator('.rb-gitw-main .rb-gitw-commit', { has: page.locator(`.rb-gitw-title:text-is("${title}")`) });
  await commit('Change').click(); await file('a.txt').waitFor(); assert.equal(await page.locator('.rb-gitw-preview').count(), 0, 'it is off at first'); assert.equal((await seen()).made, 0);
  await option('Show Diff Preview'); assert.equal(await page.isVisible('.rb-gitw-preview'), true); assert.equal(await page.isVisible('.rb-gitw-preview .rb-lh-blank'), true, 'nothing is chosen'); assert.equal(await page.$eval('.rb-gitw-preview', node => node.offsetWidth), 390);
  await file('a.txt').click(); assert.deepEqual(await until(1), [['text', 'one\n', 'a.txt'], ['text', 'two\n', 'a.txt']]); assert.deepEqual(await titles(), [`${first.slice(0, 8)}src/a.txt`, last.slice(0, 8)]);
  await page.keyboard.press('F7'); await page.keyboard.press('Shift+F7'); assert.deepEqual((await seen()).steps, [1, -1]);
  await file('new.txt').click(); assert.deepEqual(await until(2), [['none', undefined, 'new.txt'], ['text', 'new\n', 'new.txt']]); assert.deepEqual(await titles(), [last.slice(0, 8)]);
  // The same file of another commit is shown at once.
  await file('a.txt').click(); await until(3); await commit('Start').click(); assert.deepEqual(await until(4), [['none', undefined, 'a.txt'], ['text', 'one\n', 'a.txt']]);
  // Two commits: from before the older one to after the newer one.
  await commit('Change').click(); await until(5); await commit('Start').click({ modifiers: ['Control'] }); await file('a.txt').click(); assert.deepEqual((await until(6)).map(side => side[1]), [undefined, 'two\n']);
  await option('Show Diff Preview'); assert.equal(await page.isVisible('.rb-gitw-preview'), false); const { length } = (await seen()).shown; await commit('Change').click(); await file('a.txt').click(); await page.waitForTimeout(300); assert.equal((await seen()).shown.length, length, 'a hidden preview reads nothing');
  await option('Show Diff Preview'); await until(length + 1); assert.deepEqual([(await seen()).made, JSON.parse(await page.evaluate('window.stored')).preview], [1, true]); assert.deepEqual(errors, []);
});
