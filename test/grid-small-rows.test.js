'use strict';

// Rows of the menus of a grid that had no effect, the sign over rows that are read, and the sheet with the statement (docs/desktop-05970-data-editor.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createResultExtract } = require('../src/db/result-extract');
const { workbookWriter } = require('../src/db/result-xlsx');
const { inspectXlsx, sheetToImport } = require('../src/db/grid-xlsx');
const { gridOf, runtime } = require('./helpers/grid-page');
const { tablePage } = require('./helpers/live-table');
const { setting } = require('./helpers/transfer-setting');

const options = { skip: runtime.skip, timeout: 60000 };
const statementIn = (book, sheet = book.sheets[1]) => sheetToImport(book, { sheetId: sheet.id, hasHeader: false }).rows.map(row => row[0]).join('\n');

test('the statements leave out computed columns, and numbered ones where that is chosen; an UPDATE still finds its row', () => {
  const columns = ['id', 'name', 'twice'], result = { columns, fields: columns.map(name => ({ name, type: name === 'name' ? 'text' : 'integer' })), rows: [[1, 'a', 2]],
    edit: { columns: [{ name: 'id', primaryKey: true, autoIncrement: true, defaultValue: null }, { name: 'name' }, { name: 'twice', generated: true }] } };
  const of = (extractor, more) => createResultExtract(result, extractor, { table: 't', dialect: 'sqlite', ...more });
  assert.equal(of('insert'), "INSERT INTO t (id, name) VALUES (1, 'a');");
  assert.equal(of('insert', { generated: false }), "INSERT INTO t (name) VALUES ('a');");
  assert.equal(of('insert', { computed: true, generated: false }), "INSERT INTO t (name, twice) VALUES ('a', 2);");
  assert.equal(of('sql-updates', { generated: false }), "UPDATE t SET name = 'a' WHERE id = 1;");
  assert.equal(of('csv', { generated: false }), '1,a,2');
  // A column with a default that counts, as serial of PostgreSQL has it.
  result.edit.columns[0].defaultValue = "nextval('t_id_seq')";
  assert.equal(of('insert', { generated: false }), "INSERT INTO t (name) VALUES ('a');");
});

test('a workbook has a second sheet with the statement where there is one', async () => {
  const made = async (query, rows = [[1]]) => { const parts = [], book = workbookWriter(async bytes => { parts.push(bytes); }, { query }); await book.push(['n'], rows); await book.end(); return inspectXlsx(Buffer.concat(parts)); };
  const sql = '-- what stands there\nselect n\n  from "t" where a < 3 & 1', book = await made(sql);
  assert.deepEqual(book.sheets.map(sheet => sheet.name), ['Result 1', 'Query']);
  assert.equal(statementIn(book), sql);
  assert.deepEqual((await made(undefined)).sheets.map(sheet => sheet.name), ['Result 1']);
  // Longer than a cell takes, in characters and in lines.
  const lines = Array(600).fill('select 1').join('\n'), wide = 'select ' + 'x'.repeat(70000);
  assert.equal(statementIn(await made(lines)), lines);
  assert.equal(statementIn(await made(wide)).replaceAll('\n', ''), wide);
});

test('the export of a table writes its statement, and leaves the sheet away when that is chosen', async t => {
  const asked = [], found = await setting(t, async (_command, request, ask) => {
    asked.push(request.extractors.find(({ id }) => id === 'xlsx'));
    for (const [name, chosen] of [['with', {}], ['without', { separateSheet: false }]]) { await ask('exportRun', { extractor: 'xlsx', options: chosen, place: path.join(found.folder, name + '.xlsx') }); while (!found.told.some(([, text]) => text.includes(name + '.xlsx'))) await found.once(); }
  });
  found.sql('shop', "create table visit(id integer primary key, name text); insert into visit values (1, 'a')");
  await found.transfer.exportData(found.source('shop'), [{ schema: 'main', name: 'visit' }]);
  while (found.told.length < 2) await found.once();
  assert.deepEqual([asked[0].options, asked[0].on], [['transpose', 'separateSheet'], { separateSheet: true }]);
  const read = async name => inspectXlsx(fs.readFileSync(path.join(found.folder, name + '.xlsx'))), sheets = async name => (await read(name)).sheets.map(sheet => sheet.name);
  assert.match(statementIn(await read('with')), /^select .*id.*name\nfrom .*visit/su);
  assert.deepEqual([await sheets('with'), await sheets('without')], [['Result 1', 'Query'], ['Result 1']]);
});

