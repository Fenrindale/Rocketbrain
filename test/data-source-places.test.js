'use strict';

// Move of a data source in Database Explorer, as recorded in DataGrip 2026.3 (_local/qa-0351/observed.md, "Move of a data source";
// docs/desktop-03530-move-data-source.md): folders before data sources, Up and Down within a level, To Top Level to the end, and
// To Folder…, which offers the folders or asks for a new one.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { defaults } = require('../src/db/explorer-view-options');
const { STORAGE_KEY, folderPath, createDataSourcePlaces } = require('../src/db/data-source-places');

class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
const disposed = { dispose() {} };
const vscode = { TreeItem, ThemeIcon: class { constructor(id) { this.id = id; } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true },
  EventEmitter: class { constructor() { this.event = () => disposed; } fire() {} dispose() {} } };
const memory = () => { const saved = new Map(); return { saved, get: (key, fallback) => saved.has(key) ? saved.get(key) : fallback, async update(key, value) { saved.set(key, structuredClone(value)); } }; };

function explorer(state = memory(), options = { ...defaults }) {
  const places = createDataSourcePlaces(state);
  const tree = Object.assign(new SchemaTree({ desktop: true }, vscode, () => options), { places });
  const sqlite = ['observe', 'second', 'third'].map(name => Object.assign(new TreeItem(`${name}.sqlite`, 1), { kind: 'sqlite-profile', profileId: `S-${name}` }));
  // A MySQL profile of an older Rocketbrain saved in the group "Team".
  const team = Object.assign(new TreeItem('Team', 2), { kind: 'group', group: 'Team' }), shop = Object.assign(new TreeItem('shop', 1), { kind: 'profile', profileId: 'M-shop', parent: team });
  tree.attachConnectionTree({ onDidChangeTreeData: () => disposed, getChildren: group => group ? group === team ? [shop] : [] : [team] });
  tree.attachSqliteSource({ getChildren: () => sqlite });
  // The rows as lines: a folder, then its rows indented.
  const shown = async (rows, depth = '') => {
    const out = [];
    for (const row of rows ?? await tree.getChildren()) {
      out.push(depth + row.label);
      if (row.kind === 'source-folder') out.push(...await shown(await tree.getChildren(row), depth + '  '));
    }
    return out;
  };
  return { tree, places, state, options, shown, id: name => name === 'shop' ? 'M-shop' : `S-${name}` };
}

test('a folder name nests by "/", without empty parts or spaces around them', () => {
  assert.deepEqual(['rbq', ' Work / Reports ', 'a//b/', '/', '', 7].map(folderPath), ['rbq', 'Work/Reports', 'a/b', '', '', undefined]);
});

test('folders stand before data sources, Up and Down move within a level, and the moves are kept for the project', async () => {
  const { tree, places, state, shown, id } = explorer();
  assert.deepEqual(await shown(), ['Team', '  shop', 'observe.sqlite', 'second.sqlite', 'third.sqlite'], 'an older MySQL group is a folder');
  const [folder] = await tree.getChildren();
  assert.deepEqual([folder.kind, folder.contextValue, folder.iconPath.id, folder.collapsibleState, folder.id], ['source-folder', 'rocketbrain.dataSourceFolder', 'folder', 2, 'source-folder:Team']);
  assert.equal((await tree.getChildren(folder))[0].parent, folder, 'a data source in a folder has the folder as its parent');
  assert.equal((await tree.getChildren())[1].parent, undefined);
  assert.deepEqual(['observe', 'second', 'third', 'shop'].map(name => places.moves(id(name))), [
    { up: false, down: true, inFolder: false }, { up: true, down: true, inFolder: false }, { up: true, down: false, inFolder: false }, { up: false, down: false, inFolder: true }]);
  await places.move(id('third'), -1);
  assert.deepEqual(await shown(), ['Team', '  shop', 'observe.sqlite', 'third.sqlite', 'second.sqlite']);
  await places.move(id('observe'), -1);
  assert.deepEqual((await shown()).slice(2), ['observe.sqlite', 'third.sqlite', 'second.sqlite'], 'the first cannot go up');
  // Another window of the project shows the same order.
  assert.deepEqual(await explorer(state).shown(), ['Team', '  shop', 'observe.sqlite', 'third.sqlite', 'second.sqlite']);
  assert.ok(Array.isArray(state.saved.get(STORAGE_KEY).order));
});

