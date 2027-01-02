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

async function output(t) {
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
  t.after(() => assert.deepEqual(errors, []));
  return { page, results, sent: () => delivery };
}

test('a SQLite plan shows Operation, Params and Raw Desc, the properties of a step and the program in Raw', { skip: runtime.skip, timeout: 45000 }, async t => {
  const { page, results, sent } = await output(t);
  await results.publishQueryPlan(planOf("SELECT b.label, r.note FROM rel_item r JOIN rel_box b ON b.id = r.box_id WHERE r.note = 'z' ORDER BY b.label"),
    { sourceUri: 'file:/console_18.sql', clientLabel: 'console_18 [second.sqlite]', sourceLabel: 'second.sqlite' });
  await sent();
  await page.locator('#database-plan-operations').waitFor();
  const visible = locator => locator.evaluateAll(list => list.filter(item => getComputedStyle(item).display !== 'none').map(item => item.textContent.trim()));
  assert.deepEqual(await visible(page.locator('.database-plan-table-header > span')), ['Operation', 'Params', 'Raw Desc']);
  const rows = await page.locator('#database-plan-tree li').evaluateAll(list => list.map(row => [...row.children].map(cell => cell.textContent.trim())));
  assert.deepEqual(rows, [['▾Select', '', ''], ['Full Scan', 'table: r;', 'SCAN r'], ['Index Scan', 'table: b;', 'SEARCH b USING INTEGER PRIMARY KEY (rowid=?)'], ['Order By', '', 'USE TEMP B-TREE FOR ORDER BY']]);
  assert.deepEqual(await page.locator('#database-plan-tree li').evaluateAll(list => list.map(row => row.querySelector('svg')?.dataset.shape ?? '')), ['select', 'table', 'table', ''], 'a picture for the answer and for what reads tables');
  const properties = () => page.locator('#database-plan-details tbody tr').evaluateAll(list => list.map(row => [...row.children].map(cell => cell.textContent)));
  assert.deepEqual(await properties(), [['Operation', 'select']]);
  assert.equal(await page.locator('#database-plan-details strong').isHidden(), true);
  await page.locator('#database-plan-tree li', { hasText: 'Full Scan' }).click();
  assert.deepEqual(await properties(), [['Operation', 'full scan'], ['Table', 'r'], ['SCAN r', '']]);
  assert.equal(await page.locator('#database-plan-copy').isDisabled(), true);
  assert.equal(await page.locator('#database-plan-flame-toggle').getAttribute('title'), 'Flame Graph (No suitable columns)');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'sqlite-plan-tree.png') });

  await page.locator('#database-plan-raw-toggle').click();
  assert.deepEqual(await page.locator('#database-plan-raw thead th').allTextContents(), ['', 'addr', 'opcode', 'p1', 'p2', 'p3', 'p4', 'p5', 'comment']);
  const cells = page.locator('#database-plan-raw tbody tr').first().locator('td'); assert.deepEqual((await cells.allTextContents()).slice(0, 2), ['0', 'Init']);
  // The cell with the caret goes with the arrows and with a click, and its text is what Copy takes.
  const at = () => page.evaluate(() => { const cell = document.activeElement; return [cell.parentElement.rowIndex, cell.cellIndex]; });
  await cells.nth(1).click(); assert.deepEqual(await at(), [1, 2]); for (const key of ['ArrowDown', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) await page.keyboard.press(key); assert.deepEqual(await at(), [2, 1]); await page.keyboard.press('End'); assert.deepEqual(await at(), [2, 8]); await page.keyboard.press('Control+Home'); assert.deepEqual(await at(), [1, 1]); await page.keyboard.press('ArrowUp'); assert.deepEqual(await at(), [1, 1]);
  await cells.nth(1).click(); assert.equal(await page.evaluate(() => { const event = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(event); return event.clipboardData.getData('text/plain'); }), 'Init');
  assert.deepEqual(await page.locator('#database-plan-inner-tabs [role=tab]').allTextContents(), ['Operations Tree', 'Raw']);
  assert.equal(await page.locator('#database-plan-raw-toggle').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#database-plan-raw-toggle').textContent(), 'Raw');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'sqlite-plan-raw.png') });
});

test('H2 EXPLAIN displays one multiline PLAN cell and ordinary results keep single-line rows', { skip: runtime.skip, timeout: 45000 }, async t => {
  const { page, results, sent } = await output(t);
  const plan = 'SELECT\n    "N"\nFROM "PUBLIC"."QA_RULES"\n    /* scanCount: 2 */\nORDER BY 1\n/* ' + 'x'.repeat(110) + ' */';
  for (const [dialect, sql, expanded] of [['h2', 'EXPLAIN ANALYZE SELECT n FROM qa_rules', true],
    ['h2', '-- test\n/* note */ EXPLAIN SELECT 1', true],
    ['h2', '/* EXPLAIN */ select title as plan from books', false], ['generic', 'EXPLAIN SELECT 1', false]]) {
    const id = results.begin(sql, 'shop', { dialect });
    results.finish(id, { columns: ['PLAN'], rows: [[plan]], rowCount: 1, durationMs: 1, affectedRows: 0 });
    await sent();
    const cell = page.locator('#grid td[data-result-cell]');
    await cell.waitFor({ timeout: 3500 });
    assert.equal(await cell.textContent(), expanded ? plan : plan.replaceAll('\n', '⏎'));
    assert.equal(await cell.evaluate(e => e.offsetHeight > 60), expanded);
    if (expanded) assert.ok(await cell.evaluate(e => e.offsetWidth > 360 && e.scrollWidth <= e.clientWidth + 1));
  }
});

