'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareSubqueryAsCte } = require('../src/db/sql-subquery-cte');

// The caret three characters into the first place the marker is found.
const at = (sql, marker, options) => {
  const caret = sql.indexOf(marker) + 3;
  return prepareSubqueryAsCte(sql, { start: caret, end: caret }, options);
};
const result = (sql, marker, options) => { const prepared = at(sql, marker, options); return prepared.plan(prepared.name).preview; };

test('a derived table becomes a CTE named after its alias, put before the SELECT, and the alias goes', () => {
  assert.equal(result('select tray.total\nfrom (select 6 * 7 as total) tray;\n', 'select 6'),
    'with tray as (select 6 * 7 as total)\nselect tray.total\nfrom tray;\n');
  assert.equal(result('select * from (select 9 as n) as nine;', 'select 9'), 'with nine as (select 9 as n)\nselect * from nine;');
  assert.equal(result('select l.v, r.w\nfrom (select 1 as v) l\njoin (select 2 as w) r on l.v < r.w;', 'select 2'),
    'with r as (select 2 as w)\nselect l.v, r.w\nfrom (select 1 as v) l\njoin r on l.v < r.w;');
  assert.equal(result('select * from (select 1 as shelf) shelf;', 'select 1'), 'with shelf as (select 1 as shelf)\nselect * from shelf;');
});

test('a subquery without an alias is named after the initials of its tables and columns', () => {
  const cases = [
    ['select * from (select title from book);', 'select title', 'bt'],
    ['select * from shelf where shelf.id in (select id from bin);', 'select id', 'bi'],
    ['select * from shelf where shelf.id in (select bin.shelf_id from bin where bin.size > 2);', 'select bin', 'bsi'],
    ['select * from (select bin_id from bin);', 'select bin_id', 'bbi'],
    ['select * from (select count(*) from bin);', 'select count', 'bc'],
    ['select * from (select id as code from bin);', 'select id', 'bc'],
    ['select * from (select x from tall_red_boxes);', 'select x', 'trbx'],
    ['select * from (select s.id from bin s);', 'select s.id', 'si'],
    ['select * from (select id from bin, shelf);', 'select id', 'bsi'],
    ['select * from (select shortName from binItems);', 'select shortName', 'bIsN'],
    ['select * from (select id, title from book);', 'select id', 'it'],
    ['select * from (select 1 from bin);', 'select 1', 'b'],
  ];
  for (const [sql, marker, name] of cases) assert.equal(at(sql, marker).name, name, sql);
});

test('IN, EXISTS, a comparison and a select-list subquery give way to the name as DataGrip writes it', () => {
  assert.equal(result('select * from shelf where shelf.id in (select id from bin);', 'select id'),
    'with bi as (select id from bin)\nselect * from shelf where shelf.id in bi;');
  assert.equal(result('select * from shelf where exists (select 1 from bin where bin.id = shelf.id);', 'select 1'),
    'with b as (select 1 from bin where bin.id = shelf.id)\nselect * from shelf where exists (b);');
  assert.equal(result('select * from shelf where shelf.size = (select max(size) from shelf);', 'select max'),
    'with sm as (select max(size) from shelf)\nselect * from shelf where shelf.size = sm;');
  assert.equal(result('select (select min(size) from bin) as least;', 'select min'), 'with least as (select min(size) from bin)\nselect least;');
});

test('a nested subquery joins the query that holds it, and a query with a WITH gets one more CTE', () => {
  assert.equal(result('select * from (select * from (select 1 as q) deep) outside;', 'select 1'),
    'select * from (with deep as (select 1 as q)\nselect * from deep) outside;');
  assert.equal(result('with one as (select 1 as k)\nselect * from one, (select 2 as m) two;', 'select 2'),
    'with one as (select 1 as k), two as (select 2 as m)\nselect * from one, two;');
  assert.equal(result('with recursive one (k) as (select 1)\nselect * from one, (select 2 as m) two;', 'select 2'),
    'with recursive one (k) as (select 1), two as (select 2 as m)\nselect * from one, two;');
});

