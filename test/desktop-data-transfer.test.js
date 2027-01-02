'use strict';

// The Export Data and the Import window (desktop/workbench/rocketbrainDataTransfer.ts) in a browser, with the extension's side on real SQLite files.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { setting } = require('./helpers/transfer-setting');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#43454a', descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30', 'button-secondaryForeground': '#dfe1e5',
  'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', 'editor-background': '#1a1b1d', 'editor-foreground': '#dfe1e5', 'editorWidget-background': '#2b2d30', focusBorder: '#3574f0', errorForeground: '#f2777a', 'list-activeSelectionBackground': '#2e436e',
  'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#2b2d30', 'gitDecoration-addedResourceForeground': '#73bd79', 'gitDecoration-modifiedResourceForeground': '#70aeff', 'toolbar-activeBackground': '#4e5157', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5' };

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } }), css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8'), failures = [];
  page.on('pageerror', error => failures.push(String(error)));
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:820px"><button class="before">x</button></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainDataTransfer'; export { keepDialogFocus } from './rocketbrainGitDialogs'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made', platform: 'browser', alias: {}, external: [], logLevel: 'silent' }).outputFiles[0].text });
  const found = await setting(t, (command, request) => page.evaluate(([id, value]) => commands[id](value), [command, request]));
  await page.exposeFunction('extension', (_command, request) => found.transfer.answer(request));
  await page.evaluate(() => {
    window.commands = {};
    const root = document.querySelector('.monaco-workbench'), dialogs = { root, closeDialog: undefined, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); } };
    made.keepDialogFocus(root);
    made.connectDataTransfer({ dialogs, run: extension, command: (id, run) => { commands[id] = run; } });
  });
  const dialog = page.locator('.rb-dialog').first();
  t.after(() => assert.deepEqual(failures, []));
  return { ...found, page, dialog, field: label => dialog.getByLabel(label, { exact: true }), button: name => dialog.getByRole('button', { name, exact: true }), row: text => dialog.locator('.rb-te-left .rb-gitw-row', { hasText: text }).first(),
    until: async (read, wanted) => { let last; for (let turn = 0; turn < 150; turn++) { last = await read(); try { assert.deepEqual(last, wanted); return; } catch { await new Promise(resolve => setTimeout(resolve, 30)); } } assert.deepEqual(last, wanted); },
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const item = { schema: 'main', name: 'item', kind: 'table' }, box = { schema: 'main', name: 'box', kind: 'table' };

test('Export Data shows what it writes and starts the work', { skip: runtime.skip }, async t => {
  const { page, dialog, field, button, transfer, source, until, shot, folder, told, memory } = await open(t), done = transfer.exportData(source('shop'), [item]);
  await dialog.waitFor();
  const preview = dialog.locator('.rb-dt-text'), lines = async () => (await preview.textContent()).split('\n').slice(0, 2);
  assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Export Data');
  assert.deepEqual(await dialog.locator('.rb-dt-sources > div').allTextContents(), ['main.item']);
  assert.deepEqual(await dialog.locator('.rb-dialog-actions > button').allTextContents(), ['?', 'Export to File', 'Cancel', 'Copy to Clipboard']);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Extractor');
  await until(lines, ['1,2,no 1,0x0aff,0.5', '2,1,no 2,0x0aff,1.0']);
  assert.deepEqual(await dialog.locator('.rb-dt-options .rb-dialog-choice-label').allTextContents(), ['Transpose', 'Add column header', 'Add row header']);
  await field('Add column header').check(); await until(lines, ['id,box_id,label,data,half', '1,2,no 1,0x0aff,0.5']); await shot('dt-csv');
  assert.match(await field('Output file').inputValue(), /[\\/]item\.csv$/u);
  await field('Extractor').selectOption({ label: 'SQL Inserts' });
  assert.deepEqual(await dialog.locator('.rb-dt-options .rb-dialog-choice-label').allTextContents(), ['Computed', 'Generated', 'Add table definition (DDL)']); assert.match(await field('Output file').inputValue(), /item\.sql$/u);
  await field('Add table definition (DDL)').check(); await until(async () => (await lines())[0], 'create table main.item'); await shot('dt-inserts');
  await field('Extractor').selectOption({ label: 'Excel (xlsx)' });
  assert.equal(await button('Copy to Clipboard').isDisabled(), true); await until(() => dialog.locator('.rb-dt-note').textContent(), 'The file is binary, so there is nothing to show here.');
  await field('Extractor').selectOption({ label: 'JSON' }); await until(lines, ['[', '  {']);

  // A place that cannot be written keeps the window open.
  const file = path.join(folder, 'own.json');
  await field('Output file').fill('own.json'); await button('Export to File').click();
  await until(() => dialog.locator('.rb-gitd-error').textContent(), 'Enter the full path of a file.');
  await field('Output file').fill(file); await field('Output file').press('Enter');
  assert.deepEqual(await done, { state: 'started' }); await dialog.waitFor({ state: 'detached' });
  await until(async () => told.length, 1);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).length, 1200);
  assert.equal(memory.get('rocketbrain.database.dataExtractor'), 'json');
});