test('To Folder makes the folders it names, To Top Level puts the source last, and an emptied folder stays', async () => {
  const { places, shown, id, options, tree } = explorer();
  await shown();
  await places.toFolder(id('second'), 'Work/Reports');
  assert.deepEqual(await shown(), ['Team', '  shop', 'Work', '  Reports', '    second.sqlite', 'observe.sqlite', 'third.sqlite']);
  assert.deepEqual(places.folders(), ['Team', 'Work', 'Work/Reports']);
  assert.deepEqual(places.moves(id('second')), { up: false, down: false, inFolder: true });
  await places.toFolder(id('observe'), 'Team');
  assert.deepEqual(await shown(), ['Team', '  shop', '  observe.sqlite', 'Work', '  Reports', '    second.sqlite', 'third.sqlite'], 'a source moved in goes last');
  await places.toTopLevel(id('second'));
  assert.deepEqual(await shown(), ['Team', '  shop', '  observe.sqlite', 'Work', '  Reports', 'third.sqlite', 'second.sqlite']);
  await places.toTopLevel(id('shop'));
  assert.deepEqual(await shown(), ['Team', '  observe.sqlite', 'Work', '  Reports', 'third.sqlite', 'second.sqlite', 'shop'], 'the older group no longer holds it');
  await places.toTopLevel(id('third'));
  assert.deepEqual((await shown()).slice(-3), ['third.sqlite', 'second.sqlite', 'shop'], 'a source at the top level stays where it is');
  await assert.rejects(places.toFolder(id('third'), ' / '), /folder name/u);
  // Sorted by name, the data sources keep that order and Up and Down are off.
  options.sortSources = true;
  assert.deepEqual((await shown()).slice(-3), ['second.sqlite', 'shop', 'third.sqlite']);
  assert.deepEqual((await shown()).slice(0, 2), ['Team', '  observe.sqlite'], 'folders stay');
  assert.deepEqual(places.moves(id('shop')), { up: false, down: false, inFolder: false });
  await assert.rejects(places.move(id('shop'), -1), /data source/u);
  assert.equal(typeof tree.getChildren, 'function');
});

