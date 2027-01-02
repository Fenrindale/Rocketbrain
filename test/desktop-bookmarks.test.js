'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { moveLineAfterEdit, registerBookmarks } = require('../src/bookmarks-vscode');

class Position {
  constructor(line, character) { Object.assign(this, { line, character }); }
}
class Range {
  constructor(start, end) { Object.assign(this, { start, end }); }
}

function fixture({ stored = {}, answers = {}, options, files = {} } = {}) {
  const uri = value => {
    const parsed = new URL(value);
    return { scheme: parsed.protocol.slice(0, -1), path: parsed.pathname, authority: parsed.host,
      toString: () => value, with: ({ path }) => uri(`${parsed.protocol}//${parsed.host}${path}`) };
  };
  const disposable = { dispose() {} }, commands = new Map(), events = new Map(), persisted = [];
  const event = name => callback => { events.set(name, callback); return disposable; };
  const document = (value, source) => ({ version: 1, uri: uri(value), lineCount: source.length,
    lineAt: line => ({ range: new Range(new Position(line, 0), new Position(line, source[line].length)),
      firstNonWhitespaceCharacterIndex: source[line].length - source[line].trimStart().length, text: source[line] }) });
  const main = document('file:///workspace/Book.java', ['class Book {', '  int pages;', '}']);
  const sql = document('untitled:///Console', ['SELECT 1;', 'SELECT 2;']);
  const kept = [], opened = [], notices = [], choices = [], views = new Map(), executed = [], trees = new Map();
  const editor = doc => ({ document: doc, selection: { active: new Position(0, 0) },
    setDecorations(_, value) { this.decorations = value; } });
  const primary = editor(main);
  const consoleEditor = editor(sql);
  const window = {
    activeTextEditor: primary, visibleTextEditors: [primary, consoleEditor],
    createTreeView(name, options) {
      views.set(name, options.treeDataProvider);
      const tree = { options, selection: [], revealed: [], dispose() {},
        onDidChangeSelection: callback => { tree.selected = callback; return disposable; },
        async reveal(element, how) { tree.revealed.push([element, how]); } };
      trees.set(name, tree);
      return tree;
    },
    createTextEditorDecorationType: () => disposable,
    onDidChangeVisibleTextEditors: event('visible'),
    async showTextDocument(doc, options) { opened.push({ doc, ...options }); },
    async showWarningMessage(message) { notices.push(message); return this.confirm; },
    async showInformationMessage(message) { notices.push(message); },
    async showQuickPick(items, options) { choices.push({ items, options }); return this.pick && items.find(this.pick); },
    async showInputBox(options) { this.inputOptions = options; return this.input; }
  };
  const vscode = { window, Position, Range, OverviewRulerLane: { Left: 1 }, ThemeColor: class {}, Uri: { parse: uri },
    EventEmitter: class { heard = []; event = callback => { this.heard.push(callback); return disposable; }; fire(value) { for (const callback of this.heard) callback(value); } }, TreeItem: class { constructor(label) { this.label = label; } }, ThemeIcon: class {},
    TreeItemCollapsibleState: { Expanded: 2 }, FileType: { File: 1, Directory: 2 },
    Disposable: { from: () => disposable },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return disposable; },
      executeCommand(name, ...args) { executed.push({ name, args }); return answers[name]?.(...args); } },
    workspace: { textDocuments: [main, sql], workspaceFolders: [{ name: 'Project', uri: uri('file:///workspace') }],
      fs: { async stat(value) { return { type: value.path.endsWith('/src') ? 2 : 1, size: files[value.path]?.length ?? 1 }; }, async readFile(value) { return Buffer.from(files[value.path]); } },
      async openTextDocument(value) { if (value.toString() === main.uri.toString()) return main; throw Error('Missing file'); },
      getWorkspaceFolder: value => value.path.startsWith('/workspace/'),
      asRelativePath: value => value.path.split('/').at(-1),
      onDidChangeTextDocument: event('change'), onDidCloseTextDocument: event('close'),
      onDidRenameFiles: event('rename'), onDidDeleteFiles: event('delete') }
  };
  registerBookmarks(vscode, { workspaceState: { get: (name, usual) => stored[name] ?? usual, update: async (_, value) => { persisted.push(value); } },
    globalState: { get: () => options, update: async (_, value) => { kept.push(value); } } });
  const invoke = (name, ...args) => commands.get('rocketbrain.bookmarks.' + name)(...args);
  const at = (editor, line) => { window.activeTextEditor = editor; editor.selection.active = new Position(line, 0); };
  return { primary, consoleEditor, main, sql, window, opened, notices, choices, persisted, events, invoke, at, views, executed, uri, trees, kept };
}
// The rows of the window as they are seen: the label, what stands beside it, and the rows below.
const tree = (provider, node) => provider.getChildren(node).map(row => { const item = provider.getTreeItem(row), rows = tree(provider, row), text = [item.label, item.description].filter(Boolean).join(' | '); return rows.length ? [text, rows] : text; });

