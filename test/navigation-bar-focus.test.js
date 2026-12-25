'use strict';

// Alt+Home and Select In | Navigation Bar: the bar of the real workbench asks the real Project tree, the real Files provider and the
// rows of Database Explorer for what stands beside the place it shows. And Alt+F1 with the focus in Structure.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { ProjectTree } = require('../src/project-tree');
const { registerDataGripFiles } = require('../src/db/datagrip-files-vscode');
const { createTreeRows } = require('../src/db/source-tree');
const { placeValue, treePlace } = require('../src/db/tree-place');

const settle = () => new Promise(resolve => setTimeout(resolve, 30));
const until = async (ready, turns = 100) => { while (!ready() && turns--) await new Promise(resolve => setTimeout(resolve, 20)); };
const uri = fsPath => { const url = pathToFileURL(fsPath); return { scheme: 'file', authority: '', query: '', fragment: '', fsPath, path: decodeURIComponent(url.pathname), toString: () => url.href }; };
const nothing = { dispose() {} };

/** A project on the disk with the extension's side of the bar. `sources`: the source folders of its Java model. */
async function project(t, files, { sources = [], consoles } = {}) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-navigation-')), root = path.join(home, 'bulbs');
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) { const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, text); }
  const commands = new Map(), item = name => class { constructor(label, collapsibleState) { Object.assign(this, name === 'icon' ? { id: label } : { label, collapsibleState }); } };
  const vscode = {
    EventEmitter: class { event = () => nothing; fire() {} dispose() {} }, TreeItem: item(), ThemeIcon: item('icon'), TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, FileType: { File: 1, Directory: 2 },
    Uri: { file: uri, parse: text => uri(fileURLToPath(text)), joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)) },
    workspace: { isTrusted: true, workspaceFolders: [{ name: 'bulbs', uri: uri(root) }], textDocuments: [], fs: {
      readDirectory: async folder => (await fs.readdir(folder.fsPath, { withFileTypes: true })).map(entry => [entry.name, entry.isDirectory() ? 2 : 1]),
      stat: async file => ({ type: (await fs.stat(file.fsPath)).isDirectory() ? 2 : 1 }) } },
    window: { tabGroups: { all: [] }, onDidChangeActiveTextEditor: () => nothing, createTreeView: () => ({ onDidChangeActiveItem: () => nothing, onDidChangeVisibility: () => nothing, dispose() {} }) },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async () => undefined }
  };
  const tree = new ProjectTree(vscode, { sourceRoots: () => sources.map(name => path.join(root, name)) }), storage = path.join(home, 'storage');
  t.after(() => tree.dispose());
  if (consoles) {
    for (const [id, names] of Object.entries(consoles)) for (const name of names) { const file = path.join(storage, 'query-consoles', id, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, ''); }
    const files = registerDataGripFiles({ globalStorageUri: uri(storage) }, vscode, { dbConnections: { list: () => Object.keys(consoles).map(id => ({ id, revision: 1, profile: { name: `source ${id[0]}` } })) } });
    t.after(() => files.dispose()); tree.setSpecialFilesProvider(files.projectProvider);
  }
  return { vscode, tree, commands, folder: { name: 'bulbs', uri: uri(root) }, uri: name => uri(path.join(root, name)), console: (id, name) => uri(path.join(storage, 'query-consoles', id, name)),
    externalCommands: { 'rocketbrain.project.neighbours': value => commands.get('rocketbrain.project.neighbours')(value) } };
}

/** The row with the focus in a tree. Only the list service of Code OSS tells it: a tree view has setFocus and getSelection, but no getFocus. */
const focusIn = (bar, tree, row) => { bar.settings.focusedList = { getFocus: () => row ? [row] : [], getHTMLElement: () => tree.node }; tree.node.focus(); };

