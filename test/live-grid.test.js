'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { LiveGrid } = require('../src/live-grid');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

const SCHEMA = `CREATE TABLE crate(id INTEGER PRIMARY KEY, label TEXT, weight REAL DEFAULT 1.5); INSERT INTO crate VALUES (1,'pears',2),(2,'plums',3),(3,'figs',4);
  CREATE TABLE loose(a INTEGER, b TEXT); INSERT INTO loose VALUES (1,'x'),(1,'x'),(2,NULL);
  CREATE TABLE strict_one(id INTEGER PRIMARY KEY, name TEXT NOT NULL); INSERT INTO strict_one VALUES (1,'a')`;

/** A console on a real SQLite file with its results, as the workbench puts them together. */
async function consoleOf(t, answers = []) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-live-grid-')), file = path.join(folder, 'grid.sqlite');
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  db.close();
  const service = new LiveConsoleService(createSqliteSource({ file }));
  t.after(async () => { await service.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  await service.openSession('a', { readOnly: false });
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, env: { clipboard: { writeText: async () => {} } },
    commands: { executeCommand: async () => {} }, window: { showErrorMessage: message => { throw Error(message); }, showWarningMessage: async () => undefined }, workspace: { isTrusted: true } };
  const asked = [], opened = [];
  let grid;
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, {
    editAction: (id, message) => grid.handle(id, message), resultPaged: id => grid.rebind(id), leaveGridChanges: id => grid.leaveChanges(id),
    canOpenDefinition: record => grid.canOpenDefinition(record.id), openDefinition: record => grid.openDefinition(record.id) });
  grid = new LiveGrid({ results: host, withSession: (id, action) => action(id, service), ask: async () => { asked.push(1); return answers.shift() ?? false; } });
  const run = async sql => {
    const console = { service, sessionId: 'a', dialect: 'sqlite', sql, current() {}, openDefinition: object => { opened.push(object); } };
    const id = host.begin(sql, 'grid.sqlite', { readOnly: false, outputSchema: 'main', queryEditor: { uri: 'file:///console.sql', profileSessionId: 'a' },
      fetchPage: async (skipRows, maxRows) => { const page = await service.query(sql, { sessionId: 'a', skipRows, maxRows }); await grid.describe(console, page); return page; } });
    const result = await service.query(sql, { sessionId: 'a', maxRows: 500 });
    await grid.describe(console, result);
    host.finish(id, result);
    grid.bind(id, console);
    return host.history.find(record => record.id === id);
  };
  const read = async sql => (await service.query(sql, { sessionId: 'a' })).rows.map(row => row.map(value => value === null ? null : String(value)).join('|'));
  const send = (record, type, changes, more) => grid.handle(record.id, { type, requestId: 'r' + Math.random(), draftRevision: 1, ...(changes && { changes: { updates: [], inserts: [], deletes: [], ...changes } }), ...more });
  const output = () => host.databaseOutput.snapshot().map(entry => [entry.sql, entry.error ?? (entry.affectedRows ?? null)]);
  return { service, host, grid, vscode, run, read, send, asked, opened, output };
}

test('the rows of one table can be changed, those of an expression or a join cannot', async t => {
  const { run, host, opened } = await consoleOf(t);
  const plain = await run('select * from crate');
  assert.equal(plain.result.edit.canEdit, true);
  assert.equal(plain.tableLabel, 'main.crate');
  assert.deepEqual(plain.result.edit.columns.map(column => [column.name, column.kind, column.primaryKey]), [['id', 'integer', true], ['label', 'text', false], ['weight', 'float', false]]);
  assert.equal((await run('select distinct label from crate')).result.edit.canEdit, true);
  const counted = await run('select label, count(*) from crate group by label');
  assert.equal(counted.result.edit, undefined);
  assert.equal(counted.tableLabel, undefined);
  const joined = await run('select c.label, l.b from crate c join loose l on l.a = c.id');
  assert.deepEqual([joined.result.edit.canEdit, joined.tableLabel], [false, undefined]);
  // DDL opens the one table behind the rows.
  assert.deepEqual([plain, counted, joined].map(record => host.webviewRecord(record).canOpenTableDdl), [true, undefined, undefined]);
  await host.openDefinition(plain);
  assert.deepEqual(opened, [{ schema: 'main', name: 'crate' }]);
});