test('the menu of the gutter marks the line it was opened on, wherever the caret stands', async () => {
  const f = fixture(), lines = editor => editor.decorations.map(item => item.range.start.line);
  const at = (document, lineNumber) => ({ lineNumber, uri: f.uri(document.uri.toString()) });
  // The caret stays on the first line: it gets no bookmark, and the one it has is not taken away.
  await f.invoke('toggle', at(f.main, 3)); assert.deepEqual(lines(f.primary), [2]);
  await f.invoke('toggle'); assert.deepEqual(lines(f.primary), [2, 0]);
  await f.invoke('toggle', at(f.main, 3)); assert.deepEqual(lines(f.primary), [0]);
  f.window.pick = item => item.label === 'B'; await f.invoke('assign', at(f.main, 2));
  assert.deepEqual(f.primary.decorations.map(item => [item.range.start.line, item.hoverMessage]), [[0, 'Bookmark'], [1, 'Bookmark B']]);
  // The other editor beside the active one, and a line or a text that is not on screen.
  await f.invoke('toggle', at(f.sql, 2)); assert.deepEqual([lines(f.consoleEditor), lines(f.primary)], [[1], [0, 1]]);
  for (const other of [at(f.main, 9), at(f.main, 0), { lineNumber: 1, uri: f.uri('file:///workspace/Other.java') }]) await f.invoke('toggle', other);
  assert.deepEqual([lines(f.consoleEditor), lines(f.primary)], [[1], [0, 1]]);
  // The menu of the text tells its file alone, and F11 nothing: then it is the line of the caret.
  f.at(f.primary, 2); await f.invoke('toggle', f.main.uri); assert.deepEqual(lines(f.primary), [0, 1, 2]);
  await f.invoke('toggle'); assert.deepEqual(lines(f.primary), [0, 1]);
});

test('line bookmarks support anonymous, digit and letter navigation while console marks stay local to the open editor', async () => {
  const f = fixture();
  await f.invoke('toggle');
  f.at(f.primary, 1);
  await f.invoke('toggle7');
  await f.invoke('go7');
  assert.deepEqual(f.opened[0].selection.start, new Position(1, 2));
  assert.equal(f.primary.decorations.length, 2);
  f.at(f.consoleEditor, 1);
  f.window.pick = item => item.label === 'A';
  await f.invoke('assign');
  f.window.pick = item => item.label.startsWith('A ·');
  await f.invoke('showMnemonics');
  assert.equal(f.opened.at(-1).doc, f.sql);
  assert.deepEqual(f.choices.at(-1).items.map(item => item.label), ['7 · Book.java:2', 'A · Console:2']);
  const bookView = f.views.get('rocketbrain.bookmarks.view');
  const list = bookView.getChildren()[0];
  assert.equal(bookView.getTreeItem(list).label, 'Project');
  assert.deepEqual(tree(bookView, list), [['Book.java', ['1: class Book {', '7 · 2: int pages;']], ['Console', ['A · 2: SELECT 2;']]]);
  const marker = bookView.getChildren(list).flatMap(row => bookView.getChildren(row)).map(item => bookView.getTreeItem(item)).find(item => item.label === '7 · 2: int pages;');
  await f.invoke('openFromView', ...marker.command.arguments);
  assert.equal(f.opened.at(-1).doc, f.main);
  f.events.get('close')(f.sql);
  await f.invoke('show');
  assert.deepEqual(f.choices.at(-1).items.map(item => item.label), ['Book.java:1', '7 · Book.java:2']);
  await new Promise(setImmediate);
  assert.deepEqual(f.persisted.filter(Array.isArray).at(-1).map(item => item.mnemonic), [undefined, '7']);
});