/** The workbench with an editor on `resource`, and what a person sees of the bar. */
function open(mode, app, resource, more = {}) {
  const editorFocus = [], range = (from, to) => ({ startLineNumber: from, startColumn: 1, endLineNumber: to, endColumn: 2 });
  const editor = { getModel: () => ({ uri: resource }), getPosition: () => ({ lineNumber: 5, column: 3 }), onDidChangeCursorPosition: () => nothing, onDidChangeModel: () => nothing, focus() { editorFocus.push('editor'); workbench.root.focus(); } };
  const settings = { workspaceFolders: app ? [app.folder] : [], ...resource && { activeEditor: { resource } }, ...resource && !more.isPage && { activeTextEditorControl: editor }, activeEditorPane: { focus() { editorFocus.push('page'); workbench.root.focus(); } },
    ...more, externalCommands: { ...app?.externalCommands, ...more.symbols && { '_executeDocumentSymbolProvider': () => more.symbols(range) }, ...more.externalCommands } };
  const workbench = createWorkbench(mode, false, 1, [], settings), bar = workbench.statusItems.children[0];
  const buttons = () => bar.children.filter(child => child.tag === 'button'), list = () => workbench.root.children.find(child => String(child.className).split(' ').includes('rb-navigation-list'))?.children[0];
  const seen = { workbench, bar, buttons, list, editorFocus, settings, stopped: 0,
    labels: () => buttons().map(button => button.textContent), signs: () => buttons().map(button => /codicon-(\S+)/u.exec(button.children[0]?.className)?.[1]), focused: () => buttons().find(button => button === workbench.activeElement)?.textContent,
    rows: () => list()?.children.map(row => row.children[1].textContent), chosen: () => list()?.children.find(row => row.attributes.get('aria-selected') === 'true')?.children[1].textContent,
    press(key) { let isUsed = false; bar.listeners.get('keydown')({ key, preventDefault() { isUsed = true; }, stopPropagation() { seen.stopped++; } }); return isUsed; },
    async go() { const answer = await workbench.commands.executeCommand('rocketbrain.desktop.focusNavigationBar'); await until(list, 40); return answer; },
    ran: id => workbench.events.filter(event => event[0] === 'command' && event[1] === id).map(event => event.slice(2)), opened: () => workbench.events.filter(event => event[0] === 'open-editor').map(event => event[1].resource.toString()) };
  return seen;
}
const lamp = { 'src/light/Lamp.java': 'package light;\n\nclass Lamp {\n  int watts;\n  int glow(int hours) {\n    return watts * hours;\n  }\n}\n', 'src/light/Bulb.java': 'package light;\n\nenum Bulb { WARM }\n', 'src/light/Pair.java': 'package light;\n\nclass Pair { }\nclass Other { }\n', 'src/light/notes.txt': 'x', 'src/light/shade/Shade.java': 'package light.shade;\n\nclass Shade { }\n' };
const lampSymbols = range => [{ name: 'light', kind: 3, range: range(1, 1) }, { name: 'Lamp', kind: 4, range: range(3, 8), children: [{ name: 'glow(int)', kind: 5, range: range(5, 7) }] }];

test('Alt+Home goes to the class of the open file and lists what stands beside it, and Escape goes back in two steps', async t => {
  const app = await project(t, lamp, { sources: ['src'] }), bar = open('intellij', app, app.uri('src/light/Lamp.java'), { symbols: lampSymbols }); await settle();
  assert.deepEqual(bar.labels(), ['bulbs', 'src', 'light', 'Lamp', 'glow'], 'the class stands for its file, and a member has no parameters');
  assert.deepEqual(bar.signs(), [undefined, undefined, undefined, 'symbol-class', 'symbol-method']);
  assert.equal(await bar.go(), true); assert.equal(bar.focused(), 'Lamp', 'not the member behind it');
  // A folder comes first; a file about one class has its name, as in the Project window.
  assert.deepEqual(bar.rows(), ['shade', 'Bulb', 'Lamp', 'notes.txt', 'Pair.java']); assert.equal(bar.chosen(), 'Lamp');
  const segment = bar.workbench.activeElement; assert.equal(segment.attributes.get('aria-expanded'), 'true');
  assert.equal(segment.attributes.get('aria-activedescendant'), bar.list().children[2].id);
  assert.equal(bar.press('ArrowDown'), true); assert.equal(bar.chosen(), 'notes.txt'); bar.press('End'); bar.press('ArrowDown'); assert.equal(bar.chosen(), 'Pair.java'); bar.press('Home'); assert.equal(bar.chosen(), 'shade');
  assert.equal(bar.press('Escape'), true); assert.equal(bar.list(), undefined); assert.equal(bar.focused(), 'Lamp', 'the segment keeps the focus'); assert.deepEqual(bar.editorFocus, []);
  assert.equal(segment.attributes.has('aria-expanded'), false);
  bar.press('Escape'); assert.deepEqual(bar.editorFocus, ['editor']); assert.equal(bar.focused(), undefined);
  assert.equal(bar.stopped, 6, 'no key reaches the status bar around it');
});

