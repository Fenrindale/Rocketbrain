'use strict';

// The first letter of an input method in a grid that stands in the web view frame of Code OSS, as in the program: the frame hears every key too
// and passes it to the window. Needs a checkout of the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, runtime = browserRuntime();
const real = { skip: checkout ? runtime.skip ?? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS', timeout: 60000 };

test('a word of an input method begins in the chosen cell of a grid in the frame of Code OSS', real, async t => {
  const { openWebview } = require('./helpers/webview-frame'), none = () => ({ dispose() {} });
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true, args: ['--site-per-process'] }); t.after(() => browser.close());
  const assets = Object.fromEntries(['results.js', 'results.css'].map(name => [name, fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8')]));
  let receive, view, html = '';
  const webview = { cspSource: 'https://assets.test', get html() { return html; }, set html(value) { html = value; }, asWebviewUri: uri => `https://assets.test/${path.posix.basename(uri)}`,
    onDidReceiveMessage: listener => { receive = listener; return none(); }, postMessage: async message => view?.page.evaluate(sent => window.toPage(sent), message) };
  const vscode = { Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) }, ViewColumn: { Active: 1 }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: none },
    window: { state: { focused: true }, showErrorMessage: message => assert.fail(message), createWebviewPanel: () => ({ visible: true, onDidDispose() {}, webview }) } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, { editAction: async () => {} }), query = { page: 0, pageSize: 25, sort: [], filters: [] };
  const id = host.beginLiveTable({ key: 'cities', table: 'cities', schema: 'main', kind: 'table', sql: 'SELECT t.* FROM cities t', source: 'fixture', dialect: 'sqlite', pager: {} });
  host.finish(id, { columns: ['id', 'city'], rows: [[1, 'Seoul'], [2, 'Busan']], rowCount: 2, durationMs: 1, browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
    edit: { direct: true, table: 'cities', modelId: 'm', rowIds: ['one', 'two'], canEdit: true, columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true }, { name: 'city', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }], query } }, undefined, { connected: true, autocommit: true, readOnly: false });
  view = await openWebview(browser, checkout, html, { assets, fromPage: message => receive(message) });
  const { page, frame } = view, client = await page.context().newCDPSession(page), compose = text => client.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  host.send();
  const cell = row => frame.locator(`#grid tbody tr:nth-child(${row}) td:nth-child(3)`), editor = frame.locator('.inline-cell-input');
  await cell(1).click();
  for (const text of ['ㅅ', '서']) { await compose(text); assert.equal(await editor.inputValue(), text); }
  await client.send('Input.insertText', { text: '서' });
  await compose('ㅇ'); await compose('울'); await client.send('Input.insertText', { text: '울' });
  assert.equal(await editor.inputValue(), '서울');
  await page.keyboard.press('Enter');
  assert.deepEqual([await cell(1).textContent(), await cell(2).textContent(), await editor.count()], ['서울', 'Busan', 0]);
  assert.equal(await frame.evaluate(() => document.activeElement.closest('td').textContent), 'Busan');
  // The keys that the browser does itself in a field have nothing to do in the empty one, and the window does not do them either.
  for (const key of ['Control+z', 'Control+Shift+z', 'Control+a']) await page.keyboard.press(key);
  await page.waitForTimeout(100);
  assert.deepEqual([await editor.count(), await cell(1).textContent()], [0, '서울']);
  assert.deepEqual(await page.evaluate(() => window.waiting), []);
  assert.deepEqual(view.errors.filter(text => !/ERR_FAILED/u.test(text)), []);
});