test('Next and Previous Line Bookmark stay in the file and start again after the last one', async () => {
  const f = fixture(), line = () => f.opened.at(-1).selection.start.line;
  await f.invoke('nextLine');
  assert.equal(f.opened.length, 0);
  for (const [editor, at] of [[f.primary, 0], [f.primary, 2], [f.consoleEditor, 1]]) { f.at(editor, at); await f.invoke('toggle'); }
  f.at(f.primary, 1);
  await f.invoke('nextLine');
  assert.equal(line(), 2);
  f.at(f.primary, 2);
  await f.invoke('nextLine');
  assert.equal(line(), 0);
  f.at(f.primary, 0);
  await f.invoke('previousLine');
  assert.equal(line(), 2);
  f.window.activeTextEditor = undefined;
  await f.invoke('previousLine');
  assert.equal(f.opened.length, 3);
});

test('file and folder bookmarks appear in lists and can be opened from both product modes', async () => {
  const f = fixture();
  await f.invoke('toggleResource', f.main.uri);
  await f.invoke('toggleResource', f.uri('file:///workspace/src'));
  const provider = f.views.get('rocketbrain.bookmarks.view');
  const list = provider.getChildren()[0];
  const items = provider.getChildren(list);
  assert.deepEqual(items.map(item => provider.getTreeItem(item).label), ['Book.java', 'src/']);
  await f.invoke('openFromView', items[0]);
  assert.equal(f.opened.at(-1).doc, f.main);
  await f.invoke('openFromView', items[1]);
  assert.equal(f.executed.at(-1).name, 'revealInExplorer');
  f.window.input = 'Review';
  await f.invoke('createList');
  assert.deepEqual(provider.getChildren().map(node => node.name), ['Review', 'Project'], 'a new list stands first');
  f.window.pick = item => item.label === 'Review';
  await f.invoke('moveToList', items[0]);
  assert.deepEqual(provider.getChildren().map(node => provider.getChildren(node).length), [1, 1]);
  f.window.pick = item => item.label === 'A';
  await f.invoke('assignResource', f.main.uri);
  assert.equal(provider.getChildren(provider.getChildren()[0])[0].list, 'Review');
});

test('replacing a used mnemonic requires confirmation, and line edits move the existing marker', async () => {
  const f = fixture();
  await f.invoke('toggle7');
  f.at(f.primary, 1);
  await f.invoke('toggle7');
  assert.match(f.notices[0], /‘7’ is the key of Book\.java:1/u);
  await f.invoke('go7');
  assert.equal(f.opened.at(-1).selection.start.line, 0);
  f.window.confirm = 'Rewrite';
  await f.invoke('toggle7');
  f.events.get('change')({ document: f.main, contentChanges: [
    { rangeOffset: 0, range: new Range(new Position(0, 0), new Position(0, 0)), text: '\n' }
  ] });
  await f.invoke('go7');
  assert.equal(f.opened.at(-1).selection.start.line, 2);
  assert.equal(moveLineAfterEdit(8, { range: new Range(new Position(1, 1), new Position(4, 2)), text: 'a\r\nb' }), 6);
});