test('Enter and a click open a neighbour, a folder shows in Project, and the list closes when the focus moves on', async t => {
  const app = await project(t, lamp, { sources: ['src'] }), bar = open('intellij', app, app.uri('src/light/Lamp.java'), { symbols: lampSymbols }); await settle();
  await bar.go(); bar.press('ArrowUp'); bar.press('Enter'); await settle(); assert.equal(bar.list(), undefined); assert.deepEqual(bar.opened(), [app.uri('src/light/Bulb.java').toString()]);
  await bar.go(); bar.list().children[3].click(); await settle(); assert.deepEqual(bar.opened().slice(1), [app.uri('src/light/notes.txt').toString()]);
  await bar.go(); bar.press('Home'); bar.press('Enter'); await settle(); assert.equal(bar.ran('rocketbrain.project.revealUri').at(-1)[0].toString(), app.uri('src/light/shade').toString()); assert.equal(bar.opened().length, 2);
  await bar.go(); bar.press('ArrowLeft'); assert.equal(bar.list(), undefined); assert.equal(bar.focused(), 'light');
  await bar.go(); bar.workbench.activeElement.listeners.get('blur')(); assert.equal(bar.list(), undefined);
  // Another draw of the bar, as after a move of the caret, leaves the focus on the same segment, which keeps the name of its class meanwhile.
  bar.workbench.updateContext('rocketbrain.navigationPath', 'x'); assert.equal(bar.focused(), 'Lamp'); await settle(); assert.equal(bar.focused(), 'Lamp');
});

test('an answer that comes while a member has the focus in the bar leaves the focus there', async t => {
  let members = ['glow(int)'], wait = 0; const symbols = range => new Promise(resolve => setTimeout(resolve, wait)).then(() => [{ name: 'Lamp', kind: 4, range: range(3, 8), children: members.map(name => ({ name, kind: 5, range: range(5, 7) })) }]);
  const app = await project(t, lamp, { sources: ['src'] }), bar = open('intellij', app, app.uri('src/light/Lamp.java'), { symbols }); await settle();
  // The name of the method was changed a moment ago, and the language takes its time.
  members = ['shine(int)']; wait = 150; await bar.go(); bar.press('ArrowRight'); assert.equal(bar.focused(), 'glow');
  await until(() => bar.labels().at(-1) === 'shine'); assert.equal(bar.focused(), 'shine');
  members = []; await bar.go(); bar.press('ArrowRight'); bar.workbench.updateContext('rocketbrain.navigationPath', 'x'); bar.press('ArrowRight'); assert.equal(bar.focused(), 'shine');
  await until(() => bar.labels().at(-1) === 'Lamp'); assert.equal(bar.focused(), 'Lamp', 'the last one there is');
});