test('Move of the extension: Up, Down and To Top Level move the row\'s source, To Folder… asks for a folder, and the rows say what they can do', async () => {
  const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
  const view = explorer(), { tree, places, id } = view;
  await view.shown();
  const commands = new Map(), contexts = new Map(), asked = [], answers = [];
  let selected;
  const host = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 }, EventEmitter: vscode.EventEmitter, TreeItemCollapsibleState: vscode.TreeItemCollapsibleState,
    commands: { registerCommand(command, action) { commands.set(command, action); return disposed; },
      executeCommand(command, ...args) {
        if (command === 'setContext') { contexts.set(args[0], args[1]); return undefined; }
        if (command === 'rocketbrain.desktop.moveToFolderPopup' || command === 'rocketbrain.desktop.newFolderPopup') { asked.push([command, args[0]]); return answers.shift(); }
        if (command === 'rocketbrain.desktop.dataSourceColors') { published.push(args[0]); return true; }
        return commands.get(command)?.(...args);
      } },
    window: { createTreeView: () => ({ onDidChangeActiveItem: () => disposed, onDidChangeVisibility: () => disposed, dispose() {} }), showErrorMessage: message => assert.fail(message) } };
  const context = { subscriptions: [], workspaceState: memory(), secrets: { async get() {}, async store() {}, async delete() {} } };
  const revealed = [], published = [];
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: () => disposed, selectedDatabaseExplorerItem: () => selected,
    sourcePlaces: places, refreshDatabaseExplorer: () => undefined, revealDatabaseTreeItem: async row => { revealed.push(row.label); return true; },
    databaseExplorerChildren: item => tree.getChildren(item) };
  const api = registerConnectionProfiles(context, host, { database, desktop: true, getMode: () => 'datagrip' });
  try {
    // The workbench learns what Move offers on every data source row with the rows' colors, so a menu opened by a right click on a
    // row that was not chosen before shows that row's Move at once.
    await new Promise(resolve => setTimeout(resolve, 150));
    const sent = published.at(-1), offered = Object.fromEntries(Object.entries(sent.rows).map(([handle, source]) => [source, sent.moves[handle]]));
    assert.deepEqual(['observe', 'second', 'third', 'shop'].map(name => offered[id(name).toLowerCase()]), ['d', 'ud', 'u', 'f']);
    const row = async name => (await view.shown(), (await tree.getChildren()).find(item => item.profileId === id(name)));
    selected = await row('second');
    await host.commands.executeCommand('rocketbrain.connections.moveUp');
    assert.deepEqual((await view.shown()).slice(2), ['second.sqlite', 'observe.sqlite', 'third.sqlite']);
    assert.deepEqual(revealed, ['second.sqlite'], 'the moved row stays selected');
    assert.deepEqual(['sourceMoveUp', 'sourceMoveDown', 'sourceInFolder'].map(key => contexts.get(`rocketbrain.db.${key}`)), [false, true, false]);
    await host.commands.executeCommand('rocketbrain.connections.moveDown', await row('observe'));
    assert.deepEqual((await view.shown()).slice(2), ['second.sqlite', 'third.sqlite', 'observe.sqlite']);
    // With a folder there, the folders are offered first; New Folder ('') asks for a name.
    answers.push('', 'rbq');
    await host.commands.executeCommand('rocketbrain.connections.moveToFolder', await row('third'));
    assert.deepEqual(asked, [['rocketbrain.desktop.moveToFolderPopup', { folders: ['Team'] }], ['rocketbrain.desktop.newFolderPopup', {}]]);
    assert.deepEqual(await view.shown(), ['rbq', '  third.sqlite', 'Team', '  shop', 'second.sqlite', 'observe.sqlite']);
    answers.push('Team');
    await host.commands.executeCommand('rocketbrain.connections.moveToFolder', await row('observe'));
    assert.deepEqual(await view.shown(), ['rbq', '  third.sqlite', 'Team', '  shop', '  observe.sqlite', 'second.sqlite']);
    // No choice changes nothing.
    answers.push(undefined);
    await host.commands.executeCommand('rocketbrain.connections.moveToFolder', await row('second'));
    assert.deepEqual((await view.shown()).at(-1), 'second.sqlite');
    const third = (await tree.getChildren((await tree.getChildren())[0]))[0];
    selected = third;
    await host.commands.executeCommand('rocketbrain.connections.moveToTopLevel');
    assert.deepEqual(await view.shown(), ['rbq', 'Team', '  shop', '  observe.sqlite', 'second.sqlite', 'third.sqlite']);
    // The engine of a data source may have a digit in its name.
    const cellar = Object.assign(new TreeItem('cellar', 1), { kind: 'h2-profile', profileId: 'H-cellar' }); tree.attachH2Source({ getChildren: () => [cellar] });
    answers.push('Team'); await host.commands.executeCommand('rocketbrain.connections.moveToFolder', cellar);
    assert.deepEqual(await view.shown(), ['rbq', 'Team', '  shop', '  observe.sqlite', '  cellar', 'second.sqlite', 'third.sqlite']);
    await host.commands.executeCommand('rocketbrain.connections.setColor', 'blue', cellar); await new Promise(resolve => setTimeout(resolve, 150));
    assert.ok(Object.values(published.at(-1).rows).includes('h-cellar')); assert.ok(published.at(-1).colors['h-cellar'], JSON.stringify(published.at(-1).colors));
    // A row below a data source is no data source to move.
    await assert.rejects(Promise.resolve().then(() => commands.get('rocketbrain.connections.moveUp')({ kind: 'sqlite-profile', profileId: 'S-x', parent: { profileId: 'S-x' } })), /data source/u);
  } finally { await api.dispose(); }
});

