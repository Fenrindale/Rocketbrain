'use strict';

// Set Color of a data source in Database Explorer, as recorded in DataGrip 2026.3 (_local/qa-0351/observed.md;
// docs/desktop-03510-data-source-colors.md): the colors, the (Current) mark, and the rows, console tabs and console toolbar it colors.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');
const { COLORS, STORAGE_KEY, ROW_STORAGE_KEY, colorValue, createDataSourceColors, createRowColors, rowHandles } = require('../src/db/data-source-colors.js');

const runtime = browserRuntime();

test('a data source color is a name, none or a hue, kept per project, and an older profile color stays until one is set', async () => {
  assert.deepEqual(COLORS, ['blue', 'teal', 'green', 'yellow', 'orange', 'red', 'purple', 'gray']);
  assert.deepEqual(['none', 'blue', 'hue:0', 'hue:360', 'hue:361', 'hue:07', 'pink', '', undefined].map(colorValue),
    ['none', 'blue', 'hue:0', 'hue:360', undefined, 'hue:7', undefined, undefined, undefined]);
  const saved = new Map(), state = { get: (key, fallback) => saved.has(key) ? saved.get(key) : fallback, update: async (key, value) => { saved.set(key, value); } };
  const colors = createDataSourceColors(state), changed = [];
  colors.onDidChange(id => changed.push(id));
  assert.deepEqual([colors.get('A-1'), colors.get('A-1', 'red'), colors.get('A-1', 'pink')], ['none', 'red', 'none']);
  await colors.set('A-1', 'blue');
  assert.deepEqual(saved.get(STORAGE_KEY), { 'a-1': 'blue' }); assert.deepEqual(changed, ['a-1']);
  assert.equal(colors.get('a-1', 'red'), 'blue');
  await colors.set('a-1', 'none');
  assert.equal(colors.get('A-1', 'red'), 'none', 'No Color also hides an older profile color');
  await assert.rejects(colors.set('a-1', 'pink'), /colors/u);
  await assert.rejects(colors.set('', 'blue'), /data source/u);
  await colors.set('b', 'hue:200');
  assert.deepEqual(colors.shown([{ id: 'a-1', legacy: 'red' }, { id: 'B' }, { id: 'c', legacy: 'green' }, { id: 'd' }]), { b: 'hue:200', c: 'green' });
});

test('the rows of a tree get the handles Code OSS gives them', () => {
  const rows = [{ id: 'profile:x' }, { label: 'Group' }, { label: 'Group' }, { label: { label: 'a/b/c' } }, {}];
  const handles = rowHandles(rows);
  assert.deepEqual(rows.map(row => handles.get(row)), ['1/profile:x', '0/0:Group', '0/1:Group', '0/0:a//b/c', '0/0:']);
  const children = [{ label: 'x' }];
  assert.equal(rowHandles(children, '0/0:Group').get(children[0]), '0/0:Group/0:x');
});