test('A file with several classes keeps its name in front of the class, and other files have theirs', async t => {
  const app = await project(t, lamp, { sources: ['src'] }), pair = open('intellij', app, app.uri('src/light/Pair.java'), { symbols: range => [{ name: 'Pair', kind: 4, range: range(3, 6) }, { name: 'Other', kind: 4, range: range(7, 9) }] }); await settle();
  assert.deepEqual(pair.labels(), ['bulbs', 'src', 'light', 'Pair.java', 'Pair']); await pair.go(); assert.equal(pair.focused(), 'Pair.java'); assert.equal(pair.chosen(), 'Pair.java');
  const notes = open('intellij', app, app.uri('src/light/notes.txt')); await notes.go(); assert.equal(notes.focused(), 'notes.txt'); assert.equal(notes.chosen(), 'notes.txt');
});

test('Without an open file the bar starts at its first segment and has no list', async t => {
  const app = await project(t, lamp), bar = open('intellij', app); assert.equal(await bar.workbench.commands.executeCommand('rocketbrain.desktop.focusNavigationBar'), true); await settle();
  assert.equal(bar.focused(), 'bulbs'); assert.equal(bar.list(), undefined); assert.deepEqual(bar.ran('rocketbrain.project.neighbours'), []);
});

test('From a row of Project the bar shows the place of that row until the focus leaves it', async t => {
  const asked = [], app = await project(t, lamp, { sources: ['src'] }), bar = open('intellij', app, app.uri('src/light/Lamp.java'), { externalCommands: { '_executeDocumentSymbolProvider': given => {
    asked.push(given.toString()); const range = (from, to) => ({ startLineNumber: from, startColumn: 1, endLineNumber: to, endColumn: 2 }); return /Bulb/u.test(given.toString()) ? [{ name: 'Bulb', kind: 9, range: range(3, 3) }] : lampSymbols(range);
  } } }), { workbench } = bar; await settle(); asked.splice(0);
  const rows = await app.tree.getChildren((await app.tree.getChildren((await app.tree.getChildren((await app.tree.getChildren())[0]))[0]))[0]);
  const focusRow = async name => { const row = await app.tree.getTreeItem(rows.find(item => path.basename(item.resourceUri.fsPath) === name)); focusIn(bar, workbench.projectTree, { handle: row.id, label: { label: row.label }, resourceUri: row.resourceUri, contextValue: row.contextValue }); };
  await focusRow('Bulb.java'); await bar.go(); assert.deepEqual(bar.labels(), ['bulbs', 'src', 'light', 'Bulb'], 'the row, without a member of the open file');
  assert.deepEqual(asked.splice(0), [app.uri('src/light/Bulb.java').toString()]); assert.deepEqual(bar.signs(), [undefined, undefined, undefined, 'symbol-enum']);
  assert.equal(bar.focused(), 'Bulb'); assert.equal(bar.chosen(), 'Bulb');
  bar.press('Escape'); assert.equal(bar.focused(), 'Bulb'); bar.press('Escape'); assert.deepEqual(bar.editorFocus, ['editor']);
  bar.bar.listeners.get('focusout')({ relatedTarget: null }); await settle(); assert.deepEqual(bar.labels(), ['bulbs', 'src', 'light', 'Lamp', 'glow'], 'the bar is on the open file again');
  await focusRow('shade'); await bar.go(); assert.deepEqual(bar.labels(), ['bulbs', 'src', 'light', 'shade']); assert.equal(bar.chosen(), 'shade');
  // The list that had the focus last may be another one, such as Structure, while the focus is on a button of the Project window.
  bar.press('Escape'); bar.press('Escape'); bar.bar.listeners.get('focusout')({ relatedTarget: null }); await settle();
  await focusRow('Bulb.java'); bar.settings.focusedList.getHTMLElement = () => workbench.databaseTree.node; await bar.go(); assert.deepEqual(bar.labels(), ['bulbs', 'src', 'light', 'Lamp', 'glow']);
});