test('New > Folder makes an empty folder inside a folder, and Rename… renames a folder with what it holds', async () => {
  const { places, shown, id, state } = explorer();
  await shown();
  await places.toFolder(id('second'), 'Work/Reports');
  assert.equal(places.newFolder('Work', ' Old '), 'Work/Old');
  assert.deepEqual(await shown(), ['Team', '  shop', 'Work', '  Old', '  Reports', '    second.sqlite', 'observe.sqlite', 'third.sqlite']);
  assert.throws(() => places.newFolder('Work', ' / '), /folder name/u);
  assert.equal(await places.renameFolder('Work', 'Desk'), 'Desk');
  assert.deepEqual(await shown(), ['Desk', '  Old', '  Reports', '    second.sqlite', 'Team', '  shop', 'observe.sqlite', 'third.sqlite']);
  assert.equal(await places.renameFolder('Desk/Reports', 'Sheets'), 'Desk/Sheets', 'a folder inside a folder keeps its place');
  assert.deepEqual(places.folders(), ['Desk', 'Desk/Old', 'Desk/Sheets', 'Team']);
  // A group of an older MySQL profile renames like any folder.
  await places.renameFolder('Team', 'Shop');
  assert.deepEqual((await shown()).slice(4), ['Shop', '  shop', 'observe.sqlite', 'third.sqlite']);
  await assert.rejects(places.renameFolder('Shop', ' '), /folder name/u);
  // The new names are kept for the project, those of empty folders too.
  assert.deepEqual(await explorer(state).shown(), ['Desk', '  Old', '  Sheets', '    second.sqlite', 'Shop', '  shop', 'observe.sqlite', 'third.sqlite']);
});

test('a folder without a data source is there again after the window was reopened', async () => {
  const { places, shown, id, state } = explorer();
  await shown();
  await places.toFolder(id('second'), 'Work/Reports'); await shown();
  await places.toTopLevel(id('second'));
  assert.equal(places.newFolder('', 'Later'), 'Later');
  places.newFolder('Work', 'Old');
  const all = ['Later', 'Team', '  shop', 'Work', '  Old', '  Reports', 'observe.sqlite', 'third.sqlite', 'second.sqlite'];
  assert.deepEqual(await shown(), all);
  const again = explorer(state);
  assert.deepEqual(await again.shown(), all, 'an emptied folder and two new ones');
  assert.deepEqual(again.places.folders(), ['Later', 'Team', 'Work', 'Work/Old', 'Work/Reports'], 'Move > To Folder offers them');
  // The order and the empty folders do not take each other's place in what is stored.
  await again.places.move(id('third'), -1); await again.places.renameFolder('Later', 'Soon');
  assert.deepEqual((await explorer(state).shown()).slice(0, 6), ['Soon', 'Team', '  shop', 'Work', '  Old', '  Reports']);
  // What an older version stored has no such list, and a damaged one is no reason to fail.
  for (const empty of [undefined, 'Work', [7, ' ', 'Desk//A']]) {
    const old = memory(); await old.update(STORAGE_KEY, { order: [], folders: {}, ...empty && { empty } });
    assert.deepEqual((await explorer(old).shown()).filter(name => /Desk|A$|Work/u.test(name)), Array.isArray(empty) ? ['Desk', '  A'] : []);
  }
});