test('Export Data of several tables asks for a folder', { skip: runtime.skip }, async t => {
  const { dialog, field, button, transfer, source, shot } = await open(t), done = transfer.exportData(source('shop'), [box, item]);
  await dialog.waitFor();
  assert.deepEqual(await dialog.locator('.rb-dt-sources > div').allTextContents(), ['main.box', 'main.item']);
  assert.deepEqual(await dialog.locator('.rb-dialog-actions > button').allTextContents(), ['?', 'Export to Files', 'Cancel']);
  assert.notEqual(await field('Output directory').inputValue(), ''); await shot('dt-several');
  await button('Cancel').click(); assert.deepEqual(await done, { state: 'cancelled' });
});

test('Copy Table maps the columns and makes the table', { skip: runtime.skip }, async t => {
  const { page, dialog, field, button, row, transfer, until, shot, sql, told } = await open(t), from = { kind: 'table', source: 'shop', schema: 'main', name: 'item', place: 'main [shop.sqlite]', dataOnly: true };
  const done = transfer.importData({ from: [from] }), ddl = dialog.locator('.rb-dt-ddl');
  await dialog.waitFor();
  assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Import');
  assert.deepEqual(await dialog.locator('.rb-te-left .rb-gitw-row').allTextContents(), ['from: itemmain [shop.sqlite]', 'to: item']);
  await until(() => dialog.locator('.rb-dt-rows tr').count(), 101);
  assert.deepEqual(await dialog.locator('.rb-dt-rows tr').nth(3).locator('td').allTextContents(), ['3', '2', '<null>', '0x0aff', '1.5']);
  assert.equal(await dialog.locator('.rb-dt-place-text').textContent(), '<Not Specified>'); assert.equal(await button('OK').isDisabled(), true); assert.equal(await dialog.getByRole('tab', { name: 'DDL Preview' }).isVisible(), false); await shot('dt-copy-empty');

  // The place is taken from a popup.
  await button('Choose').click();
  const popup = dialog.locator('.rb-dt-popup'); await popup.locator('.rb-gitw-row', { hasText: 'other.sqlite' }).waitFor();
  assert.deepEqual(await popup.locator('.rb-gitw-row').allTextContents(), ['shop.sqlite', 'other.sqlite']);
  await popup.locator('.rb-gitw-tree').press('ArrowDown'); await popup.locator('.rb-gitw-tree').press('ArrowRight'); await popup.locator('.rb-gitw-row', { hasText: 'main' }).waitFor(); await shot('dt-choose'); await popup.locator('.rb-gitw-row', { hasText: 'main' }).dblclick();
  assert.equal(await popup.count(), 0);
  await until(() => field('Table').inputValue(), 'item_2'); assert.equal(await dialog.locator('.rb-dt-mark').textContent(), 'New: auto');
  assert.equal(await dialog.locator('.rb-dt-place-text').textContent(), 'main[other.sqlite]');
  await dialog.getByRole('tab', { name: 'DDL Preview' }).click(); await until(async () => (await ddl.inputValue()).split('\n').slice(0, 3).map(line => line.trim().replace(/\s+/gu, ' ')), ['create table item_2', '(', 'id integer,']); await shot('dt-ddl');

  // Columns: left out, renamed, typed, added, moved.
  const mapping = dialog.locator('.rb-dt-mapping'), cell = (name, at) => mapping.getByLabel(`${name} ${at}`, { exact: true });
  assert.deepEqual(await cell('from: Column', 1).locator('option').allTextContents(), ['<Auto> (id)', '<Not mapped>', 'id', 'box_id', 'label', 'data', 'half']);
  await cell('to: Column', 5).focus(); await mapping.getByRole('button', { name: 'Remove' }).click(); await cell('from: Column', 4).selectOption({ label: '<Not mapped>' }); await cell('to: Column', 2).fill('box'); await cell('to: Type', 3).fill('varchar(40)');
  await until(async () => (await ddl.inputValue()).split('\n').slice(2, 6).map(line => line.trim().replace(/\s+/gu, ' ')), ['id integer,', 'box int,', 'label varchar(40),', 'data blob']);
  await field('Write errors to file').first().uncheck(); await shot('dt-mapping');

  // The page of the source: with Data Only off the new table gets the keys too.
  await row('from:').click(); await field('Data Only').uncheck(); await until(async () => /primary key[\s\S]*references box/u.test(await ddl.inputValue()), true);
  await field('Data Only').check(); await button('Back').click(); assert.equal(await dialog.locator('.rb-te-chip').textContent(), 'to: item_2');

  // A table that is there takes the columns in their order.
  await field('Table').fill('item'); await until(() => dialog.locator('.rb-dt-mark').textContent(), 'Existing');
  await until(() => mapping.locator('tr').count(), 2); assert.equal(await cell('from: Column', 1).locator('option').first().textContent(), '<Auto> (id)'); assert.equal(await cell('to: Column', 1).getAttribute('readonly'), ''); await shot('dt-existing');
  await field('Table').fill('copied'); await until(() => dialog.locator('.rb-dt-mark').textContent(), 'New'); await until(() => mapping.locator('tr').count(), 6); await until(() => button('OK').isDisabled(), false);
  await button('OK').click();
  assert.deepEqual(await done, { state: 'applied', rows: 1200, failed: 0 });
  assert.deepEqual(sql('other', 'select count(*), max(half) from copied'), [[1200, 600]]); assert.deepEqual(told.at(-1), ['info', '1,200 rows were copied to copied.']);
  assert.equal(await page.locator('.rb-dialog').count(), 0);
});