function setup() {
  // The defaults of the four settings, as Code OSS reads them from package.json.
  const values = new Map(['show', 'databaseExplorer', 'editorTabs', 'editorToolbars'].map(name => [`rocketbrain.database.colors.${name}`, true])), listeners = [];
  const configurationService = {
    getValue: key => values.get(key), keys: () => ({ default: [] }), inspect: key => ({ defaultValue: values.get(key) }),
    async updateValue(key, value) { values.set(key, value); for (const listener of listeners) listener({ affectsConfiguration: asked => asked === key }); },
    onDidChangeConfiguration(listener) { listeners.push(listener); return { dispose() {} }; },
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  const send = message => workbench.commandRegistry.getCommand('rocketbrain.desktop.dataSourceColors').handler({ get: () => undefined }, message);
  const document = workbench.root.ownerDocument;
  const element = dataset => Object.assign(document.createElement('div'), { dataset: { ...dataset } });
  return { workbench, values, configurationService, send, element };
}

test('Set Color rows run the color of the row\'s data source and mark the one it has', () => {
  const { workbench, send } = setup();
  const registry = workbench.menuRegistry;
  const values = { view: 'rocketbrain.databases', viewItem: 'rocketbrain.sqliteProfileActive' };
  const shown = id => registry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => key in values ? values[key] : workbench.contextValue(key) }))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const setColor = () => shown(shown('view-item-context').find(item => title(item) === 'Set Color').submenu);
  const names = ['No Color', 'Blue', 'Teal', 'Green', 'Yellow', 'Orange', 'Red', 'Purple', 'Gray'];
  // Without a data source row in focus no row is marked.
  assert.deepEqual(setColor().map(title), [...names, 'Custom', 'Share through VCS', 'Apply to Children', 'Settings…']);
  const ran = [];
  const colorRows = setColor().slice(0, 9);
  for (const row of colorRows) workbench.commandRegistry.getCommand(row.command.id).handler({ get: () => ({ executeCommand: (...args) => ran.push(args) }) }, { kind: 'sqlite-profile' });
  assert.deepEqual(ran.map(([id, color]) => [id, color]), ['none', ...COLORS].map(color => ['rocketbrain.connections.setColor', color]));
  assert.deepEqual(ran[1][2], { kind: 'sqlite-profile' }, 'the row the menu was opened on comes after the color');
  const disabled = item => item.command.precondition?.evaluate({ getValue: () => undefined }) === false;
  // Custom, Share through VCS (off), Apply to Children (on since 0.423.0), Settings….
  assert.deepEqual(setColor().slice(9).map(disabled), [false, true, false, false]);
  // Custom runs the command of the extension with the row the menu was opened on, which opens Set Custom Hue.
  assert.equal(setColor()[9].command.id, 'rocketbrain.connections.customColor');
  assert.deepEqual(setColor().at(-1).command.id.startsWith('rocketbrain.mainMenu.invoke.rocketbrain.desktop.settingsDialog.'), true);

  send({ colors: { s1: 'blue' }, rows: { '1/sqlite-profile:S1': 's1', '1/sqlite-profile:S2': 's2' }, resources: {} });
  const focus = handle => { for (const listener of workbench.databaseTree.focusListeners) listener({ focus: { handle }, selection: [] }); };
  focus('1/sqlite-profile:S1');
  assert.deepEqual(setColor().slice(0, 3).map(title), ['No Color', 'Blue (Current)', 'Teal']);
  focus('1/sqlite-profile:S2');
  assert.deepEqual(setColor().slice(0, 2).map(title), ['No Color (Current)', 'Blue']);
  focus('1/["table"]');
  assert.deepEqual(setColor().slice(0, 2).map(title), ['No Color', 'Blue'], 'a row that is no data source marks none');
  // A folder row marks its own color.
  send({ colors: {}, rows: {}, resources: {}, folders: { '1/source-folder:rbq': 'teal' } });
  focus('1/source-folder:rbq');
  assert.deepEqual(setColor().slice(0, 3).map(title), ['No Color', 'Blue', 'Teal (Current)']);
});

test('Move rows follow the data source row the menu is opened on, before its context keys arrive', () => {
  const { workbench, send } = setup();
  const registry = workbench.menuRegistry;
  const values = { view: 'rocketbrain.databases', viewItem: 'rocketbrain.sqliteProfileActive' };
  const shown = id => registry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => key in values ? values[key] : workbench.contextValue(key) }))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const on = item => item.command.precondition?.evaluate({ getValue: key => workbench.contextValue(key) }) !== false;
  const move = () => shown(shown('view-item-context').find(item => title(item) === 'Move').submenu).map(item => `${title(item)}${on(item) ? '' : ' (off)'}`);
  // The context keys of the row chosen before say nothing can move.
  assert.deepEqual(move(), ['Up (off)', 'Down (off)', 'To Top Level (off)', 'To Folder…']);
  send({ colors: {}, rows: { '1/sqlite-profile:S1': 's1', '1/sqlite-profile:S2': 's2', '1/source-folder:rbq/sqlite-profile:S3': 's3' }, resources: {},
    moves: { '1/sqlite-profile:S1': 'd', '1/sqlite-profile:S2': 'u', '1/source-folder:rbq/sqlite-profile:S3': 'f' } });
  const focus = handle => { for (const listener of workbench.databaseTree.focusListeners) listener({ focus: { handle }, selection: [] }); };
  focus('1/sqlite-profile:S1');
  assert.deepEqual(move(), ['Up (off)', 'Down', 'To Top Level (off)', 'To Folder…']);
  focus('1/sqlite-profile:S2');
  assert.deepEqual(move(), ['Up', 'Down (off)', 'To Top Level (off)', 'To Folder…']);
  focus('1/source-folder:rbq/sqlite-profile:S3');
  assert.deepEqual(move(), ['Up (off)', 'Down (off)', 'To Top Level', 'To Folder…']);
  // Another row keeps the context keys.
  focus('1/["table"]');
  assert.deepEqual(move(), ['Up (off)', 'Down (off)', 'To Top Level (off)', 'To Folder…']);
});

