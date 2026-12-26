'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { MysqlTables } = require('../src/db/live/mysql-tables');
const { LiveGrid } = require('../src/live-grid');
const { LiveTables } = require('../src/live-table');
const { relationsOf, relationWhere } = require('../src/live-relations');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('the filter for related rows is written as DataGrip writes it', () => {
  const shown = [{ name: 'id', kind: 'integer' }, { name: 'box_id', kind: 'integer' }, { name: 'code', kind: 'text' }];
  const where = (link, ...rows) => relationWhere(link, { shown, rows, dialect: 'sqlite' });
  const one = { columns: ['box_id'], referenced: ['id'] }, two = { columns: ['BOX_ID', 'code'], referenced: ['a', 'order'] };
  assert.equal(where(one, [1, 7, 'x']), 'id = 7');
  assert.equal(where(one, [1, 7, 'x'], [2, 8, 'x']), 'id IN (7, 8)');
  assert.equal(where(one, [1, 7, 'x'], [2, 7, 'y']), 'id = 7', 'equal values count once');
  assert.equal(where(one, [1, null, 'x']), 'id IS NULL');
  assert.equal(where(one, [1, 7, 'x'], [2, 8, 'x'], [3, null, 'x']), 'id IN (7, 8) OR id IS NULL');
  assert.equal(where(two, [1, 7, "it's"]), `a = 7 AND "order" = 'it''s'`);
  assert.equal(where(two, [1, 7, 'x'], [2, null, 'y']), `a = 7 AND "order" = 'x' OR a IS NULL AND "order" = 'y'`);
  assert.deepEqual(relationsOf([one, two, { columns: ['code', 'gone'], referenced: ['a', 'b'] }], 'code', shown), [two], 'a key with a column that is not shown leads nowhere');
});

const SCHEMA = `CREATE TABLE box(id INTEGER PRIMARY KEY, label TEXT); INSERT INTO box VALUES (1, 'a'), (2, 'b'), (3, NULL);
  CREATE TABLE item(id INTEGER PRIMARY KEY, box_id INTEGER REFERENCES box, other_id INTEGER REFERENCES box(id), note TEXT);
  INSERT INTO item VALUES (10, 1, 2, 'x'), (11, 2, 2, 'y'), (12, NULL, 3, 'z'), (13, 1, NULL, 'w');
  CREATE TABLE pair(a INTEGER, b TEXT, label TEXT, PRIMARY KEY(a, b)); INSERT INTO pair VALUES (1, 'x', 'one'), (1, 'y', 'two');
  CREATE TABLE used(id INTEGER PRIMARY KEY, pa INTEGER, pb TEXT, FOREIGN KEY(pa, pb) REFERENCES pair(a, b)); INSERT INTO used VALUES (1, 1, 'x'), (2, 1, 'y');`;

