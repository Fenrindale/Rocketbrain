'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSqlRefactorings } = require('../src/db/sql-refactoring-vscode');

// A Rocketbrain desktop editor with one SQL file; the list beside the caret answers with the row given to it.
function desktopEditor(text, caretAt, { catalog } = {}) {
  const offsetAt = position => text.split('\n').slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character;
  const positionAt = offset => { const lines = text.slice(0, offset).split('\n'); return { line: lines.length - 1, character: lines.at(-1).length }; };
  const caret = positionAt(caretAt);
  const selection = { start: caret, end: caret, active: caret, isEqual: other => other === selection };
  const document = { uri: { scheme: 'file', toString: () => 'file:///shelf.sql' }, languageId: 'sql', isClosed: false, version: 1,
    getText: () => text, offsetAt, positionAt };
  const calls = [], answers = [], commands = {};
  class SnippetString {
    constructor() { this.parts = []; }
    appendText(value) { this.parts.push(value); return this; }
    appendChoice(values) { this.parts.push(`<${values[0]}>`); return this; }
    appendTabstop() { return this; }
  }
  const editor = { document, selection, selections: [selection], insertSnippet: async snippet => { calls.push(['snippet', snippet.parts.join('')]); return true; },
    edit: async build => {
      const changes = [];
      build({ replace: (range, value) => changes.push({ start: offsetAt(range.start), end: offsetAt(range.end), text: value }) });
      let out = text;
      for (const change of changes.sort((a, b) => b.start - a.start)) out = out.slice(0, change.start) + change.text + out.slice(change.end);
      calls.push(['edit', out]);
      return true;
    } };
  const vscode = {
    env: { appName: 'Rocketbrain' }, SnippetString, Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    window: { activeTextEditor: editor, onDidChangeTextEditorSelection: () => ({ dispose() {} }), onDidChangeActiveTextEditor: () => ({ dispose() {} }),
      showErrorMessage: message => { throw Error(message); }, showQuickPick: () => { throw Error('The desktop shows its own list.'); } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (key, fallback) => fallback }), getWorkspaceFolder: () => undefined },
    commands: { registerCommand: (id, run) => { commands[id] = run; return { dispose() {} }; },
      executeCommand: async (id, ...args) => { if (id === 'setContext') return; calls.push([id, ...args]); if (id === 'rocketbrain.desktop.refactoring.choose') return answers.shift(); } },
  };
  const sqlAnalysis = { virtualActive: () => false, snapshot: () => ({ dialect: 'sqlite' }), prepareRename: () => undefined, catalogTargetAt: () => catalog };
  const registered = registerSqlRefactorings(vscode, { database: { liveCatalogIdentity: () => ({ connection: 'shelf', epoch: 1 }) }, sqlAnalysis });
  return { calls, answers, commands, run: () => commands['rocketbrain.sql.refactorThis'](), dispose: () => registered.dispose() };
}

test('Refactor This shows a plain list titled Refactor in the groups of the Refactor menu, with off rows for what is not done yet', async () => {
  const text = 'select tray.total\nfrom (select 6 * 7 as total) tray;\n';
  const host = desktopEditor(text, text.indexOf('select 6') + 3);
  try {
    host.answers.push(1);
    await host.run();
    const [[id, request], snippet] = host.calls;
    assert.equal(id, 'rocketbrain.desktop.refactoring.choose');
    assert.deepEqual(request, { title: 'Refactor', plain: true, rows: [
      { label: 'Extract Routine...', key: 'Ctrl+Alt+M', off: true },
      { label: 'Subquery as CTE', line: true },
      { label: 'Move File…', key: 'F6', line: true },
      { label: 'Copy File…', key: 'F5' },
    ] });
    assert.deepEqual(snippet, ['snippet', 'with <tray> as (select 6 * 7 as total)\nselect .total\nfrom ']);
    host.calls.length = 0;
    host.answers.push(0, 2, undefined);
    await host.run(); await host.run(); await host.run();
    assert.deepEqual(host.calls.map(call => call[0]), ['rocketbrain.desktop.refactoring.choose', 'rocketbrain.desktop.refactoring.choose',
      'rocketbrain.sql.moveFile', 'rocketbrain.desktop.refactoring.choose'], 'an off row does nothing, Move File… moves the file, Escape closes');
  } finally { host.dispose(); }
});

test('at a column of the database the list starts with Rename… and Modify Column…', async () => {
  const text = 'select label from crate;\n';
  const host = desktopEditor(text, 9, { catalog: { kind: 'column', database: 'main', table: 'crate', column: 'label' } });
  try {
    host.answers.push(0, 1);
    await host.run();
    assert.deepEqual(host.calls[0][1].rows, [
      { label: 'Rename…', key: 'Shift+F6' },
      { label: 'Modify Column…', key: 'Ctrl+F6' },
      { label: 'Extract Routine...', key: 'Ctrl+Alt+M', off: true, line: true },
      { label: 'Move File…', key: 'F6', line: true },
      { label: 'Copy File…', key: 'F5' },
    ]);
    const [id, target] = host.calls[1];
    assert.equal(id, 'rocketbrain.schema.renameColumn');
    assert.deepEqual([target.table, target.column, target.database], [{ name: 'crate' }, 'label', 'main']);
    host.calls.length = 0;
    await host.run();
    assert.deepEqual(host.calls[1], ['rocketbrain.db.tree.modifyNamed', { schema: 'main', table: 'crate', column: 'label' }]);
  } finally { host.dispose(); }
});

test('Ctrl+F6 opens the Modify window at a table or column of the database, and says why elsewhere', async () => {
  const text = 'select label from crate;\n';
  for (const [catalog, request] of [
    [{ kind: 'table', database: 'main', table: 'crate' }, { schema: 'main', table: 'crate' }],
    [{ kind: 'column', database: 'main', table: 'crate', column: 'label' }, { schema: 'main', table: 'crate', column: 'label' }]]) {
    const host = desktopEditor(text, 20, { catalog });
    try {
      await host.commands['rocketbrain.sql.changeRoutineSignature']();
      assert.deepEqual(host.calls, [['rocketbrain.db.tree.modifyNamed', request]]);
    } finally { host.dispose(); }
  }
  const host = desktopEditor(text, 2);
  try {
    await assert.rejects(host.commands['rocketbrain.sql.changeRoutineSignature'](), /./u);
    assert.deepEqual(host.calls, []);
  } finally { host.dispose(); }
});

test('at the alias of a table the list has Inline… with its key, and choosing it inlines the alias', async () => {
  const text = 'select b.id from bin b;\n';
  const host = desktopEditor(text, text.indexOf('bin b') + 4);
  try {
    host.answers.push(1);
    await host.run();
    assert.deepEqual(host.calls[0][1].rows, [
      { label: 'Extract Routine...', key: 'Ctrl+Alt+M', off: true },
      { label: 'Inline…', key: 'Ctrl+Alt+N', line: true },
      { label: 'Move File…', key: 'F6', line: true },
      { label: 'Copy File…', key: 'F5' },
    ]);
    assert.deepEqual(host.calls[1], ['edit', 'select bin.id from bin;\n']);
  } finally { host.dispose(); }
});
