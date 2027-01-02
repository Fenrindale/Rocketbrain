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
  const value = key => key === 'true' ? true : key === 'false' ? false : keys[key] ?? '';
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
const sqliteTable = 'Query Console, Query File…, Column, Index, Table, View, Virtual Column, Virtual Foreign Key, Virtual View';
// The rows of the caret of an editor make nothing virtual.
const atCaret = text => text.replaceAll('Virtual', '~Virtual');
const mysqlTable = 'Query Console, Query File…, Column, Unique Key, Foreign Key, Index, Check, Trigger, Table, View, ~Sequence, Schema, ~User, ~Role, Virtual Column, Virtual Foreign Key, Virtual View';

test('after Database Explorer, File > New has the rows of the chosen row', () => {
  for (const place of ['sqlite.table', 'sqlite.columns', 'sqlite.column', 'sqlite.keys', 'sqlite.key']) assert.equal(shown(tree(place)), sqliteTable, place);
  for (const place of ['sqlite.schema', 'sqlite.tables']) assert.equal(shown(tree(place)), 'Query Console, Query File…, Table, View, Virtual View', place);
  assert.equal(shown(tree('sqlite.views')), 'Query Console, Query File…, View, Table, Virtual View');
  assert.equal(shown(tree('sqlite.view')), 'Query Console, Query File…, View, Table, Virtual Column, Virtual Foreign Key, Virtual View');
  for (const place of ['virtual-keys.one', 'virtual-column.external']) assert.equal(shown(tree(place)), 'Query Console, Query File…, Table, View, Virtual Column, Virtual Foreign Key, Virtual View', place);
  for (const place of ['virtual-view', 'virtual-views.one']) assert.equal(shown(tree(place)), 'Query Console, Query File…, Table, View, Virtual View', place);
  // A virtual row is none of the server's: Table and View are off there.
  for (const row of rows.filter(row => row !== '-' && ['Table', 'View'].includes(row.t) && /databaseTreePlace/u.test(row.e ?? ''))) assert.equal(holds(row.e, tree('virtual-key')), false, row.t);
  for (const place of ['mysql.table', 'mysql.columns']) assert.equal(shown(tree(place)), mysqlTable, place);
  for (const place of ['mysql.schema', 'mysql.tables']) assert.equal(shown(tree(place)), 'Query Console, Query File…, Table, View, ~Sequence, Schema, ~User, ~Role, Virtual View', place);
});

test('a data source, a folder of data sources and a row without objects have their own rows', () => {
  assert.equal(shown(tree('', 'source')), 'Query Console, Query File…, Virtual View, ~Folder');
  // A source has no schema to put it in. DataGrip makes it in the current one.
  const source = rows.find(row => row !== '-' && row.t === 'Virtual View' && row.c); assert.equal(holds(source.e, tree('', 'source')), false);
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
  assert.equal(shown(tree('sqlite.table.fixed')), 'Query Console, Query File…, Column, Index, Table, View, Virtual Column, Virtual Foreign Key, Virtual View');
  const made = rows.filter(row => row !== '-' && /databaseTreePlace/u.test(row.w ?? '') && row.c), virtual = made.filter(row => row.t.startsWith('Virtual')), fixed = made.filter(row => !virtual.includes(row));
  // What is virtual changes a file of the project and nothing of the source.
  for (const value of ['sqlite.table.fixed', 'mysql.table.guarded', 'jdbc.table']) assert.deepEqual(virtual.map(row => [row.t, holds(row.e, tree(value))]), [['Virtual Column', true], ['Virtual Foreign Key', true], ['Virtual View', true]], value);
  for (const row of fixed) assert.equal(holds(row.e, tree('sqlite.table.fixed')), false, row.t);
  for (const row of fixed) assert.equal(holds(row.e, tree('jdbc.table')), false, row.t);
  for (const row of fixed) assert.equal(holds(row.e, tree('sqlite.table')), row.t !== 'Materialized View', row.t);
  // A source that is read-only by its options takes nothing new either.
  for (const value of ['sqlite.table.guarded', 'mysql.table.guarded', 'jdbc.table.postgresql.guarded']) for (const row of fixed) assert.equal(holds(row.e, tree(value)), false, `${value} ${row.t}`);
});