test('Copy to Database starts with the rows of the result and runs its statement once that is changed', { skip: runtime.skip }, async t => {
  const { page, dialog, field, button, row, transfer, until, shot, sql, told } = await open(t); let reads = 0;
  const grid = { columns: ['size', 'id'], fields: [{ name: 'size' }, { name: 'id' }], rows: [[10, 1], [2.5, 2]], dialect: 'sqlite', title: 'Result 1', all: true, source: 'shop', schema: 'main', place: 'main [shop.sqlite]', sql: 'select size, id from box', read: async () => { reads++; } };
  const start = async more => { const done = transfer.importData(transfer.gridRequest({ ...grid, ...more })); await dialog.waitFor(); return { done }; };
  const choose = async (source, count = 0) => {
    await button('Choose').click(); const popup = dialog.locator('.rb-dt-popup'), tree = popup.locator('.rb-gitw-tree'); await popup.locator('.rb-gitw-row', { hasText: source }).waitFor();
    await popup.locator('.rb-gitw-row', { hasText: source }).click(); await tree.press('ArrowRight'); await popup.locator('.rb-gitw-row', { hasText: 'main' }).nth(count).dblclick();
  };
  let { done } = await start();
  assert.deepEqual(await dialog.locator('.rb-te-left .rb-gitw-row').allTextContents(), ['from: Result 1main [shop.sqlite]', 'to: Result 1']);
  await until(() => dialog.locator('.rb-dt-rows tr').count(), 3); await choose('other.sqlite');
  await until(() => field('Table').inputValue(), 'Result_1'); assert.equal(await dialog.locator('.rb-dt-mark').textContent(), 'New: auto'); await shot('dt-result');

  // A table that is there: the names decide, not the order.
  sql('other', 'create table box (id integer primary key, Size numeric, note text)');
  await field('Table').fill('box'); await until(() => dialog.locator('.rb-dt-mark').textContent(), 'Existing');
  const mapping = dialog.locator('.rb-dt-mapping'), cell = (name, at) => mapping.getByLabel(`${name} ${at}`, { exact: true });
  await until(async () => [await cell('from: Column', 1).locator('option').first().textContent(), await cell('from: Column', 2).locator('option').first().textContent(), await mapping.locator('tr').count()], ['<Auto> (id)', '<Auto> (size)', 4]); await shot('dt-result-existing');

  // The page of the statement.
  await row('from:').click();
  assert.deepEqual([await field('Query').inputValue(), await field('Use cached data').isChecked(), await dialog.locator('.rb-dt-types tr').allTextContents()], ['select size, id from box', true, ['ColumnType', 'sizedouble precision', 'idbigint']]); await shot('dt-query');
  await field('Query').fill('select id * 10 as id, size from box where id = 2'); assert.equal(await field('Use cached data').isVisible(), false); assert.equal(await field('Query').evaluate(node => node === document.activeElement), true);
  await until(async () => (await dialog.locator('.rb-dt-rows tr').allTextContents()).length, 2); assert.deepEqual(await dialog.locator('.rb-dt-rows td').allTextContents(), ['20', '2.5']);
  await field('Query').fill('delete from box'); await until(async () => /only reads rows/u.test(await dialog.textContent()), true); assert.equal(await button('OK').isDisabled(), true); await shot('dt-query-error');
  await field('Query').fill('select id * 10 as id, size from box where id = 2'); await until(() => button('OK').isDisabled(), false);
  await button('OK').click(); assert.deepEqual(await done, { state: 'applied', rows: 1, failed: 0 });
  assert.deepEqual([reads, sql('other', 'select id, Size, note from box')], [0, [[20, 2.5, null]]]); assert.deepEqual(told.at(-1), ['info', '1 row was copied to box.']);

  // The statement as it was has its rows again.
  ({ done } = await start()); await until(() => dialog.locator('.rb-dt-rows tr').count(), 3); await row('from:').click();
  await field('Query').fill('select id from box'); await until(() => dialog.locator('.rb-dt-rows td').count(), 2); await field('Query').fill(grid.sql); await until(() => dialog.locator('.rb-dt-rows td').count(), 4); assert.equal(await field('Use cached data').isVisible(), true);
  await page.keyboard.press('Escape'); await until(async () => await page.locator('.rb-dialog').count() > 1 || await dialog.count() === 0, true);
  if (await page.getByRole('alertdialog').count()) await page.getByRole('alertdialog').getByRole('button').first().click();
  assert.deepEqual(await done, { state: 'cancelled' });

  // Without a known source the statement can only be read, and without all rows there is nothing to take as it stands.
  ({ done } = await start({ source: undefined, schema: undefined, place: '[elsewhere]', all: false, read: undefined })); await until(() => dialog.locator('.rb-dt-rows tr').count(), 3); await row('from:').click();
  assert.equal(await field('Query').getAttribute('readonly'), ''); assert.equal(await field('Use cached data').isVisible(), false); assert.match(await dialog.textContent(), /Only the 2 rows that were read can be copied\./u);
  await button('Cancel').click(); assert.deepEqual(await done, { state: 'cancelled' });
});