test('the rows of a data source, its console tabs and its console toolbar take its color where Settings show it', async () => {
  const { workbench, send, element, configurationService } = setup();
  const hook = workbench.drawn;
  const source = element({ rocketbrainItem: '1/sqlite-profile:S1', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '' });
  const schema = element({ rocketbrainItem: '1/["main"]', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '1/sqlite-profile:S1' });
  const table = element({ rocketbrainItem: '1/["main","people"]', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '1/["main"]' });
  const other = element({ rocketbrainItem: '1/sqlite-profile:S2', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '' });
  const tab = element({ rocketbrainResource: 'file:///storage/s1/console.sql' }), plainTab = element({ rocketbrainResource: 'file:///demo/a.sql' });
  for (const drawn of [source, schema, table, other, tab, plainTab]) hook(drawn);
  const painted = () => [source, schema, table, other, tab, plainTab].map(drawn => drawn.style['--rb-source-color'] ?? null);
  assert.deepEqual(painted(), Array(6).fill(null));
  send({ colors: { s1: 'blue', s2: 'hue:120' }, rows: { '1/sqlite-profile:S1': 's1', '1/sqlite-profile:S2': 's2' }, resources: { 'file:///storage/s1/console.sql': 's1' } });
  const blue = 'var(--rb-source-color-blue)', green = 'hsl(120 var(--rb-source-hue-saturation) var(--rb-source-hue-lightness))';
  assert.deepEqual(painted(), [blue, blue, blue, green, blue, null]);
  assert.equal(table.dataset.rbSourceColor, 's1');
  await configurationService.updateValue('rocketbrain.database.colors.databaseExplorer', false);
  assert.deepEqual(painted(), [null, null, null, null, blue, null]);
  await configurationService.updateValue('rocketbrain.database.colors.databaseExplorer', true);
  await configurationService.updateValue('rocketbrain.database.colors.editorTabs', false);
  assert.deepEqual(painted(), [blue, blue, blue, green, null, null]);
  await configurationService.updateValue('rocketbrain.database.colors.editorTabs', true);
  await configurationService.updateValue('rocketbrain.database.colors.show', false);
  assert.deepEqual(painted(), Array(6).fill(null));
  await configurationService.updateValue('rocketbrain.database.colors.show', true);
  send({ colors: {}, rows: { '1/sqlite-profile:S1': 's1' }, resources: { 'file:///storage/s1/console.sql': 's1' } });
  assert.deepEqual(painted(), Array(6).fill(null), 'No Color takes the color away');
  assert.equal(source.dataset.rbSourceColor, undefined);
  // A folder row shows its color in its icon only, and its data sources keep their own.
  const folder = element({ rocketbrainItem: '1/source-folder:rbq', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '' });
  hook(folder);
  send({ colors: {}, rows: {}, resources: {}, folders: { '1/source-folder:rbq': 'blue' } });
  assert.equal(folder.style['--rb-folder-color'], 'var(--rb-folder-color-blue)');
  assert.equal(folder.dataset.rbFolderColor, '');
  assert.equal(folder.style['--rb-source-color'] ?? null, null, 'no band on a folder row');
  await configurationService.updateValue('rocketbrain.database.colors.databaseExplorer', false);
  assert.equal(folder.style['--rb-folder-color'] ?? null, null);
  await configurationService.updateValue('rocketbrain.database.colors.databaseExplorer', true);
  send({ colors: {}, rows: {}, resources: {}, folders: { '1/source-folder:rbq': 'none' } });
  assert.equal(folder.dataset.rbFolderColor, undefined);
  workbench.dispose?.();
});

