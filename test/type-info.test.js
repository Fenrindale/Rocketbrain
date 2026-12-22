'use strict';

// Type Info (Ctrl+Shift+P), Jump to Source (F4) and the /url command of Search Everywhere (docs/desktop-04850-editor-keys.md).

const assert = require('node:assert/strict');
const test = require('node:test');
const { createJumpToSource } = require('../src/declaration-or-usages');
const { registerSqlEvaluate } = require('../src/db/sql-evaluate-vscode');

class Selection { constructor(anchor, active = anchor) { Object.assign(this, { anchor, active, isEmpty: anchor.offset === active.offset, start: anchor.offset < active.offset ? anchor : active, end: anchor.offset < active.offset ? active : anchor }); } }
const placeOf = offset => ({ offset, line: 0, character: offset });

function console_(text, { catalog, dialect = 'sqlite', ddl, choose = () => 0 } = {}) {
  const document = { uri: { toString: () => 'file:///c/console.sql' }, languageId: 'sql', version: 1, isClosed: false, getText: () => text, offsetAt: at => at.offset, positionAt: placeOf };
  const editor = { document, selection: new Selection(placeOf(0)) }, handlers = new Map(), calls = [];
  const vscode = { Selection, window: { activeTextEditor: editor, showErrorMessage: async message => calls.push(['error', message]) }, workspace: { textDocuments: [document] },
    commands: { registerCommand: (id, run) => { handlers.set(id, run); return { dispose() {} }; }, executeCommand: async (id, request) => { calls.push([id, request]); return id === 'rocketbrain.desktop.chooseUnwrap' ? choose(request, editor) : undefined; } } };
  registerSqlEvaluate(vscode, { database: {}, sqlAnalysis: { catalogOf: () => catalog }, dialectOf: () => dialect, ...ddl ? { ddlTables: async () => ddl } : {} });
  return { editor, calls, async at(start, end = start) { calls.length = 0; editor.selection = new Selection(placeOf(end), placeOf(start)); await handlers.get('rocketbrain.sql.typeInfo')(); return { calls: calls.map(([id, value]) => [id.split('.').at(-1), value]), selected: [editor.selection.start.offset, editor.selection.end.offset, editor.selection.active.offset] }; } };
}
const crate = { database: 'main', tables: [{ name: 'crate', columns: [{ name: 'id', type: 'INTEGER' }, { name: 'label', type: 'TEXT' }] }], views: [] };

test('Type Info lets the reader choose an expression, selects it and shows its type above the caret', async () => {
  const text = 'select id, label from crate;', own = console_(text, { catalog: crate });
  const first = await own.at(8);
  assert.deepEqual(first.calls, [['chooseUnwrap', { name: 'Expressions', choices: [{ label: 'id', keep: [[7, 9]] }, { label: 'select id, label from crate', keep: [[0, 27]] }] }], ['typeHint', { text: 'integer', line: 1, column: 9 }]]);
  assert.deepEqual(first.selected, [7, 9, 7]);
  // The selected expression is taken as it is; one expression alone needs no list.
  assert.deepEqual((await own.at(7, 9)).calls, [['typeHint', { text: 'integer', line: 1, column: 8 }]]);
  const alone = await own.at(3); assert.deepEqual(alone.calls, [['typeHint', { text: '(id:integer, label:text)', line: 1, column: 4 }]]); assert.deepEqual(alone.selected, [0, 27, 0]);
  const none = await console_('update crate set id = 1;', { catalog: crate }).at(0); assert.deepEqual(none, { calls: [['editorHint', { lines: ['No SQL expression found'] }]], selected: [0, 0, 0] });
});

test('Type Info leaves the editor alone when nothing is chosen or the text changed meanwhile', async () => {
  const text = 'select id, label from crate;';
  assert.deepEqual((await console_(text, { catalog: crate, choose: () => undefined }).at(8)), { calls: [['chooseUnwrap', { name: 'Expressions', choices: [{ label: 'id', keep: [[7, 9]] }, { label: 'select id, label from crate', keep: [[0, 27]] }] }]], selected: [8, 8, 8] });
  const changed = await console_(text, { catalog: crate, choose: (_, editor) => { editor.document.version++; return 0; } }).at(8); assert.deepEqual([changed.calls.length, changed.selected], [1, [8, 8, 8]]);
});

test('Type Info reads the columns of the DDL data sources where there is no catalog', async () => {
  const text = 'select people.id from app.people;', ddl = [{ schema: 'other', name: 'people', columns: [{ name: 'id', type: 'text' }] }, { schema: 'app', name: 'people', columns: [{ name: 'id', type: 'bigint' }] }];
  const own = console_(text, { ddl, dialect: 'mysql' }); assert.equal((await own.at(15)).calls.at(-1)[1].text, 'bigint'); assert.equal((await own.at(27)).calls.at(-1)[1].text, '(id:bigint)');
  assert.equal((await console_('select id from people;', { dialect: 'mysql' }).at(8)).calls.at(-1)[1].text, 'unknown');
});

test('Jump to Source goes to the declaration and does nothing at the declaration itself', async () => {
  const calls = [], uri = { toString: () => 'file:///a.java' }, other = { toString: () => 'file:///b.java' }, position = { line: 3, character: 4 }, range = (line, inside) => ({ line, contains: () => inside }); let answer;
  const vscode = { Location: class { constructor(uri, range) { Object.assign(this, { uri, range }); } }, workspace: { isTrusted: true }, window: { activeTextEditor: { document: { uri, version: 1, isClosed: false }, selection: { active: position } } },
    commands: { executeCommand: async (id, ...args) => { if (id === 'vscode.executeDefinitionProvider') return answer; calls.push([id, args[2].map(item => String(item.uri)), args[3]]); } } }, jump = createJumpToSource(vscode);
  answer = [{ targetUri: other, targetRange: range(1, false), targetSelectionRange: range(1, false) }]; await jump(); assert.deepEqual(calls, [['editor.action.goToLocations', ['file:///b.java'], 'peek']]);
  answer = [{ uri, range: range(3, true) }]; await jump(); answer = undefined; await jump(); assert.equal(calls.length, 1);
});