test('Query Source of the New list takes a place and a statement', { skip: runtime.skip }, async t => {
  const { page, dialog, field, button, row, transfer, until, shot, sql } = await open(t), done = transfer.importData({ from: [{ kind: 'table', source: 'shop', schema: 'main', name: 'box', place: 'main [shop.sqlite]', dataOnly: true }], to: { source: 'other', schema: 'main' } });
  await dialog.waitFor(); await until(() => field('Table').inputValue(), 'box');
  await button('New').click(); await page.getByRole('menuitem', { name: 'Query Source', exact: true }).click();
  await field('Query').waitFor(); assert.equal(await button('OK').isDisabled(), true);
  await button('Choose').click(); const popup = dialog.locator('.rb-dt-popup'); await popup.locator('.rb-gitw-row', { hasText: 'shop.sqlite' }).click(); await popup.locator('.rb-gitw-tree').press('ArrowRight'); await popup.locator('.rb-gitw-row', { hasText: 'main' }).dblclick();
  await field('Query').fill('select label from item where id < 6'); await until(() => dialog.locator('.rb-dt-rows td').count(), 5); await shot('dt-query-new');
  await row('to: query').click(); await button('Choose').click(); await popup.locator('.rb-gitw-row', { hasText: 'other.sqlite' }).click(); await popup.locator('.rb-gitw-tree').press('ArrowRight'); await popup.locator('.rb-gitw-row', { hasText: 'main' }).dblclick();
  await until(() => button('OK').isDisabled(), false); await button('OK').click(); assert.equal((await done).rows, 7);
  assert.deepEqual(sql('other', 'select (select count(*) from box), (select count(*) from query)'), [[2, 5]]);
});