test('Database › Database Explorer sets where the colors show; Editor backgrounds and the filter keep DataGrip\'s values', async () => {
  const { workbench, values } = setup();
  const descendants = node => node.children.flatMap(child => [child, ...descendants(child)]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-explorer' });
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const boxes = all().filter(node => node.className === 'rb-dbmisc-check');
  assert.deepEqual(boxes.map(box => [box.checked, box.disabled]), [[true, true], [true, false], [true, false], [true, false], [false, true], [true, false]]);
  boxes[3].checked = false; boxes[3].listeners.get('change')();
  all().find(node => node.tag === 'button' && node.textContent === 'Apply').click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(values.get('rocketbrain.database.colors.editorTabs'), false);
});

test('a colored row and toolbar take the shade and a console tab a fainter one', { skip: runtime.skip }, async t => {
  const stylesheet = fs.readFileSync(path.resolve(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 600, height: 300 } });
  const blue = 'data-rb-source-color="s1" style="--rb-source-color: var(--rb-source-color-blue)"';
  await page.setContent(`<style>body { margin: 0; background: #191a1c; } .monaco-list-row { height: 22px; } .monaco-list-row.selected { background: rgb(40, 60, 110); }
    .tab { background: transparent !important; width: 90px; height: 30px; } .tab-fill { width: 90px; height: 30px; background: rgb(0, 0, 0); }</style>
    <main class="monaco-workbench rb-workbench vs-dark"><div class="monaco-list"><div id="row" class="monaco-list-row" ${blue}>s1</div>
      <div id="chosen" class="monaco-list-row selected" ${blue}>s1</div></div>
      <div id="tab" class="tab" ${blue}><div class="tab-fill"></div></div>
      <div id="toolbar" class="breadcrumbs-below-tabs rb-sql-console-host" ${blue}><div id="bar" class="rb-sql-console-toolbar">run</div></div>
      <div class="monaco-list"><div id="folder" class="monaco-list-row" data-rb-folder-color style="--rb-folder-color: var(--rb-folder-color-blue)"><div class="custom-view-tree-node-item-icon" id="icon"></div>rbq</div></div></main>`);
  await page.addStyleTag({ content: stylesheet });
  const read = await page.evaluate(() => {
    const color = (id, inner) => { const element = document.getElementById(id); return getComputedStyle(inner ? element.querySelector('.tab-fill') : element).backgroundColor; };
    return { row: color('row'), chosen: color('chosen'), tab: color('tab', true), toolbar: color('toolbar'), bar: color('bar'), folder: color('folder'), icon: getComputedStyle(document.getElementById('icon')).color };
  });
  assert.equal(read.row, 'rgb(37, 50, 77)'); assert.equal(read.toolbar, 'rgb(37, 50, 77)');
  // The toolbar inside its row has a background of its own, which takes the color too (installed 0.351.0 showed it uncolored).
  assert.equal(read.bar, 'rgb(37, 50, 77)');
  assert.equal(read.chosen, 'rgb(40, 60, 110)', 'a selected row keeps the selection color');
  assert.match(read.tab, /0\.55\)$/u);
  // A colored folder has no band; its icon takes the color.
  assert.equal(read.folder, 'rgba(0, 0, 0, 0)'); assert.equal(read.icon, 'rgb(84, 138, 247)');
});

test('Set Color and Custom of the extension color the row\'s data source, and Custom opens at the hue it has', async () => {
  const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
  const disposed = { dispose() {} }, id = '11111111-1111-4111-8111-111111111111';
  const state = new Map([['rocketbrain.database.profiles.v1', [{ profile: { id, name: 'Shop', group: '', color: 'none', host: '127.0.0.1', port: 3306, user: 'dev', database: 'shop', tls: { mode: 'disabled' }, ssh: null }, revision: 1, rememberPassword: false }]]]);
  const commands = new Map(), asked = [];
  const vscode = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 }, EventEmitter: class { event = () => disposed; fire() {} dispose() {} }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: { registerCommand(command, action) { commands.set(command, action); return disposed; },
      executeCommand(command, ...args) {
        if (command === 'rocketbrain.desktop.customHueDialog') { asked.push(args[0]); return undefined; }
        return command === 'setContext' ? undefined : commands.get(command)?.(...args);
      } },
    window: { createTreeView: () => ({ onDidChangeActiveItem: () => disposed, onDidChangeVisibility: () => disposed, dispose() {} }), showErrorMessage: message => assert.fail(message) } };
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => state.get(key) ?? fallback, async update(key, value) { state.set(key, structuredClone(value)); } }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: () => disposed, selectedDatabaseExplorerItem: () => undefined };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, getMode: () => 'datagrip' });
  try {
    const row = { kind: 'profile', id: `profile:${id}`, profileId: id };
    await vscode.commands.executeCommand('rocketbrain.connections.customColor', row);
    const target = { kind: 'profile', profileId: id };
    assert.deepEqual(asked.at(-1), { source: id, target, hue: 0 }, 'a data source with no hue starts at 0');
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'hue:200', row);
    assert.deepEqual(state.get(STORAGE_KEY), { [id]: 'hue:200' });
    await vscode.commands.executeCommand('rocketbrain.connections.customColor', row);
    assert.deepEqual(asked.at(-1), { source: id, target, hue: 200 });
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'blue', row);
    await vscode.commands.executeCommand('rocketbrain.connections.customColor', row);
    assert.deepEqual(asked.at(-1), { source: id, target, hue: 0 }, 'a named color is no hue');
    // A row below a data source is no data source to color.
    await assert.rejects(Promise.resolve().then(() => vscode.commands.executeCommand('rocketbrain.connections.customColor', { kind: 'profile', profileId: id, parent: { profileId: id } })), /data source/u);
    // A folder of data sources keeps its color under its path, and Custom opens for the folder.
    const folder = { kind: 'source-folder', folderPath: 'Work/Reports' };
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'teal', folder);
    assert.equal(state.get(STORAGE_KEY)['folder:work/reports'], 'teal');
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'hue:40', folder);
    await vscode.commands.executeCommand('rocketbrain.connections.customColor', folder);
    assert.deepEqual(asked.at(-1), { source: 'folder:Work/Reports', target: folder, hue: 40 });
  } finally { await api.dispose(); }
});