/** Tables of a SQLite file, each in a panel of its own. */
async function tablesOf(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-relations-')), file = path.join(folder, 'own.sqlite'), db = new DatabaseSync(file);
  db.exec(SCHEMA); db.close();
  const panels = [];
  let grid, tables;
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts) }, env: { clipboard: { writeText: async () => {} } }, ViewColumn: { Active: -1 }, commands: { executeCommand: async () => {} }, workspace: { isTrusted: true },
    window: { showErrorMessage: message => { throw Error(message); }, createWebviewPanel(_type, title) {
      const panel = { title, active: true, visible: true, reveal() { panel.revealed = (panel.revealed ?? 0) + 1; }, onDidDispose: () => ({ dispose() {} }), onDidChangeViewState: () => ({ dispose() {} }), dispose() {},
        webview: { html: '', cspSource: 'https://rocketbrain.test', asWebviewUri: uri => `https://rocketbrain.test/assets/${path.posix.basename(uri)}`,
          onDidReceiveMessage: handler => { panel.receive = handler; return { dispose() {} }; }, postMessage: async data => { panel.last = data; return panel.post?.(data); } } };
      panels.push(panel);
      return panel;
    } } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, {
    editAction: (id, message) => tables.handle(id, message), resultPaged: id => tables.paged(id), leaveGridChanges: async () => true, relatedAction: (id, selection) => grid.related(id, selection),
    resultClosed: id => { grid.forget(id); tables.closed(id); }, tablePanelClosed: record => host.dropTableResult(record.id) });
  grid = new LiveGrid({ results: host, withSession: () => { throw Error('A table has its own session.'); }, ask: async () => true });
  tables = new LiveTables({ results: host, grid });
  t.after(async () => { await tables.dispose(); fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const show = (object, where) => tables.open({ key: object.name, source: { id: 's1', name: 'own.sqlite' }, table: object.name, schema: 'main', kind: 'table', dialect: 'sqlite', where, openRelated: show,
    createService: () => new LiveConsoleService(createSqliteSource({ file })) });
  const open = async name => { const id = await show({ name }); return host.history.find(record => record.id === id); };
  const tab = name => host.history.find(record => record.tableKey === name), rows = name => tab(name).result.rows.map(row => row.map(value => value === null ? null : String(value)));
  const follow = (record, column, at, target) => grid.related(record.id, { modelId: record.result.edit.modelId, column, rowIds: at.map(index => record.result.edit.rowIds[index]), target });
  return { host, grid, tables, panels, open, tab, rows, follow };
}

test('a foreign key leads to the rows of the other table and back', async t => {
  const { open, tab, rows, follow, panels, tables } = await tablesOf(t), item = await open('item');
  assert.deepEqual(item.result.edit.columns.map(column => [column.name, column.primaryKey, column.foreignKey]), [['id', true, false], ['box_id', false, true], ['other_id', false, true], ['note', false, false]]);
  for (let turn = 0; turn < 40 && !item.relatedColumns; turn++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.deepEqual(item.relatedColumns, ['box_id', 'other_id'], 'nothing points at item');

  assert.equal(await follow(item, 1, [0]), undefined, 'one relation opens at once');
  assert.deepEqual([tab('box').tableQuery.where, rows('box')], ['id = 1', [['1', 'a']]]);
  await follow(item, 1, [0, 1, 2]);
  assert.deepEqual([tab('box').tableQuery.where, rows('box').length, panels.length], ['id IN (1, 2) OR id IS NULL', 2, 2], 'the open tab takes the new filter');
  assert.equal(await follow(item, 3, [0]), undefined);
  assert.equal(tab('box').tableQuery.where, 'id IN (1, 2) OR id IS NULL', 'a column without relations leads nowhere');

  // ORDER BY stays, as in the original.
  const box = tab('box');
  await tables.handle(box.id, { type: 'queryTable', where: '', order: 'label DESC' });
  await follow(item, 2, [0]);
  assert.deepEqual([box.tableQuery.where, box.tableQuery.order], ['id = 2', 'label DESC']);

  const targets = await follow(box, 0, [0]);
  assert.deepEqual(targets, [{ table: 'item', columns: ['box_id'] }, { table: 'item', columns: ['other_id'] }]);
  await follow(box, 0, [0], 1);
  assert.deepEqual([tab('item').tableQuery.where, rows('item').map(([id]) => id)], ['other_id = 2', ['10', '11']]);
  await assert.rejects(follow({ ...box, result: { edit: { modelId: box.result.edit.modelId, rowIds: ['gone'] } } }, 0, [0]), /The rows changed/u);
});

test('a key of two columns leads by both', async t => {
  const { open, tab, rows, follow } = await tablesOf(t), used = await open('used');
  await follow(used, 2, [0, 1]);
  assert.deepEqual([tab('pair').tableQuery.where, rows('pair').map(row => row[2])], ["a = 1 AND b = 'x' OR a = 1 AND b = 'y'", ['one', 'two']]);
  assert.equal(await follow(tab('pair'), 0, [1]), undefined);
  assert.deepEqual([tab('used').tableQuery.where, rows('used')], ["pa = 1 AND pb = 'y'", [['2', '1', 'y']]]);
});

test('F4 opens the list of targets below the cell', { skip: runtime.skip, timeout: 60000 }, async t => {
  const { open, tab, panels } = await tablesOf(t);
  await open('box');
  const panel = panels[0], browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 480 } }), errors = [];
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
  const settled = async () => { for (let turn = 0; turn < 12; turn++) { await page.waitForTimeout(25); await posted; } };
  await settled();
  const marks = () => page.evaluate(() => [...document.querySelectorAll('#grid thead th[data-column-mark]')].map(item => item.dataset.columnMark));
  assert.deepEqual(await marks(), ['primary', 'plain']);
  const cell = page.locator('#grid tbody tr:nth-child(2) td:nth-child(2)');
  await cell.click();
  await page.keyboard.press('F4');
  await settled();
  const popup = page.getByRole('menu', { name: 'Choose Target' });
  assert.deepEqual(await popup.getByRole('menuitem').allTextContents(), ['item:(box_id)', 'item:(other_id)']);
  const [below, above] = [await popup.boundingBox(), await cell.boundingBox()];
  assert.ok(Math.abs(below.x - above.x) < 2 && Math.abs(below.y - above.y - above.height) < 2, 'the list stands below the cell');
  if (process.env.ROCKETBRAIN_SHOT) await page.screenshot({ path: process.env.ROCKETBRAIN_SHOT });
  await page.keyboard.press('Escape');
  assert.deepEqual([await popup.count(), await cell.evaluate(item => item === document.activeElement.closest('td'))], [0, true]);

  await page.keyboard.press('F4');
  await settled();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await settled();
  assert.equal(tab('item')?.tableQuery.where, 'other_id = 2');

  // The menu row is on only where a relation exists.
  const row = async column => {
    await page.locator(`#grid tbody tr:nth-child(1) td:nth-child(${column + 1})`).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Go To/u }).click();
    const enabled = await page.getByRole('menuitem', { name: /^Related Rows/u }).isEnabled();
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    return enabled;
  };
  assert.deepEqual([await row(1), await row(2)], [true, false]);
  assert.deepEqual(errors, []);
});

