'use strict';

// The Create and Modify window of tables and views (desktop/workbench/rocketbrainTableEditor.ts) in a browser, with the statements the extension writes for it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { createTableEditor } = require('../src/db/table-editor-vscode');
const { mysqlModel } = require('../src/db/mysql-table-model');
const { sqliteModel } = require('../src/db/sqlite-table-model');
const { mysqlView } = require('../src/db/view-model');
const { mysqlName } = require('../src/db/mysql-ddl');
const { sqliteName } = require('../src/db/live/sqlite-definition');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#43454a', descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'button-background': '#3574f0', 'button-foreground': '#fff', 'button-secondaryBackground': '#2b2d30', 'button-secondaryForeground': '#dfe1e5',
  'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', 'input-border': '#4e5157', 'editor-background': '#1a1b1d', 'editor-foreground': '#dfe1e5', 'editorWidget-background': '#2b2d30', focusBorder: '#3574f0', errorForeground: '#f2777a', 'list-activeSelectionBackground': '#2e436e',
  'list-activeSelectionForeground': '#fff', 'gitDecoration-addedResourceForeground': '#73bd79', 'gitDecoration-modifiedResourceForeground': '#70aeff', 'toolbar-activeBackground': '#4e5157', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5' };

const facts = { collations: { utf8mb4: 'utf8mb4_general_ci' }, collation: 'utf8mb4_general_ci' };
const item = `CREATE TABLE \`item\` (
  \`id\` int(11) NOT NULL,
  \`box_id\` int(11) DEFAULT NULL,
  \`note\` varchar(20) DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`box_id\` (\`box_id\`),
  CONSTRAINT \`item_ibfk_1\` FOREIGN KEY (\`box_id\`) REFERENCES \`box\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`;
const mysqlTables = [{ name: 'box', key: ['id'], columns: ['id', 'label'] }, { name: 'item', key: ['id'], columns: ['id', 'box_id', 'note'] }];
const mysql = { family: 'mysql', name: 'shop', names: { label: name => mysqlName(name, 'mariadb'), prefix: (_target, way) => way === 'always' ? 'shop.' : '' }, assertCurrent() {} };
const sqlite = { family: 'sqlite', name: 'shelf.sqlite', names: { label: sqliteName, prefix: (_target, way) => way === 'always' ? 'main.' : '' }, assertCurrent() {} };