test('the Bookmarks header renames the selected list, expands every list and lets the tree collapse them', async () => {
  const f = fixture();
  const provider = f.views.get('rocketbrain.bookmarks.view');
  const tree = f.trees.get('rocketbrain.bookmarks.view');
  assert.equal(tree.options.showCollapseAll, true, 'Collapse All sits after Expand All in the header');
  f.window.input = 'Review';
  await f.invoke('createList');
  const [review, project] = provider.getChildren();
  // The project's own list keeps its name; another list can be renamed once selected.
  tree.selection = [project]; tree.selected();
  assert.deepEqual(f.executed.at(-1), { name: 'setContext', args: ['rocketbrain.bookmarks.renamable', false] });
  tree.selection = [review]; tree.selected();
  assert.deepEqual(f.executed.at(-1), { name: 'setContext', args: ['rocketbrain.bookmarks.renamable', true] });
  await f.invoke('toggleResource', f.main.uri);
  f.window.pick = item => item.label === 'Review';
  await f.invoke('moveToList', provider.getChildren(project)[0]);
  await f.invoke('setDefaultList', review);
  f.window.input = 'Project';
  await f.invoke('renameList');
  assert.deepEqual(provider.getChildren().map(node => node.name), ['Review', 'Project'], 'an existing name is refused');
  f.window.input = 'Later';
  await f.invoke('renameList');
  assert.equal(f.window.inputOptions.value, 'Review');
  assert.deepEqual(provider.getChildren().map(node => node.name), ['Later', 'Project']);
  assert.equal(provider.getChildren(provider.getChildren()[0])[0].list, 'Later', 'the bookmarks move with their list');
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.persisted.at(-1), { lists: ['Later', 'Project'], default: 'Later' });
  // A bookmark row knows its list, and Expand All reveals every list expanded.
  assert.deepEqual(provider.getParent(provider.getChildren(provider.getChildren()[0])[0]), { isList: true, name: 'Later' });
  await f.invoke('expandAll');
  assert.deepEqual(tree.revealed.map(([node, how]) => [node.name, how.expand]), [['Later', 2], ['Project', 2]]);
});

test('a row of Database Explorer keeps its names in the list and opens by them', async () => {
  const f = fixture(), provider = f.views.get('rocketbrain.bookmarks.view'), row = { source: 'lamps', sourceName: 'lamps.sqlite', kind: 'column', schema: 'main', table: 'lamp', tableKind: 'table', name: 'watts' };
  await f.invoke('setResource', { databaseRow: row }, '4');
  const [mark] = provider.getChildren(provider.getChildren()[0]), item = provider.getTreeItem(mark);
  assert.equal(item.label, '4 · watts'); assert.equal(item.description, 'main.lamp [lamps.sqlite]');
  await f.invoke('go4'); assert.deepEqual(f.executed.at(-1), { name: 'rocketbrain.db.tree.key.openBookmark', args: [row] });
  await f.invoke('show'); assert.deepEqual(f.choices.at(-1).items, [], 'the list of Shift+F11 leaves it out');
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.persisted.flat().find(value => value?.kind === 'row'), { uri: mark.uri, kind: 'row', row, mnemonic: '4', list: 'Project' });
  await f.invoke('toggleResource', { databaseRow: { ...row, name: '' } }); assert.equal(provider.getChildren(provider.getChildren()[0]).length, 1, 'a row without a name is not kept');
  await f.invoke('setResource', { databaseRow: row }, '4'); assert.deepEqual(provider.getChildren(provider.getChildren()[0]), []);
});

test('F11 takes a bookmark away whether or not it has a digit, and another digit only changes it', async () => {
  const f = fixture(), provider = f.views.get('rocketbrain.bookmarks.view');
  const row = { source: 'lamps', sourceName: 'lamps.sqlite', kind: 'table', schema: 'main', name: 'lamp' };
  const keys = () => provider.getChildren(provider.getChildren()[0]).flatMap(row => row.isFile ? provider.getChildren(row) : row).map(mark => mark.mnemonic);
  const places = [
    [digit => f.invoke('toggle' + digit), () => f.invoke('toggle')],
    [digit => f.invoke('setResource', f.main.uri, digit), () => f.invoke('toggleResource', f.main.uri)],
    [digit => f.invoke('setResource', { databaseRow: row }, digit), () => f.invoke('toggleResource', { databaseRow: row })]
  ];
  for (const [digit, plain] of places) {
    await digit('5'); assert.deepEqual(keys(), ['5']);
    await digit('6'); assert.deepEqual(keys(), ['6'], 'another digit changes it');
    await plain(); assert.deepEqual(keys(), [], 'F11 removes it');
    // How a bookmark is made is told while there is none.
    assert.match(f.trees.get('rocketbrain.bookmarks.view').message, /F11/);
    await plain(); assert.deepEqual(keys(), [undefined], 'and adds one without a digit'); assert.equal(f.trees.get('rocketbrain.bookmarks.view').message, undefined);
    await digit('5'); assert.deepEqual(keys(), ['5'], 'a digit joins a bookmark without one');
    await digit('5'); assert.deepEqual(keys(), [], 'its own digit removes it');
  }
  assert.deepEqual(f.notices, []);
  // A letter comes from the list of keys, which keeps the bookmark however often it is chosen.
  f.window.pick = item => item.label === 'B';
  await f.invoke('assign'); assert.deepEqual(keys(), ['B']);
  await f.invoke('toggle'); assert.deepEqual(keys(), []);
});

