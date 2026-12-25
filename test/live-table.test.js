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
const { LiveTables, tableStatement, sortColumns, fieldChoices } = require('../src/live-table');
const { ResultsView } = require('../src/results');
const { MysqlTables } = require('../src/db/live/mysql-tables');
const { browserRuntime } = require('./helpers/browser-runtime');
const { mariaService } = require('./helpers/result-console');

const runtime = browserRuntime();

const SCHEMA = `CREATE TABLE big(n INTEGER PRIMARY KEY, label TEXT); WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 25) INSERT INTO big SELECT i, 'row ' || i FROM c;
  CREATE VIEW small AS SELECT * FROM big WHERE n < 4`;

/** Tables of a real SQLite file with the panels the workbench would give them. */
async function tablesOf(t, { answers = [], size = 10, more = '', memory = {}, service: made } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-live-table-')), file = path.join(folder, 'grid.sqlite');
  const db = new DatabaseSync(file);
  db.exec(SCHEMA + more);
  db.close();
  const panels = [], contexts = {}, asked = [], opened = [], clipped = [], remembered = new Map(Object.entries(memory));
  let grid, tables, width = size;
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, env: { clipboard: { writeText: async text => { clipped.push(text); } } }, ViewColumn: { Active: -1 },
    commands: { executeCommand: async (id, key, value) => { if (id === 'setContext') contexts[key] = value; } }, workspace: { isTrusted: true },
    window: { showErrorMessage: message => { throw Error(message); }, createWebviewPanel(_type, title) {
      const closing = [], viewing = [], panel = { title, active: true, visible: true, reveal() { panel.revealed = (panel.revealed ?? 0) + 1; }, onDidDispose: listener => { closing.push(listener); return { dispose() {} }; },
        onDidChangeViewState: listener => { viewing.push(listener); return { dispose() {} }; }, dispose() { if (!panel.closed) { panel.closed = true; for (const listener of closing) listener(); } },
        webview: { html: '', cspSource: 'https://rocketbrain.test', asWebviewUri: uri => `https://rocketbrain.test/assets/${path.posix.basename(uri)}`,
          onDidReceiveMessage: handler => { panel.receive = handler; return { dispose() {} }; }, postMessage: async data => panel.post?.(data) } };
      panels.push(panel);
      return panel;
    } } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, {
    editAction: (id, message) => tables.has(id) ? tables.handle(id, message) : grid.handle(id, message), resultPaged: id => tables.paged(id), leaveGridChanges: id => grid.leaveChanges(id),
    canOpenDefinition: record => tables.canOpenDefinition(record.id), openDefinition: record => tables.openDefinition(record.id),
    tableTransaction: (clientId, action) => tables.transaction(clientId, action), clientSessions: () => tables.sessions().map(({ clientId, state }) => ({ clientId, ...state })),
    resultClosed: id => { grid.forget(id); tables.closed(id); }, tablePanelClosed: record => host.dropTableResult(record.id) });
  grid = new LiveGrid({ results: host, withSession: () => { throw Error('A table has its own session.'); }, ask: async () => { asked.push(1); return answers.shift() ?? false; } });
  tables = new LiveTables({ results: host, grid, pageSize: () => width, memory: { read: key => remembered.get(key), write: (key, value) => remembered.set(key, value) } });
  t.after(async () => { await tables.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const services = [], changed = [];
  const open = async (table = 'big', kind = 'table') => {
    const id = await tables.open({ key: table, source: { id: 's1', name: 'grid.sqlite' }, table, schema: 'main', kind, dialect: 'sqlite', openDefinition: () => opened.push(table), changed: change => changed.push(change),
      createService: () => { const service = made?.() ?? new LiveConsoleService(createSqliteSource({ file })); services.push(service); return service; } });
    return host.history.find(record => record.id === id);
  };
  const read = sql => { const other = new DatabaseSync(file); try { return other.prepare(sql).all().map(row => Object.values(row).join('|')); } finally { other.close(); } };
  const send = (record, type, more) => tables.handle(record.id, { type, requestId: 'r' + Math.random(), draftRevision: 1, ...more });
  const change = more => ({ changes: { updates: [], inserts: [], deletes: [], ...more } });
  const output = () => host.databaseOutput.snapshot().map(entry => [entry.connected && '(connected)', entry.sql?.replaceAll('\n', ' ') ?? entry.message].filter(Boolean).join(' '));
  return { host, tables, panels, contexts, open, read, send, change, asked, output, opened, clipped, services, changed, resize: value => { width = value; } };
}

test('the statement of a page has the lines DataGrip writes, where the engine can take them', () => {
  assert.equal(tableStatement({ name: 'big', dialect: 'sqlite' }, { where: 'n > 3', order: 'n', limit: 500, skip: 1000 }), 'SELECT t.*\nFROM big t\nWHERE n > 3\nORDER BY n\nLIMIT 501\nOFFSET 1000');
  assert.equal(tableStatement({ name: 'big', dialect: 'postgresql' }, { where: '', order: '', limit: 500 }), 'SELECT t.*\nFROM big t\nLIMIT 501');
  assert.equal(tableStatement({ name: 'BIG', dialect: 'oracle' }, { where: '', order: '', limit: 500, skip: 500 }), 'SELECT t.*\nFROM BIG t');
});

test('the heads know the columns an ORDER BY text names', () => {
  const columns = ['n', 'label', 'Odd "one"'];
  assert.deepEqual(sortColumns('label DESC, N', columns), [{ column: 'label', direction: 'desc' }, { column: 'n', direction: 'asc' }]);
  assert.deepEqual(sortColumns('"Odd ""one""" asc, length(label), 2', columns), [{ column: 'Odd "one"', direction: 'asc' }]);
  assert.deepEqual(sortColumns('', columns), []);
});

test('a table opens on a connection of its own and reads page after page', async t => {
  const { open, output, panels, contexts, host, tables, services } = await tablesOf(t);
  const record = await open();
  assert.equal(record.error, undefined);
  assert.equal(panels[0].title, 'big [grid.sqlite]');
  assert.deepEqual(JSON.parse(contexts['rocketbrain.navigationPath']), ['Database', 'grid.sqlite', 'main', 'tables', 'big']);
  assert.deepEqual([record.result.rows.length, record.result.truncated, record.result.edit.canEdit, record.result.edit.columns[0].sqlName], [10, true, true, 'n']);
  assert.equal(await open(), record);
  assert.deepEqual([panels.length, panels[0].revealed, services.length], [1, 1, 1]);
  await host.fetchResultPage(record, 20, 10);
  assert.deepEqual([record.result.rows.length, record.result.startRow, record.result.totalRowCount], [5, 21, 25]);
  await host.fetchResultPage(record, 0, 10);
  assert.equal(record.result.totalRowCount, 25);
  assert.deepEqual(output(), ['(connected) SELECT t.* FROM big t LIMIT 11', 'SELECT t.* FROM big t LIMIT 11 OFFSET 20', 'SELECT t.* FROM big t LIMIT 11']);
  assert.equal(host.webviewRecord(record).canOpenTableDdl, true);
  assert.equal(tables.sessions().length, 1);
});

test('the last page of a table ends with its last row, also where large values end a reading early', async t => {
  const { open, output, host } = await tablesOf(t, { size: 500, more: `; CREATE TABLE wide(n INTEGER PRIMARY KEY, body TEXT); INSERT INTO wide WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 400) SELECT i, printf('%.*c', 20000, 'x') FROM c` });
  const record = await open('wide'), read = record.result.rows.length;
  assert.ok(record.result.truncated && read < 400);
  await host.fetchResultPage(record, -500, 500);
  assert.deepEqual([record.result.rows.length, Number(record.result.rows.at(-1)[0]), record.result.truncated, record.result.startRow, record.countedRows], [read, 400, false, 401 - read, 400]);
  assert.deepEqual(output().slice(-3), ['SELECT COUNT(*) FROM wide t ', 'SELECT t.* FROM wide t LIMIT 501', `SELECT t.* FROM wide t LIMIT 501 OFFSET ${400 - read}`]);
});

test('Export Data reads every row of an open MySQL or MariaDB table', async t => {
  const sent = [], db = mariaService(sent, { rows: 1200 });
  t.after(() => db.dispose());
  const { open, host } = await tablesOf(t, { service: () => new MysqlTables().service(db) }), record = await open('log'), parts = [];
  assert.deepEqual([record.error, record.result.rows.length], [undefined, 10]);
  await host.exportedGrid(record).read(undefined, ({ rows }) => { parts.push(...rows.map(([id]) => id)); });
  assert.deepEqual([parts.length, parts.at(-1), sent.at(-1)], [1200, 1200, 'SELECT t.*\nFROM main.log t']);
});

test('WHERE and ORDER BY are written into the statement, remembered, and a wrong one leaves the rows', async t => {
  const { open, send, output, panels, host } = await tablesOf(t);
  const record = await open();
  await host.countResultRows(record);
  assert.equal(record.countedRows, 25);
  await send(record, 'queryTable', { where: ' n > 3 ', order: 'label desc' });
  assert.deepEqual(record.tableQuery, { where: 'n > 3', order: 'label desc', sort: [{ column: 'label', direction: 'desc' }] });
  assert.equal(record.countedRows, undefined);
  assert.deepEqual(record.result.rows[0].map(String), ['9', 'row 9']);
  await host.countResultRows(record);
  assert.equal(record.countedRows, 22);
  await send(record, 'queryTable', { where: 'nope > 3', order: '' });
  assert.match(record.gridError.message, /nope/u);
  assert.equal(record.tableQuery.where, 'nope > 3');
  assert.equal(record.result.rows.length, 10);
  assert.equal(output().at(-1), 'SELECT t.* FROM big t WHERE nope > 3 LIMIT 11');
  panels[0].dispose();
  assert.equal(host.history.length, 0);
  const again = await open();
  assert.deepEqual([again.tableQuery.where, again.tableQuery.order, again.result.rows[0].map(String)[0]], ['n > 3', 'label desc', '9']);
  assert.match(output().at(-1), /^\(connected\) SELECT/u);
  assert.notEqual(again.clientId, record.clientId);
});

test('the WHERE and ORDER BY fields offer the columns of the table, then functions and keywords', async t => {
  const { open, send } = await tablesOf(t), record = await open(), { where, order } = record.tableChoices;
  // The key of the table is marked, and every column tells its type and the short name of the table.
  assert.deepEqual(where.slice(0, 2), [{ label: 'n', kind: 'column', tail: ' (t)', type: 'integer', key: true }, { label: 'label', kind: 'column', tail: ' (t)', type: 'text' }]);
  assert.deepEqual([...new Set(where.map(item => item.kind))], ['column', 'function', 'keyword']);
  assert.deepEqual(where.find(item => item.label === 'abs'), { label: 'abs', kind: 'function', tail: '(…)', type: 'real', insert: 'abs($0)' });
  const words = list => list.filter(item => item.kind === 'keyword').map(item => item.label);
  for (const word of ['AND', 'OR', 'LIKE', 'IS NULL', 'NOT IN', 'BETWEEN', 'CASE']) assert.ok(words(where).includes(word), word);
  for (const word of ['ASC', 'DESC', 'NULLS LAST']) assert.ok(words(order).includes(word) && !words(where).includes(word), word);
  // They stay while the rows are read again, and a view has them as well.
  await send(record, 'queryTable', { where: 'n > 3', order: '' });
  assert.equal(record.tableChoices.where, where);
  assert.deepEqual((await open('small', 'view')).tableChoices.where.slice(0, 2).map(item => item.label), ['n', 'label']);
  // A name that needs quotes is written with them, in the way of its engine.
  assert.deepEqual(['mysql', 'postgresql', 'sqlserver'].map(dialect => fieldChoices(dialect, [{ name: 'a b', type: 'text' }]).order[0].insert), ['`a b`', '"a b"', '[a b]']);
});

test('Submit writes rows, and a manual transaction waits for Commit or Roll Back', async t => {
  const { open, send, change, read, output, changed, panels, tables, services } = await tablesOf(t);
  const record = await open(), edited = text => change({ updates: [{ rowId: record.result.edit.rowIds[0], values: { label: { kind: 'value', text } } }] });
  await send(record, 'submitChanges', edited('one'));
  assert.deepEqual([record.gridError, read('select label from big where n = 1'), changed.length], [undefined, ['one'], 1]);
  await send(record, 'setTransactionMode', { mode: 'manual' });
  assert.equal(record.sessionState.autocommit, false);
  await send(record, 'submitChanges', edited('two'));
  assert.deepEqual([record.sessionState.inTransaction, read('select label from big where n = 1')], [true, ['one']]);
  await send(record, 'rollbackChanges');
  assert.deepEqual([record.sessionState.inTransaction, String(record.result.rows[0][1])], [false, 'one']);
  await send(record, 'draftChanged', { modelId: record.result.edit.modelId, count: 1 });
  await send(record, 'submitCommitChanges', edited('three'));
  assert.deepEqual([record.hasDraft, record.sessionState.inTransaction, read('select label from big where n = 1')], [false, false, ['three']]);
  assert.deepEqual(output().filter(line => /transaction/u.test(line)), ['Manual transaction mode ON', 'transaction rolled back: @big [grid.sqlite]', 'transaction committed: @big [grid.sqlite]']);

  // Closing with an open transaction keeps it, and the table opened again goes on with it.
  await send(record, 'submitChanges', edited('four'));
  panels[0].dispose();
  assert.equal(tables.sessions().length, 1);
  const again = await open();
  assert.deepEqual([services.length, again.clientId, again.sessionState.autocommit, again.sessionState.inTransaction, String(again.result.rows[0][1])], [1, record.clientId, false, true, 'four']);
  assert.equal(await tables.transaction(again.clientId, 'rollback'), true);
  assert.deepEqual([again.sessionState.inTransaction, String(again.result.rows[0][1])], [false, 'three']);
  assert.equal(await tables.transaction('another', 'commit'), false);
  await tables.closeSource('s1');
  assert.deepEqual([tables.sessions().length, panels[1].closed], [0, true]);
});

test('changes that are not submitted go without a question when the tab closes, and after one when it reads again', async t => {
  const { open, send, asked, panels, read, change } = await tablesOf(t, { answers: [false, true] });
  const record = await open(), draft = () => send(record, 'draftChanged', { modelId: record.result.edit.modelId, count: 1 });
  await draft();
  await send(record, 'queryTable', { where: 'n > 5', order: '' });
  assert.deepEqual([asked.length, record.hasDraft, record.tableQuery.where], [1, true, '']);
  await send(record, 'queryTable', { where: 'n > 5', order: '' });
  assert.deepEqual([asked.length, record.hasDraft, record.tableQuery.where], [2, false, 'n > 5']);
  await draft();
  panels[0].dispose();
  assert.deepEqual([asked.length, read('select count(*) from big')], [2, ['25']]);
  const view = await open('small', 'view');
  assert.equal(view.result.edit?.canEdit ?? false, false);
  await send(view, 'submitChanges', change({ deletes: ['x'] }));
  assert.ok(view.gridError || !view.result.edit);
});

test('the tab of a table has the bar, the toolbar and the paging of DataGrip', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { open, panels, host, read, output } = await tablesOf(t, { answers: [true] });
  const record = await open(), panel = panels[0];
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 520 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const name = path.posix.basename(route.request().url());
    return /^results\.(?:js|css)$/u.test(name) ? route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', name)) }) : route.abort();
  });
  let posted = Promise.resolve();
  panel.post = data => (posted = posted.then(() => page.evaluate(payload => { window.dispatchEvent(new MessageEvent('message', { data: payload })); }, data)));
  await page.exposeFunction('__post', message => panel.receive(message));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => { void window.__post(message); }, getState() {}, setState() {} }); });
  await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
  const settled = async () => { for (let turn = 0; turn < 8; turn++) { await page.waitForTimeout(25); await posted; } };
  await settled();
  const toolbar = page.getByRole('navigation', { name: 'Result toolbar' }), button = name => toolbar.getByRole('button', { name, exact: true });
  const cell = (row, column) => page.locator(`#grid tbody tr:nth-child(${row}) td:nth-child(${column + 1})`);
  const first = () => cell(1, 2).textContent();
  const shown = () => page.evaluate(() => [...document.querySelectorAll('#output-toolbar button')].filter(item => item.getClientRects().length).map(item => item.getAttribute('aria-label') || item.textContent));
  if (process.env.ROCKETBRAIN_SHOT) await page.screenshot({ path: process.env.ROCKETBRAIN_SHOT + '-1.png' });
  assert.deepEqual((await shown()).slice(0, 16), ['Reload Page', 'Table Result Auto Refresh', 'Cancel Running Statements', 'Add Row', 'Delete Rows', 'Revert Selected', 'Preview Pending Changes', 'Submit', 'Tx: Auto',
    'DDL', 'Find on Current Page', 'Table Result Local Filter', 'Record View', 'Table Coloring Options', 'Show Geo Viewer', 'Show Chart']);
  assert.equal(await page.locator('#database-output-tabs').isVisible(), false);

  // No cell is selected at first. A selected one keeps its place when rows are read again, sorted or paged.
  const selected = () => page.evaluate(() => [...document.querySelectorAll('#grid .result-cell-selected')].map(item => [item.parentElement.sectionRowIndex + 1, item.cellIndex, item.textContent]));
  assert.deepEqual([await selected(), await button('Delete Rows').isEnabled()], [[], false]);
  await cell(3, 2).click();
  await settled();
  assert.deepEqual([await selected(), await button('Delete Row').isEnabled()], [[[3, 2, 'row 3']], true]);
  await button('Reload Page').click();
  await settled();
  assert.deepEqual(await selected(), [[3, 2, 'row 3']]);

  const where = page.locator('#table-where'), order = page.locator('#table-order');
  await where.fill('n > 3');
  await where.press('Enter');
  await settled();
  assert.deepEqual([await first(), await where.inputValue()], ['row 4', 'n > 3']);
  await page.locator('#grid thead th').nth(2).getByRole('button', { name: /sort/iu }).first().click();
  await settled();
  assert.deepEqual([await order.inputValue(), await first(), (await selected())[0]?.slice(0, 2)], ['label', 'row 10', [3, 2]]);
  await page.locator('#grid thead th').nth(2).getByRole('button', { name: /sort/iu }).first().click();
  await settled();
  assert.deepEqual([await order.inputValue(), await first()], ['label DESC', 'row 9']);
  await page.getByRole('button', { name: 'Clear ORDER BY' }).click();
  await settled();
  assert.deepEqual([await order.inputValue(), await first()], ['', 'row 4']);
  await page.getByRole('button', { name: 'WHERE history' }).click();
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['n > 3']);
  await page.keyboard.press('Escape');
  await cell(2, 2).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Filter by/u }).click();
  await page.getByRole('menuitem', { name: "label = 'row 5'", exact: true }).click();
  await settled();
  assert.deepEqual([await where.inputValue(), await first()], ["n > 3 AND label = 'row 5'", 'row 5']);

  // Last Page counts the rows and reads the last ten of them; the page before it ends where that one begins.
  const size = page.locator('#query-page-size'), total = page.locator('#query-row-total');
  await where.fill('n > 3');
  await where.press('Enter');
  await settled();
  await size.click();
  await page.getByRole('menuitemradio', { name: '10', exact: true }).click();
  await settled();
  assert.deepEqual([await size.textContent(), await total.textContent()], ['1-10 ▾', 'of 11+']);
  await page.locator('#query-page-last').click();
  await settled();
  assert.deepEqual([await size.textContent(), await total.textContent(), await first(), await page.locator('#page-next').isDisabled()], ['13-22 ▾', 'of 22', 'row 16', true]);
  assert.deepEqual(host.databaseOutput.snapshot().slice(-2).map(entry => [entry.sql, entry.message.replace(/ in .*/u, '')]), [
    ['SELECT COUNT(*)\nFROM big t\nWHERE n > 3\n', 'completed'],
    ['SELECT t.*\nFROM big t\nWHERE n > 3\nLIMIT 11\nOFFSET 12', '10 rows retrieved starting from 1']]);
  await page.locator('#page-previous').click();
  await settled();
  assert.deepEqual([await size.textContent(), await total.textContent()], ['3-12 ▾', 'of 22']);
  await page.locator('#page-previous').click();
  await settled();
  assert.deepEqual([await size.textContent(), await total.textContent()], ['1-10 ▾', 'of 22']);

  // A condition the database refuses stands in the red bar over the rows that were there.
  await where.fill('nope = 1');
  await where.press('Enter');
  await settled();
  assert.match(await page.locator('#grid-error').textContent(), /nope/u);
  assert.deepEqual([await where.inputValue(), await first()], ['nope = 1', 'row 4']);
  await page.getByRole('button', { name: 'Clear WHERE' }).click();
  await settled();
  assert.deepEqual([await where.inputValue(), await first(), await page.locator('#grid-error').isVisible()], ['', 'row 1', false]);

  // Manual mode has Commit and Roll Back beside it; Commit also submits what is pending.
  await button('Tx: Auto').click();
  await page.getByRole('menuitemradio', { name: 'Manual' }).click();
  await settled();
  assert.deepEqual([await button('Commit').isEnabled(), await button('Roll Back').isEnabled()], [false, false]);
  await cell(1, 2).click();
  await page.keyboard.press('Enter');
  await page.keyboard.type('changed');
  await page.keyboard.press('Enter');
  assert.equal(await button('Commit').isEnabled(), true);
  await page.keyboard.press('Control+Enter');
  await settled();
  if (process.env.ROCKETBRAIN_SHOT) await page.screenshot({ path: process.env.ROCKETBRAIN_SHOT + '-2.png' });
  assert.deepEqual([await first(), read('select label from big where n = 1'), await button('Tx: Manual').isEnabled(), await button('Roll Back').isEnabled()], ['changed', ['row 1'], false, true]);
  await button('Commit').click();
  await settled();
  assert.deepEqual([read('select label from big where n = 1'), await button('Tx: Manual').isEnabled(), await button('Commit').isEnabled()], [['changed'], true, false]);
  assert.equal(output().at(-1), 'transaction committed: @big [grid.sqlite]');
  assert.equal(record.surface, 'table');
  assert.equal(host.history.length, 1);
  assert.deepEqual(errors, []);
});