async function open(t, { run = async list => ({ completed: list.length, attempted: true }), templates } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 820 } }), css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:820px"><button class="before">x</button></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainTableEditor'; export { keepDialogFocus } from './rocketbrainGitDialogs'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  const consoles = [], said = [], ran = [];
  const editor = createTableEditor({ newConsole: async (_source, text) => { consoles.push(text); }, withProgress: (_title, work) => work(new AbortController().signal), say: text => said.push(text), templates,
    execute: (command, request) => page.evaluate(([id, value]) => commands[id](value), [command, request]) });
  await page.exposeFunction('extension', (command, request) => command.endsWith('.editorPreview') ? editor.preview(request) : editor.apply(request));
  await page.evaluate(() => {
    window.commands = {};
    const root = document.querySelector('.monaco-workbench'), dialogs = { root, closeDialog: undefined, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); } };
    made.keepDialogFocus(root);
    made.connectTableEditor({ dialogs, run: extension, command: (id, run) => { commands[id] = run; }, store: { read: key => window.stored?.[key] ?? null, write: (key, value) => { (window.stored ??= {})[key] = value; } } });
  });
  const dialog = page.locator('.rb-te-window'), source = base => ({ ...base, run: async list => { ran.push(list); return run(list); } });
  return { page, dialog, editor, consoles, said, ran, source, row: text => dialog.locator('.rb-te-left .rb-gitw-row', { hasText: text }).first(),
    field: label => dialog.getByLabel(label, { exact: true }),
    shows: async expected => { try { await page.waitForFunction(wanted => document.querySelector('.rb-te-window .rb-dbd-preview').value === wanted, expected, { timeout: 4000 }); } catch { assert.equal(await dialog.locator('.rb-dbd-preview').inputValue(), expected); } },
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const maria = () => ({ ...mysql, tableModel: async ({ name }) => ({ tables: mysqlTables, facts, collations: ['utf8mb4_bin', 'utf8mb4_general_ci'], dialect: 'mariadb', model: name && mysqlModel(item, [], { facts, dialect: 'mariadb' }) }) });

test('Modify shows the parts of a table and writes what changes them', { skip: runtime.skip }, async t => {
  const { page, dialog, editor, source, row, field, shows, shot, ran } = await open(t);
  const done = editor.open(source(maria()), { schema: 'shop', name: 'item' });
  await dialog.waitFor();
  assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Modify');
  assert.deepEqual((await dialog.locator('.rb-te-left .rb-gitw-row').allTextContents()).map(text => text.trim()), ['itemshop [shop]', 'columns3', 'idint', 'box_idint', 'notevarchar(20)', 'keys1', 'PRIMARY(id)', 'foreign keys1', 'item_ibfk_1', 'indexes2', 'PRIMARY(id) UNIQUE', 'box_id(box_id)', 'checks', 'triggers', 'virtual columns', 'virtual foreign keys']);
  assert.deepEqual(await dialog.locator('.rb-te-page .rb-te-label').allTextContents(), ['Name', 'Comment', 'Engine', 'Collation', 'Options', 'Partition Method', 'Partition Expression', 'Subpartition Method', 'Subpartition Expression']);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('role')), 'tree');
  await shot('te-table');
  await row('note').click();
  assert.deepEqual(await dialog.locator('.rb-te-page :is(.rb-te-label, .rb-dialog-choice-label)').allTextContents(), ['Name', 'Comment', 'Data Type', 'Not Null', 'Auto Increment', 'Column Kind', 'Default Expression', 'Hidden', 'On Update', 'Collation']);
  await field('Data Type').fill('varchar(40)'); await field('Not Null').check();
  await shows('alter table item\n    modify note varchar(40) not null;');
  assert.match(await dialog.locator('.rb-te-page .rb-te-label', { hasText: 'Data Type' }).getAttribute('class'), /rb-te-changed/);
  assert.match(await row('note').locator('.rb-gitw-text span span').getAttribute('class'), /rb-te-changed/);
  await shot('te-column');

  // New parts get names that follow their columns.
  await row('keys').click(); await dialog.getByRole('button', { name: 'New', exact: true }).click();
  assert.equal(await field('Name').inputValue(), 'item_pk');
  await dialog.locator('.rb-te-columns').getByRole('button', { name: 'Add' }).click(); await field('Column Name').selectOption({ label: 'note' });
  await shows('alter table item\n    modify note varchar(40) not null;\n\nalter table item\n    add constraint item_pk\n        unique (note);');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  assert.equal(await dialog.locator('.rb-te-chip').textContent(), 'PRIMARY');
  await row('foreign keys').click(); await dialog.getByRole('button', { name: 'New', exact: true }).click();
  assert.equal(await field('Name').inputValue(), 'item___fk');
  await field('Target Table').selectOption('box'); await dialog.locator('.rb-te-columns').getByRole('button', { name: 'Add' }).click();
  assert.equal(await field('Name').inputValue(), 'item_box__fk');
  await field('Column Name').selectOption({ label: 'box_id' }); await field('Target Name').selectOption('id');
  assert.equal(await field('Name').inputValue(), 'item_box_id_fk');
  assert.equal(await dialog.locator('.rb-te-columns-row').textContent(), 'box_id → id');
  await field('On Delete').selectOption('cascade'); await shot('te-fk');
  await shows('alter table item\n    modify note varchar(40) not null;\n\nalter table item\n    add constraint item_box_id_fk\n        foreign key (box_id) references box (id)\n            on delete cascade;');

  // OK runs them.
  await dialog.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual(await done, { state: 'applied' });
  assert.equal(ran[0].length, 2); await dialog.waitFor({ state: 'detached' });
});

