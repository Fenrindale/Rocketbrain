'use strict';

// The checks of the message in the Commit tool window (Settings > Version Control > Commit; docs/desktop-05010-git-and-execute.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime();

test('the message is checked, wrapped and cleared as the settings say', { skip: runtime.skip, timeout: 240000 }, async t => {
  const repo = await repository(t); await repo.commit('Start', { 'a.txt': 'a\n' }); fs.writeFileSync(path.join(repo.root, 'a.txt'), 'b\n');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); if (t.signal.aborted) { await browser.close(); throw Error('The test ran out of time.'); } t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const settings = { inputValidation: true, inputValidationLength: 20, wrap: true, blankLine: true, severity: { blank: 'ERROR' } };
  const { vscode } = await openGitWindow(page, { root: repo.root, settings }); await page.waitForFunction(() => window.shown.repo());
  assert.deepEqual(await page.evaluate(() => {
    const limits = { on: true, body: 10, subject: 5, blank: true, severity: { subject: 'ERROR' } }, find = (text, more = {}) => gitw.gitMessageProblems(text, { ...limits, ...more }).map(item => [item.severity, item.text]);
    return [find('Tidy'), find('Tidy up\nright below'), find('Tidy up\n\nand much more', { on: false }), find('Tidy up\nbelow', { blank: false, subject: null, on: false }), gitw.gitMessageProblems('x', undefined),
      gitw.gitWrapAt('one two three', 13, 10), gitw.gitWrapAt('one two three', 5, 3), gitw.gitWrapAt('Subject\n\none two three', 22, 10), gitw.gitWrapAt('unbroken-word-here', 18, 10), gitw.gitWrapAt('    unbroken-word', 17, 10), gitw.gitWrapAt('one two', 7, 10)];
  }), [[], [['WARNING', 'Line 2 should be blank · Line 2 is 1 character past 10'], ['ERROR', 'Line 1 is 2 characters past 5']], [['ERROR', 'Line 1 is 2 characters past 5']], [], [], 7, 3, 16, undefined, undefined, undefined]);
  const openCommit = () => page.evaluate(async () => {
    const body = document.querySelector('.pane-body'); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.attach(body); await window.committing.reload();
  });
  await openCommit();
  assert.deepEqual(await page.$eval('.rb-gitc-message', node => [node.classList.contains('rb-gitc-margin'), node.style.getPropertyValue('--rb-margin'), getComputedStyle(node).backgroundImage.startsWith('linear-gradient')]), [true, '20', true]);
  await page.focus('.rb-gitc-message'); await page.keyboard.type('Name the parts of the plan');
  assert.equal(await page.$eval('.rb-gitc-message', node => node.value), 'Name the parts of\nthe plan');
  assert.deepEqual(await page.$$eval('.rb-gitc-limit > span', list => list.map(node => [node.dataset.severity, node.textContent])), [['ERROR', 'Line 2 should be blank']]);
  // A margin that is off, and a window that opens with an empty message.
  Object.assign(settings, { showMargin: false, blankLine: false, wrap: false, clearMessage: true }); vscode.configurationChanged('rocketbrain.vcs.commit');
  await page.waitForFunction(() => !document.querySelector('.rb-gitc-message').classList.contains('rb-gitc-margin') && document.querySelector('.rb-gitc-limit').hidden);
  await page.keyboard.type(' of the whole house'); assert.equal((await page.$eval('.rb-gitc-message', node => node.value)).split('\n').length, 2);
  await page.waitForTimeout(1300); await openCommit(); assert.equal(await page.$eval('.rb-gitc-message', node => node.value), '');
  Object.assign(settings, { clearMessage: false }); await openCommit(); assert.match(await page.$eval('.rb-gitc-message', node => node.value), /^Name the parts/);
  assert.deepEqual(errors, []);
});