test('a table opened for a column chooses the first cell of that column once, as from Search Everywhere', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { tables, panels, host, open } = await tablesOf(t);
  const openAt = column => tables.open({ key: 'big', source: { id: 's1', name: 'grid.sqlite' }, table: 'big', schema: 'main', kind: 'table', dialect: 'sqlite', column,
    createService: () => { throw Error('The tab is open already.'); } });
  const record = await open();
  // The request reaches the record of the tab; a second one is told from the first.
  await openAt('label');
  const first = record.chosenColumn;
  assert.deepEqual(first.name, 'label');
  const panel = panels[0], browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 520 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const name = path.posix.basename(route.request().url());
    return /^results\.(?:js|css)$/u.test(name) ? route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', name)) }) : route.abort();
  });
  let posted = Promise.resolve();
  panel.post = data => (posted = posted.then(() => page.evaluate(payload => { window.dispatchEvent(new MessageEvent('message', { data: payload })); }, data)));
  await page.exposeFunction('__post', message => panel.receive(message));
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => { void window.__post(message); }, getState() {}, setState() {} }); });
  await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
  const settled = async () => { for (let turn = 0; turn < 8; turn++) { await page.waitForTimeout(25); await posted; } };
  await settled();
  host.send();
  await settled();
  const selected = () => page.evaluate(() => [...document.querySelectorAll('#grid .result-cell-selected')].map(item => [item.parentElement.sectionRowIndex + 1, item.cellIndex, item.textContent]));
  const focused = () => page.evaluate(() => document.activeElement?.textContent);
  assert.deepEqual([await selected(), await focused()], [[[1, 2, 'row 1']], 'row 1']);
  // Another cell stays chosen when the rows are drawn again.
  await page.locator('#grid tbody tr:nth-child(3) td:nth-child(2)').click();
  host.send();
  await settled();
  assert.deepEqual(await selected(), [[3, 1, '3']]);
  // Opening the tab again for a column chooses it again.
  await openAt('n');
  await settled();
  assert.notEqual(record.chosenColumn.at, first.at);
  assert.deepEqual(await selected(), [[1, 1, '1']]);
  await openAt('nothing');
  await settled();
  assert.deepEqual([await selected(), errors], [[[1, 1, '1']], []], 'a column the table does not have chooses nothing');
});