test('a MySQL connection stays as long as a table needs it', async () => {
  const log = [], states = new Map([['default', { readOnly: true }]]);
  const db = { getSessionControl: () => 'legacy', clientSessionId: (_kind, id) => id, consoleQueryLimits: { maxRows: 500, timeoutMs: 1000 },
    getSessionState: id => { if (!states.has(id)) throw Error('No session'); return states.get(id); },
    openSession: async (id, { readOnly }) => { states.set(id, { id, readOnly, inTransaction: false, database: 'shop' }); log.push(['open', id, readOnly]); return states.get(id); },
    query: async (sql, options) => { log.push(['query', sql, options]); return {}; }, reconnect: async id => { states.get(id).needsReconnect = false; log.push(['reconnect', id]); },
    closeSession: async id => { states.delete(id); log.push(['close', id]); } };
  const tables = new MysqlTables(), one = tables.service(db), two = tables.service(db);
  assert.equal((await one.openSession('table', { readOnly: false })).database, 'shop');
  await two.openSession('table', { readOnly: false });
  states.get('live-table-1').needsReconnect = true;
  await one.query('SELECT 1', { sessionId: 'table', maxRows: 10, skipRows: 0 });
  assert.deepEqual(log.splice(0), [['open', 'live-table-1', false], ['open', 'live-table-2', false], ['reconnect', 'live-table-1'],
    ['query', 'SELECT 1', { sessionId: 'live-table-1', maxRows: 10, skipRows: 0, timeoutMs: 1000, direct: true }]]);
  await tables.retire(db, async () => { log.push(['dispose']); });
  await one.dispose(); await one.dispose();
  assert.deepEqual(log.splice(0), [['close', 'live-table-1']]);
  await two.dispose();
  assert.deepEqual(log.splice(0), [['close', 'live-table-2'], ['dispose']]);
  await tables.retire(db, async () => { log.push(['dispose']); });
  assert.deepEqual(log, [['dispose']], 'a connection without tables ends at once');
});

test('a table of a read-only MySQL source stays read-only', async () => {
  const opened = [], db = { getSessionControl: () => 'legacy', clientSessionId: (_kind, id) => id, getSessionState: id => { if (id !== 'default') throw Error('No session'); return { writeProtection: { connectionReadOnly: true } }; },
    openSession: async (id, { readOnly }) => { opened.push(readOnly); return { readOnly }; } };
  await new MysqlTables().service(db).openSession('table', { readOnly: false });
  assert.deepEqual(opened, [true]);
});