test('the names of new keys and indexes follow Code Style', { skip: runtime.skip }, async t => {
  const { dialog, editor, source, row, field } = await open(t, { templates: () => ({ foreignKeys: 'fk_{table}__{ref_table}_{ref_columns}', indexes: '{unique?ux:ix}_{table}_{columns}{other}' }) });
  const done = editor.open(source(maria()), { schema: 'shop', name: 'item' }); await dialog.waitFor();
  const add = async () => { await dialog.getByRole('button', { name: 'New', exact: true }).click(); }, column = () => dialog.locator('.rb-te-columns').getByRole('button', { name: 'Add' }).click();
  await row('keys').click(); await add(); assert.equal(await field('Name').inputValue(), 'item_pk', 'without a template of its own it has the usual name');
  await row('foreign keys').click(); await add(); await field('Target Table').selectOption('box'); await column(); await field('Column Name').selectOption({ label: 'box_id' }); await field('Target Name').selectOption('id');
  assert.equal(await field('Name').inputValue(), 'fk_item__box_id');
  await row('indexes').click(); await add(); await column(); await field('Column Name').selectOption({ label: 'note' });
  assert.equal(await field('Name').inputValue(), 'ix_item_note{other}', 'a word that is not known stays'); await field('Unique').check(); assert.equal(await field('Name').inputValue(), 'ux_item_note{other}');
  await dialog.page().keyboard.press('Escape'); await dialog.page().locator('.rb-gitd-message').getByRole('button', { name: 'OK' }).click(); await done;
});

test('a column leaves its keys with it, and Escape asks before changes are lost', { skip: runtime.skip }, async t => {
  const { page, dialog, editor, source, shows, shot, consoles } = await open(t);
  const done = editor.open(source(maria()), { schema: 'shop', name: 'item', target: { kind: 'column', name: 'box_id' } });
  await dialog.waitFor();
  assert.equal(await dialog.locator('.rb-te-chip').textContent(), 'box_id');
  assert.deepEqual((await dialog.locator('.rb-te-left .rb-gitw-row').allTextContents()).map(text => text.trim()).slice(5, 8), ['keys1', 'foreign keys1', 'indexes2'], 'the other folders are closed');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  const statements = 'alter table item\n    drop foreign key item_ibfk_1;\n\nalter table item\n    drop column box_id;';
  await shows(statements);
  await page.keyboard.press('Escape');
  const question = page.locator('.rb-gitd-message'); await question.waitFor(); await shot('te-ask');
  await question.getByRole('button', { name: 'Cancel' }).click(); await question.waitFor({ state: 'detached' });
  assert.equal(await dialog.count(), 1);
  await dialog.getByRole('button', { name: 'Open query in console' }).click();
  assert.deepEqual(await done, { state: 'opened-in-console' });
  assert.deepEqual(consoles, [`${statements}\n`]);
  // Without a change it closes at once.
  const again = editor.open(source(maria()), { schema: 'shop', name: 'item' }); await dialog.waitFor(); await page.keyboard.press('Escape');
  assert.deepEqual(await again, { state: 'cancelled' });
});

test('Create makes a SQLite table, and a folder shows its parts in a table', { skip: runtime.skip }, async t => {
  const failure = Error('near "x": syntax error'), answers = [{ completed: 0, attempted: true, failure }, { completed: 5, attempted: true }];
  const { page, dialog, editor, source, row, field, shows, shot, ran } = await open(t, { run: async () => answers.shift() });
  const files = { ...sqlite, tableModel: async () => ({ tables: [{ name: 'shelf', key: ['id'], columns: ['id', 'code'] }], names: ['shelf'], dialect: 'sqlite' }) };
  const done = editor.open(source(files), { schema: 'main' });
  await dialog.waitFor();
  assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Create');
  assert.equal(await page.evaluate(() => document.activeElement.value), 'table_name');
  await page.keyboard.type('crate');
  const add = () => dialog.getByRole('button', { name: 'New', exact: true }).click(), addColumn = () => dialog.locator('.rb-te-columns').getByRole('button', { name: 'Add' }).click();
  await add();
  assert.deepEqual(await page.locator('.rb-tool-window-context-menu [role=menuitem]').allTextContents(), ['Column', 'Primary Key', 'Unique Key', 'Foreign Key', 'Index', 'Check', 'Virtual Column', 'Virtual Foreign Key']);
  await page.locator('.rb-tool-window-context-menu [role=menuitem]').first().click();
  await field('Name').fill('id'); await field('Auto Increment').check();
  await dialog.getByRole('button', { name: 'Duplicate', exact: true }).click(); await field('Name').fill('label'); await field('Auto Increment').uncheck(); await field('Data Type').fill('text');
  await row('keys').click(); assert.equal(await dialog.getByRole('button', { name: 'Delete', exact: true }).isVisible(), false); await add();
  assert.deepEqual(await page.locator('.rb-tool-window-context-menu [role=menuitem]').allTextContents(), ['Primary Key', 'Unique Key']); await page.locator('.rb-tool-window-context-menu [role=menuitem]').first().click();
  assert.equal(await field('Primary').isChecked(), true); await addColumn(); await field('Column Name').selectOption({ label: 'id' });
  await row('indexes').click(); await add(); await field('Unique').check(); await addColumn(); await field('Column Name').selectOption({ label: 'label' }); await field('Order').selectOption('desc'); await field('Condition').fill('label > 1');
  await shows('create table crate\n(\n    id    integer\n        constraint crate_pk\n            primary key autoincrement,\n    label text\n);\n\ncreate unique index crate_label_uindex\n    on crate (label desc)\n    where label > 1;');
  await shot('te-create');
  await row('columns').click(); await shot('te-folder');
  assert.deepEqual(await dialog.locator('.rb-te-grid tr').allTextContents(), ['NameData TypeNot NullAuto IncrementColumn KindDefault ExpressionCollation', '1idintegerfalsetrueNORMAL', '2labeltextfalsefalseNORMAL']);
  for (let press = 0; press < 2; press++) await dialog.locator('.rb-te-grid th', { hasText: 'Name' }).click();
  assert.deepEqual(await dialog.locator('.rb-te-grid td:nth-child(2)').allTextContents(), ['label', 'id']);

  // The window stays open with the message when nothing was made.
  await dialog.getByRole('button', { name: 'OK' }).click();
  await page.waitForFunction(() => document.querySelector('.rb-te-window .rb-gitd-error').textContent);
  assert.equal(await dialog.locator('.rb-gitd-error').textContent(), 'near "x": syntax error');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'OK', 'the focus stays on the button, so that Escape reaches the window');
  await dialog.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual(await done, { state: 'applied' });
  assert.equal(ran[1][0], 'begin immediate;'); assert.equal(ran[1].at(-1), 'commit;');
});