const opener = page => async (button, name) => { await page.locator(button).click(); const menu = page.getByRole('menu', { name, exact: true }); await menu.waitFor(); return menu; };

test('Copy Query to Console hands the statement to a console of the same data source', options, async t => {
  const made = await gridOf(t, 'select 1 as one'), { page, host, settled, errors } = made, opened = [], open = opener(page);
  let menu = await open('#output-options', 'Options');
  assert.equal(await menu.getByRole('menuitem', { name: 'Copy Query to Console' }).isDisabled(), true, 'without a data source there is no console');
  await page.keyboard.press('Escape');
  host.sourceIdOf = () => 'source-1'; host.queryConsole = async (...args) => { opened.push(args); }; host.send(); await settled();
  menu = await open('#output-options', 'Options');
  await menu.getByRole('menuitem', { name: 'Copy Query to Console' }).click(); await settled();
  assert.deepEqual([opened, errors], [[['source-1', 'select 1 as one\n']], []]);
});

test('both Skip rows are kept and are heeded by a copy', options, async t => {
  const before = ['create table sold(id integer primary key autoincrement, name text, twice integer generated always as (id * 2))', "insert into sold(name) values ('a')"];
  const { page, cell, host, vscode, settled, errors } = await gridOf(t, 'select * from sold', { before }), saved = new Map([['rocketbrain.database.dataExtractor', 'insert']]), copied = [];
  host.context.globalState = { get: (key, usual) => saved.get(key) ?? usual, update: async (key, value) => { saved.set(key, value); } };
  vscode.env.clipboard = { writeText: async text => { copied.push(text); } };
  const extractors = page.locator('#output-extractor'), popup = page.getByRole('menu', { name: 'Data Extractors' }), row = name => popup.getByRole('menuitemcheckbox', { name });
  const choose = async name => { await extractors.click(); const was = await row(name).getAttribute('aria-checked'); await row(name).click(); await settled(); return was; };
  const copy = async () => { await host.copyResult(host.history[0], 'insert'); return copied.at(-1); };
  await cell(1, 1).click();
  assert.match(await copy(), /\(id, name\)/u);
  assert.equal(await choose('Skip Generated Columns'), 'false');
  assert.deepEqual([saved.get('rocketbrain.database.skippedColumns'), /\(name\)/u.test(await copy())], [{ computed: true, generated: true }, true]);
  assert.equal(await choose('Skip Computed Columns'), 'true');
  assert.match(await copy(), /\(name, twice\)/u);
  assert.equal(await choose('Skip Generated Columns'), 'true');
  assert.deepEqual([await copy().then(text => /\(id, name, twice\)/u.test(text)), errors], [true, []]);
});