test('Submit deletes, updates and inserts as one unit and reads the rows again', async t => {
  const { run, read, send, output } = await consoleOf(t);
  const record = await run('select * from crate order by id'), [one, two] = record.result.edit.rowIds, model = record.result.edit.modelId;
  const changes = { updates: [{ rowId: one, values: { label: { kind: 'value', text: "it's" } } }], deletes: [two], inserts: [{ values: { label: { kind: 'value', text: 'new' } } }] };
  await send(record, 'reviewChanges', changes);
  assert.match(record.review.text, /^DELETE\nFROM crate\nWHERE id = 2;\n\nUPDATE crate\nSET label = 'it''s'\nWHERE id = 1;\n\nINSERT INTO crate \(id, label\)\nVALUES \(null, 'new'\);\s*$/u);
  assert.deepEqual(await read('select count(*) from crate where id = 2'), ['1']);
  await send(record, 'draftChanged', undefined, { modelId: model, count: 3 });
  assert.equal(record.hasDraft, true);
  await send(record, 'applyChanges', changes);
  assert.deepEqual([record.gridError, record.hasDraft, record.review, record.editBusy], [undefined, false, undefined, false]);
  assert.deepEqual(await read('select id, label, weight from crate order by id'), ["1|it's|2.0", '3|figs|4.0', '4|new|1.5']);
  assert.notEqual(record.result.edit.modelId, model);
  assert.equal(record.result.rows.length, 3);
  assert.deepEqual(output().map(([sql]) => sql), ['select * from crate order by id', 'DELETE FROM crate WHERE id = 2', "UPDATE crate SET label = 'it''s' WHERE id = 1",
    "INSERT INTO crate (id, label) VALUES (null, 'new')", 'select * from crate order by id']);
});

test('a refused change leaves the table alone and names its row', async t => {
  const { run, read, send, service } = await consoleOf(t);
  const named = await run('select * from strict_one');
  await send(named, 'submitChanges', { updates: [{ rowId: named.result.edit.rowIds[0], values: { name: { kind: 'null' } } }], inserts: [] });
  assert.match(named.gridError.message, /NOT NULL/u);
  assert.match(named.gridError.details, /UPDATE strict_one\nSET name = NULL/iu);
  assert.deepEqual(named.gridError.rows, [{ rowId: named.result.edit.rowIds[0], insert: undefined, kind: 'update' }]);
  assert.equal(named.gridError.focus, true);
  const loose = await run('select * from loose');
  await send(loose, 'submitChanges', { deletes: [loose.result.edit.rowIds[2]], updates: [{ rowId: loose.result.edit.rowIds[0], values: { b: { kind: 'value', text: 'y' } } }] });
  assert.equal(loose.gridError.message, 'Unexpected update count received (Actual: 2, Expected: 1). All changes will be rolled back.');
  assert.equal(loose.gridError.focus, false);
  assert.equal(loose.gridError.rows.length, 2);
  assert.deepEqual(await read('select a, b from loose'), ['1|x', '1|x', '2|']);
  assert.equal(service.getSessionState('a').inTransaction, false);
  await send(loose, 'dismissGridError');
  assert.equal(loose.gridError, undefined);
});

test('a manual transaction keeps what came before a refused change', async t => {
  const { run, read, send, service } = await consoleOf(t);
  await service.setAutocommit(false, { sessionId: 'a' });
  await service.query("insert into crate values (9, 'kept', 0)", { sessionId: 'a' });
  const loose = await run('select * from loose');
  await send(loose, 'submitChanges', { updates: [{ rowId: loose.result.edit.rowIds[0], values: { b: { kind: 'value', text: 'y' } } }] });
  assert.match(loose.gridError.message, /Actual: 2/u);
  assert.equal(service.getSessionState('a').inTransaction, true);
  assert.deepEqual(await read('select label from crate where id = 9'), ['kept']);
  await service.rollback({ sessionId: 'a' });
  assert.deepEqual(await read('select label from crate where id = 9'), []);
});

test('Reload Page asks before it drops changes', async t => {
  const { run, send, asked, grid } = await consoleOf(t, [false, true]);
  const record = await run('select * from crate'), model = record.result.edit.modelId;
  await send(record, 'draftChanged', undefined, { modelId: model, count: 1 });
  await send(record, 'reloadTable');
  assert.deepEqual([asked.length, record.hasDraft, record.result.edit.modelId === model], [1, true, true]);
  await send(record, 'reloadTable');
  assert.deepEqual([asked.length, record.hasDraft, record.result.edit.modelId === model], [2, false, false]);
  assert.equal(grid.has(record.id), true);
});

