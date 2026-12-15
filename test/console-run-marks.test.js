'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createConsoleRunMarks, duration } = require('../src/db/console-run-marks');
const { resolveQueryExecution, splitVisibleStatements } = require('../src/db/query-execution-settings');

const text = 'create table box(id int);\n  select * from box; select * from nowhere;';
class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
class Selection extends Range {}

function fixture() {
  const shown = new Map(), errors = [];
  const at = offset => { const before = text.slice(0, offset).split('\n'); return { line: before.length - 1, character: before.at(-1).length }; };
  const document = { uri: { toString: () => 'file:/console.sql' }, positionAt: at, lineAt: line => ({ range: { end: { line, character: text.split('\n')[line].length } } }) };
  const editor = { document, setDecorations: (type, ranges) => shown.set(type.name, ranges), revealRange() {} };
  const names = ['running', 'frame', 'done', 'failed', 'time'];
  const vscode = { Range, Selection, ThemeColor: class {}, Uri: { parse: value => value }, window: { visibleTextEditors: [editor],
    createTextEditorDecorationType: () => ({ name: names.shift(), dispose() {} }) } };
  return { document, editor, shown, errors, marks: createConsoleRunMarks(vscode, { showError: value => errors.push(value) }) };
}
const lines = ranges => ranges.map(item => item.start.line + ':' + item.start.character);

test('a console marks the statements it ran, their times, and the error of the last one', () => {
  const { document, editor, shown, errors, marks } = fixture();
  const { marks: ranges } = resolveQueryExecution({ text, caretOffset: 0, selectionStart: 0, selectionEnd: text.length, dialect: 'sqlite' });
  assert.deepEqual(ranges.map(({ start, end }) => text.slice(start, end)), ['create table box(id int)', 'select * from box', 'select * from nowhere']);
  const first = marks.begin(document, ranges[0]);
  assert.deepEqual(lines(shown.get('running')), ['0:0']);
  first.done(8.4);
  assert.deepEqual([lines(shown.get('running')), lines(shown.get('done')), lines(shown.get('frame'))], [[], ['0:0'], ['0:0']]);
  marks.begin(document, ranges[1]).done(1038);
  marks.begin(document, ranges[2]).failed(12, '[1] no such table: nowhere');
  assert.deepEqual([lines(shown.get('done')), lines(shown.get('failed')), lines(shown.get('frame'))], [['0:0'], ['1:21'], ['1:21']]);
  assert.deepEqual(shown.get('time').map(item => item.renderOptions.after.contentText), ['8 ms', '12 ms'], 'a line says the time of its last statement');
  assert.deepEqual(editor.selection.start, { line: 1, character: 21 }, 'the caret goes to the refused statement');
  assert.deepEqual(errors, [{ resource: 'file:/console.sql', message: '[1] no such table: nowhere' }]);
  marks.undone(document);
  assert.deepEqual([shown.get('done'), shown.get('failed'), lines(shown.get('frame'))], [[], [], ['1:21']], 'a rollback leaves the frame alone');
  marks.clear(document);
  assert.deepEqual(shown.get('frame'), []);
  assert.deepEqual(errors.at(-1), { resource: 'file:/console.sql' });
});

test('times are written in minutes, seconds and milliseconds', () => {
  assert.deepEqual([0.4, 329, 1038, 163593].map(duration), ['0 ms', '329 ms', '1 s 38 ms', '2 m 43 s 593 ms']);
});

test('MySQL statements end where their bodies end, or at the delimiter the script chose', () => {
  const split = (sql, dialect = 'mysql') => splitVisibleStatements(sql, { dialect }).map(item => item.sql);
  assert.deepEqual(split('create procedure p() begin if 1 then select 1; end if; end; select 2;'), ['create procedure p() begin if 1 then select 1; end if; end;', 'select 2;']);
  assert.deepEqual(split('select 1;\nDELIMITER //\ncreate procedure p() begin select 1; end//\nDELIMITER ;\nselect 3'), ['select 1;', 'create procedure p() begin select 1; end', 'select 3']);
  assert.deepEqual(split('begin; select 1; commit;'), ['begin;', 'select 1;', 'commit;']);
});