test('MySQL console TREE uses the original estimates, timings, properties and EXPLAIN cell', { skip: runtime.skip, timeout: 45000 }, async t => {
  const { consoleTree } = require('../src/db/explain-plan');
  const { page, results, sent } = await output(t);
  for (const measured of [false, true, false]) {
    const suffix = '  (cost=0.45 rows=2)' + (measured ? ' (actual time=0.12..0.34 rows=2 loops=1)' : '');
    const raw = `-> Sort: shelf.title${suffix}\n    -> Filter: (shelf.id > 1)${suffix}\n        -> Table scan on shelf${suffix}\n`;
    const plan = consoleTree({ raw, measured, engine: 'mysql', version: '8.4', database: 'books', format: 'tree' });
    await results.publishQueryPlan(plan, { clientLabel: 'library' });
    await sent();
    await page.locator('#database-plan-operations').waitFor();
    const headings = await page.locator('.database-plan-table-header span').allTextContents();
    assert.deepEqual(headings, measured ? ['Operation', 'Params', 'Rows', 'Actual Rows', 'Total Cost', 'Actual Total Time', 'Startup Cost', 'Actual Startup Time', 'Raw Desc'] :
      ['Operation', 'Params', 'Rows', 'Total Cost', 'Startup Cost', 'Raw Desc']);
    const rows = page.locator('#database-plan-tree li');
    assert.equal(await rows.count(), 4);
    assert.deepEqual(await rows.last().locator(':scope > span').allTextContents(),
      ['Full Scan (Table scan)', 'table: shelf;', '2', ...measured ? ['2', '0.45', '0.34', '', '0.12'] : ['0.45', ''], '']);
    await rows.last().click();
    assert.match(await page.locator('#database-plan-details').textContent(), /Tableshelf/);
    await page.locator('#database-plan-raw-toggle').click();
    assert.deepEqual([await page.locator('#database-plan-raw th').allTextContents(), await page.locator('#database-plan-raw td').allTextContents()], [['', 'EXPLAIN', ''], [raw]]);
  }
});

test('PostgreSQL Query Plan switches estimated and measured columns and preserves long Raw lines', { skip: runtime.skip, timeout: 45000 }, async t => {
  const { consolePlan } = require('../src/db/postgresql-console-plan');
  const { page, results, sent } = await output(t);
  const line = 'Index Scan using item_pkey on item  (cost=0.15..8.17 rows=1 width=78)';
  for (const measured of [false, true, false]) {
    const raw = (measured ? '\n'.repeat(5010) : '') + JSON.stringify([{ Plan: { 'Node Type': 'Index Scan', 'Relation Name': 'item', 'Index Name': 'item_pkey',
      'Plan Rows': 1, 'Startup Cost': 0.15, 'Total Cost': 8.17, 'Index Cond': '(id = 7)',
      ...(measured && { 'Actual Rows': 0, 'Actual Total Time': 0.03, 'Actual Startup Time': 0.02 }) },
    ...(measured && { 'Execution Time': 0.1 }) }]);
    await results.publishQueryPlan(consolePlan(raw, { measured, lines: measured ? undefined : [line] }), { clientLabel: 'sales' });
    await sent();
    await page.locator('#database-plan-operations').waitFor();
    const headings = await page.locator('.database-plan-table-header span').allTextContents();
    assert.deepEqual(headings, measured ? ['Operation', 'Params', 'Rows', 'Actual Rows', 'Total Cost', 'Actual Total Time', 'Startup Cost', 'Actual Startup Time', 'Raw Desc'] :
      ['Operation', 'Params', 'Rows', 'Total Cost', 'Startup Cost', 'Raw Desc']);
    const row = page.locator('#database-plan-tree li').last();
    assert.deepEqual(await row.locator(':scope > span').allTextContents(), ['Index Scan', 'table: item; index: item_pkey;', '1',
      ...measured ? ['0', '8.17', '0.03', '0.15', '0.02'] : ['8.17', '0.15'], 'Index Cond: (id = 7)']);
    await row.click();
    assert.match(await page.locator('#database-plan-details').textContent(), /Indexitem_pkey/);
    await page.locator('#database-plan-raw-toggle').click();
    assert.deepEqual([await page.locator('#database-plan-raw th').allTextContents(), await page.locator('#database-plan-raw td').allTextContents()], [['', 'QUERY PLAN', ''], [measured ? raw : line]]);
  }
});
