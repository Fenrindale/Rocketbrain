'use strict';

// The Query Plan tab of Database Output with a SQLite plan, in the real page of the results view: Operation, Params and Raw Desc,
// the properties of the chosen step, and Raw with the program of EXPLAIN. The plan comes from a SQLite database in memory.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { ResultsView } = require('../src/results');
const { sqlitePlanStatement, sqlitePlanReport } = require('../src/db/sqlite-plan');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

function planOf(sql) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE rel_box (id INTEGER PRIMARY KEY, label TEXT); CREATE TABLE rel_item (id INTEGER PRIMARY KEY, box_id INTEGER, note TEXT);');
  const { text, word } = sqlitePlanStatement(sql);
  const steps = db.prepare(`EXPLAIN QUERY PLAN ${text}`); steps.setReturnArrays(true);
  const program = db.prepare(`EXPLAIN ${text}`); program.setReturnArrays(true);
  const report = sqlitePlanReport({ word, steps: steps.all(), program: { columns: program.columns().map(column => column.name), rows: program.all() } });
  db.close();
  return report;
}

test('a SQLite plan shows Operation, Params and Raw Desc, the properties of a step and the program in Raw', { skip: runtime.skip, timeout: 45000 }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1250, height: 520 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack || error.message));
  await page.route('**/*', async route => {
    const name = route.request().url().split('/').at(-1);
    if (name === 'results.js' || name === 'results.css') {
      await route.fulfill({ contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
    } else await route.abort();
  });
  let receive, delivery = Promise.resolve();
  const vscode = {
    Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: () => ({ dispose() {} }) },
    commands: { executeCommand: async () => undefined },
    window: { onDidChangeActiveTextEditor: () => ({ dispose() {} }), showErrorMessage(message) { assert.fail(message); } },
  };
  const results = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, { querySessionForEditor: () => 'session-a' });
  const view = { visible: true, show() {}, onDidDispose() {}, webview: {
    cspSource: 'https://rocketbrain.test', asWebviewUri: uri => 'https://rocketbrain.test/' + path.posix.basename(uri),
    onDidReceiveMessage(handler) { receive = handler; return { dispose() {} }; },
    postMessage(message) { delivery = delivery.then(() => page.evaluate(data => window.dispatchEvent(new MessageEvent('message', { data })), message)); return delivery; },
  } };
  results.resolveWebviewView(view);
  await page.exposeFunction('__postToHost', message => receive(message));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {} }); });
  await page.setContent(view.webview.html, { waitUntil: 'networkidle' });
  await delivery;

  await results.publishQueryPlan(planOf("SELECT b.label, r.note FROM rel_item r JOIN rel_box b ON b.id = r.box_id WHERE r.note = 'z' ORDER BY b.label"),
    { sourceUri: 'file:/console_18.sql', clientLabel: 'console_18 [second.sqlite]', sourceLabel: 'second.sqlite' });
  await delivery;
  await page.locator('#database-plan-operations').waitFor();
  const visible = locator => locator.evaluateAll(list => list.filter(item => getComputedStyle(item).display !== 'none').map(item => item.textContent.trim()));
  assert.deepEqual(await visible(page.locator('.database-plan-table-header > span')), ['Operation', 'Params', 'Raw Desc']);
  const rows = await page.locator('#database-plan-tree li').evaluateAll(list => list.map(row => [...row.children].map(cell => cell.textContent.trim())));
  assert.deepEqual(rows, [['▾Select', '', ''], ['Full Scan', 'table: r;', 'SCAN r'], ['Index Scan', 'table: b;', 'SEARCH b USING INTEGER PRIMARY KEY (rowid=?)'], ['Order By', '', 'USE TEMP B-TREE FOR ORDER BY']]);
  const properties = () => page.locator('#database-plan-details tbody tr').evaluateAll(list => list.map(row => [...row.children].map(cell => cell.textContent)));
  assert.deepEqual(await properties(), [['Operation', 'select']]);
  assert.equal(await page.locator('#database-plan-details strong').isHidden(), true);
  await page.locator('#database-plan-tree li', { hasText: 'Full Scan' }).click();
  assert.deepEqual(await properties(), [['Operation', 'full scan'], ['Table', 'r'], ['SCAN r', '']]);
  assert.equal(await page.locator('#database-plan-copy').isDisabled(), true);
  assert.equal(await page.locator('#database-plan-flame-toggle').getAttribute('title'), 'Flame Graph (No suitable columns)');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'sqlite-plan-tree.png') });

  await page.locator('#database-plan-raw-toggle').click();
  const raw = await page.locator('#database-plan-raw').textContent();
  assert.match(raw.split('\n')[0], /^addr\s+opcode\s+p1\s+p2\s+p3\s+p4\s+p5\s+comment$/u);
  assert.match(raw, /\n\d+\s+Init\b/u);
  assert.deepEqual(await page.locator('#database-plan-inner-tabs [role=tab]').allTextContents(), ['Operations Tree', 'Raw']);
  assert.equal(await page.locator('#database-plan-raw-toggle').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#database-plan-raw-toggle').textContent(), 'Raw');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'sqlite-plan-raw.png') });
  assert.deepEqual(errors, []);
});
