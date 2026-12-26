'use strict';

// Letters typed right after Ctrl+E belong to Recent Files, also while it still asks the disk for the files.
const assert = require('node:assert/strict');
const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const { workbenchBundle } = require('./helpers/code-oss-bundle');

const runtime = browserRuntime();
test('letters typed before the popup is there narrow its rows and do not reach the editor', { skip: runtime.skip || false }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<!doctype html><main style="position:relative;width:900px;height:600px"><textarea id="editor"></textarea></main>');
  await page.addScriptTag({ content: await workbenchBundle("export { lettersBeforeRecentFiles, showRecentFiles } from './rocketbrainRecentFiles';") });
  await page.evaluate(() => {
    const row = label => ({ label, icon: 'file', open() { window.opened = label; } }), editor = document.getElementById('editor'); editor.focus(); window.keys = [];
    window.addEventListener('keydown', event => window.keys.push(event.key));
    window.early = made.lettersBeforeRecentFiles(window);
    window.show = () => { const typed = window.early(); made.showRecentFiles(document.querySelector('main'), { tools: [row('Commit')], files: [row('Report.java'), row('Calc.java'), row('Case.java')], edited: [], editedOnly: false, typed, locations() {} }); };
  });
  await page.keyboard.type('ca'); await page.keyboard.press('Control+l');
  assert.deepEqual(await page.evaluate(() => [document.getElementById('editor').value, window.keys]), ['', ['Control', 'l']], 'keys that are no letters go on as before');
  await page.evaluate(() => window.show()); await page.keyboard.type('l');
  assert.deepEqual(await page.locator('.rb-switcher-files .rb-switcher-row').evaluateAll(rows => rows.map(row => row.getAttribute('aria-label'))), ['Calc.java']);
  assert.equal(await page.locator('.rb-recent-files-search').innerText(), 'cal');
  await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => window.opened), 'Calc.java');
  await page.keyboard.type('x'); assert.equal(await page.locator('#editor').inputValue(), 'x', 'the keys go to the editor again'); assert.deepEqual(errors, []);
});
