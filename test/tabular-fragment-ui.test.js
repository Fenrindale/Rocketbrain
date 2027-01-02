'use strict';

// Two pages in a real browser: the table of a selected part of a text (src/db/tabular-file-vscode.js) and the boxes of SQL Generator (src/db/sql-generator-webview.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { pageSnapshot, webviewHtml } = require('../src/db/tabular-file-vscode');
const generator = require('../src/db/sql-generator-webview');
const { addRow, deleteRow, editCell, readFragment } = require('../src/db/tabular-file');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
async function pageOf(t, html) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 420 } }), errors = [], sent = []; page.on('pageerror', error => errors.push(error.stack || error.message)); page.on('console', item => { if (item.type() === 'error') errors.push(item.text()); }); t.after(() => assert.deepEqual(errors, []));
  await page.exposeFunction('__postToHost', message => { sent.push(message); }); await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {} }); }); await page.setContent(html);
  const last = async kind => { for (let turn = 0; turn < 100; turn++) { const found = sent.findLast(message => (message.kind ?? message.type) === kind); if (found) { sent.length = 0; return found; } await new Promise(resolve => setTimeout(resolve, 20)); } throw Error(`${kind} was not sent`); };
  return { page, sent, last, show: data => page.evaluate(value => window.dispatchEvent(new MessageEvent('message', { data: value })), data) };
}

test('the table of a part of a text has Add Row and Delete Row and no Save', { skip: runtime.skip, timeout: 60000 }, async t => {
  const model = readFragment('name,score\nAda,42\nBo,7', { name: 'console.sql (fragment)', delimiter: ',' }), { page, last, show } = await pageOf(t, webviewHtml('abc')), cells = () => page.locator('td textarea').evaluateAll(list => list.map(item => item.value)); await last('ready');
  await show(pageSnapshot(model, 0)); assert.equal(await page.locator('#filename').textContent(), 'console.sql (fragment)'); assert.deepEqual(await cells(), ['Ada', '42', 'Bo', '7']); assert.equal(await page.locator('#save').isVisible(), false); assert.deepEqual([await page.locator('#add').isDisabled(), await page.locator('#delete').isDisabled()], [false, true]);
  await page.locator('td textarea').nth(1).fill('43'); await page.locator('td textarea').nth(3).focus(); assert.deepEqual(await last('edit'), { kind: 'edit', row: 0, column: 1, value: '43' }); editCell(model, 0, 1, '43'); await show({ kind: 'changed', isFragment: true }); assert.equal(await page.locator('#status').textContent(), 'Written into the text'); assert.equal(await page.locator('#save').isVisible(), false);
  await page.locator('#add').click(); assert.deepEqual(await last('addRow'), { kind: 'addRow', row: 2 }); const row = addRow(model, 2); await show({ ...pageSnapshot(model, 0), row }); assert.deepEqual(await cells(), ['Ada', '43', 'Bo', '7', '', '']); assert.equal(await page.evaluate(() => [...document.querySelectorAll('td textarea')].indexOf(document.activeElement)), 4, 'the new row has the caret');
  await page.locator('td textarea').first().focus(); await page.locator('#delete').click(); assert.deepEqual(await last('deleteRow'), { kind: 'deleteRow', row: 0 }); deleteRow(model, 0); await show({ ...pageSnapshot(model, 0), row: 0 }); assert.deepEqual(await cells(), ['Bo', '7', '', '']);
  await show({ ...pageSnapshot({ ...model, readOnly: true }, 0), note: 'The text is closed' }); assert.deepEqual([await page.locator('#add').isDisabled(), await page.locator('#delete').isDisabled(), await page.locator('#status').textContent(), await page.locator('td textarea').count()], [true, true, 'The text is closed', 0]);
});

test('SQL Generator sends its boxes and turns off what an engine does not have', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { page, last, show } = await pageOf(t, generator.webviewHtml({ cspSource: 'https://rocketbrain.test' })), options = { mode: 'create', qualify: 'auto', place: 'column', ifExists: false, cascade: false, surrogate: false, reformat: false }, can = { modes: ['create', 'truncate', 'drop'], place: true, after: false, surrogate: true, reformat: true };
  await show({ type: 'state', options, can, text: 'create table a', ready: true }); for (const id of ['surrogate', 'reformat']) { await page.locator(`#${id}`).check(); assert.deepEqual(await last('option'), { type: 'option', key: id, value: true }); }
  assert.deepEqual(await page.locator('#place option').evaluateAll(list => list.map(item => [item.value, item.disabled])), [['column', false], ['table', false], ['after', true]]); assert.equal(await page.locator('#regenerate').isDisabled(), true);
  await show({ type: 'state', options: { ...options, reformat: true }, can: { ...can, surrogate: false, reformat: false }, text: '', ready: true }); assert.deepEqual([await page.locator('#surrogate').isDisabled(), await page.locator('#surrogate').isChecked(), await page.locator('#reformat').isDisabled(), await page.locator('#reformat').isChecked()], [true, false, true, true]);
});
