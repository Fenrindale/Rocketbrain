'use strict';

// What the toolbars of a result look like in a page: every drawing stands in the middle of its button, and the names and keywords of WHERE
// and ORDER BY have a colour of their own in a theme that draws the icons of keywords like plain text, as the standard ones do. So have the
// keywords of the statement that Full-Text Search shows, which stands in the workbench.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), PLAIN = 'rgb(191, 191, 191)', KEYWORD = 'rgb(197, 134, 192)';
const THEME = { foreground: PLAIN, 'editor-foreground': PLAIN, 'symbolIcon-keywordForeground': PLAIN, 'debugTokenExpression-name': KEYWORD, 'debugTokenExpression-string': 'rgb(206, 145, 120)', 'debugTokenExpression-number': 'rgb(181, 206, 168)' };

async function opened(t, { liveTable = false } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1500, height: 520 } }), errors = [], uri = (root, ...parts) => path.posix.join(root, ...parts); page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const asset = route.request().url().split('/').at(-1); if (!['results.js', 'results.css'].includes(asset)) return route.abort();
    return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
  });
  const host = new ResultsView({ Uri: { joinPath: uri }, workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback }) } }, { extensionUri: '/virtual/rocketbrain', subscriptions: [] });
  const view = { webview: { cspSource: 'https://rocketbrain.test', html: '', asWebviewUri: value => `https://rocketbrain.test/${path.posix.basename(value)}` } };
  host.buildWebview(view, 'output', !liveTable, liveTable);
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage() {}, getState: () => undefined, setState() {} }); });
  await page.setContent(view.webview.html, { waitUntil: 'networkidle' });
  await page.evaluate(theme => { for (const [name, value] of Object.entries(theme)) document.documentElement.style.setProperty(`--vscode-${name}`, value); }, THEME);
  const id = 1, show = more => page.evaluate(data => window.dispatchEvent(new MessageEvent('message', { data })), { type: 'results', selectedResultId: id, workspaceTrusted: true, dataEditorPreferences: host.dataEditorPreferences(),
    history: [{ id, state: 'done', sourceLabel: 'Fixture', hasQueryEditor: true, chart: { revision: 1 }, result: { columns: ['n', 'label'], rows: [[1, 'one'], [2, 'two']], rowCount: 2 }, ...liveTable && { surface: 'table', tableQuery: { where: '', order: '', sort: [] } }, ...more }] });
  await show();
  /** The buttons on show with a drawing, and how far its middle is from theirs. */
  const drawn = () => page.evaluate(() => [...document.querySelectorAll('button')].filter(button => button.querySelector(':scope > svg:not(.result-text-sign)') && button.getClientRects().length).map(button => {
    const middle = item => { const { left, right, top, bottom } = item.getBoundingClientRect(); return [(left + right) / 2, (top + bottom) / 2]; }, [x, y] = middle(button), [left, top] = middle(button.querySelector('svg'));
    return { id: button.id, across: Math.abs(left - x), down: Math.abs(top - y) };
  }));
  return { page, errors, show, drawn };
}
function isCentred(found, wanted) {
  for (const id of wanted) assert.ok(found.some(item => item.id === id), `${id} is on show`);
  assert.deepEqual(found.filter(item => item.across > 0.51 || item.down > 0.51), []);
}

test('the drawings stand in the middle of the buttons of a result, of Output and of the side panel', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { page, errors, drawn } = await opened(t);
  isCentred(await drawn(), ['output-reload', 'output-find', 'result-columns', 'export', 'focus-query-editor', 'database-output-options', 'database-output-hide']);
  // The tab of a result has its sign before its name.
  assert.deepEqual(await page.locator('#query-result-1').evaluate(tab => [tab.firstChild.matches('svg.result-text-sign'), tab.textContent]), [true, 'Result 1×']);
  await page.locator('#grid tbody td[data-result-cell]').first().click();
  await page.locator('#output-record').click();
  isCentred(await drawn(), ['side-panel-options', 'side-panel-hide']);
  await page.locator('#side-tab-value').click();
  isCentred(await drawn(), ['side-panel-wrap']);
  // A sign that is a word is written once: by itself in the toolbar, as its sign in the side panel.
  const written = await page.evaluate(() => ['output-ddl', 'output-extractor', 'side-panel-expression'].map(id => { const button = document.getElementById(id); return [button.textContent, getComputedStyle(button, '::before').content, getComputedStyle(button).fontSize]; }));
  assert.deepEqual(written, [['DDL', 'none', '11px'], ['CSV ▾', 'none', '11px'], ['', '"ƒx"', '0px']]);
  await page.locator('#database-output-show-output').click();
  isCentred(await drawn(), ['database-output-cancel', 'database-output-restore-layout', 'database-output-soft-wrap', 'database-output-scroll-end', 'database-output-print', 'database-output-clear']);
  assert.deepEqual(errors, []);
});

test('WHERE and ORDER BY: the history and the cross in the middle, the names and the keywords in their colour', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { page, errors, show, drawn } = await opened(t, { liveTable: true }), colour = selector => page.evaluate(one => getComputedStyle(document.querySelector(one)).color, selector), name = 'label[for="table-where"]';
  isCentred(await drawn(), ['output-reload', 'export', 'table-where-history', 'table-order-history']);
  assert.notEqual(await colour(name), KEYWORD, 'the name of an empty field is grey');
  await show({ tableQuery: { where: "n > 5 and label like 'a%'", order: '', sort: [] } });
  isCentred(await drawn(), ['table-where-clear']);
  assert.equal(await colour(name), KEYWORD);
  const words = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#table-where + span span span')].map(piece => [piece.textContent, getComputedStyle(piece).color])));
  assert.deepEqual([words.and, words.like, words['5'], words["'a%'"], words['>']], [KEYWORD, KEYWORD, THEME['debugTokenExpression-number'], THEME['debugTokenExpression-string'], PLAIN]);
  assert.deepEqual(errors, []);
});

test('the keywords of the statement in Full-Text Search have the colour of code, in a dark and in a light theme', { skip: runtime.skip, timeout: 60000 }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(), css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  await page.setContent('<div class="monaco-workbench rb-workbench"><pre class="rb-fts-preview"><span class="rb-fts-keyword">SELECT</span><span class="rest"> t.*</span></pre></div>');
  await page.addStyleTag({ content: css });
  const colours = kind => page.evaluate(([kind, theme]) => {
    const workbench = document.querySelector('.monaco-workbench'); workbench.classList.toggle('vs', kind === 'vs');
    for (const [name, value] of Object.entries(theme)) workbench.style.setProperty(`--vscode-${name}`, value);
    return ['.rb-fts-keyword', '.rest'].map(name => getComputedStyle(document.querySelector(name)).color);
  }, [kind, THEME]);
  assert.deepEqual([await colours('vs-dark'), await colours('vs')], [['rgb(86, 156, 214)', PLAIN], ['rgb(0, 0, 255)', PLAIN]]);
});