// Set Color of the rows below a data source (DataGrip 2026.3, observed 2026-12-20; docs/desktop-04230-row-colors.md).
test('a row below a data source keeps a color of its own with the rows above it, and Apply to Children takes the colors below a row away', async () => {
  const saved = new Map(), state = { get: (key, fallback) => saved.has(key) ? saved.get(key) : fallback, update: async (key, value) => { saved.set(key, value); } };
  const rows = createRowColors(state);
  let changes = 0; rows.onDidChange(() => { changes++; });
  const source = 'sqlite-profile:S1', schema = `${source}/schema:main`, table = `${schema}/table:people`;
  await rows.set(schema, 'teal', [source]);
  await rows.set(table, 'orange', [schema, source]);
  assert.deepEqual([rows.get(schema), rows.get(table), rows.get(source)], ['teal', 'orange', undefined]);
  assert.deepEqual(rows.shown(), { [`1/${schema}`]: 'teal', [`1/${table}`]: 'orange' });
  assert.deepEqual(saved.get(ROW_STORAGE_KEY)[table], { color: 'orange', above: [schema, source] });
  await assert.rejects(rows.set(table, 'pink', []), /colors/u);
  await assert.rejects(rows.set('', 'blue', []), /row/u);
  // Apply to Children of the schema: the table goes back to Auto, the schema keeps its own color.
  await rows.clearBelow(schema);
  assert.deepEqual(rows.shown(), { [`1/${schema}`]: 'teal' });
  await rows.set(schema, 'auto');
  assert.deepEqual([rows.get(schema), rows.shown()], [undefined, {}]);
  await rows.set(schema, 'none', [source]);
  assert.deepEqual(rows.shown(), { [`1/${schema}`]: 'none' }, 'No Color is a color of its own');
  assert.equal(changes, 5);
  await rows.clearBelow('elsewhere');
  assert.equal(changes, 5, 'nothing below the row: nothing changes');
});

test('the color of a row that got another id goes with it, and so do the rows above that are kept with a color', async () => {
  const saved = new Map(), state = { get: (key, fallback) => saved.has(key) ? saved.get(key) : fallback, update: async (key, value) => { saved.set(key, value); } };
  const rows = createRowColors(state), table = '["k","shop","orders"]', folder = '["k","crm","table"]', source = 'profile:a';
  await rows.set(`${table}/columns/column:1`, 'red', [`${table}/columns`, table, source]);
  await rows.set('["k","crm","table","people"]', 'teal', [folder, source]);
  await rows.set(folder, 'blue', [source]);
  assert.deepEqual([rows.ids().has(folder), rows.ids().has(source), rows.ids().has('elsewhere')], [true, true, false]);
  let changes = 0; rows.onDidChange(() => { changes++; });
  await rows.move(`${table}/columns/column:1`, `${table}/columns/column:note`);
  assert.deepEqual([rows.get(`${table}/columns/column:1`), rows.get(`${table}/columns/column:note`)], [undefined, 'red']);
  await rows.move(folder, '["k","crm","active-kind","table"]'); await rows.move('["k","crm","table","people"]', '["k","crm","people"]');
  assert.deepEqual(saved.get(ROW_STORAGE_KEY)['["k","crm","people"]'], { color: 'teal', above: ['["k","crm","active-kind","table"]', source] });
  assert.equal(changes, 3);
  await rows.move('elsewhere', 'other'); await rows.move(folder, folder); assert.equal(changes, 3, 'nothing to move, nothing written');
  // Apply to Children of the folder still finds the table below it.
  await rows.clearBelow('["k","crm","active-kind","table"]');
  assert.deepEqual([rows.get('["k","crm","people"]'), rows.get('["k","crm","active-kind","table"]')], [undefined, 'blue']);
  // The new id has a colour of its own: that one was set later.
  await rows.set('one', 'green', []); await rows.set('two', 'gray', []); await rows.move('one', 'two');
  assert.deepEqual([rows.get('one'), rows.get('two')], [undefined, 'gray']);
});