test('the settings change how the statements are written', { skip: runtime.skip }, async t => {
  const box = { name: 'box', sql: 'CREATE TABLE box (id integer primary key, label text)', info: [{ name: 'id', type: 'integer', notnull: 0, dflt_value: null, pk: 1, hidden: 0 }, { name: 'label', type: 'text', notnull: 0, dflt_value: null, pk: 0, hidden: 0 }] };
  const { page, dialog, editor, source, field, shows, shot } = await open(t);
  const done = editor.open(source({ ...sqlite, tableModel: async () => ({ tables: [{ name: 'box', key: ['id'], columns: ['id', 'label'] }], names: ['box'], dialect: 'sqlite', model: sqliteModel(box) }) }), { schema: 'main', name: 'box', add: 'column' });
  await dialog.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.value), 'column_name');
  await shows('alter table box\n    add column_name integer;');
  await dialog.getByRole('button', { name: 'Settings' }).click();
  const settings = page.locator('.rb-te-settings');
  assert.deepEqual(await settings.locator('.rb-dialog-choice-label').allTextContents(), ['Allow object recreation', 'Use surrogate (auto-generated) names', 'Skip DEFINER clause', 'Ignore modification of the identifier case', 'Specify the next value for sequences', 'Skip grants',
    'Show grants in user definition', 'Ignore order', 'Regenerate database-provided code', 'Reformat generated code']);
  await shot('te-settings');
  await settings.getByLabel('Qualify objects with schema names').first().selectOption('always');
  await shows('alter table main.box\n    add column_name integer;');
  await settings.getByLabel('Reformat generated code').uncheck(); await shows('alter table main.box add column_name integer;');
  await settings.getByLabel('Allow object recreation').uncheck();
  await page.keyboard.press('Escape'); await settings.waitFor({ state: 'detached' });
  // A column that may not be empty and has no default needs the table to be made again.
  await field('Not Null').check();
  await page.waitForFunction(() => document.querySelector('.rb-te-window .rb-gitd-error').textContent);
  // Escape still belongs to the window after its switched off button was pressed and the focus is nowhere.
  await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Escape');
  const question = page.getByRole('alertdialog'); await question.waitFor(); await question.getByRole('button', { name: 'Cancel' }).click();
  assert.match(await dialog.locator('.rb-gitd-error').textContent(), /Allow object recreation/); assert.equal(await dialog.getByRole('button', { name: 'OK' }).isDisabled(), true);
  // Without Edit On Selection, Enter shows the part that is selected.
  await dialog.getByRole('button', { name: 'Edit On Selection' }).click(); await dialog.locator('.rb-gitw-row', { hasText: 'label' }).first().click();
  assert.equal(await field('Name').inputValue(), 'column_name'); await page.keyboard.press('Enter'); assert.equal(await field('Name').inputValue(), 'label');
  await page.keyboard.press('Escape'); await page.locator('.rb-gitd-message').getByRole('button', { name: 'OK' }).click();
  assert.deepEqual(await done, { state: 'cancelled' });
});