/** The page of a table in a browser. `hold` keeps its next rows back, and `holdMessages` what the page says to the host; each answers what lets them go. */
async function tablePage(t, options) {
  const all = await tablesOf(t, { answers: [false], ...options }), { panels, host, open, services } = all, record = await open(options?.table), panel = panels[0], service = services[0], query = service.query.bind(service);
  let rows, messages; service.query = async (...values) => { await rows; return query(...values); };
  const hold = () => { let release; rows = new Promise(resolve => { release = resolve; }); return release; }, holdMessages = () => { let release; messages = new Promise(resolve => { release = resolve; }); return release; };
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 520 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => { const name = path.posix.basename(route.request().url());
    return /^results\.(?:js|css)$/u.test(name) ? route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', name)) }) : route.abort(); });
  let posted = Promise.resolve(); panel.post = data => (posted = posted.then(() => page.evaluate(payload => { window.dispatchEvent(new MessageEvent('message', { data: payload })); }, data)));
  await page.exposeFunction('__post', async message => { await messages; return panel.receive(message); });
  await page.evaluate(() => { window.acquireVsCodeApi = () => ({ postMessage: message => { void window.__post(message); }, getState() {}, setState() {} }); });
  await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
  const settled = async () => { for (let turn = 0; turn < 6; turn++) { await page.waitForTimeout(25); await posted; } };
  host.send(); await settled();
  return { ...all, record, page, errors, hold, holdMessages, settled, enter: async (text = '') => { await page.keyboard.type(text); await page.keyboard.press('Enter'); },
    texts: async () => [await page.inputValue('#table-where'), await page.inputValue('#table-order')], sort: name => page.locator('#grid thead th').nth(name).getByRole('button', { name: /sort/iu }).first().click() };
}

test('what is typed in WHERE while the rows are read stays there, and an untouched field shows the query of the rows', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { record, page, errors, hold, settled, texts, enter, sort, send, asked } = await tablePage(t), first = () => page.locator('#grid tbody tr:nth-child(1) td:nth-child(3)').textContent();
  let release = hold(); await page.click('#table-where'); await enter('n > 3 '); await settled();
  assert.deepEqual([record.paging, await texts()], [true, ['n > 3 ', '']], 'the field does not go back while the rows are read');
  await page.keyboard.type('and n < 9'); release(); await settled(); assert.deepEqual([await texts(), await first(), record.tableQuery.where], [['n > 3 and n < 9', ''], 'row 4', 'n > 3']);
  release = hold(); await enter(); release(); await settled(); assert.deepEqual([await texts(), record.tableQuery.where], [['n > 3 and n < 9', ''], 'n > 3 and n < 9']);
  // A sort from the head of a column writes its text into the other field.
  await sort(2); await settled(); assert.deepEqual(await texts(), ['n > 3 and n < 9', 'label']);
  // Changes of the grid that are not given up: nothing is read, and the field goes back to the query of the rows on show.
  await send(record, 'draftChanged', { modelId: record.result.edit.modelId, count: 1 }); await page.click('#table-order'); await page.keyboard.press('End'); await enter(' desc'); await settled();
  assert.deepEqual([asked.length, await texts(), errors], [1, ['n > 3 and n < 9', 'label'], []]);
});