test('a row below a data source shows its own color, the rows below it take it, and Auto shows the one above again', () => {
  const { workbench, send, element } = setup();
  const hook = workbench.drawn;
  const source = element({ rocketbrainItem: '1/sqlite-profile:S1', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '' });
  const schema = element({ rocketbrainItem: '1/sqlite-profile:S1/schema:main', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '1/sqlite-profile:S1' });
  const folder = element({ rocketbrainItem: '1/sqlite-profile:S1/schema:main/tables', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '1/sqlite-profile:S1/schema:main' });
  const table = element({ rocketbrainItem: '1/sqlite-profile:S1/schema:main/tables/table:people', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '1/sqlite-profile:S1/schema:main/tables' });
  const sibling = element({ rocketbrainItem: '1/sqlite-profile:S1/server', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '1/sqlite-profile:S1' });
  for (const drawn of [source, schema, folder, table, sibling]) hook(drawn);
  const painted = () => [source, schema, folder, table, sibling].map(drawn => drawn.style['--rb-source-color'] ?? null);
  const blue = 'var(--rb-source-color-blue)', teal = 'var(--rb-source-color-teal)', orange = 'var(--rb-source-color-orange)';
  const base = { colors: { s1: 'blue' }, rows: { '1/sqlite-profile:S1': 's1' }, resources: {} };
  send(base);
  assert.deepEqual(painted(), [blue, blue, blue, blue, blue]);
  send({ ...base, objects: { '1/sqlite-profile:S1/schema:main': 'teal' } });
  assert.deepEqual(painted(), [blue, teal, teal, teal, blue], 'the schema and the rows below it, not its siblings');
  assert.equal(table.dataset.rbSourceColor, 'row');
  send({ ...base, objects: { '1/sqlite-profile:S1/schema:main': 'teal', '1/sqlite-profile:S1/schema:main/tables/table:people': 'orange' } });
  assert.deepEqual(painted(), [blue, teal, teal, orange, blue]);
  send({ ...base, objects: { '1/sqlite-profile:S1/schema:main': 'none' } });
  assert.deepEqual(painted(), [blue, null, null, null, blue], 'No Color on a schema: no band there and below');
  // Without a data source color the schema still shows its own.
  send({ colors: {}, rows: { '1/sqlite-profile:S1': 's1' }, resources: {}, objects: { '1/sqlite-profile:S1/schema:main': 'teal' } });
  assert.deepEqual(painted(), [null, teal, teal, teal, null]);
  send({ ...base, objects: {} });
  assert.deepEqual(painted(), [blue, blue, blue, blue, blue], 'Auto: the color of the data source again');
  // A row that is not below a data source takes no color from the list.
  const lone = element({ rocketbrainItem: '1/lone', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '' });
  hook(lone);
  send({ ...base, objects: { '1/lone': 'red' } });
  assert.equal(lone.style['--rb-source-color'] ?? null, null);
  workbench.dispose?.();
});