test('Edit Structure opens under the mappings, edits the copied names and rejects stale DDL', { skip: runtime.skip }, async t => {
  const { page, dialog, row, field, button, transfer, until } = await open(t);
  const { mysqlCopy } = require('../src/db/mysql-copy');
  const answer = transfer.answer, calls = [];
  const columns = [{ name: 'id', type: 'int', generated: false, notNull: true }, { name: 'price', type: 'int', generated: false, notNull: false }];
  const sql = "CREATE TABLE `box` (`id` int NOT NULL, `price` int DEFAULT '3', PRIMARY KEY (`id`), KEY `by_price` (`price`), " +
    "CONSTRAINT `valid_price` CHECK ((`price` > 0))) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='Books'";
  const old = Promise.withResolvers();
  let started = false;
  transfer.answer = async request => {
    const { action, to, from } = request;
    if (action === 'read') return { columns, rows: [['1', '3']], keys: true };
    if (action === 'target') return { tables: ['box'], table: 'box_2', existing: false, columns };
    if (action !== 'statement') return answer(request);
    calls.push(to);
    if (from.dataOnly) return { text: 'create table box_2 (id int, price int)' };
    try {
      const { text, structure } = mysqlCopy({ sql, dialect: 'mysql', columns, collation: 'utf8mb4_bin' }, from, to, ['valid_price']);
      if (to.edits?.some(e => e.name === 'delayed')) { started = true; await old.promise; }
      return { text, structure };
    } catch (error) { return { error: error.message }; }
  };
  const done = transfer.importData({ from: [{ kind: 'table', name: 'box', schema: 'main', source: 'shop', dataOnly: false }],
    to: { source: 'shop', schema: 'main' } });
  const ddl = field('DDL Preview'), edit = button('Edit Structure');
  await until(() => edit.isEnabled(), true);
  await edit.click();
  await until(() => field('Name').inputValue(), 'box_2');
  assert.ok(await field('Name').evaluate(el => el === document.activeElement));
  assert.equal(await field('Comment').inputValue(), 'Books');
  assert.equal(await field('Engine').isEditable(), false);
  assert.equal(await dialog.getByRole('tab', { name: 'Data Preview' }).count(), 0);
  assert.equal(await dialog.getByRole('tab', { name: 'DDL Preview' }).getAttribute('aria-selected'), 'true');
  assert.equal(await dialog.locator('.rb-te-left .rb-gitw-row', { hasText: 'PRIMARY' }).count(), 2);
  await field('Name').fill('box');
  assert.ok(await button('OK').isDisabled());
  assert.equal(await ddl.inputValue(), '');
  await field('Name').fill('box_3');
  await until(async () => (await ddl.inputValue()).includes('create table main.box_3'), true);
  await field('Comment').fill("Reader's copy");
  await until(async () => (await ddl.inputValue()).includes("Reader''s copy"), true);
  await row('box_3_valid_price').click();
  assert.match(await field('Predicate').inputValue(), /`price` > 0/u);
  assert.equal(await field('Predicate').isEditable(), false);
  await field('Name').fill('valid_price');
  await dialog.getByText(/already in use/u).waitFor({ timeout: 4000 });
  assert.ok(await button('OK').isDisabled());
  assert.equal(await ddl.inputValue(), '');
  await field('Name').fill('delayed');
  await until(async () => started, true);
  await field('Name').fill('book_price');
  await until(() => button('OK').isEnabled(), true);
  old.resolve();
  await until(async () => (await ddl.inputValue()).includes('constraint book_price'), true);
  assert.ok(await row('book_price').isVisible());
  await row('by_price').click();
  await field('Name').fill('by_cost');
  await until(async () => (await ddl.inputValue()).includes('index by_cost (price)'), true);
  await button('Back').click();
  assert.equal(await field('Name').inputValue(), 'book_price');
  await row(/^priceint/u).click({ timeout: 4000 });
  await field('Name').fill('amount');
  await until(async () => (await ddl.inputValue()).includes('`amount` > 0'), true);
  await field('Comment').fill('Amount paid');
  await until(async () => (await ddl.inputValue()).includes("comment 'Amount paid'"), true);
  await row('to:').click();
  assert.equal(await field('Table').inputValue(), 'box_3');
  assert.equal(await field('to: Column 2').inputValue(), 'amount');
  await field('to: Column 2').fill('cost');
  await until(async () => (await ddl.inputValue()).includes('`cost` > 0'), true);
  assert.deepEqual(calls.at(-1).edits, [
    { kind: 'table', original: 'box', comment: "Reader's copy" },
    { kind: 'checks', original: 'valid_price', name: 'book_price' },
    { kind: 'indexes', original: 'by_price', name: 'by_cost' },
    { kind: 'columns', original: 'price', comment: 'Amount paid' }
  ]);
  await row('from:').click();
  await field('Data Only').check();
  await until(() => button('OK').isEnabled(), true);
  assert.equal(await row('book_price').count(), 0);
  assert.equal(calls.at(-1).edits, undefined);
  await row('to:').click();
  assert.ok(await edit.isDisabled());
  await page.keyboard.press('Escape');
  await page.locator('.rb-gitd-message').getByRole('button', { name: 'OK', exact: true }).click({ timeout: 4000 });
  assert.deepEqual(await done, { state: 'cancelled' });
});