test('Bookmark Open Tabs… makes a list of the open files, and takes those that have a bookmark along', async () => {
  const asked = [], answers = { 'rocketbrain.desktop.bookmarkList': request => { asked.push(request); return answers.next; } }, f = fixture({ answers }), provider = f.views.get('rocketbrain.bookmarks.view'), LISTS = 'rocketbrain.bookmarkLists.v1';
  const lists = () => Object.fromEntries(provider.getChildren().map(list => [list.name, provider.getChildren(list).map(mark => provider.getTreeItem(mark).label)])), tab = uri => ({ input: { uri: f.uri(uri) } });
  await f.invoke('toggleResource', f.main.uri); f.at(f.primary, 1); await f.invoke('toggle'); assert.deepEqual(lists(), { Project: ['Book.java'] });
  assert.deepEqual(tree(provider), [['Project', [['Book.java', ['2: int pages;']]]]], 'the line stands below the bookmark of its file');
  f.window.tabGroups = { all: [{ tabs: [tab('file:///workspace/Book.java'), tab('file:///workspace/Shelf.java'), { input: undefined }, { input: { original: {}, modified: {} } }] }, { tabs: [tab('file:///workspace/Shelf.java'), tab('untitled:///Console'), tab('file:///elsewhere/gone.txt')] }] };
  answers.next = {}; await f.invoke('openTabs'); assert.deepEqual(asked, [{ names: ['Project'] }]); assert.deepEqual(Object.keys(lists()), ['Project'], 'Cancel makes no list');
  answers.next = { name: 'New List', isDefault: true }; await f.invoke('openTabs'); assert.deepEqual(lists(), { 'New List': ['Book.java', 'Shelf.java', 'Console'], Project: ['Book.java'] }, 'the line keeps its list'); assert.deepEqual(tree(provider).at(-1), ['Project', [['Book.java', ['2: int pages;']]]]); for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.persisted.at(-1), { lists: ['New List', 'Project'], default: 'New List' }); assert.deepEqual(f.persisted.at(-2).map(mark => mark.uri).sort(), ['file:///workspace/Book.java', 'file:///workspace/Book.java', 'file:///workspace/Shelf.java'], 'a console is not kept, for it may be gone the next time');
  const again = fixture({ stored: { [LISTS]: f.persisted.at(-1), 'rocketbrain.lineBookmarks': f.persisted.at(-2) } }), next = again.views.get('rocketbrain.bookmarks.view'); assert.deepEqual(next.getChildren().map(list => [list.name, next.getChildren(list).length]), [['New List', 2], ['Project', 1]], 'the order is kept');
  f.window.tabGroups = { all: [{ tabs: [] }] }; await f.invoke('openTabs'); assert.equal(asked.length, 2); assert.match(f.notices.at(-1), /no open file/u);
});