test('Set Color of a row below a data source runs its colors, Auto and Apply to Children, and marks the color the row has', () => {
  const { workbench, send, element } = setup();
  const registry = workbench.menuRegistry;
  const values = { view: 'rocketbrain.databases', viewItem: 'rocketbrain.tree.sqlite.schema' };
  const shown = id => registry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => key in values ? values[key] : workbench.contextValue(key) }))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const setColor = () => shown(shown('view-item-context').find(item => title(item) === 'Set Color').submenu);
  const disabled = item => item.command.precondition?.evaluate({ getValue: () => undefined }) === false;
  assert.deepEqual(setColor().map(item => `${title(item)}${disabled(item) ? ' (off)' : ''}`),
    ['Auto', 'No Color', 'Blue', 'Teal', 'Green', 'Yellow', 'Orange', 'Red', 'Purple', 'Gray', 'Custom', 'Share through VCS (off)', 'Apply to Children', 'Settings…']);
  const ran = [], node = { kind: 'source-schema', id: 'sqlite-profile:S1/schema:main' };
  for (const row of setColor().slice(0, 2)) workbench.commandRegistry.getCommand(row.command.id).handler({ get: () => ({ executeCommand: (...args) => ran.push(args) }) }, node);
  assert.deepEqual(ran, [['rocketbrain.connections.setColor', 'auto', node], ['rocketbrain.connections.setColor', 'none', node]]);
  assert.equal(setColor()[10].command.id, 'rocketbrain.connections.customColor');
  assert.equal(setColor()[12].command.id, 'rocketbrain.connections.applyColorToChildren');
  // The row the tree has the focus on: Auto while it has no color of its own, else its color.
  const hook = workbench.drawn;
  hook(element({ rocketbrainItem: '1/sqlite-profile:S1', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '' }));
  hook(element({ rocketbrainItem: '1/sqlite-profile:S1/schema:main', rocketbrainView: 'rocketbrain.databases', rocketbrainParent: '1/sqlite-profile:S1' }));
  const focus = handle => { for (const listener of workbench.databaseTree.focusListeners) listener({ focus: { handle }, selection: [] }); };
  send({ colors: { s1: 'blue' }, rows: { '1/sqlite-profile:S1': 's1' }, resources: {} });
  focus('1/sqlite-profile:S1/schema:main');
  assert.deepEqual(setColor().slice(0, 4).map(title), ['Auto (Current)', 'No Color', 'Blue', 'Teal']);
  send({ colors: { s1: 'blue' }, rows: { '1/sqlite-profile:S1': 's1' }, resources: {}, objects: { '1/sqlite-profile:S1/schema:main': 'teal' } });
  assert.deepEqual(setColor().slice(0, 4).map(title), ['Auto', 'No Color', 'Blue', 'Teal (Current)']);
  // The data source row marks its own color, and its Apply to Children is on too.
  values.viewItem = 'rocketbrain.sqliteProfileActive';
  focus('1/sqlite-profile:S1');
  assert.deepEqual(setColor().slice(0, 3).map(title), ['No Color', 'Blue (Current)', 'Teal']);
  const apply = setColor().find(item => title(item) === 'Apply to Children');
  assert.equal(apply.command.id, 'rocketbrain.connections.applyColorToChildren'); assert.equal(disabled(apply), false);
  workbench.dispose?.();
});

test('Set Color, Custom and Apply to Children of the extension on a row below a data source', async () => {
  const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
  const disposed = { dispose() {} }, id = '11111111-1111-4111-8111-111111111111';
  const state = new Map(), commands = new Map(), asked = [];
  const vscode = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 }, EventEmitter: class { event = () => disposed; fire() {} dispose() {} }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: { registerCommand(command, action) { commands.set(command, action); return disposed; },
      executeCommand(command, ...args) {
        if (command === 'rocketbrain.desktop.customHueDialog') { asked.push(args[0]); return undefined; }
        return command === 'setContext' ? undefined : commands.get(command)?.(...args);
      } },
    window: { createTreeView: () => ({ onDidChangeActiveItem: () => disposed, onDidChangeVisibility: () => disposed, dispose() {} }), showErrorMessage: message => { throw Error(message); } } };
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => state.get(key) ?? fallback, async update(key, value) { state.set(key, structuredClone(value)); } }, secrets: { async get() {}, async store() {}, async delete() {} }, globalState: { get: (key, fallback) => fallback, async update() {} } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: () => disposed, selectedDatabaseExplorerItem: () => undefined };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, getMode: () => 'datagrip' });
  try {
    const source = { kind: 'sqlite-profile', id: `sqlite-profile:${id}`, profileId: id };
    const schema = { kind: 'source-schema', id: `sqlite-profile:${id}/schema:main`, parent: source };
    const table = { kind: 'source-object', id: `sqlite-profile:${id}/schema:main/table:people`, parent: { kind: 'source-folder', id: `sqlite-profile:${id}/schema:main/tables`, parent: schema } };
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'teal', schema);
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'orange', table);
    assert.deepEqual(state.get(ROW_STORAGE_KEY), {
      [schema.id]: { color: 'teal', above: [source.id] },
      [table.id]: { color: 'orange', above: [`sqlite-profile:${id}/schema:main/tables`, schema.id, source.id] } });
    assert.equal(state.get(STORAGE_KEY), undefined, 'the data source keeps its own color');
    // Custom opens at the hue of the row and gives back the row with the rows above it.
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'hue:30', table);
    await vscode.commands.executeCommand('rocketbrain.connections.customColor', table);
    const target = { kind: 'row', id: table.id, above: state.get(ROW_STORAGE_KEY)[table.id].above };
    assert.deepEqual(asked.at(-1), { source: table.id, target, hue: 30 });
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'hue:90', target);
    assert.equal(state.get(ROW_STORAGE_KEY)[table.id].color, 'hue:90');
    // Apply to Children of the data source: every row below it goes back to Auto.
    await vscode.commands.executeCommand('rocketbrain.connections.applyColorToChildren', source);
    assert.deepEqual(state.get(ROW_STORAGE_KEY), {});
    await vscode.commands.executeCommand('rocketbrain.connections.setColor', 'auto', schema);
    await assert.rejects(Promise.resolve().then(() => vscode.commands.executeCommand('rocketbrain.connections.setColor', 'auto', source)), /colors/u, 'a data source has no Auto');
    await assert.rejects(Promise.resolve().then(() => vscode.commands.executeCommand('rocketbrain.connections.applyColorToChildren', { kind: 'group', id: 'g' })), /data source/u);
  } finally { await api.dispose(); }
});