test('JDBC Import chooses source, database and schema and waits for the new target before enabling OK', { skip: runtime.skip }, async t => {
  const { page, dialog, field, button, transfer, until } = await open(t);
  const answer = transfer.answer;
  let release, invalid = false;
  const wait = new Promise(resolve => { release = resolve; });
  transfer.answer = async request => {
    if (request.action === 'places') return { sources: [{ id: 'pg', name: 'Books', catalog: 'inventory', schemas: ['sales'] }] };
    if (request.action === 'target') {
      const { source, schema, table } = request.to;
      assert.deepEqual([source, schema], ['pg', 'sales']);
      if (table === 'view') return { error: 'Choose a base table.' };
      if (table === 'target') {
        await wait;
        return { table, tables: ['target'], existing: true, columns: [{ name: 'id', type: 'int4' }, { name: 'twice', type: 'int4', generated: true }, { name: 'amount', type: 'numeric' }] };
      }
      return { table: table || 'box_2', tables: ['target'], existing: false, columns: [{ name: 'id', type: 'integer' }, { name: 'size', type: 'numeric' }] };
    }
    if (request.action === 'statement') return invalid ? { error: 'Unknown type.' } : { text: 'create table sales.box_2 (id integer, size numeric)' };
    return answer(request);
  };
  const done = transfer.importData({ from: [{ kind: 'table', source: 'shop', schema: 'main', name: 'box', dataOnly: true }] });
  await button('Choose').click();
  const popup = dialog.locator('.rb-dt-popup');
  await until(() => popup.getByRole('treeitem').allTextContents(), ['Books', 'inventory', 'sales']);
  assert.deepEqual(await popup.getByRole('treeitem').evaluateAll(rows => rows.map(row => row.getAttribute('aria-level'))), ['1', '2', '3']);
  await popup.getByRole('treeitem', { name: 'sales' }).dblclick();
  await until(() => field('Table').inputValue(), 'box_2');
  await until(() => button('OK').isEnabled(), true);
  await field('Table').fill('target');
  assert.equal(await button('OK').isEnabled(), false);
  assert.equal(await button('Duplicate').isEnabled(), false);
  release();
  await until(() => dialog.locator('.rb-dt-mark').textContent(), 'Existing');
  assert.equal(await field('from: Column 2').isDisabled(), true);
  assert.deepEqual(await dialog.locator('.rb-dt-mapping select option:checked').allTextContents(), ['<Auto> (id)', '<Auto> <Not mapped>', '<Auto> (size)']);
  await field('Table').fill('new_table');
  await until(() => dialog.locator('.rb-dt-mark').textContent(), 'New');
  await until(() => dialog.locator('.rb-dt-mapping select').count(), 2);
  await until(() => button('OK').isEnabled(), true);
  invalid = true;
  await field('to: Type 1').fill('unknown');
  assert.equal(await button('OK').isEnabled(), false);
  await dialog.locator('.rb-te-left .rb-gitw-row').first().click();
  await dialog.getByText('Unknown type.', { exact: true }).waitFor({ timeout: 4000 });
  assert.equal(await button('OK').isEnabled(), false);
  await button('Back').click();
  invalid = false;
  await field('to: Type 1').fill('integer');
  await until(() => button('OK').isEnabled(), true);
  await field('Table').fill('');
  await until(() => button('Duplicate').isEnabled(), true);
  assert.equal(await button('OK').isEnabled(), false);
  await field('Table').fill('view');
  await dialog.getByText('Choose a base table.', { exact: true }).waitFor({ timeout: 4000 });
  assert.equal(await button('OK').isEnabled(), false);
  await page.keyboard.press('Escape');
  await page.locator('.rb-gitd-message').getByRole('button', { name: 'OK', exact: true }).click({ timeout: 4000 });
  assert.deepEqual(await done, { state: 'cancelled' });
});