test('the options of the window: rows by file, the two questions with their box, and what a chosen row shows', async () => {
  const asked = [], answers = { 'rocketbrain.desktop.confirm': request => { asked.push([request.title, request.text, request.ok, request.again]); return answers.next; } };
  const f = fixture({ answers }), provider = f.views.get('rocketbrain.bookmarks.view'), view = f.trees.get('rocketbrain.bookmarks.view'), told = () => Object.fromEntries(f.executed.filter(item => item.name === 'setContext' && item.args[0].includes('.option.')).map(({ args }) => [args[0].split('.').at(-1), args[1]]));
  assert.deepEqual(told(), { group: true, rewrite: true, delete: true, preview: false, single: false }); assert.equal(view.options.canSelectMany, true);
  for (const line of [0, 1, 2]) { f.at(f.primary, line); await f.invoke('toggle' + line); }
  await f.invoke('option.group'); assert.equal(told().group, false); assert.equal(f.kept.at(-1).group, false);
  assert.deepEqual(tree(provider), [['Project', ['0 · class Book { | Book.java :1', '1 · int pages; | Book.java :2', '2 · } | Book.java :3']]]); await f.invoke('option.group');
  const file = () => provider.getChildren(provider.getChildren()[0])[0], line = at => provider.getChildren(file())[at]; assert.equal(provider.getParent(line(0)), file()); assert.equal(provider.getTreeItem(file()).resourceUri.toString(), 'file:///workspace/Book.java');
  // The key of another bookmark: Cancel leaves both, the box stops the question.
  answers.next = {}; await f.invoke('toggle0'); assert.deepEqual(asked, [['Rewrite Mnemonic', '‘0’ is the key of Book.java:1. Take it from there?', 'Rewrite', true]]); assert.equal(provider.getChildren(file()).length, 3); assert.equal(told().rewrite, true);
  answers.next = { again: false }; await f.invoke('toggle0'); assert.equal(told().rewrite, false); assert.deepEqual(tree(provider, file()), ['1 · 2: int pages;', '0 · 3: }']);
  await f.invoke('toggle1'); assert.equal(asked.length, 2); assert.deepEqual(tree(provider, file()), ['1 · 3: }']);
  // More than one row, or a file with several lines, is asked about; one is not.
  f.at(f.primary, 0); await f.invoke('toggle'); answers.next = {}; view.selection = [line(0), line(1)]; await f.invoke('deleteSelected'); assert.deepEqual(asked.at(-1), ['Delete Bookmarks', 'Delete 2 bookmarks?', 'Delete', true]); assert.equal(provider.getChildren(file()).length, 2);
  await f.invoke('removeFromView', line(1), [line(1)]); assert.equal(asked.length, 3); assert.equal(provider.getChildren(file()).length, 1); f.at(f.primary, 1); await f.invoke('toggle');
  f.window.input = 'Review'; await f.invoke('createList'); f.window.pick = item => item.label === 'Review'; const [review] = provider.getChildren(), project = provider.getChildren()[1]; await f.invoke('moveToList', provider.getChildren(project)[0]); assert.deepEqual(tree(provider), [['Review', [['Book.java', ['1: class Book {', '2: int pages;']]]], 'Project']);
  answers.next = { again: false }; view.selection = [review, project, provider.getChildren(review)[0]]; await f.invoke('deleteSelected'); assert.equal(asked.at(-1)[1], 'Delete 1 list and 2 bookmarks?'); assert.deepEqual(tree(provider), ['Project']); assert.deepEqual(f.kept.at(-1), { group: true, rewrite: false, delete: false, preview: false, single: false });
  // A chosen row is only marked at first; Enable Preview Tab and Navigate with Single Click show it, and the focus stays in the window.
  f.at(f.primary, 1); await f.invoke('toggle'); f.opened.length = 0; view.selection = [line(0)]; await view.selected(); assert.equal(f.opened.length, 0);
  await f.invoke('option.preview'); await view.selected(); await f.invoke('option.single'); await f.invoke('option.preview'); view.selection = [file()]; await view.selected(); view.selection = [line(0), file()]; await view.selected();
  assert.deepEqual(f.opened.map(item => [item.selection?.start.line, item.preserveFocus, item.preview]), [[1, true, true], [undefined, true, false]]);
});