/** The page with the results of a host, as the panel shows them. */
async function pageOf(t, host) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 520 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const name = path.posix.basename(route.request().url());
    return /^results\.(?:js|css)$/u.test(name) ? route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', name)) }) : route.abort();
  });
  let receive, posted = Promise.resolve();
  host.resolveWebviewView({ visible: true, show() {}, onDidDispose() {}, webview: { set html(value) { this.text = value; }, get html() { return this.text; }, cspSource: 'https://rocketbrain.test',
    asWebviewUri: uri => `https://rocketbrain.test/assets/${path.posix.basename(uri)}`, onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; },
    postMessage: data => (posted = posted.then(() => page.evaluate(payload => { window.dispatchEvent(new MessageEvent('message', { data: payload })); }, data))) } });
  await page.exposeFunction('__post', message => receive(message));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => { void window.__post(message); } }); });
  await page.setContent(host.panelView.webview.html, { waitUntil: 'networkidle' });
  return { page, errors, settled: async () => { for (let turn = 0; turn < 6; turn++) { await page.waitForTimeout(25); await posted; } } };
}

test('typing, Tab, the arrows and a press elsewhere edit the cells as DataGrip does', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { host, run, vscode } = await consoleOf(t), { page, errors, settled } = await pageOf(t, host);
  await run('select id, weight, label from crate order by id');
  await settled();
  const cell = (row, column) => page.locator(`#grid tbody tr:nth-child(${row}) td:nth-child(${column + 1})`), input = page.locator('.inline-cell-input');
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#grid tbody tr')].map(row => [...row.cells].slice(1).map(item => item.querySelector('input')?.value ?? item.textContent).join('|')));
  const at = () => page.evaluate(() => { const cell = document.activeElement.closest('td'); return cell && [cell.parentElement.sectionRowIndex + 1, cell.cellIndex, Boolean(document.activeElement.matches('input'))].join(':'); });
  const keys = async (...list) => { for (const key of list) await page.keyboard.press(key); };
  const steps = async list => { for (const [what, place, shown] of list) { if (typeof what === 'function') await what(); else await keys(...what); assert.deepEqual([await at(), await rows()], [place, shown], String(what)); } };

  await cell(1, 3).click();
  await steps([
    // A character takes the place of the old value; Tab keeps it and goes on, over the end of the row.
    [['q'], '1:3:true', ['1|2.0|q', '2|3.0|plums', '3|4.0|figs']],
    [['Tab'], '2:1:false', ['1|2.0|q', '2|3.0|plums', '3|4.0|figs']],
    [['Shift+Tab'], '1:3:false', ['1|2.0|q', '2|3.0|plums', '3|4.0|figs']],
    [['a', 'b', 'ArrowLeft', 'c'], '1:3:true', ['1|2.0|acb', '2|3.0|plums', '3|4.0|figs']],
    [['Escape'], '1:3:false', ['1|2.0|q', '2|3.0|plums', '3|4.0|figs']],
    // Up and Down keep it too and go to the rows beside.
    [['x', 'ArrowDown'], '2:3:false', ['1|2.0|x', '2|3.0|plums', '3|4.0|figs']],
    [['Enter', 'ArrowUp'], '1:3:false', ['1|2.0|x', '2|3.0|plums', '3|4.0|figs']],
    [['Backspace'], '1:3:false', ['1|2.0|x', '2|3.0|plums', '3|4.0|figs']],
    // From the last cell to the first and back.
    [['Control+End', 'Tab'], '1:1:false', ['1|2.0|x', '2|3.0|plums', '3|4.0|figs']],
    [['Shift+Tab'], '3:3:false', ['1|2.0|x', '2|3.0|plums', '3|4.0|figs']],
    [['e', 'Enter'], '3:3:false', ['1|2.0|x', '2|3.0|plums', '3|4.0|e']],
    // A press on another cell keeps the value and selects that cell; so does one below the rows, in the last row.
    [async () => { await keys('z'); await cell(2, 3).click(); }, '2:3:false', ['1|2.0|x', '2|3.0|plums', '3|4.0|z']],
    [async () => { await keys('y'); const box = await cell(3, 2).boundingBox(); await page.mouse.click(box.x + 20, box.y + 90); }, '3:2:false', ['1|2.0|x', '2|3.0|y', '3|4.0|z']],
    // A number has to be one, whatever is pressed; nothing means null.
    [['r', 'Tab'], '3:2:true', ['1|2.0|x', '2|3.0|y', '3|r|z']],
    [() => cell(1, 3).click(), '3:2:true', ['1|2.0|x', '2|3.0|y', '3|r|z']],
    [['Escape', 'Enter', 'Delete', 'Enter'], '3:2:false', ['1|2.0|x', '2|3.0|y', '3|<null>|z']],
    [['-', '1', '.', '5', 'ArrowUp'], '2:2:false', ['1|2.0|x', '2|3.0|y', '3|-1.5|z']],
    // Several selected cells take the value together and stay selected, unless an arrow leads on.
    [async () => { await cell(1, 3).click(); await cell(3, 3).click({ modifiers: ['Shift'] }); await keys('m'); }, '3:3:true', ['1|2.0|m', '2|3.0|m', '3|-1.5|m']],
    [['Escape'], '3:3:false', ['1|2.0|x', '2|3.0|y', '3|-1.5|z']],
    [['Enter', 'Enter'], '3:3:false', ['1|2.0|x', '2|3.0|y', '3|-1.5|z']],
    [['n', 'Enter'], '3:3:false', ['1|2.0|n', '2|3.0|n', '3|-1.5|n']],
    [['o', 'ArrowUp'], '2:3:false', ['1|2.0|o', '2|3.0|o', '3|-1.5|o']],
    // Columns of different types: only the cell with the keyboard.
    [async () => { await cell(1, 2).click(); await cell(2, 3).click({ modifiers: ['Shift'] }); await keys('5', 'Tab'); }, '2:3:false', ['1|2.0|o', '2|3.0|5', '3|-1.5|o']],
  ]);
  assert.equal(await page.locator('#grid .result-cell-range-selected').count(), 4);
  await cell(1, 2).click(); await keys('w', 'Enter');
  assert.deepEqual([await input.getAttribute('aria-invalid'), await input.getAttribute('title')], ['true', 'Enter a number.']);
  await keys('Escape');
  // The focus going to another part of the page or of the window keeps the value, another program in front does not.
  await keys('7'); await page.locator('#status').dispatchEvent('pointerdown');
  assert.deepEqual([await input.count(), (await rows())[0]], [0, '1|7|o']);
  await cell(1, 2).click(); await keys('8');
  const left = async focused => { vscode.window.state = { focused }; await page.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); }); await page.waitForTimeout(300); await settled(); return [await input.count(), (await rows())[0]]; };
  assert.deepEqual(await left(false), [1, '1|8|o']);
  assert.deepEqual(await left(true), [0, '1|8|o']);
  assert.deepEqual(errors, []);
});

