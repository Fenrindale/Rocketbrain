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

function fixture() {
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
  const opened = [], notices = [], choices = [], views = new Map();
  const editor = doc => ({ document: doc, selection: { active: new Position(0, 0) },
    setDecorations(_, value) { this.decorations = value; } });
  const primary = editor(main);
  const consoleEditor = editor(sql);
  const window = {
    activeTextEditor: primary, visibleTextEditors: [primary, consoleEditor],
    createTreeView(name, options) { views.set(name, options.treeDataProvider); return { dispose() {} }; },
    createTextEditorDecorationType: () => disposable,
    onDidChangeVisibleTextEditors: event('visible'),
    async showTextDocument(doc, options) { opened.push({ doc, ...options }); },
    async showWarningMessage(message) { notices.push(message); return this.confirm; },
    async showInformationMessage(message) { notices.push(message); },
    async showQuickPick(items, options) { choices.push({ items, options }); return this.pick && items.find(this.pick); }
  };
  const vscode = { window, Position, Range, OverviewRulerLane: { Left: 1 }, ThemeColor: class {}, Uri: { parse: uri },
    EventEmitter: class { fire() {} }, TreeItem: class { constructor(label) { this.label = label; } }, ThemeIcon: class {},
    Disposable: { from: () => disposable },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return disposable; }, executeCommand() {} },
    workspace: { textDocuments: [main, sql], getWorkspaceFolder: value => value.path.startsWith('/workspace/'),
      asRelativePath: value => value.path.split('/').at(-1),
      onDidChangeTextDocument: event('change'), onDidCloseTextDocument: event('close'),
      onDidRenameFiles: event('rename'), onDidDeleteFiles: event('delete') }
  };
  registerBookmarks(vscode, { workspaceState: { get: () => [], update: async (_, value) => { persisted.push(value); } } });
  const invoke = (name, ...args) => commands.get('rocketbrain.bookmarks.' + name)(...args);
  const at = (editor, line) => { window.activeTextEditor = editor; editor.selection.active = new Position(line, 0); };
  return { primary, consoleEditor, main, sql, window, opened, notices, choices, persisted, events, invoke, at, views };
}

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
  const marker = bookView.getChildren().map(item => bookView.getTreeItem(item)).find(item => item.label === '7 · Book.java:2');
  await f.invoke('openFromView', ...marker.command.arguments);
  assert.equal(f.opened.at(-1).doc, f.main);
  f.events.get('close')(f.sql);
  await f.invoke('show');
  assert.deepEqual(f.choices.at(-1).items.map(item => item.label), ['Book.java:1', '7 · Book.java:2']);
  await new Promise(setImmediate);
  assert.deepEqual(f.persisted.at(-1).map(item => item.mnemonic), [undefined, '7']);
});

test('replacing a used mnemonic requires confirmation, and line edits move the existing marker', async () => {
  const f = fixture();
  await f.invoke('toggle7');
  f.at(f.primary, 1);
  await f.invoke('toggle7');
  assert.match(f.notices[0], /Move bookmark 7/);
  await f.invoke('go7');
  assert.equal(f.opened.at(-1).selection.start.line, 0);
  f.window.confirm = 'Move Bookmark';
  await f.invoke('toggle7');
  f.events.get('change')({ document: f.main, contentChanges: [
    { rangeOffset: 0, range: new Range(new Position(0, 0), new Position(0, 0)), text: '\n' }
  ] });
  await f.invoke('go7');
  assert.equal(f.opened.at(-1).selection.start.line, 2);
  assert.equal(moveLineAfterEdit(8, { range: new Range(new Position(1, 1), new Position(4, 2)), text: 'a\r\nb' }), 6);
});