test('no letter of WHERE is lost to a record that was on its way, and an Enter or the × while rows are read counts afterwards', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { host, record, page, errors, hold, holdMessages, settled, texts, enter, sort } = await tablePage(t), both = async () => { await settled(); await settled(); return [await texts(), record.tableQuery.where, record.tableQuery.order]; };
  // The host is busy when Enter is pressed, and something else sends it the record with the query before.
  let release = holdMessages(); await page.click('#table-where'); await enter('n > 3'); host.send(); await settled(); assert.deepEqual(await texts(), ['n > 3', '']);
  await page.keyboard.type(' and n < 9'); release(); assert.deepEqual(await both(), [['n > 3 and n < 9', ''], 'n > 3', '']);
  // A second Enter while the rows of the first are read, and letters behind it.
  await page.keyboard.press('Control+a'); release = hold(); await enter('n > 4'); await settled(); await enter(' and n < 8'); await page.keyboard.type(' or n = 1'); release();
  assert.deepEqual(await both(), [['n > 4 and n < 8 or n = 1', ''], 'n > 4 and n < 8', '']); assert.equal(record.result.rows.length, 3);
  // Both before the host has heard of the first.
  await page.keyboard.press('Control+a'); release = holdMessages(); await enter('n > 5'); await enter(' and n < 8'); release(); assert.deepEqual(await both(), [['n > 5 and n < 8', ''], 'n > 5 and n < 8', '']);
  // The × while rows are read: the field is empty, and so is the condition in the end.
  release = hold(); await enter(' and n <> 6'); await settled(); await page.click('#table-where-clear'); release(); assert.deepEqual(await both(), [['', ''], '', '']);
  // What was typed and not asked for yet outlives a sort, and the space at the end of a condition its rows.
  await page.click('#table-where'); await page.keyboard.type('n > 3 '); await sort(2); assert.deepEqual(await both(), [['n > 3 ', 'label'], '', 'label']);
  await page.click('#table-where'); await page.keyboard.press('End'); await enter(); await settled(); await page.keyboard.type('and n < 9'); assert.deepEqual(await both(), [['n > 3 and n < 9', 'label'], 'n > 3', 'label']);
  // A wrong condition stays to be corrected, with the letters behind it.
  await page.keyboard.press('Control+a'); release = hold(); await enter('nope > 3'); await settled(); await page.keyboard.type(' or n'); release(); assert.deepEqual((await both())[0], ['nope > 3 or n', 'label']); assert.match(record.gridError.message, /nope/u);
  assert.deepEqual(errors, []);
});