test('after the editor, File > New keeps the rows of the caret and none of the tree', () => {
  const editor = at => ({ 'rocketbrain.lastPlace': 'editor', 'rocketbrain.databaseTreePlace': 'mysql.table', 'rocketbrain.databaseTreeRow': 'other', editorIsOpen: true, 'rocketbrain.sql.modifyAtCaret': at });
  assert.equal(shown(editor('table')), atCaret(sqliteTable));
  assert.equal(shown(editor('view')), 'Query Console, Query File…, View, Table, ~Virtual Column, ~Virtual Foreign Key, ~Virtual View');
  assert.equal(shown(editor('')), 'Query Console, Query File…');
  assert.equal(shown({ ...editor(''), 'rocketbrain.sqlToolbarDataSource': true }), 'Query Console, Query File…, ~Virtual View');
});

// The New popups of Database Explorer (docs/desktop-04730-explorer-new-popup.md): Alt+Insert and the toolbar's New.
const { buildSync } = require('esbuild');
const bundled = (() => {
  const code = buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainDatabaseTreeMenu.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vs/*'] }).outputFiles[0].text;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  return module.exports;
})();
// As the workbench asks: the toolbar's popup does not ask where the focus was last.
const popup = (keys, toolbar = false) => bundled.databaseNewList(rows, condition => holds(toolbar ? condition.replace(/rocketbrain\.lastPlace == databases/gu, 'true')
  .replace(/rocketbrain\.lastPlace != databases/gu, 'false') : condition, keys), toolbar);
const drawn = list => list.rows.map(row => `${row.separator ? '| ' : ''}${row.disabled ? '~' : ''}${row.label}${row.rows ? '>' : ''}`).join(', ');
const sources = 'Data Source>, Data Source from Cloud Provider>, Data Source Templates, Workspace Data Source, Data Source from File/Folder, Data Source from URL, DDL Data Source';

test('below PostgreSQL, Oracle, SQL Server and H2 File > New has the rows of New in the menu of the row', () => {
  const menus = new Map(bundled.databaseTreeMenus([]).map(menu => [menu.place, menu])); let count = 0;
  const own = place => menus.get(place).items[0].s.filter(row => row !== '-' && row.t !== 'Driver').map(row => row.t);
  for (const engine of bundled.treeEngines) {
    for (const place of [...bundled.treePlaces.filter(place => !place.startsWith('routine')), 'materializedViews', 'materializedView']) {
      const isMaterialized = place.startsWith('materialized'); if (isMaterialized && !menus.has(`database-${engine}-${place}`)) continue;
      const value = `jdbc.${isMaterialized ? place.replace('materializedV', 'v') : place}.${engine}${isMaterialized ? '.materialized' : ''}`;
      assert.deepEqual(shown(tree(value)).replaceAll('~', '').split(', '), own(`database-${engine}-${place}`), value); count++;
      // What the menu of a PostgreSQL row makes, File > New makes too. The other engines have no window for it.
      const makes = menus.get(`database-${engine}-${place}`).items[0].s.filter(row => (engine === 'postgresql' || /^Virtual/u.test(row.t)) && /^rocketbrain\.db\.tree\.new(?!Console)/u.test(row.c ?? '')).map(row => [row.t, row.c]);
      assert.deepEqual(rows.filter(row => row !== '-' && /databaseTreePlace/u.test(row.w ?? '') && row.c && holds(row.w, tree(value)) && holds(row.e, tree(value))).map(row => [row.t, row.c]), makes, value);
    }
    for (const place of bundled.namePlaces) { const value = `names-${place}.${engine}`; assert.deepEqual(shown(tree(value)).replaceAll('~', '').split(', '), own(`database-${engine}-${place}`), value); count++;
      for (const row of rows.filter(row => row !== '-' && /databaseTreePlace/u.test(row.w ?? '') && row.c && holds(row.w, tree(value)))) assert.equal(holds(row.e, tree(value)), false, `${value} ${row.t}`); }
  }
  assert.equal(count, 4 * 17 + 4 + 4 * bundled.namePlaces.length);
  // Neither has a row of Server Objects a schema to make a table in.
  for (const row of rows.filter(row => row !== '-' && row.t === 'Table' && row.c === 'rocketbrain.db.tree.newTable')) assert.equal(holds(row.e, tree('server-users')), false);
});

test('Alt+Insert in Database Explorer lists what File > New shows for the chosen row', () => {
  assert.equal(drawn(popup(tree('', 'source'))), `SQL File, | New Scratch File, Query Console, Query File…, | ${sources}, | Create a New Folder, Driver`);
  assert.equal(drawn(popup(tree('', 'ddl'))), `SQL File, | New Scratch File, | ${sources}, | Create a New Folder, Driver`, 'a DDL data source has no console');
  assert.equal(drawn(popup(tree('', 'folder'))), `SQL File, | New Scratch File, | ${sources}, | Create a New Folder, Driver`);
  assert.equal(drawn(popup(tree('sqlite.schema'))), `SQL File, | New Scratch File, Query Console, Query File…, | Table, View, Virtual View, | ${sources}, | Driver`);
  assert.equal(drawn(popup(tree('', 'other'))), `SQL File, | New Scratch File, Query Console, Query File…, | ${sources}, | Driver`);
});

test('the toolbar New lists the consoles of the row, the data source rows, Folder and Driver wherever the focus was', () => {
  const editor = keys => ({ ...keys, 'rocketbrain.lastPlace': 'editor', 'rocketbrain.sql.modifyAtCaret': 'table' });
  assert.equal(drawn(popup(editor(tree('sqlite.schema')), true)), `Query Console, Query File…, | ${sources}, | Folder, Driver`);
  const list = popup(editor(tree('', 'source')), true); assert.equal(drawn(list), `Query Console, Query File…, | ${sources}, | Folder, Driver`);
  assert.deepEqual(list.commands.get(list.rows.find(row => row.label === 'Folder').id), { c: 'rocketbrain.connections.newFolder' });
  assert.equal(drawn(popup(editor(tree('', 'folder')), true)), `${sources}, | Folder, Driver`);
});

test('Alt+Insert makes tables, views and their parts below PostgreSQL', () => {
  const on = value => popup(tree(value)).rows.filter(row => !row.disabled && !row.rows).map(row => row.label).filter(label => /^(?:Table|Materialized View|View|Column|Unique Key|Foreign Key|Index|Check|Trigger|Schema)$/u.test(label));
  assert.deepEqual(on('jdbc.tables.postgresql'), ['Table', 'Materialized View', 'View']); assert.deepEqual(on('jdbc.schema.postgresql'), ['Table', 'Materialized View', 'View']);
  assert.deepEqual(on('jdbc.table.postgresql'), ['Column', 'Unique Key', 'Foreign Key', 'Index', 'Check', 'Table', 'Materialized View', 'View']);
  assert.deepEqual(on('jdbc.view.postgresql.materialized'), ['Materialized View', 'Table', 'View']); assert.deepEqual(on('jdbc.table.oracle'), []); assert.deepEqual(on('names-sequences.postgresql'), []);
  const list = popup(tree('jdbc.tables.postgresql')); assert.deepEqual(list.commands.get(list.rows.find(row => row.label === 'Materialized View').id), { c: 'rocketbrain.db.tree.newMaterializedView' });
});

test('a chosen row runs the command of its row in File > New', () => {
  const list = popup(tree('mysql.table'));
  const id = label => list.rows.find(row => row.label === label).id;
  assert.deepEqual(list.commands.get(id('Table')), { c: 'rocketbrain.db.tree.newTable' });
  assert.deepEqual(list.commands.get(id('Unique Key')), { c: 'rocketbrain.db.tree.newKey' });
  assert.equal(list.rows.some(row => row.label === 'Sequence'), false, 'nothing that cannot be made');
  const engine = list.rows.find(row => row.label === 'Data Source').rows[0];
  assert.deepEqual(list.commands.get(engine.id), { c: 'rocketbrain.desktop.dataSourcesDialog', a: { engine: engine.label } });
  assert(list.rows.every(row => !row.rows || row.rows.every(inner => !inner.rows)), 'one level of rows inside a row');
});
