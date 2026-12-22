'use strict';

// File > New of the Database mode main menu has the rows of the Database Explorer row when that tree had the focus last, as
// DataGrip 2026.3 showed on 2026-12-22 (docs/desktop-04720-new-from-explorer.md), and the rows of the caret otherwise.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
const line = source.split('\n').find(text => text.startsWith('export const datagripMainMenuSpec'));
const spec = JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1));
const rows = spec.find(menu => menu.title === 'File').items.find(row => row.t === 'New').s;

// The part of the context key language these rows use: && || ! ( ) == != =~ /re/ and a bare key.
function holds(condition, keys) {
  const tokens = condition.match(/\/(?:\\.|[^/])+\/|&&|\|\||==|!=|=~|[!()]|[\w.$-]+/gu);
  let at = 0;
  const peek = () => tokens[at], take = () => tokens[at++];
  const value = key => keys[key] ?? '';
  function primary() {
    if (peek() === '!') { take(); return !primary(); }
    if (peek() === '(') { take(); const result = or(); assert.equal(take(), ')'); return result; }
    const key = take();
    if (peek() === '==') { take(); return String(value(key)) === take(); }
    if (peek() === '!=') { take(); return String(value(key)) !== take(); }
    if (peek() === '=~') { take(); const literal = take(); return new RegExp(literal.slice(1, -1), 'u').test(String(value(key))); }
    return Boolean(value(key));
  }
  function and() { let result = primary(); while (peek() === '&&') { take(); result = primary() && result; } return result; }
  function or() { let result = and(); while (peek() === '||') { take(); result = and() || result; } return result; }
  const result = or();
  assert.equal(at, tokens.length, condition);
  return result;
}

// The rows that follow the focus, as they show: a row without a command is off (~).
const shown = keys => rows.filter(row => row !== '-' && /^rocketbrain\.lastPlace /u.test(row.w ?? '') && holds(row.w, keys))
  .map(row => (row.c ? '' : '~') + row.t).join(', ');
const tree = (place, row = 'other') => ({ 'rocketbrain.lastPlace': 'databases', 'rocketbrain.databaseTreePlace': place, 'rocketbrain.databaseTreeRow': row, editorIsOpen: true });
const sqliteTable = 'Query Console, Query File…, Column, Index, Table, View, ~Virtual Column, ~Virtual Foreign Key, ~Virtual View';
const mysqlTable = 'Query Console, Query File…, Column, Unique Key, Foreign Key, Index, Check, Trigger, Table, View, ~Sequence, Schema, ~User, ~Role, ~Virtual Column, ~Virtual Foreign Key, ~Virtual View';

test('after Database Explorer, File > New has the rows of the chosen row', () => {
  for (const place of ['sqlite.table', 'sqlite.columns', 'sqlite.column', 'sqlite.keys', 'sqlite.key']) assert.equal(shown(tree(place)), sqliteTable, place);
  for (const place of ['sqlite.schema', 'sqlite.tables']) assert.equal(shown(tree(place)), 'Query Console, Query File…, Table, View, ~Virtual View', place);
  assert.equal(shown(tree('sqlite.views')), 'Query Console, Query File…, View, Table, ~Virtual View');
  assert.equal(shown(tree('sqlite.view')), 'Query Console, Query File…, View, Table, ~Virtual Column, ~Virtual Foreign Key, ~Virtual View');
  for (const place of ['mysql.table', 'mysql.columns']) assert.equal(shown(tree(place)), mysqlTable, place);
  for (const place of ['mysql.schema', 'mysql.tables']) assert.equal(shown(tree(place)), 'Query Console, Query File…, Table, View, ~Sequence, Schema, ~User, ~Role, ~Virtual View', place);
});

test('a data source, a folder of data sources and a row without objects have their own rows', () => {
  assert.equal(shown(tree('', 'source')), 'Query Console, Query File…, ~Virtual View, ~Folder');
  assert.equal(shown(tree('', 'folder')), 'Folder');
  assert.equal(shown(tree('', 'other')), 'Query Console, Query File…');
});

test('the row of its own kind comes first, as in the context menu of the tree', () => {
  assert.match(shown(tree('mysql.keys')), /^Query Console, Query File…, Unique Key, Column, Foreign Key, Index,/u);
  assert.match(shown(tree('mysql.foreignKey')), /^Query Console, Query File…, Foreign Key, Column, Unique Key, Index,/u);
  assert.match(shown(tree('sqlite.indexes')), /^Query Console, Query File…, Index, Column, Table,/u);
  assert.match(shown(tree('mysql.triggers')), /^Query Console, Query File…, Trigger, Column, Unique Key, Foreign Key, Index, Check, Table,/u);
});

test('rows that change nothing stay off below a read-only or another engine’s row', () => {
  assert.equal(shown(tree('sqlite.table.fixed')), 'Query Console, Query File…, Column, Index, Table, View, ~Virtual Column, ~Virtual Foreign Key, ~Virtual View');
  const fixed = rows.filter(row => row !== '-' && /databaseTreePlace/u.test(row.w ?? '') && row.c);
  for (const row of fixed) assert.equal(holds(row.e, tree('sqlite.table.fixed')), false, row.t);
  for (const row of fixed) assert.equal(holds(row.e, tree('jdbc.table')), false, row.t);
  for (const row of fixed) assert.equal(holds(row.e, tree('sqlite.table')), true, row.t);
});

test('after the editor, File > New keeps the rows of the caret and none of the tree', () => {
  const editor = at => ({ 'rocketbrain.lastPlace': 'editor', 'rocketbrain.databaseTreePlace': 'mysql.table', 'rocketbrain.databaseTreeRow': 'other', editorIsOpen: true, 'rocketbrain.sql.modifyAtCaret': at });
  assert.equal(shown(editor('table')), sqliteTable);
  assert.equal(shown(editor('view')), 'Query Console, Query File…, View, Table, ~Virtual Column, ~Virtual Foreign Key, ~Virtual View');
  assert.equal(shown(editor('')), 'Query Console, Query File…');
  assert.equal(shown({ ...editor(''), 'rocketbrain.sqlToolbarDataSource': true }), 'Query Console, Query File…, ~Virtual View');
});