test('the menus of the page go when the focus goes to another part of the window', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { page, settled } = await tablePage(t), leave = () => page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const cell = (row, column) => page.locator(`#grid tbody tr:nth-child(${row}) td:nth-child(${column + 1})`), menus = () => page.getByRole('menu').count();
  const opened = [() => cell(2, 2).click({ button: 'right' }), () => page.locator('#grid thead th').nth(2).click({ button: 'right' }), () => page.getByRole('button', { name: 'WHERE history' }).click(), () => page.locator('#query-page-size').click()];
  await page.locator('#table-where').fill('n > 3'); await page.locator('#table-where').press('Enter'); await settled();
  for (const [index, open] of opened.entries()) {
    await open(); await settled(); assert.ok(await menus() > 0, `menu ${index} opened`);
    await leave(); assert.equal(await menus(), 0, `menu ${index} went`);
  }
});

test('the × of a field takes back an Enter that still waits for the rows', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { record, page, errors, hold, settled, texts, enter } = await tablePage(t), end = async release => { release(); await settled(); await settled(); return [await texts(), record.tableQuery.where, record.tableQuery.order, await page.locator('#grid tbody tr:nth-child(1) td:nth-child(3)').textContent()]; };
  let release = hold(); await page.locator('#output-toolbar').getByLabel('Reload Page').click(); await settled(); assert.equal(record.paging, true);
  await page.click('#table-where'); await enter('n > 3'); await settled(); await page.click('#table-where-clear'); await settled(); assert.deepEqual(await end(release), [['', ''], '', '', 'row 1']);
  release = hold(); await page.click('#table-where'); await enter('n > 3'); await settled(); await page.click('#table-order'); await enter('n desc'); await settled(); await page.click('#table-order-clear'); await settled();
  assert.deepEqual(await end(release), [['n > 3', ''], 'n > 3', '', 'row 4']); assert.deepEqual(errors, []);
});