test('Copy Table names under DDL Preview what stays behind', { skip: runtime.skip }, async t => {
  const { page, dialog, field, button, row, transfer, until, shot } = await open(t), { answer } = transfer; let left = ['Counter of ID', 'Check CK_AMOUNT'];
  transfer.answer = async request => {
    if (request.action === 'places') return { sources: [{ id: 'fb', name: 'Papers', schemas: ['default'] }] };
    if (request.action === 'target') return { table: 'BOX', tables: [], existing: false, columns: [{ name: 'ID', type: 'integer', from: 'id' }] };
    return request.action === 'statement' ? { text: 'create table BOX (ID integer)', ...(left && { left }) } : answer(request);
  };
  const done = transfer.importData({ from: [{ kind: 'table', source: 'shop', schema: 'main', name: 'box', dataOnly: false }] }), note = dialog.getByRole('status', { name: 'Not Copied' });
  await button('Choose').click(); await dialog.locator('.rb-dt-popup').getByRole('treeitem', { name: 'default' }).dblclick(); await until(() => field('Table').inputValue(), 'BOX');
  assert.equal(await note.isVisible(), false, 'the rows are shown first'); await dialog.getByRole('tab', { name: 'DDL Preview' }).click();
  await until(() => note.textContent(), 'Not copied: Counter of ID; Check CK_AMOUNT'); assert.equal(await note.isVisible(), true); await shot('dt-left');
  // The statement has its room, and the note goes with it.
  const [statement, under] = await Promise.all([dialog.locator('.rb-dt-ddl').boundingBox(), note.boundingBox()]); assert.ok(statement.height > 60 && under.y >= statement.y + statement.height - 1, JSON.stringify([statement, under]));
  left = undefined; await field('to: Type 1').fill('bigint'); await until(() => note.isVisible(), false);
  await row('from:').click(); assert.equal(await field('Data Only').isChecked(), false); await page.keyboard.press('Escape'); await page.locator('.rb-gitd-message').getByRole('button', { name: 'OK', exact: true }).click({ timeout: 4000 }).catch(() => {}); assert.deepEqual(await done, { state: 'cancelled' });
});

test('Import takes a text file, and another source from the New list', { skip: runtime.skip }, async t => {
  const { page, dialog, field, button, row, transfer, until, shot, sql, folder } = await open(t), file = path.join(folder, 'boxes.csv');
  fs.writeFileSync(file, 'id,size,note\n8,1.25,"a, b"\n9,,\n');
  const done = transfer.importData({ from: [{ kind: 'file', path: file }], to: { source: 'shop', schema: 'main', table: 'box' } });
  await dialog.waitFor(); await until(() => dialog.locator('.rb-dt-mark').textContent(), 'Existing');
  await until(() => dialog.locator('.rb-dt-mapping select option:checked').allTextContents(), ['<Auto> (id)', '<Auto> (size)']);
  assert.deepEqual(await dialog.locator('.rb-te-left .rb-gitw-row').allTextContents(), ['from: boxes.csv', 'to: boxmain [shop.sqlite]']);
  await row('from:').click(); assert.equal(await dialog.locator('.rb-te-chip').textContent(), 'from: boxes.csv'); await until(() => dialog.locator('.rb-dt-types td').allTextContents(), ['id', 'INTEGER', 'size', 'DOUBLE PRECISION', 'note', 'TEXT']);
  assert.deepEqual([await field('First row is header').isChecked(), await field('Trim whitespaces').isChecked(), await field('Format').locator('option:checked').textContent(), await dialog.locator('.rb-dt-about').textContent()], [true, true, '<Detect>', 'file: boxes.csv  format: CSV']); await shot('dt-file');
  await field('First row is header').uncheck(); await until(() => dialog.locator('.rb-dt-types td').first().textContent(), 'c1'); await field('First row is header').check(); await until(() => dialog.locator('.rb-dt-types td').first().textContent(), 'id');

  // The New list, and a source without a place.
  await button('New').click(); const menu = page.getByRole('menu');
  assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Mapping', 'Table Source', 'CSV Source', 'Query Source', 'Scripted Source']); await shot('dt-new'); await menu.getByRole('menuitem', { name: 'Table Source' }).click();
  await until(() => dialog.locator('.rb-te-chip').textContent(), 'from: <incomplete>'); assert.equal(await dialog.locator('.rb-dt-rows').textContent(), 'Incomplete definition'); assert.equal(await button('OK').isDisabled(), true);
  await button('Delete').click(); await until(() => button('OK').isDisabled(), false);
  await button('OK').click(); assert.deepEqual(await done, { state: 'applied', rows: 2, failed: 0 });
  assert.deepEqual(sql('shop', 'select * from box order by id'), [[1, 10], [2, 2.5], [8, 1.25], [9, null]]);
});