test('Rename… and New > Folder of the extension ask as the original does, and a folder color follows its folder', async () => {
  const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
  const view = explorer(), { tree, places, id } = view;
  await view.shown();
  await places.toFolder(id('second'), 'rbq');
  const commands = new Map(), asked = [], answers = [];
  const host = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 }, EventEmitter: vscode.EventEmitter, TreeItemCollapsibleState: vscode.TreeItemCollapsibleState,
    commands: { registerCommand(command, action) { commands.set(command, action); return disposed; },
      executeCommand(command, ...args) {
        if (command === 'setContext') return undefined;
        if (command === 'rocketbrain.desktop.projectItemDialog' || command === 'rocketbrain.desktop.newFolderPopup') { asked.push([command, args[0]]); return answers.shift(); }
        return commands.get(command)?.(...args);
      } },
    window: { createTreeView: () => ({ onDidChangeActiveItem: () => disposed, onDidChangeVisibility: () => disposed, dispose() {} }), showErrorMessage: message => assert.fail(message) } };
  const context = { subscriptions: [], workspaceState: view.state, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: () => disposed, selectedDatabaseExplorerItem: () => undefined,
    sourcePlaces: places, refreshDatabaseExplorer: () => undefined };
  const api = registerConnectionProfiles(context, host, { database, desktop: true, getMode: () => 'datagrip' });
  try {
    const folder = async () => (await tree.getChildren()).find(row => row.kind === 'source-folder' && row.label !== 'Team');
    await host.commands.executeCommand('rocketbrain.connections.setColor', 'blue', await folder());
    answers.push({ action: 'ok', name: 'Kept' });
    await host.commands.executeCommand('rocketbrain.connections.renameFolder', await folder());
    assert.deepEqual(asked.at(-1), ['rocketbrain.desktop.projectItemDialog', { kind: 'question', title: 'Rename', width: 376, plain: true, text: "Rename folder 'rbq' to:", name: { value: 'rbq' }, buttons: [{ id: 'ok', label: 'OK' }] }]);
    assert.deepEqual(await view.shown(), ['Kept', '  second.sqlite', 'Team', '  shop', 'observe.sqlite', 'third.sqlite']);
    const colors = view.state.get('rocketbrain.db.dataSourceColors.v1');
    assert.deepEqual(Object.entries(colors), [['folder:kept', 'blue']], 'the color goes with the new name');
    // Cancel, or the same name, changes nothing.
    answers.push(undefined, { action: 'ok', name: 'Kept' });
    await host.commands.executeCommand('rocketbrain.connections.renameFolder', await folder());
    await host.commands.executeCommand('rocketbrain.connections.renameFolder', await folder());
    assert.equal((await view.shown())[0], 'Kept');
    answers.push('Inner');
    await host.commands.executeCommand('rocketbrain.connections.newFolder', await folder());
    assert.deepEqual(asked.at(-1), ['rocketbrain.desktop.newFolderPopup', { title: 'Create a New Folder', value: 'New Folder' }]);
    assert.deepEqual((await view.shown()).slice(0, 3), ['Kept', '  Inner', '  second.sqlite']);
    // For a data source the folder stands beside it: in its folder, or at the top.
    answers.push('Beside', 'Top'); const inFolder = (await (await folder()).children()).find(row => row.profileId); await host.commands.executeCommand('rocketbrain.connections.newFolder', inFolder);
    assert.deepEqual((await view.shown()).slice(0, 4), ['Kept', '  Beside', '  Inner', '  second.sqlite']);
    const source = (await tree.getChildren()).find(row => row.profileId); await host.commands.executeCommand('rocketbrain.connections.newFolder', source);
    assert.ok((await view.shown()).includes('Top'));
    await assert.rejects(Promise.resolve().then(() => commands.get('rocketbrain.connections.renameFolder')(source)), /folder of data sources/u);
  } finally { await api.dispose(); }
});