test('A query console has the consoles of its data source beside it, and one is opened with its data source', async t => {
  const first = '1f0c2a4e-0a51-4c0e-9f3c-2b7a55d10001', second = '2f0c2a4e-0a51-4c0e-9f3c-2b7a55d10002', app = await project(t, { 'report.sql': '', 'totals.sql': '' }, { consoles: { [first]: ['console.sql', 'console_2.sql', 'console_10.sql'], [second]: ['console.sql'] } });
  const file = app.console(first, 'console_2.sql'), bar = open('datagrip', app, file, { activeEditor: { resource: file, getName: () => 'console_2 [lamps]' } });
  bar.workbench.updateContext('rocketbrain.dbFiles.managedConsoleActive', true); assert.deepEqual(bar.labels(), ['Database Consoles', 'lamps', 'console_2 [lamps]']);
  await bar.go(); assert.equal(bar.focused(), 'console_2 [lamps]'); assert.deepEqual(bar.rows(), ['console.sql', 'console_2.sql', 'console_10.sql']); assert.equal(bar.chosen(), 'console_2.sql');
  bar.press('ArrowDown'); bar.press('Enter'); await settle(); const [target] = bar.ran('rocketbrain.db.files.openConsole').at(-1);
  assert.deepEqual([target.kind, target.profileId, target.resourceUri.toString()], ['console', first, app.console(first, 'console_10.sql').toString()]);
  // A file of the project has the files of its folder.
  const own = open('datagrip', app, app.uri('report.sql')); await own.go(); assert.equal(own.focused(), 'report.sql'); assert.deepEqual(own.rows(), ['report.sql', 'totals.sql']);
});

/** The rows the workbench keeps of Database Explorer, made of the rows of the extension down to the tables. */
function explorer(workbench, vscode) {
  const make = createTreeRows(vscode), object = (name, kind) => ({ name, kind, row: { objectTarget: { object: { name, kind } } }, details: () => ({}) });
  const folder = make.row(undefined, 'rooms', { id: 'rooms', kind: 'source-folder' }), source = make.row(folder, 'lamps.sqlite', { id: 'lamps', kind: 'sqlite-profile' });
  const outline = make.outlineRows(source, { schemas: [{ name: 'main', objects: [object('lamp', 'table'), object('bulb', 'table'), object('switch', 'table'), object('bright', 'view')] }] });
  const keep = (item, below) => ({ handle: item.id, label: { label: item.label }, contextValue: placeValue(treePlace(item)), themeIcon: item.iconPath, children: below });
  const top = keep(folder, [keep(source, outline.map(schema => keep(schema, schema.children().map(group => keep(group, group.children().map(table => keep(table)))))))]);
  workbench.databaseTree.root = { children: [top] }; const main = top.children[0].children[0];
  return { source: top.children[0], main, tables: main.children.find(row => row.label.label === 'tables'), views: main.children.find(row => row.label.label === 'views') };
}

test('Table data and a definition have the tables of the schema beside them, as far as Database Explorer has read them', async t => {
  const app = await project(t, { 'report.sql': '' }), page = open('datagrip', app, { scheme: 'webview-panel', path: 'webview-rocketbrain.tableData-1' }, { isPage: true }), rows = explorer(page.workbench, app.vscode);
  page.workbench.updateContext('rocketbrain.navigationPath', JSON.stringify(['Database', 'lamps.sqlite', 'main', 'tables', 'lamp']));
  await page.go(); assert.equal(page.focused(), 'lamp'); assert.equal(page.signs().at(-1), rows.tables.children[1].themeIcon.id, 'the icon of its row'); assert.deepEqual(page.rows(), ['bulb', 'lamp', 'switch']); assert.equal(page.chosen(), 'lamp');
  page.press('ArrowDown'); page.press('Enter'); await settle();
  assert.deepEqual({ ...page.ran('rocketbrain.db.tree.editData')[0][0] }, { $treeViewId: 'rocketbrain.databases', $treeItemHandle: rows.tables.children[2].handle });
  page.press('Escape'); assert.deepEqual(page.editorFocus, ['page'], 'a page without a text editor gets the focus too');
  // The definition of a neighbour opens as a definition.
  const ddl = open('datagrip', app, { scheme: 'rocketbrain-object-source', path: '/Database/lamps.sqlite/main/views/bright', query: 'rbDdlProfile=lamps' }); const { views } = explorer(ddl.workbench, app.vscode);
  await ddl.go(); assert.equal(ddl.chosen(), 'bright'); ddl.press('Enter'); await settle(); assert.equal(ddl.ran('rocketbrain.db.tree.goToDdl')[0][0].$treeItemHandle, views.children[0].handle);
  // Nothing is known about a source that was never opened there: the segment has the focus alone.
  ddl.workbench.databaseTree.root = undefined; await ddl.workbench.commands.executeCommand('rocketbrain.desktop.focusNavigationBar'); await settle(); assert.equal(ddl.focused(), 'bright'); assert.equal(ddl.list(), undefined);
});