test('the subquery keeps its own lines and only the statement at the caret changes', () => {
  assert.equal(result('select *\nfrom shelf\nwhere shelf.id in (select bin_id\n                   from bin)\norder by shelf.id;', 'select bin_id'),
    'with bbi as (select bin_id\n                   from bin)\nselect *\nfrom shelf\nwhere shelf.id in bbi\norder by shelf.id;');
  assert.equal(result('select 1;\nselect * from (select 2 as two) t;\nselect 3;', 'select 2'),
    'select 1;\nwith t as (select 2 as two)\nselect * from t;\nselect 3;');
});

test('"with" and "as" are lower case unless the SQL formatter writes keywords in upper case', () => {
  assert.equal(result('SELECT * FROM (SELECT TITLE FROM BOOK) B;', 'SELECT TITLE'), 'with B as (SELECT TITLE FROM BOOK)\nSELECT * FROM B;');
  assert.equal(result('select * from (select 1 as v) t;', 'select 1', { keywordCase: 'upper' }), 'WITH t AS (select 1 as v)\nselect * from t;');
});

test('a new name replaces the CTE, the reference and the qualifiers that named the alias', () => {
  const sql = 'select tray.total, tray.total + 1\nfrom (select 6 * 7 as total) tray\nwhere tray.total > 0;\n';
  const prepared = at(sql, 'select 6');
  assert.equal(prepared.plan('qw').preview, 'with qw as (select 6 * 7 as total)\nselect qw.total, qw.total + 1\nfrom qw\nwhere qw.total > 0;\n');
  assert.deepEqual(prepared.segments().filter(part => part.name).length, 5);
  assert.equal(prepared.start, 0);
  assert.equal(prepared.end, sql.lastIndexOf('tray.') + 4);
  for (const name of ['a b', 'select', 'x'.repeat(65), '']) assert.throws(() => prepared.plan(name));
});

test('a selection inside the subquery works like the caret; outside a parenthesized SELECT nothing is offered', () => {
  const sql = 'select * from (select 4 as four) f;';
  const inner = sql.indexOf('select 4');
  assert.equal(prepareSubqueryAsCte(sql, { start: inner, end: sql.indexOf(') f') }).name, 'f');
  for (const [source, marker] of [
    ['select * from bin;', 'from'],
    ['select * from bin where id in (1, 2);', '1, 2'],
    ['update bin set size = (select 1 from shelf);', 'select 1'],
    ['select * from (select 1 as v /* open', 'select 1'],
    ["select * from (select 'open) t", 'select'],
  ]) assert.equal(at(source, marker), null, source);
  assert.equal(prepareSubqueryAsCte(sql, { start: 2, end: 1 }), null);
  assert.equal(prepareSubqueryAsCte('x'.repeat(300 * 1024), { start: 0, end: 0 }), null);
});

test('the Refactor rows run the command, which is on only with the caret at a subquery', () => {
  const fs = require('node:fs'), path = require('node:path');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const command = pkg.contributes.commands.find(item => item.command === 'rocketbrain.sql.extractSubqueryAsCte');
  assert.equal(command.title, 'Subquery as CTE');
  assert.match(command.enablement, /&& rocketbrain\.sql\.subqueryAtCaret$/u);
  const menu = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
  assert.equal(menu.split('{"t":"Subquery as CTE"').length - 1, 2, 'the main menu row and the editor menu row');
  // The main menu finds the row the title bar registers under the same title, which has no condition: the row brings its own (installed 0.477.0).
  assert.ok(menu.includes('{"t":"Subquery as CTE","w":"editor","c":"rocketbrain.sql.extractSubqueryAsCte","e":"rocketbrain.sql.subqueryAtCaret"}'));
  assert.ok(menu.includes('{"t":"Subquery as CTE","c":"rocketbrain.sql.extractSubqueryAsCte"}'));
});

