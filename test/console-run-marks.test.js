'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createConsoleRunMarks, duration } = require('../src/db/console-run-marks');
const { resolveQueryExecution, splitVisibleStatements } = require('../src/db/query-execution-settings');

const { setTimeout: delay } = require('node:timers/promises');

const sample = 'create table box(id int);\n  select * from box; select * from nowhere;';
class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
class Selection extends Range {}

function fixture(text = sample, more = {}) {
  const shown = new Map(), errors = [], calls = [];
  const at = offset => { const before = text.slice(0, offset).split('\n'); return { line: before.length - 1, character: before.at(-1).length }; };
  const document = { uri: { toString: () => 'file:/console.sql' }, positionAt: at, lineAt: line => ({ range: { end: { line, character: text.split('\n')[line].length } } }) };
  const editor = { document, setDecorations(type, ranges) { shown.set(type.name, ranges); calls.push([type.name, ranges.length]); }, revealRange() {} };
  const names = more.showMarks ? ['running', 'frame', 'time'] : ['running', 'frame', 'done', 'failed', 'held', 'time'];
  const vscode = { Range, Selection, ThemeColor: class {}, Uri: { parse: value => value }, window: { visibleTextEditors: [editor],
    createTextEditorDecorationType: () => ({ name: names.shift(), dispose() {} }) } };
  return { document, editor, vscode, shown, calls, errors, marks: createConsoleRunMarks(vscode, { showError: value => errors.push(value), ...more }) };
}
const lines = ranges => ranges.map(item => item.start.line + ':' + item.start.character);