test('true and false take colours with the numbers, and only while Color Boolean Columns is on', options, async t => {
  const { page, settled, errors } = await gridOf(t, 'select * from flags order by id', { before: ['create table flags(id integer primary key, done boolean)', 'insert into flags values (1, 0), (2, 1), (3, null)'] }), open = opener(page);
  const choose = async name => { const menu = await open('#output-coloring', 'Table Coloring Options'), row = menu.locator('button').filter({ hasText: name }), was = [await row.getAttribute('aria-checked'), await row.isDisabled()]; await row.click({ trial: false, force: true }).catch(() => {}); await settled(); return was; };
  const share = () => page.locator('#grid tbody td:nth-child(3)').evaluateAll(cells => cells.map(cell => /(\d+)%/u.exec(cell.style.backgroundColor)?.[1] ?? ''));
  let menu = await open('#output-coloring', 'Table Coloring Options');
  assert.equal(await menu.locator('button').filter({ hasText: 'Color Boolean Columns' }).isDisabled(), true);
  await page.keyboard.press('Escape');
  await choose('Sequential');
  assert.deepEqual(await share(), ['0', '45', '']);
  assert.deepEqual(await choose('Color Boolean Columns'), ['true', false]);
  assert.deepEqual(await share(), ['', '', '']);
  await choose('Color Boolean Columns'); await choose('Diverging');
  assert.deepEqual([await share(), errors], [['45', '45', ''], []]);
});

test('Custom Update Interval takes whole seconds, shows them in the list, and 0 turns the refresh off', options, async t => {
  const { page, settled, errors, host } = await gridOf(t, 'select 1 as one'), open = opener(page), dialog = page.getByRole('dialog', { name: 'Custom Update Interval' }), button = page.locator('#output-auto-refresh');
  let count = 0; const read = host.reloadResult; host.reloadResult = function (...args) { count++; return read.apply(this, args); };
  const ask = async () => { const menu = await open('#output-auto-refresh', 'Table Result Auto Refresh'); await menu.locator('button').filter({ hasText: 'Custom…' }).click(); await dialog.waitFor(); };
  await ask();
  assert.equal(await dialog.getByLabel('Update interval in seconds').inputValue(), '0');
  await page.keyboard.press('Escape');
  assert.deepEqual([await dialog.count(), await button.getAttribute('aria-pressed')], [0, 'false']);
  await ask(); await page.keyboard.type('1'); await page.keyboard.press('Enter');
  assert.deepEqual([await dialog.count(), await button.getAttribute('aria-pressed')], [0, 'true']);
  // It goes on behind the first one.
  await page.waitForTimeout(3400); await settled();
  assert.ok(count >= 2, 'the rows were read again and again: ' + count);
  const menu = await open('#output-auto-refresh', 'Table Result Auto Refresh');
  assert.deepEqual(await menu.locator('button[aria-checked="true"]').allTextContents().then(list => list.map(text => text.replace('✓', '').trim())), ['Custom… 1 s']);
  await page.keyboard.press('Escape');
  await ask(); await page.keyboard.type('0'); await dialog.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual([await button.getAttribute('aria-pressed'), errors], ['false', []]);
});

test('a display type comes back with the column of its table', options, async t => {
  const before = ['create table visit(id integer primary key, seen integer)', 'insert into visit values (1, 1700000000)'], saved = new Map();
  const first = await gridOf(t, 'select * from visit', { before });
  const memory = { get: (key, usual) => saved.get(key) ?? usual, update: async (key, value) => { saved.set(key, value); } };
  first.host.context.globalState = memory; first.host.sourceIdOf = () => 'one';
  await first.host.keepDisplayType(first.host.history[0], 1, 'seconds'); first.host.send();
  assert.equal(saved.get('rocketbrain.database.displayTypes').length, 1);
  assert.deepEqual(first.host.displayTypesOf(first.host.history[0]), { 1: 'seconds' });
  first.host.sourceIdOf = () => 'two';
  assert.equal(first.host.displayTypesOf(first.host.history[0]), undefined, 'another data source has its own');
  first.host.sourceIdOf = () => 'one';
  await first.host.keepDisplayType(first.host.history[0], 1, 'number');
  assert.deepEqual(saved.get('rocketbrain.database.displayTypes'), []);
  await assert.rejects(first.host.keepDisplayType(first.host.history[0], 9, 'seconds'));
});