test('the grid of a console result takes changes as DataGrip does', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { host, run, read, opened } = await consoleOf(t, [false, true]);
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 520 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const name = path.posix.basename(route.request().url());
    return /^results\.(?:js|css)$/u.test(name) ? route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', name)) }) : route.abort();
  });
  let receive, posted = Promise.resolve();
  host.resolveWebviewView({ visible: true, show() {}, onDidDispose() {}, webview: { set html(value) { this.text = value; }, get html() { return this.text; }, cspSource: 'https://rocketbrain.test',
    asWebviewUri: uri => `https://rocketbrain.test/assets/${path.posix.basename(uri)}`, onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; },
    postMessage: data => (posted = posted.then(() => page.evaluate(payload => { window.dispatchEvent(new MessageEvent('message', { data: payload })); }, data))) } });
  await page.exposeFunction('__post', message => receive(message));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => { void window.__post(message); } }); });
  await page.setContent(host.panelView.webview.html, { waitUntil: 'networkidle' });
  const settled = async () => { for (let turn = 0; turn < 6; turn++) { await page.waitForTimeout(25); await posted; } };
  const toolbar = page.getByRole('navigation', { name: 'Result toolbar' }), button = name => toolbar.getByRole('button', { name, exact: true });
  const cell = (row, column) => page.locator(`#grid tbody tr:nth-child(${row}) td:nth-child(${column + 1})`);
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#grid tbody tr')].map(row => [row.className.replace(/result-row-\S+/gu, '').trim(), ...[...row.cells].map(item => item.textContent)].join('|')));

  await run('select * from crate order by id');
  await settled();
  assert.deepEqual(await rows(), ['|1|1|pears|2.0', '|2|2|plums|3.0', '|3|3|figs|4.0']);
  assert.equal(await page.locator('#edit-tools').isVisible(), false);
  assert.equal(await page.locator('#grid .result-cell-selected').count(), 0, 'the rows open without a selected cell');
  for (const name of ['Add Row', 'Reload Page']) assert.equal(await button(name).isEnabled(), true, name);
  for (const name of ['Delete Rows', 'Preview Pending Changes', 'Submit', 'Revert Selected', 'Tx: Auto']) assert.equal(await button(name).isEnabled(), false, name);

  await button('DDL').click();
  await settled();
  assert.deepEqual(opened, [{ schema: 'main', name: 'crate' }]);
  // Enter edits a cell and Enter again keeps the value and goes to the row below.
  await cell(1, 2).click({ button: 'right' });
  assert.equal(await page.getByRole('menu', { name: 'Result cell actions' }).isVisible(), true, 'the menu opens on a cell that was not selected');
  await page.keyboard.press('Escape');
  assert.equal(await button('Delete Row').isEnabled(), true, 'Delete Row follows the selected cell');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.inline-cell-input').inputValue(), 'pears');
  assert.equal(await button('Submit').isEnabled(), false);
  await page.keyboard.type('apples');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').textContent(), 'plums');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').textContent(), 'figs');
  assert.deepEqual(await rows(), ['updated||1|apples|2.0', '|2|2|plums|3.0', '|3|3|figs|4.0']);
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Alt+Insert');
  assert.deepEqual(await rows(), ['updated||1|apples|2.0', '|2|2|plums|3.0', 'deleted|3|3|figs|4.0', 'inserted|4|<null>|<null>|<default>']);
  assert.equal(await page.locator('#query-page-size').textContent(), '3 rows ▾');
  await cell(4, 2).click();
  await page.keyboard.press('Enter');
  await page.keyboard.type('melons');
  await page.keyboard.press('Enter');

  await button('Preview Pending Changes').click();
  await settled();
  const preview = page.getByRole('dialog', { name: 'DML Preview' });
  assert.equal((await preview.locator('pre').textContent()).trimEnd(), "DELETE\nFROM crate\nWHERE id = 3;\n\nUPDATE crate\nSET label = 'apples'\nWHERE id = 1;\n\nINSERT INTO crate (id, label)\nVALUES (null, 'melons');");
  assert.equal(await page.locator(':focus').textContent(), 'Submit');
  await page.keyboard.press('Escape');
  await settled();
  assert.equal(await preview.isVisible(), false);
  await cell(1, 2).click();
  await page.keyboard.press('Control+Enter');
  await settled();
  assert.deepEqual(await rows(), ['|1|1|apples|2.0', '|2|2|plums|3.0', '|3|3|melons|1.5']);
  assert.deepEqual(await read('select label from crate order by id'), ['apples', 'plums', 'melons']);

  // Reload with changes asks first; No keeps them.
  await cell(2, 2).click();
  await page.keyboard.press('Control+Alt+n');
  assert.deepEqual((await rows())[1], 'updated||2|<null>|3.0');
  await button('Reload Page').click();
  await settled();
  assert.deepEqual((await rows())[1], 'updated||2|<null>|3.0');
  await button('Reload Page').click();
  await settled();
  assert.deepEqual((await rows())[1], '|2|2|plums|3.0');

  // A refused Submit stands in a red bar, with the row marked.
  await run('select * from strict_one');
  await settled();
  await cell(1, 1).click();
  await page.keyboard.press('Alt+Insert');
  await page.keyboard.press('Control+Enter');
  await settled();
  const bar = page.locator('#grid-error');
  assert.match(await bar.textContent(), /NOT NULL.*DetailsFocus row:2×/u);
  assert.match((await rows())[1], /^inserted failed\|2\|/u);
  await bar.getByRole('button', { name: 'Details' }).click();
  assert.match(await page.locator('#query-error-text').inputValue(), /NOT NULL[^]*INSERT INTO strict_one/u);
  await page.getByRole('dialog', { name: 'Query Error' }).getByRole('button', { name: 'Close', exact: true }).click();
  await bar.getByRole('button', { name: 'Focus row:2' }).click();
  assert.equal(await page.locator(':focus').evaluate(element => element.closest('tr').className.includes('inserted')), true);
  await page.keyboard.press('Escape');
  await settled();
  assert.equal(await bar.isVisible(), false);
  assert.match((await rows())[1], /^inserted\|2\|/u);

  // A result of an expression has no editing buttons, one of two tables has them disabled.
  await run('select count(*) from crate');
  await settled();
  assert.equal(await toolbar.locator('#output-add-row').isVisible(), false);
  assert.equal(await button('Reload Page').isEnabled(), true);
  await run('select c.label, l.b from crate c join loose l on l.a = c.id');
  await settled();
  assert.deepEqual([await button('Add Row').isVisible(), await button('Add Row').isEnabled()], [true, false]);
  assert.deepEqual(errors, []);
});