test('a condition from outside the page takes the place of a text that was not sent, and of none that is typed while its rows are read', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { host, record, tables, page, errors, hold, settled, texts, sort } = await tablePage(t), related = where => tables.open({ key: 'big', where });
  await page.click('#table-where'); await page.keyboard.type('n > 3'); await settled(); await related('n = 7'); await settled(); assert.deepEqual([await texts(), record.tableQuery.where, record.result.rows.length], [['n = 7', ''], 'n = 7', 1]);
  // The same condition once more counts too.
  await page.click('#table-where'); await page.keyboard.type(' or n = 1'); await related('n = 7'); await settled(); assert.deepEqual(await texts(), ['n = 7', '']);
  const release = hold(), opened = related('n = 8'); await settled(); assert.deepEqual(await texts(), ['n = 8', '']); await page.click('#table-where'); await page.keyboard.type(' or n = 9'); release(); await opened; await settled();
  assert.deepEqual([await texts(), record.tableQuery.where], [['n = 8 or n = 9', ''], 'n = 8']);
  // A sort is no such condition, and neither is the query that comes back after one that failed.
  await sort(2); await settled(); assert.deepEqual([await texts(), record.tableQuery.where], [['n = 8 or n = 9', 'label'], 'n = 8']);
  await related('nope = 1'); await settled(); assert.equal((await texts())[0], 'nope = 1'); await page.click('#table-where'); await page.keyboard.press('End'); await page.keyboard.type('0');
  await host.fetchResultPage(record, 0, 10, { again: true }); await settled(); assert.deepEqual([await texts(), record.tableQuery.where, errors], [['nope = 10', 'label'], 'n = 8', []]);
});

test('no cell opens while other rows are on their way, because its change would go with the old ones', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { host, record, page, errors, hold, settled, enter } = await tablePage(t), cell = page.locator('#grid tbody tr:nth-child(2) td:nth-child(3)'), editor = page.locator('.inline-cell-input');
  const open = async () => { await cell.dblclick(); await settled(); const isOpen = await editor.count() > 0; if (isOpen) { await page.keyboard.press('Escape'); await settled(); } return isOpen; };
  for (const [name, start] of [['WHERE', async () => { await page.click('#table-where'); await enter('n > 0'); }], ['a sort', () => page.locator('#grid thead th').nth(2).getByRole('button', { name: /sort/iu }).first().click()], ['Last Page', async () => { void host.fetchResultPage(record, -10, 10); }]]) {
    const release = hold(); await start(); await settled(); assert.deepEqual([record.paging, await open()], [true, false], name); release(); await settled(); await settled(); assert.deepEqual([record.paging, record.awaitsRows, await open()], [false, false, true], `${name}, the rows are there`);
  }
  // Rows that never came leave the grid as it was, also when the counting before them fails.
  await page.click('#table-where'); await page.keyboard.press('Control+a'); await enter('nope > 0'); await settled(); assert.deepEqual([record.awaitsRows, await open()], [false, true]);
  const { fetch, statement } = host.pageFetchers.get(record); host.pageFetchers.set(record, { fetch, statement, count: { sql: '', run: async () => { throw Error('The count failed.'); } } });
  await assert.rejects(host.fetchResultPage(record, -10, 10), /count failed/u); await settled(); assert.deepEqual([record.awaitsRows, await open(), errors], [false, true, []]);
});

test('a condition that fails once more stays in the field of a table that could not be read', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { tables, record, page, errors, hold, holdMessages, settled, texts, enter } = await tablePage(t, { memory: { big: { where: 'gone > 1', order: '' } } }); assert.deepEqual([record.state, await texts()], ['error', ['gone > 1', '']]);
  await page.click('#table-where'); await page.keyboard.press('Control+a'); await enter('alsogone > 3'); await settled(); assert.match(record.error, /alsogone/u); assert.deepEqual(await texts(), ['alsogone > 3', '']);
  // Enter on its way while the host reads the same rows again: it is answered as well, behind them.
  const arrive = holdMessages(), release = hold(); await page.click('#table-where'); await page.keyboard.press('Control+a'); await enter('goneas > 5'); const again = tables.open({ key: 'big', where: 'alsogone > 3' }); arrive(); await settled(); assert.equal(record.state, 'running'); release(); await again; await settled(); assert.match(record.error, /goneas/u); assert.deepEqual(await texts(), ['goneas > 5', '']);
  await page.click('#table-where'); await page.keyboard.press('Control+a'); await enter('n > 3'); await settled(); assert.deepEqual([record.state, record.result.rows.length, await texts(), errors], ['done', 10, ['n > 3', ''], []]);
});

