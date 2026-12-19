'use strict';

// The Commit tool window shown again in the same pane reads what changed while it was out of the page
// (docs/desktop-03900-module-settings.md).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { repository } = require('./helpers/git-repository');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime();

test('the Commit tool window reads the changes made while its pane was out of the page', { skip: runtime.skip, timeout: 120000 }, async t => {
  const repo = await repository(t);
  await fs.writeFile(path.join(repo.root, 'notes.txt'), 'one\n');
  repo.git('add', 'notes.txt'); repo.git('commit', '-q', '-m', 'Start');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root: repo.root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  const rows = () => page.$$eval('.rb-gitc-page .rb-gitw-row .rb-gitw-text', nodes => nodes.map(node => node.textContent));
  const until = async check => { for (let i = 0; i < 100; i++) { if (await check()) return; await page.waitForTimeout(100); } throw Error('timed out'); };
  await until(async () => (await rows()).includes('Changes'));
  assert.ok(!(await rows()).includes('notes.txt'));
  // Another tool window takes the pane: the pane body leaves the page while the file changes.
  await page.evaluate(() => { const body = document.querySelector('.pane-body'); window.parked = { body, parent: body.parentElement }; body.remove(); });
  await fs.writeFile(path.join(repo.root, 'notes.txt'), 'two\n');
  await page.evaluate(() => window.committing.changed({ what: 'changes' }));
  await page.evaluate(() => { window.parked.parent.append(window.parked.body); window.committing.attach(window.parked.body); });
  await until(async () => (await rows()).includes('notes.txt'));
});