test('the editor gets one placeholder in every place of the name, with the name offered as its choice', async () => {
  const { registerSqlRefactorings, SUBQUERY_AT_CARET, INLINE_AT_CARET } = require('../src/db/sql-refactoring-vscode');
  const text = 'select tray.total\nfrom (select 6 * 7 as total) tray;\n';
  const offsetAt = position => text.split('\n').slice(0, position.line).reduce((sum, line) => sum + line.length + 1, 0) + position.character;
  const positionAt = offset => { const lines = text.slice(0, offset).split('\n'); return { line: lines.length - 1, character: lines.at(-1).length }; };
  const caret = positionAt(text.indexOf('select 6') + 2);
  const selection = { start: caret, end: caret, active: caret, isEqual: other => other === selection };
  const document = { uri: { scheme: 'file', toString: () => 'file:///q.sql' }, languageId: 'sql', isClosed: false, version: 1,
    getText: () => text, offsetAt, positionAt };
  const inserted = [], context = [], commands = {}, listeners = [];
  class SnippetString {
    constructor() { this.parts = []; }
    appendText(value) { this.parts.push(['text', value]); return this; }
    appendChoice(values, number) { this.parts.push(['choice', values, number]); return this; }
    appendTabstop(number) { this.parts.push(['tabstop', number]); return this; }
  }
  const editor = { document, selection, selections: [selection],
    insertSnippet: async (snippet, range, options) => { inserted.push({ parts: snippet.parts, range, options }); return true; } };
  const vscode = {
    SnippetString, Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    Selection: class { constructor(start, end) { this.start = start; this.end = end; this.active = end; } },
    window: { activeTextEditor: editor, onDidChangeTextEditorSelection: listener => { listeners.push(listener); return { dispose() {} }; },
      onDidChangeActiveTextEditor: () => ({ dispose() {} }), showErrorMessage: message => { throw Error(message); } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (key, fallback) => fallback }), getWorkspaceFolder: () => undefined },
    commands: { registerCommand: (id, run) => { commands[id] = run; return { dispose() {} }; },
      executeCommand: async (id, key, value) => { if (id === 'setContext') context.push([key, value]); } },
  };
  const sqlAnalysis = { virtualActive: () => false, snapshot: () => ({ dialect: 'sqlite' }) };
  const refactorings = registerSqlRefactorings(vscode, { database: { liveCatalogIdentity: () => ({}) }, sqlAnalysis });
  try {
    assert.deepEqual(context, [['rocketbrain.sql.caretDialect', 'genericsql'], [SUBQUERY_AT_CARET, true], ['rocketbrain.sql.statementAtCaret', true]]);
    const answer = await commands['rocketbrain.sql.extractSubqueryAsCte']();
    assert.deepEqual(answer, { status: 'applied', name: 'tray' });
    const [{ parts, range, options }] = inserted;
    assert.deepEqual(parts, [['text', 'with '], ['choice', ['tray'], 1], ['tabstop', 0], ['text', ' as (select 6 * 7 as total)\n'],
      ['text', 'select '], ['tabstop', 1], ['text', '.total\nfrom '], ['tabstop', 1]]);
    assert.deepEqual([offsetAt(range.start), offsetAt(range.end)], [0, text.indexOf(';')]);
    assert.deepEqual(options, { undoStopBefore: true, undoStopAfter: true, keepWhitespace: true });
    editor.selection = editor.selections[0] = { ...selection, start: positionAt(2), end: positionAt(2), active: positionAt(2) };
    listeners[0]();
    assert.deepEqual(context.filter(([name]) => name === SUBQUERY_AT_CARET).at(-1), [SUBQUERY_AT_CARET, false]);
    // A right-click asks for the keys of the place it put the caret before the selection event says so.
    const inside = positionAt(text.indexOf('select 6') + 1), alias = positionAt(text.lastIndexOf('tray') + 1);
    assert.equal(await commands['rocketbrain.sql.caretKeys']({ uri: 'file:///q.sql', ...inside }), true);
    assert.deepEqual(context.filter(([name]) => name === SUBQUERY_AT_CARET).at(-1), [SUBQUERY_AT_CARET, true]);
    assert.equal(await commands['rocketbrain.sql.caretKeys']({ uri: 'file:///q.sql', ...alias }), true);
    assert.deepEqual(context.filter(([name]) => name === SUBQUERY_AT_CARET).at(-1), [SUBQUERY_AT_CARET, false]);
    assert.ok(!context.some(([name]) => name === INLINE_AT_CARET), 'a subquery alias is not inlined');
    assert.equal(await commands['rocketbrain.sql.caretKeys']({ uri: 'file:///other.sql', ...inside }), false, 'only the editor in front');
  } finally { refactorings.dispose(); }
});
