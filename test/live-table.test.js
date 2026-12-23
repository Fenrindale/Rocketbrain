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
async function tablesOf(t, { answers = [], size = 10, more = '', service: made } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-live-table-')), file = path.join(folder, 'grid.sqlite');
  const db = new DatabaseSync(file);
  db.exec(SCHEMA + more);
  db.close();
  const panels = [], contexts = {}, asked = [], opened = [], remembered = new Map();
  let grid, tables, width = size;
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value }, env: { clipboard: { writeText: async () => {} } }, ViewColumn: { Active: -1 },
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
  return { host, tables, panels, contexts, open, read, send, change, asked, output, opened, services, changed, resize: value => { width = value; } };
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
