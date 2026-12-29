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
