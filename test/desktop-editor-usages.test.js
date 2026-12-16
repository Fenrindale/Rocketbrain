'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerDesktopEditorShortcuts } = require('../src/desktop-editor-shortcuts');

class Position {
  constructor(line, character) { Object.assign(this, { line, character }); }
  compareTo(other) { return this.line - other.line || this.character - other.character; }
  isAfter(other) { return this.compareTo(other) > 0; }
  isBefore(other) { return this.compareTo(other) < 0; }
  isEqual(other) { return this.compareTo(other) === 0; }
}
class Range {
  constructor(start, end) { Object.assign(this, { start, end }); }
}
class Selection extends Range {
  constructor(anchor, active) { super(anchor, active); Object.assign(this, { anchor, active, isEmpty: anchor.isEqual(active) }); }
}

function workbench(text, languageId = 'java') {
  const commands = new Map(), executed = [], answers = new Map(), listeners = {}, uri = { toString: () => 'file:///A.java' };
  const document = {
    uri, languageId, version: 1, text, getText: () => document.text,
    positionAt: offset => { const before = document.text.slice(0, offset).split('\n'); return new Position(before.length - 1, before.at(-1).length); },
    offsetAt: ({ line, character }) => document.text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character,
  };
  const editor = {
    document, marks: new Map(), setDecorations(type, ranges) { this.marks.set(type.name, ranges.map(range => `${range.start.line}:${range.start.character}`)); },
    revealRange() {},
    async edit(change) { change({ replace(range, value) { const [from, to] = [document.offsetAt(range.start), document.offsetAt(range.end)]; document.text = document.text.slice(0, from) + value + document.text.slice(to); document.version++; } }); return true; },
  };
  editor.selections = [new Selection(new Position(0, 0), new Position(0, 0))];
  Object.defineProperty(editor, 'selection', { get: () => editor.selections[0], set: value => { editor.selections = [value]; } });
  const listen = name => listener => { listeners[name] = listener; return { dispose() {} }; };
  const vscode = {
    Position, Range, Selection, ThemeColor: class { constructor(id) { this.id = id; } }, OverviewRulerLane: { Right: 4 }, DocumentHighlightKind: { Text: 0, Read: 1, Write: 2 },
    env: { clipboard: {} }, CodeActionKind: { RefactorRewrite: { value: 'refactor.rewrite' } }, languages: { registerCodeActionsProvider: () => ({ dispose() {} }) },
    window: { activeTextEditor: editor, createTextEditorDecorationType: options => ({ name: options.backgroundColor?.id, options, dispose() {} }), onDidChangeActiveTextEditor: listen('editor') },
    workspace: { onDidChangeTextDocument: listen('text') },
    commands: {
      registerCommand: (id, action) => { commands.set(id, action); return { dispose() {} }; },
      executeCommand: async (id, ...args) => { executed.push([id, ...args]); const answer = answers.get(id); return typeof answer === 'function' ? answer(...args) : answer; },
    },
  };
  registerDesktopEditorShortcuts(vscode, { subscriptions: [], globalStorageUri: uri });
  return {
    editor, document, executed, answers, listeners, run: id => commands.get(`rocketbrain.editor.${id}`)(),
    caret(mark, extra = 0) { const at = document.positionAt(document.text.indexOf(mark) + extra); editor.selection = new Selection(at, at); },
    where: () => document.offsetAt(editor.selection.active),
  };
}
const range = (line, from, to) => new Range(new Position(line, from), new Position(line, to));

test('usages in a file are marked as reads and writes, walked through and taken away again', async () => {
  const app = workbench('int one = 1;\none = 2;\nshow(one);\n');
  app.answers.set('vscode.executeDocumentHighlights', [{ range: range(2, 5, 8), kind: 1 }, { range: range(0, 4, 7), kind: 2 }, { range: range(1, 0, 3), kind: 2 }]);
  app.caret('one', 1);
  await app.run('highlightUsages');
  const marks = () => Object.fromEntries(app.editor.marks);
  assert.deepEqual(marks(), { 'rocketbrain.usageReadBackground': ['2:5'], 'rocketbrain.usageWriteBackground': ['0:4', '1:0'] });
  assert.deepEqual(app.executed.at(-1), ['setContext', 'rocketbrain.usagesHighlighted', true]);
  app.run('nextUsage');
  assert.equal(app.where(), 13);
  app.run('nextUsage');
  app.run('nextUsage');
  assert.equal(app.where(), 4, 'after the last one comes the first one');
  app.run('previousUsage');
  assert.equal(app.where(), 27);
  app.run('clearUsages');
  assert.deepEqual(marks(), { 'rocketbrain.usageReadBackground': [], 'rocketbrain.usageWriteBackground': [] });
  assert.deepEqual(app.executed.at(-1), ['setContext', 'rocketbrain.usagesHighlighted', false]);
  app.run('nextUsage');
  assert.equal(app.where(), 27, 'nothing is marked any more');
});

test('a language without highlights shows its references in this file, and an edit takes them away', async () => {
  const app = workbench('a b a\n', 'kotlin'), other = { toString: () => 'file:///B.kt' };
  app.answers.set('vscode.executeReferenceProvider', [{ uri: app.document.uri, range: range(0, 0, 1) }, { uri: other, range: range(0, 4, 5) }]);
  await app.run('highlightUsages');
  assert.deepEqual(app.editor.marks.get('rocketbrain.usageReadBackground'), ['0:0']);
  app.listeners.text({ document: app.document });
  assert.deepEqual(app.editor.marks.get('rocketbrain.usageReadBackground'), []);
});

test('Unwrap asks at the caret and takes the chosen part away in one edit', async () => {
  const before = 'class A {\n    void a() {\n        if (b) {\n            c();\n        }\n    }\n}\n';
  const app = workbench(before);
  app.caret('c()', 1);
  await app.run('unwrap');
  assert.equal(app.document.text, before, 'no choice, no change');
  const [[id, { choices }]] = app.executed;
  assert.equal(id, 'rocketbrain.desktop.chooseUnwrap');
  assert.deepEqual(choices.map(choice => [choice.label, ...choice.keep.map(([from, to]) => before.slice(from, to))]), [["Unwrap 'if...'", 'c();']]);
  app.answers.set('rocketbrain.desktop.chooseUnwrap', 0);
  await app.run('unwrap');
  assert.equal(app.document.text, 'class A {\n    void a() {\n        c();\n    }\n}\n');
  assert.equal(app.document.text.slice(app.where()), '();\n    }\n}\n');
  app.executed.length = 0;
  app.caret('void');
  await app.run('unwrap');
  assert.deepEqual(app.executed, [], 'nothing to take away, no popup');
});

test('a file that changed while the popup was open is left alone', async () => {
  const app = workbench('class A {\n    void a() {\n        if (b) c();\n    }\n}\n');
  app.caret('c()');
  app.answers.set('rocketbrain.desktop.chooseUnwrap', () => { app.document.version++; return 0; });
  const { text } = app.document;
  await app.run('unwrap');
  assert.equal(app.document.text, text);
});