test('while the rows of a table are read again a sign turns over them, and the old rows stay', options, async t => {
  const made = await tablePage(t), { page, settled, record, host } = made, sign = page.locator('#grid-loading'), rows = () => page.locator('#grid tbody tr:visible').count();
  assert.deepEqual([await sign.isVisible(), await rows()], [false, 10]);
  record.paging = true; host.send(); await page.waitForFunction(() => !document.getElementById('grid-loading').hidden);
  const [over, grid] = [await sign.boundingBox(), await page.locator('#grid').boundingBox()];
  assert.ok(Math.abs(over.x + over.width / 2 - grid.x - grid.width / 2) < 8 && Math.abs(over.y + over.height / 2 - grid.y - grid.height / 2) < 8, JSON.stringify([over, grid]));
  assert.equal(await rows(), 10);
  record.paging = undefined; host.send(); await settled();
  assert.equal(await sign.isVisible(), false);
});

test('Navigation Bar and the signs of the cell menu', options, async t => {
  const { page, cell, vscode, settled, errors } = await gridOf(t, 'select 1 as one'), ran = [];
  vscode.commands.executeCommand = async id => { ran.push(id); };
  await cell(1, 1).click({ button: 'right' });
  const menu = page.locator('#result-cell-menu');
  assert.ok(await menu.locator('svg.result-text-sign').count() >= 5);
  assert.ok((await menu.locator('button > span:first-child').allTextContents()).includes('Copy'), 'a sign is no text');
  await menu.getByRole('menuitem', { name: 'Go To' }).click();
  const row = page.locator('#result-cell-submenu').getByRole('menuitem', { name: /^Navigation Bar/u });
  if (await row.isDisabled()) assert.notEqual(await page.evaluate(() => document.body.dataset.desktop), 'true');
  else { await row.click(); await settled(); assert.ok(ran.includes('rocketbrain.desktop.focusNavigationBar')); }
  assert.deepEqual(errors, []);
});

test('Paste Format reads what is pasted as one of the formats of the settings, and a copy of a grid without one', options, async t => {
  const { page, cell, settled, errors, service, record } = await gridOf(t, 'select * from note order by id', { before: ['create table note(id integer primary key, a text, b text)', "insert into note values (1, 'x', 'y'), (2, 'x', 'y')"] }), open = opener(page);
  const paste = async text => { await cell(1, 2).click(); await cell(1, 2).evaluate((element, value) => { const data = new DataTransfer(); data.setData('text/plain', value); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, text); await page.waitForTimeout(150); await settled(); };
  const shown = async () => page.locator('#grid tbody tr').evaluateAll(rows => rows.slice(0, 2).map(row => [...row.cells].slice(2).map(item => item.textContent)));
  const choose = async name => { let menu = await open('#output-options', 'Options'); await menu.locator('button').filter({ hasText: 'Paste Format' }).click(); menu = page.getByRole('menu', { name: 'Paste Format', exact: true }); const on = await menu.locator('button[aria-checked="true"]').innerText(); await menu.locator('button').filter({ has: page.getByText(name, { exact: true }) }).click(); return on.replace(/\s*✓\s*/u, '').trim(); };
  await paste('p,q\tr\ns\tt');
  assert.deepEqual(await shown(), [['p,q', 'r'], ['s', 't']]);
  assert.equal(await choose('CSV'), 'As Copied');
  await paste('"a, ""b""",\n1,"2\n3"\n');
  assert.deepEqual(await shown(), [['a, "b"', '<null>'], ['1', '2⏎3']]);
  assert.equal(await choose('Semicolon-separated'), 'CSV');
  await paste('k;l');
  assert.deepEqual((await shown())[0], ['k', 'l']);
  await page.locator('#output-submit').click();
  for (let round = 0; round < 60 && (record.hasDraft || record.editBusy); round++) await page.waitForTimeout(40);
  await settled();
  assert.deepEqual([(await service.query('select a, b from note order by id', { sessionId: 'a' })).rows, errors], [[['k', 'l'], ['1', '2\n3']], []]);
});
