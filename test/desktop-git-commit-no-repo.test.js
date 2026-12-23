'use strict';

// The Commit tool window left open from a Git project stays quiet in a project without Git (docs/desktop-03890-git-cherry-pick-state.md).
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { openGitWindow } = require('./helpers/git-window-page');

const runtime = browserRuntime();

test('the Commit tool window tells nothing in a project without Git', { skip: runtime.skip, timeout: 120000 }, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-no-git-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }));
  await fs.writeFile(path.join(root, 'notes.txt'), 'one\n');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  const opened = await openGitWindow(page, { root }); t.after(() => { opened.extension.dispose(); assert.deepEqual(errors, []); });
  await page.evaluate(() => {
    const body = document.querySelector('.pane-body'), title = document.querySelector('.rb-tool-header-options');
    window.shown.header(title, false); for (const child of [...body.children]) child.remove();
    window.committing = gitw.createGitCommitWindow(window.host, window.shown); window.committing.header(title, true); window.committing.attach(body);
  });
  await page.evaluate(() => window.committing.changed({ what: 'changes' }));
  await page.waitForTimeout(1500);
  assert.deepEqual(await page.evaluate(() => window.notes), []);
});