test('a view has its name, its definer and its text', { skip: runtime.skip }, async t => {
  const { dialog, editor, source, field, shows, shot, page } = await open(t);
  const made = source({ ...mysql, name: 'Books', viewModel: async () => mysqlView('CREATE ALGORITHM=MERGE DEFINER=`me`@`%` SQL SECURITY INVOKER VIEW `small` AS select 1 AS `one`', { dialect: 'mariadb' }) });
  const done = editor.openView(made, { schema: 'shop', name: 'small' });
  await dialog.waitFor(); await shot('te-view'); assert.equal(await dialog.locator('.rb-dialog-title').textContent(), 'Modify shop [Books]');
  assert.equal(await field('Definer').inputValue(), 'me@`%`'); assert.equal(await field('Source Text').inputValue(), 'select 1 AS `one`');
  await field('Name').fill('tiny'); await shows('rename table small to tiny;');
  await field('Source Text').fill('select 2 as two;'); await shows('rename table small to tiny;\n\ncreate or replace algorithm = merge definer = me@`%` sql security invoker view tiny as\nselect 2 as two;');
  // Its title moves it, and the window behind it can still be used.
  const before = await dialog.boundingBox(); await page.mouse.move(before.x + 200, before.y + 15); await page.mouse.down(); await page.mouse.move(before.x + 260, before.y + 65); await page.mouse.up();
  const after = await dialog.boundingBox(); assert.deepEqual([Math.round(after.x - before.x), Math.round(after.y - before.y)], [60, 50]);
  await page.mouse.move(after.x + 200, after.y + 15); await page.mouse.down(); await page.mouse.move(before.x + 200, before.y + 15); await page.mouse.up();
  await page.evaluate(() => { document.querySelector('.before').onclick = () => { window.pressed = true; }; }); await page.mouse.click(5, 5); assert.equal(await page.evaluate(() => window.pressed), true);
  await dialog.getByRole('button', { name: 'OK' }).click(); assert.deepEqual(await done, { state: 'applied' });
  // A new view counts as a change, as in DataGrip.
  const fresh = editor.openView(source(mysql), { schema: 'shop' }); await dialog.waitFor(); await shows('create view view_name as\nselect * from my_table;');
  await page.keyboard.press('Escape');
  const question = page.locator('.rb-gitd-message'); await question.waitFor();
  await question.getByRole('button', { name: 'OK' }).click(); assert.deepEqual(await fresh, { state: 'cancelled' });
});

test('a Create window asks before it closes without a change, and Don\'t ask again stops the question', { skip: runtime.skip }, async t => {
  // DataGrip 2026.3 asks "You're about to lose your changes" for a new table also when nothing was typed (docs/desktop-04710-lose-changes.md).
  const { page, dialog, editor, source, shot } = await open(t);
  const files = { ...sqlite, tableModel: async () => ({ tables: [], names: [], dialect: 'sqlite' }) };
  const first = editor.open(source(files), { schema: 'main' }); await dialog.waitFor();
  await page.keyboard.press('Escape');
  const question = page.locator('.rb-gitd-message'); await question.waitFor(); await shot('te-lose');
  assert.equal(await question.getByRole('checkbox', { name: "Don't ask again" }).isChecked(), false);
  await question.getByRole('button', { name: 'Cancel' }).click(); await question.waitFor({ state: 'detached' });
  assert.equal(await dialog.count(), 1, 'Cancel goes back to the window');
  await page.keyboard.press('Escape'); await question.waitFor();
  await question.getByRole('checkbox', { name: "Don't ask again" }).check();
  await question.getByRole('button', { name: 'OK' }).click(); assert.deepEqual(await first, { state: 'cancelled' });
  assert.deepEqual(await page.evaluate(() => window.stored), { 'rocketbrain.workbench.tableEditor.loseChanges.v1': 'never' });
  const second = editor.open(source(files), { schema: 'main' }); await dialog.waitFor();
  await page.keyboard.press('Escape'); assert.deepEqual(await second, { state: 'cancelled' });
  assert.equal(await question.count(), 0);
});