test('a console marks the statements it ran, their times, and the error of the last one', () => {
  const { document, editor, shown, errors, marks } = fixture(), text = sample;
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

/** The marks of a run of one-line statements, each of which answers at once. */
function long(count) {
  const line = 'select 1;\n', text = line.repeat(count), host = fixture(text);
  // The stand-in above cuts the text at each question, which would take longer than what is measured here.
  host.document.positionAt = offset => ({ line: Math.floor(offset / line.length), character: offset % line.length });
  host.document.lineAt = at => ({ range: { end: { line: at, character: line.length - 1 } } });
  const ranges = resolveQueryExecution({ text, caretOffset: 0, selectionStart: 0, selectionEnd: text.length, dialect: 'sqlite' }).marks;
  return { ...host, ranges };
}
async function until(what) { for (let turn = 0; !what(); turn++) { assert.ok(turn < 200, 'the marks were not drawn'); await delay(10); } }

test('a run of thousands of statements hands its marks over a few times, not all of them after each', async () => {
  const { document, shown, calls, ranges, marks } = long(4000);
  for (const [at, range] of ranges.entries()) {
    marks.begin(document, range).done(1);
    // The first statement stands there at once, running and done.
    if (!at) assert.deepEqual([lines(shown.get('running')), lines(shown.get('done')), shown.get('time').length], [[], ['0:0'], 1]);
  }
  await until(() => shown.get('done').length === 4000);
  assert.deepEqual([lines(shown.get('done')).at(-1), lines(shown.get('frame')), shown.get('running'), shown.get('time').length], ['3999:0', ['3999:0'], [], 4000]);
  const handed = calls.reduce((sum, [, length]) => sum + length, 0);
  assert.ok(handed < 4000 * 50, `${handed} ranges for 4000 statements`);
  assert.equal(calls.some(([name]) => name === 'failed'), false, 'a list that did not change is not handed over');
  marks.dispose();
});

test('marks that take long to hand over rest in between, also where the statements come one by one from a distant server', async () => {
  const { document, editor, shown, ranges, marks } = long(40), { setDecorations } = editor;
  let drawn = 0;
  // Each drawing keeps the editor for 16 ms at least, as thousands of marks do. It rests for 800 ms then.
  editor.setDecorations = (type, list) => {
    if (type.name === 'time') { drawn++; for (const from = performance.now(); performance.now() - from < 16;); }
    setDecorations(type, list);
  };
  const from = performance.now();
  for (const range of ranges) { const mark = marks.begin(document, range); await delay(40); mark.done(40); }
  const most = Math.ceil((performance.now() - from) / 800) + 2;
  assert.ok(drawn <= most, `${drawn} drawings where ${most} are enough`);
  await until(() => shown.get('done').length === 40);
  assert.deepEqual([shown.get('running'), lines(shown.get('frame'))], [[], ['39:0']]);
  marks.dispose();
});

test('a statement that takes its time shows that it runs, and its end at once', async () => {
  const { document, shown, ranges, marks } = long(3);
  marks.begin(document, ranges[0]).done(1);
  const second = marks.begin(document, ranges[1]);
  await until(() => shown.get('running').length === 1);
  assert.deepEqual([lines(shown.get('running')), lines(shown.get('done')), shown.get('frame')], [['1:0'], ['0:0'], []]);
  await delay(150);
  second.done(160);
  assert.deepEqual([shown.get('running'), lines(shown.get('done')), lines(shown.get('frame'))], [[], ['0:0', '1:0'], ['1:0']]);
  marks.dispose();
});

test('a refused statement, a rollback and a change of the text do not wait for the marks that are gathered', async () => {
  const { document, editor, vscode, shown, calls, ranges, marks, errors } = long(40);
  const run = from => { for (const range of ranges.slice(from, from + 10)) marks.begin(document, range).done(1); };
  run(0);
  marks.begin(document, ranges[10]).failed(2, 'no such column: a');
  assert.deepEqual([shown.get('done').length, lines(shown.get('failed')), lines(shown.get('frame')), shown.get('running'), editor.selection.start.line, errors.length], [10, ['10:0'], ['10:0'], [], 10, 1]);
  run(11);
  marks.undone(document);
  assert.deepEqual([shown.get('done'), shown.get('failed'), shown.get('time'), lines(shown.get('frame'))], [[], [], [], ['20:0']]);
  const last = marks.begin(document, ranges[21]);
  marks.clear(document);
  assert.deepEqual([...shown.values()].map(list => list.length), [0, 0, 0, 0, 0, 0]);
  // Nothing of the run comes back, neither from the timer nor from the statement that was still running.
  const before = calls.length;
  last.done(5);
  await delay(150);
  assert.equal(calls.length, before);
  // An editor that shows the console later gets all of it.
  run(0);
  const other = new Map();
  vscode.window.visibleTextEditors = [{ document, setDecorations: (type, list) => other.set(type.name, list.length) }];
  marks.redraw();
  assert.deepEqual([...other].sort(), [['done', 10], ['failed', 0], ['frame', 1], ['held', 0], ['running', 0], ['time', 10]]);
  marks.dispose();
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

test('the desktop is told the lines with a check mark or an error, also while another tab hides the console', async () => {
  const told = [], { document, shown, vscode, marks } = fixture(sample, { showMarks: value => told.push(value) }), text = sample;
  const { marks: ranges } = resolveQueryExecution({ text, caretOffset: 0, selectionStart: 0, selectionEnd: text.length, dialect: 'sqlite' });
  marks.begin(document, ranges[0]).done(3); marks.begin(document, ranges[1]).done(4); await until(() => told.at(-1).done.length === 2);
  assert.deepEqual(told.at(-1), { resource: 'file:/console.sql', done: [0, 1], failed: [], held: [] });
  marks.begin(document, ranges[2]).failed(5, 'no such table');
  assert.deepEqual(told.at(-1), { resource: 'file:/console.sql', done: [0], failed: [1], held: [] }, 'a line with a refused statement has the error alone');
  assert.deepEqual([shown.has('done'), shown.get('time').length], [false, 2]);
  vscode.window.visibleTextEditors = []; marks.clear(document);
  assert.deepEqual(told.at(-1), { resource: 'file:/console.sql', done: [], failed: [], held: [] });
});

test('a statement that a read-only source was not sent has a mark of its own, and is known until the text changes', () => {
  const { document, shown, errors, marks } = fixture(), { marks: ranges } = resolveQueryExecution({ text: sample, caretOffset: 0, selectionStart: 0, selectionEnd: sample.length, dialect: 'sqlite' });
  document.version = 1;
  marks.begin(document, ranges[1]).done(2); marks.begin(document, ranges[2]).failed(undefined, 'read-only', { sql: 'select * from nowhere' });
  assert.deepEqual([lines(shown.get('held')), shown.get('failed') ?? [], shown.get('done')], [['1:21'], [], []], 'its line has the warning alone');
  assert.deepEqual(errors.at(-1), { resource: 'file:/console.sql', message: 'read-only', isHeld: true });
  assert.deepEqual([marks.heldIn(document).sql, marks.heldIn(document).range], ['select * from nowhere', ranges[2]]);
  document.version = 2; assert.equal(marks.heldIn(document), undefined);
  document.version = 1; marks.begin(document, ranges[2]).failed(3, 'no such table'); assert.equal(marks.heldIn(document), undefined, 'only the last one');
});

test('the workbench draws those lines on the text of the console', () => {
  const commands = new Map(), module_ = { exports: {} }, code = require('esbuild').buildSync({ entryPoints: [require('node:path').join(__dirname, '../desktop/workbench/rocketbrainConsoleMarks.ts')], bundle: true, write: false, format: 'cjs', platform: 'node',
    external: ['../../editor/*', '../../platform/*'] }).outputFiles[0].text;
  new Function('module', 'exports', 'require', code)(module_, module_.exports, name => /commands\.js$/.test(name) ? { CommandsRegistry: { registerCommand: (id, run) => commands.set(id, run) } } : { IModelService: 'models' });
  const calls = [], model = { uri: 'file:/console.sql', getLineCount: () => 3, deltaDecorations: (old, next) => { calls.push([old, next.map(item => [item.range.startLineNumber, item.options.linesDecorationsClassName])]); return next.map((_, at) => `d${calls.length}${at}`); } };
  const run = request => commands.get('rocketbrain.desktop.consoleMarks')({ get: () => ({ getModels: () => [model] }) }, request);
  assert.equal(run({ resource: 'file:/console.sql', done: [0, 0, 2, 7, 'x'], failed: [1] }), true);
  assert.equal(run({ resource: 'file:/console.sql', done: [], failed: [] }), true);
  assert.deepEqual(calls, [[[], [[1, 'rb-console-mark rb-console-mark-done'], [3, 'rb-console-mark rb-console-mark-done'], [2, 'rb-console-mark rb-console-mark-failed']]], [['d10', 'd11', 'd12'], []]]);
  assert.deepEqual([run({ resource: 'file:/other.sql', done: [0] }), run()], [false, false]);
});