test('Enter behind Ctrl+A runs the condition and takes no choice into it', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { record, page, errors, settled, texts } = await tablePage(t), list = page.locator('#table-where-choices');
  await page.click('#table-where'); await page.keyboard.type('n > 3 and la'); assert.equal(await list.count(), 1); await page.keyboard.press('Control+a'); await settled(); assert.equal(await list.count(), 0);
  // Pressed before the page has been told of the selection.
  await page.keyboard.press('End'); await page.keyboard.press('Control+Space'); assert.equal(await list.count(), 1); await page.locator('#table-where').evaluate(field => { field.select(); field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }); await settled();
  assert.deepEqual([await list.count(), await texts(), errors], [0, ['n > 3 and la', ''], []]); assert.match(record.gridError.message, /la/u);
});

test('the menu of the window over a text of the page leaves the popup or the cell editor under it open', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { page, errors, settled } = await tablePage(t), leave = () => page.evaluate(() => window.dispatchEvent(new Event('blur'))), sent = () => page.evaluate(() => window.told.splice(0)), popup = page.locator('#result-local-filter-popup');
  await page.evaluate(() => { window.told = []; const post = window.__post; window.__post = message => { window.told.push(message.type); return post(message); }; });
  const open = async () => { await page.locator('[aria-label="Local Filter label"]').click(); await popup.waitFor(); }, menu = selector => page.locator(selector).click({ button: 'right' });
  await open(); await menu('#result-local-filter-search'); await leave(); await settled(); assert.equal(await popup.isVisible(), true, 'the menu has the focus'); await page.waitForTimeout(350); await leave(); assert.equal(await popup.count() && await popup.isVisible(), false, 'the focus goes elsewhere later');
  // No menu came: a key in the page tells it.
  await open(); await menu('#result-local-filter-search'); await page.keyboard.press('a'); await leave(); assert.equal(await popup.count() && await popup.isVisible(), false);
  const cell = page.locator('#grid tbody tr:nth-child(2) td:nth-child(3)'); await cell.dblclick(); await page.locator('.inline-cell-input').waitFor(); await sent(); await menu('.inline-cell-input'); await leave(); await page.waitForTimeout(350); assert.deepEqual((await sent()).filter(type => type === 'cellLeft'), []);
  await leave(); await settled(); assert.deepEqual([(await sent()).filter(type => type === 'cellLeft'), errors], [['cellLeft'], []]);
});

test('a condition from outside the page that comes while rows are read runs behind them, the last one of several', async t => {
  const { host, tables, services, open, output } = await tablesOf(t), related = where => tables.open({ key: 'big', where }), read = () => [record.state, record.tableQuery.where, record.result.rows.map(([n]) => Number(n)), record.gridError, record.sql.split('\n')[2]];
  // The first rows are on their way, as after F4 on a slow server, and F4 on another row opens the same table.
  const first = open(), service = services[0], query = service.query.bind(service); let rows, release; const hold = () => { rows = new Promise(resolve => { release = resolve; }); }; service.query = async (...values) => { await rows; return query(...values); }; hold();
  const [record] = host.history, both = [related('n = 7'), related('n = 8')]; await new Promise(setImmediate); assert.deepEqual([record.state, record.tableQuery.where], ['running', 'n = 8'], 'the field shows it at once');
  release(); await Promise.all([first, ...both]); assert.deepEqual(read(), ['done', 'n = 8', [8], undefined, 'WHERE n = 8']); assert.deepEqual(output(), ['(connected) SELECT t.* FROM big t LIMIT 11', 'SELECT t.* FROM big t WHERE n = 8 LIMIT 11']);
  // The same while other rows of an open table are read, and behind a reading that fails.
  for (const before of ['n > 3', 'nope = 1']) { hold(); const paged = tables.handle(record.id, { type: 'queryTable', where: before, order: '' }), next = related('n = 9'); release(); await Promise.all([paged, next]); assert.deepEqual(read(), ['done', 'n = 9', [9], undefined, 'WHERE n = 9'], before); await related('n = 8'); }
  // A tab that is closed meanwhile asks for nothing any more.
  hold(); const paged = tables.handle(record.id, { type: 'queryTable', where: 'n > 3', order: '' }), next = related('n = 9'), count = output().length; tables.results.dropTableResult(record.id); release(); await Promise.all([paged, next]); assert.equal(output().length, count);
});

test('a table whose connection is lost while its rows are read shows that nothing is open any more', async t => {
  const { host, open, send, change, services } = await tablesOf(t), record = await open(), state = () => (({ connected, inTransaction, autocommit }) => [connected, inTransaction, autocommit])(record.sessionState);
  const lose = () => { const { connection } = services[0]._sessions.get('table'); connection.run = async () => { await connection.close(); throw Error('The connection was lost.'); }; };
  for (const [name, read] of [['a condition', () => send(record, 'queryTable', { where: 'n > 3', order: '' })], ['another page', () => host.fetchResultPage(record, 10, 10).catch(() => {})], ['Count Rows', () => host.countResultRows(record).catch(() => {})]]) {
    await send(record, 'setTransactionMode', { mode: 'manual' }); await send(record, 'submitChanges', change({ updates: [{ rowId: record.result.edit.rowIds[1], values: { label: { kind: 'value', text: 'mine' } } }] })); assert.deepEqual(state(), [true, true, false], name);
    lose(); await read(); assert.deepEqual(state(), [false, false, false], name);
    // The next statement makes a new connection.
    await send(record, 'queryTable', { where: '', order: '' }); assert.deepEqual([state(), record.result.rows.length, record.gridError], [[true, false, false], 10, undefined], name);
  }
});