test('From a row of Database Explorer the bar shows its place, and a row that opens nothing is chosen in the tree', async t => {
  const app = await project(t, { 'report.sql': '' }), bar = open('datagrip', app, app.uri('report.sql')), { workbench } = bar, rows = explorer(workbench, app.vscode), chosen = [];
  Object.assign(workbench.databaseTree, { setSelection: ([row]) => chosen.push(row.label.label), setFocus: row => chosen.push(row.label.label), async reveal(row) { chosen.push(row.label.label); } });
  focusIn(bar, workbench.databaseTree, rows.tables.children[0]); await bar.go();
  assert.deepEqual(bar.labels(), ['Database', 'rooms', 'lamps.sqlite', 'main', 'tables', 'bulb']); assert.equal(bar.focused(), 'bulb'); assert.deepEqual(bar.rows(), ['bulb', 'lamp', 'switch']);
  bar.press('Escape'); bar.press('Escape'); assert.deepEqual(bar.editorFocus, ['editor']); bar.bar.listeners.get('focusout')({ relatedTarget: null }); await settle(); assert.deepEqual(bar.labels(), ['bulbs', 'report.sql']);
  focusIn(bar, workbench.databaseTree, rows.tables); await bar.go(); assert.deepEqual(bar.rows(), ['tables', 'views']); bar.press('ArrowDown'); bar.press('Enter'); await settle();
  assert.deepEqual(chosen, ['views', 'views', 'views']); assert.deepEqual(bar.ran('rocketbrain.db.tree.editData'), []);
});

test('The workbench asks for symbols with the command it has itself', async () => {
  // The commands Code OSS gives to extensions as vscode.execute… stay in the extension host; a call from here would find nothing.
  const folder = path.join(__dirname, '..', 'desktop', 'workbench');
  for (const name of await fs.readdir(folder)) if (name.endsWith('.ts')) assert.doesNotMatch(await fs.readFile(path.join(folder, name), 'utf8'), /'vscode\.(?:execute|prepare|provide|experimental)/u, name);
});

test('Alt+F1 in Structure asks for the places of its file below the chosen row, in both modes', async t => {
  const app = await project(t, lamp), focused = [], focusedList = { getFocus: () => focused, focusFirst() { focused.push('first'); } };
  const java = open('intellij', app, app.uri('src/light/Lamp.java'), { focusedList }); java.workbench.focus('workbench.parts.sidebar', 'outline');
  assert.equal(await java.workbench.commands.executeCommand('rocketbrain.desktop.structure.hasFocus'), true);
  await java.workbench.commands.executeCommand('rocketbrain.desktop.structure.selectIn'); assert.deepEqual(focused, ['first'], 'the list has to have a row to stand below');
  assert.equal(java.ran('rocketbrain.project.row.selectIn')[0][0].resourceUri.toString(), app.uri('src/light/Lamp.java').toString());
  await java.workbench.commands.executeCommand('rocketbrain.desktop.structure.selectIn'); assert.deepEqual(focused, ['first'], 'a chosen row stays');
  const data = open('datagrip', app, app.uri('report.sql'), { focusedList }); await data.workbench.commands.executeCommand('rocketbrain.desktop.structure.selectIn'); assert.equal(data.ran('rocketbrain.database.selectIn').length, 1);
  assert.equal(await data.workbench.commands.executeCommand('rocketbrain.desktop.structure.hasFocus'), false, 'the focus is in the editor there');
});