// An SQL file attached to a data source takes its color in its tab and its Files row (DataGrip 2026.3, observed 2026-12-20;
// docs/desktop-04240-attached-file-colors.md).
test('the Files row and the tab of an SQL file attached to a data source take its color where tabs show it', async () => {
  const { workbench, send, element, configurationService } = setup();
  const hook = workbench.drawn;
  const file = 'file:///work/intent.sql';
  const row = element({ rocketbrainItem: `1/${file}`, rocketbrainView: 'rocketbrain.dbFiles', rocketbrainParent: '1/file:///work' });
  const plain = element({ rocketbrainItem: '1/file:///work/cte.sql', rocketbrainView: 'rocketbrain.dbFiles', rocketbrainParent: '1/file:///work' });
  const tab = element({ rocketbrainResource: file });
  for (const drawn of [row, plain, tab]) hook(drawn);
  const painted = () => [row, plain, tab].map(drawn => drawn.style['--rb-source-color'] ?? null);
  send({ colors: { s1: 'blue' }, rows: {}, resources: { [file]: 's1' }, files: { [`1/${file}`]: 's1' } });
  const blue = 'var(--rb-source-color-blue)';
  assert.deepEqual(painted(), [blue, null, blue]);
  assert.equal(row.dataset.rbSourceColor, 's1');
  await configurationService.updateValue('rocketbrain.database.colors.editorTabs', false);
  assert.deepEqual(painted(), [null, null, null]);
  await configurationService.updateValue('rocketbrain.database.colors.editorTabs', true);
  send({ colors: {}, rows: {}, resources: { [file]: 's1' }, files: { [`1/${file}`]: 's1' } });
  assert.deepEqual(painted(), [null, null, null], 'No Color on the data source');
  workbench.dispose?.();
});

test('the extension sends the attached SQL files and their open tabs with their data source', async () => {
  const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
  const disposed = { dispose() {} }, id = '11111111-1111-4111-8111-111111111111', published = [];
  const state = new Map([[STORAGE_KEY, { [id]: 'teal' }]]), commands = new Map();
  const tabs = [{ input: { uri: { toString: () => 'file:///work/intent.sql' } } }, { input: { uri: { toString: () => 'file:///work/cte.sql' } } }];
  const vscode = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 }, EventEmitter: class { event = () => disposed; fire() {} dispose() {} }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: { registerCommand(command, action) { commands.set(command, action); return disposed; },
      executeCommand(command, ...args) {
        if (command === 'rocketbrain.desktop.dataSourceColors') { published.push(args[0]); return true; }
        return command === 'setContext' ? undefined : commands.get(command)?.(...args);
      } },
    window: { tabGroups: { all: [{ tabs }] }, createTreeView: () => ({ onDidChangeActiveItem: () => disposed, onDidChangeVisibility: () => disposed, dispose() {} }), showErrorMessage: message => { throw Error(message); } } };
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => state.get(key) ?? fallback, async update(key, value) { state.set(key, structuredClone(value)); } }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: () => disposed, selectedDatabaseExplorerItem: () => undefined,
    databaseExplorerChildren: async () => [], consoleSourceOf: () => undefined, attachedSqlFiles: () => [['file:///work/intent.sql', id.toUpperCase()]] };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, getMode: () => 'datagrip' });
  try {
    await new Promise(resolve => setTimeout(resolve, 150));
    const sent = published.at(-1);
    assert.deepEqual(sent.files, { '1/file:///work/intent.sql': id });
    assert.deepEqual(sent.resources, { 'file:///work/intent.sql': id }, 'the attached file\'s tab, not the other one');
    assert.equal(sent.colors[id], 'teal');
  } finally { await api.dispose(); }
});