test('a line of a file that is not open shows the text it had, or that of the file', async () => {
  const mark = (name, line, more) => ({ uri: `file:///workspace/src/${name}`, kind: 'line', line, list: 'Project', ...more }), stored = { 'rocketbrain.lineBookmarks': [mark('Lamp.java', 1), mark('Lamp.java', 9), mark('Shelf.java', 0, { text: 'class Shelf {' })] };
  const f = fixture({ stored, options: { group: false, single: 'yes' }, files: { '/workspace/src/Lamp.java': 'class Lamp {\r\n\tint watts;\r\n}' } }), provider = f.views.get('rocketbrain.bookmarks.view');
  assert.deepEqual(tree(provider)[0][1], ['Lamp.java:2', 'Lamp.java:10', 'class Shelf { | Shelf.java :1']); for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(tree(provider)[0][1], ['int watts; | Lamp.java :2', 'Lamp.java:10', 'class Shelf { | Shelf.java :1']);
});

test('Delete, F2 and F4 act on the row that is chosen in the Bookmarks window', async () => {
  const f = fixture();
  const provider = f.views.get('rocketbrain.bookmarks.view'), tree = f.trees.get('rocketbrain.bookmarks.view');
  const rows = () => provider.getChildren().flatMap(list => provider.getChildren(list)).flatMap(row => provider.getChildren(row));
  f.at(f.primary, 1); await f.invoke('toggle');
  f.at(f.primary, 2); await f.invoke('toggle');
  // F2 on a bookmark writes the words beside it, and an empty answer takes them away again.
  tree.selection = [rows()[0]];
  f.window.input = 'the page count';
  await f.invoke('renameSelected');
  assert.equal(f.window.inputOptions.title, 'Rename Bookmark');
  assert.equal(provider.getTreeItem(rows()[0]).description, 'the page count');
  f.window.input = '';
  await f.invoke('renameSelected');
  assert.equal(f.window.inputOptions.value, 'the page count');
  assert.equal(provider.getTreeItem(rows()[0]).description, undefined);
  // F4 on a bookmark goes to its line, on a list it opens every bookmarked file once.
  tree.selection = [rows()[1]];
  await f.invoke('openSelected');
  assert.equal(f.opened.at(-1).selection.start.line, 2);
  f.opened.length = 0;
  tree.selection = [provider.getChildren()[0]];
  await f.invoke('openSelected');
  assert.deepEqual(f.opened.map(item => [item.doc.uri.toString(), item.selection.start.line]), [['file:///workspace/Book.java', 1]]);
  // Delete takes the chosen bookmark away; the project's own list stays.
  tree.selection = [rows()[0]];
  await f.invoke('deleteSelected');
  assert.deepEqual(rows().map(mark => mark.line), [2]);
  tree.selection = [provider.getChildren()[0]];
  await f.invoke('deleteSelected');
  assert.deepEqual(provider.getChildren().map(list => list.name), ['Project']);
  // F2 on a list renames it, Delete asks before the list and its bookmarks go.
  f.window.input = 'Review';
  await f.invoke('createList');
  tree.selection = [provider.getChildren()[0]];
  f.window.input = 'Later';
  await f.invoke('renameSelected');
  assert.deepEqual(provider.getChildren().map(list => list.name), ['Later', 'Project']);
  tree.selection = [provider.getChildren()[0]];
  f.window.confirm = 'Delete List';
  await f.invoke('deleteSelected');
  assert.match(f.notices.at(-1), /Later/);
  assert.deepEqual(provider.getChildren().map(list => list.name), ['Project']);
  // Ctrl+F11 gives the chosen bookmark a key. A list has none, and a list without a choice changes nothing.
  f.window.pick = item => item.label === '7'; tree.selection = [rows()[0]]; await f.invoke('assignSelected'); assert.equal(rows()[0].mnemonic, '7'); assert.equal(rows().length, 1);
  tree.selection = [provider.getChildren()[0]]; await f.invoke('assignSelected'); assert.equal(rows()[0].mnemonic, '7');
  tree.selection = [];
  await f.invoke('deleteSelected'); await f.invoke('renameSelected'); await f.invoke('openSelected'); await f.invoke('assignSelected');
});