test('Escape asks before changes of the Import window are lost', { skip: runtime.skip }, async t => {
  const { page, dialog, field, button, transfer, until } = await open(t), from = { kind: 'table', source: 'shop', schema: 'main', name: 'box', place: 'main [shop.sqlite]' };
  let done = transfer.importData({ from: [from] }); await dialog.waitFor(); await page.keyboard.press('Escape'); assert.deepEqual(await done, { state: 'cancelled' });
  done = transfer.importData({ from: [from], to: { source: 'other', schema: 'main' } }); await dialog.waitFor(); await until(() => field('Table').inputValue(), 'box');
  await field('Insert inconvertible values as null').check(); await page.keyboard.press('Escape');
  await page.locator('.rb-gitd-message').waitFor(); await page.keyboard.press('Escape'); await page.locator('.rb-gitd-message').waitFor({ state: 'detached' }); assert.equal(await dialog.isVisible(), true);
  await button('Cancel').click(); await page.locator('.rb-gitd-message').getByRole('button', { name: 'OK', exact: true }).click(); assert.deepEqual(await done, { state: 'cancelled' });
});

test('the Import window asks for the sheet of a workbook where a text has its charset and format', { skip: runtime.skip }, async t => {
  const { transfer, dialog, field, button, until, folder, sql } = await open(t), { workbookWriter } = require('../src/db/result-xlsx'), parts = [];
  const book = workbookWriter(async bytes => { parts.push(bytes); }, { query: 'select 1' });
  await book.push(['id', 'name'], [[1, 'one'], [2, 'two']]); await book.end();
  fs.writeFileSync(path.join(folder, 'pair.xlsx'), Buffer.concat(parts)); fs.writeFileSync(path.join(folder, 'pair.csv'), 'a,b\n1,2\n');
  const done = transfer.importData({ from: [{ kind: 'file', path: path.join(folder, 'pair.xlsx') }], to: { source: 'shop', schema: 'main' } });
  const sheet = field('Sheet');
  await dialog.waitFor(); await dialog.locator('.rb-te-left .rb-gitw-row', { hasText: 'from:' }).first().click();
  await until(() => sheet.locator('option').allTextContents(), ['Result 1', 'Query']);
  const shown = async () => [await sheet.isVisible(), await field('Charset').isVisible(), await field('Format').isVisible(), await dialog.getByText('Trim whitespaces').isVisible(), await field('First row is header').isChecked()];
  await until(shown, [true, false, false, false, true]);
  await sheet.selectOption({ label: 'Query' });
  await until(shown, [true, false, false, false, false]);
  await sheet.selectOption({ label: 'Result 1' });
  await until(shown, [true, false, false, false, true]);
  await field('Path').fill(path.join(folder, 'pair.csv'));
  await until(async () => (await shown()).slice(0, 4), [false, true, true, true]);
  await field('Path').fill(path.join(folder, 'pair.xlsx'));
  await until(shown, [true, false, false, false, true]);
  await until(() => button('OK').isEnabled(), true);
  await button('OK').click();
  assert.deepEqual(await done, { state: 'applied', rows: 2, failed: 0 });
  assert.deepEqual(sql('shop', 'select * from pair'), [[1, 'one'], [2, 'two']]);
});

test('the preview of an export has colours by its format and the same text', { skip: runtime.skip }, async t => {
  const { transfer, source, dialog, field, until } = await open(t);
  void transfer.exportData(source('shop'), [item]).catch(() => {});
  await dialog.waitFor();
  const text = dialog.locator('.rb-dt-text'), kinds = () => text.evaluate(element => [...new Set([...element.children].map(child => child.className.replace('rb-dt-', '')))].sort());
  await field('Extractor').selectOption('insert');
  await until(async () => (await kinds()).includes('word') && (await text.textContent()).startsWith('INSERT INTO'), true);
  assert.ok((await kinds()).includes('number'));
  await field('Extractor').selectOption('json');
  await until(async () => (await text.textContent()).startsWith('[') && (await kinds()).includes('name'), true);
  await field('Extractor').selectOption('csv');
  await until(kinds, []);
  await dialog.press('Escape');
});