test('Move rows run the commands of the row and are on where the row can go; a folder row has the recorded rows', () => {
  const { createWorkbench } = require('./support/desktop-workbench-harness.js');
  const workbench = createWorkbench('datagrip', false, 1, []);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  const registry = workbench.menuRegistry;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const shown = (id, values) => registry.getMenuItems(id)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => key in values ? values[key] : workbench.contextValue(key) }))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const source = { view: 'rocketbrain.databases', viewItem: 'rocketbrain.sqliteProfileActive' };
  const move = shown(shown('view-item-context', source).find(item => title(item) === 'Move').submenu, source);
  assert.deepEqual(move.map(title), ['Up', 'Down', 'To Top Level', 'To Folder…']);
  assert.deepEqual(move.map(item => item.command.id), ['rocketbrain.connections.moveUp', 'rocketbrain.connections.moveDown', 'rocketbrain.connections.moveToTopLevel', 'rocketbrain.connections.moveToFolder']);
  const on = (item, values) => item.command.precondition?.evaluate({ getValue: key => values[key] }) !== false;
  assert.deepEqual(move.map(item => on(item, {})), [false, false, false, true], 'at the top of a single level only To Folder… is on');
  assert.deepEqual(move.map(item => on(item, { 'rocketbrain.db.sourceMoveUp': true, 'rocketbrain.db.sourceMoveDown': true, 'rocketbrain.db.sourceInFolder': true })), [true, true, true, true]);
  const values = { view: 'rocketbrain.databases', viewItem: 'rocketbrain.dataSourceFolder' }, folder = shown('view-item-context', values);
  assert.deepEqual(folder.map(title), ['New', 'Copy/Paste', 'Rename…', 'Set Color', 'Quick Documentation', 'Compare Schema Structure', 'Drop…']);
  const live = item => item.submenu ? shown(item.submenu, values).some(inner => inner.command && on(inner, {})) : Boolean(item.command) && on(item, {});
  assert.deepEqual(folder.map(live), [true, false, true, true, false, false, false]);
  assert.equal(folder[2].command.id, 'rocketbrain.connections.renameFolder');
  // New: the data source rows of a data source row, then Folder and Driver.
  const made = shown(folder[0].submenu, values);
  assert.deepEqual(made.map(title).slice(-3), ['DDL Data Source', 'Folder', 'Driver']);
  assert.equal(made.at(-2).command.id, 'rocketbrain.connections.newFolder');
  assert.ok(made.map(title).includes('Data Source from URL'));
  assert.ok(!made.map(title).includes('Query Console'), 'a folder has no console');
  // Set Color: the colors, Custom, and Settings…; Share through VCS and Apply to Children stay off.
  const colors = shown(folder[3].submenu, values);
  assert.deepEqual(colors.map(title), ['No Color', 'Blue', 'Teal', 'Green', 'Yellow', 'Orange', 'Red', 'Purple', 'Gray', 'Custom', 'Share through VCS', 'Apply to Children', 'Settings…']);
  assert.deepEqual(colors.map(item => on(item, {})).slice(9), [true, false, false, true]);
});

test('Move to Folder offers New Folder first and the folders after a line; New Folder asks for a name', { skip: require('./helpers/browser-runtime').browserRuntime().skip }, async t => {
  const fs = require('node:fs'), path = require('node:path'), { buildSync } = require('esbuild'), runtime = require('./helpers/browser-runtime').browserRuntime();
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{--vscode-foreground:#dfe1e5;--vscode-menu-background:#2b2d30;--vscode-panel-border:#43454a;--vscode-list-activeSelectionBackground:#2e436e;--vscode-descriptionForeground:#868a91;--vscode-input-placeholderForeground:#6f737a}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:600px"></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainNewElement';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text });
  // The two commands as rocketbrainTitlebar.ts registers them.
  const titlebar = fs.readFileSync(path.join(workbenchDir, 'rocketbrainTitlebar.ts'), 'utf8');
  const body = name => { const start = titlebar.indexOf(`registerCommand('rocketbrain.desktop.${name}'`); return titlebar.slice(start, titlebar.indexOf('\n\t\t}));', start)); };
  assert.match(body('moveToFolderPopup'), /title: 'Move to Folder', width: 191, rows: \[\{ id: 'new', label: 'New Folder', icon: 'folder' \}/u);
  assert.match(body('moveToFolderPopup'), /separator: index === 0/u);
  assert.match(body('newFolderPopup'), /title: 'New Folder', width: 523, note: /u);
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.host = { root, closeDialog: undefined, element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } };
    window.results = [];
    window.folders = list => { void made.showNewListPopup(host, { title: 'Move to Folder', width: 191, rows: [{ id: 'new', label: 'New Folder', icon: 'folder' }, ...list.map((folder, index) => ({ id: `folder:${folder}`, label: folder, icon: 'folder', separator: index === 0 }))] }).then(id => results.push(id ?? null)); };
  });
  await page.evaluate(() => folders(['rbq', 'Work/Reports']));
  const popup = page.locator('.rb-new-popup');
  assert.equal(await popup.locator('.rb-new-title').textContent(), 'Move to Folder');
  assert.deepEqual(await popup.locator('.rb-new-label').allTextContents(), ['New Folder', 'rbq', 'Work/Reports']);
  assert.equal(await popup.locator('[aria-selected="true"] .rb-new-label').textContent(), 'New Folder', 'New Folder is chosen first');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await popup.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => results), ['folder:rbq']);
});