test('what is asked for in WHERE while something else is under way is asked behind it', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { record, services: [service], page, errors, hold, holdMessages, settled, texts, enter, asked } = await tablePage(t, { answers: [true] }), cell = page.locator('#grid tbody tr:nth-child(2) td:nth-child(3)');
  const end = async () => { for (let turn = 0; turn < 4; turn++) await settled(); return [await texts(), record.tableQuery.where, Number(record.result.rows[0][0]), record.hasDraft]; };
  const change = async text => { await cell.dblclick(); await page.keyboard.press('Control+a'); await enter(text); await settled(); }, submits = service.submitRows.bind(service);
  /** Submits, and answers what lets the statement go. */
  const submit = async () => { let release; const waits = new Promise(resolve => { release = resolve; }); service.submitRows = async (...values) => { await waits; return submits(...values); }; await page.locator('#output-toolbar').getByLabel(/^Submit/u).first().click(); await settled(); assert.equal(record.editBusy, true); return release; };
  await page.click('#table-where'); await enter('n > 3'); await settled(); await change('mine');
  let release = await submit(); await page.click('#table-where-clear'); await settled(); release(); assert.deepEqual(await end(), [['', ''], '', 1, false], 'the × during a Submit');
  await change('yours'); release = await submit(); await page.click('#table-where'); await enter('n > 5'); await settled(); release(); assert.deepEqual(await end(), [['n > 5', ''], 'n > 5', 6, false], 'Enter during a Submit');
  // Changes that were made before a count began, and of which nobody was asked yet: the question comes behind the count.
  await change('more'); release = hold(); await page.click('#query-row-total'); await settled(); assert.equal(record.paging, true); await page.click('#table-where'); await page.keyboard.press('Control+a'); await enter('n > 6'); await settled(); release(); assert.deepEqual([await end(), asked.length], [[['n > 6', ''], 'n > 6', 7, false], 1]);
  // The × before the host has heard of the Enter before it.
  await page.click('#table-where-clear'); await end(); release = holdMessages(); await page.click('#table-where'); await enter('n > 3'); await page.click('#table-where-clear'); await settled(); release(); assert.deepEqual(await end(), [['', ''], '', 1, false]);
  assert.deepEqual(errors, []);
});

test('Enter during Last Page of a table with large values runs when both of its readings are over', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { record, services: [service], page, errors, settled, texts, enter } = await tablePage(t, { table: 'wide', size: 500, more: `; CREATE TABLE wide(n INTEGER PRIMARY KEY, body TEXT); INSERT INTO wide WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 400) SELECT i, printf('%.*c', 20000, 'x') FROM c` });
  const query = service.query.bind(service), waiting = [], step = async () => { for (let turn = 0; turn < 40 && !waiting.length; turn++) await settled(); waiting.shift()(); await settled(); }; service.query = async (...values) => { await new Promise(resolve => waiting.push(resolve)); return query(...values); };
  await page.click('#query-page-last'); await step(); await page.click('#table-where'); await enter('n < 5'); await step(); assert.deepEqual([record.result.startRow, await texts()], [1, ['n < 5', '']], 'the second reading');
  await step(); assert.deepEqual([record.paging, await texts()], [true, ['n < 5', '']], 'the condition'); await step(); await settled(); assert.deepEqual([record.paging, await texts(), record.tableQuery.where, record.result.rows.length, waiting, errors], [false, ['n < 5', ''], 'n < 5', 4, [], []]);
});

test('the arrows go on in the grid after a sort, another page, Reload Page and Count Rows', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { host, page, errors, hold, settled, enter, sort } = await tablePage(t), cell = (row, column) => page.locator(`#grid tbody tr:nth-child(${row}) td:nth-child(${column + 1})`);
  const at = () => page.evaluate(() => { const cell = document.activeElement, id = cell.id; return id ? '#' + id : cell.matches('#grid td') ? [cell.parentElement.sectionRowIndex + 1, cell.cellIndex] : cell.tagName; }), button = name => page.locator('#output-toolbar').getByLabel(name, { exact: true }).click();
  // Without a chosen cell none gets chosen: the grid itself has the keys.
  await sort(2); await settled(); assert.equal(await at(), '#grid'); await page.keyboard.press('ArrowDown'); assert.deepEqual(await at(), [1, 1]);
  await page.click('#query-page-size'); await page.getByRole('menuitemradio', { name: '10', exact: true }).click(); await settled();
  for (const [name, press] of [['a sort', () => sort(2)], ['Count Rows', () => page.click('#query-row-total')], ['Next Page', () => page.click('#page-next')], ['Previous Page', () => page.click('#page-previous')], ['Last Page', () => page.click('#query-page-last')], ['First Page', () => page.click('#query-page-first')], ['Reload Page', () => button('Reload Page')]]) {
    await cell(3, 2).click(); await settled(); const release = hold(); await press(); await settled(); assert.deepEqual(await at(), [3, 2], `${name}, while it reads`); release(); await settled(); await settled(); assert.deepEqual(await at(), [3, 2], name); await page.keyboard.press('ArrowDown'); assert.deepEqual(await at(), [4, 2], name);
  }
  // A cell that is chosen while the rows of a condition are read, and a button that takes the focus and stays.
  const release = hold(); await page.click('#table-where'); await enter('n > 0'); await settled(); await cell(2, 2).click(); release(); await settled(); await settled(); assert.deepEqual(await at(), [2, 2]);
  await page.focus('#output-find'); host.send(); await settled(); assert.equal(await at(), '#output-find');
  // The × leaves the caret in its field, whether it has asked for something or not.
  await page.click('#table-where-clear'); await settled(); assert.deepEqual([await at(), errors], ['#table-where', []]);
});

test('a cell can be copied while other rows are read, and a Submit waits for the count of the rows', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { host, record, page, errors, clipped, read, hold, settled, enter } = await tablePage(t), cell = page.locator('#grid tbody tr:nth-child(2) td:nth-child(3)'), submit = page.locator('#output-toolbar').getByLabel(/^Submit/u).first(), preview = page.locator('#output-preview');
  let release = hold(); await page.click('#table-where'); await enter('n > 0'); await settled(); await cell.click(); await page.keyboard.press('Control+c'); await settled(); assert.deepEqual([record.paging, clipped, host.exportable(record)], [true, ['row 2'], true]); release(); await settled();
  await cell.dblclick(); await page.keyboard.press('Control+a'); await enter('mine'); await settled(); const pressed = async () => [await submit.isEnabled(), await preview.isEnabled()]; assert.deepEqual(await pressed(), [true, true]);
  // The count leaves the rows as they are: a cell can be changed meanwhile.
  release = hold(); await page.click('#query-row-total'); await settled(); assert.deepEqual([record.paging, await pressed()], [true, [false, false]]); await cell.dblclick(); await page.keyboard.press('Control+a'); await enter('yours'); await settled();
  release(); await settled(); await settled(); assert.deepEqual([record.countedRows, await pressed()], [25, [true, true]]); await submit.click(); await settled(); await settled(); assert.deepEqual([read('select label from big where n = 2'), record.hasDraft, errors], [['yours'], false, []]);
});
