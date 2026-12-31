'use strict';

// Editor > General > Editor Tabs > Database: the texts of the tabs of tables, views and routines, as DataGrip 2026.3 writes them
// (docs/desktop-05510-editor-tabs.md, src/db/object-tab-names.js, src/db/editor-tab-names.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { definitionObject, objectTabNames, objectTabSettings, shortened } = require('../src/db/object-tab-names');
const { registerEditorTabNames, tabName } = require('../src/db/editor-tab-names');

const table = (name, schema = 'inventory', source = 'Books') => ({ source, schema, name });

test('a name alone is shortened from 21 characters on, a qualified one from 37', () => {
  const plain = name => objectTabNames([table(name)])[0], whole = name => objectTabNames([table(name)], { qualified: true })[0];
  assert.equal(plain('stock'), 'stock'); assert.equal(whole('stock'), 'inventory.stock');
  assert.equal(plain('x20_abcdefghijklmnop'), 'x20_abcdefghijklmnop'); assert.equal(plain('x21_abcdefghijklmnopq'), 'x21_abcde…hijklmnopq');
  // The schema and its point count: 36 characters stay.
  assert.equal(whole('x26_abcdefghijklmnopqrstuv'), 'inventory.x26_abcdefghijklmnopqrstuv'); assert.equal(whole('x27_abcdefghijklmnopqrstuvw'), 'inventory.x27_abcd…opqrstuvw');
  assert.deepEqual(objectTabNames([table('x27_abcdefghijklmnopqrstuvw')], { qualified: true, short: false }), ['inventory.x27_abcdefghijklmnopqrstuvw']);
  assert.equal(shortened('a_rather_long_name_of_books_551', 25), 'a_rather_lon…of_books_551'); assert.equal(shortened('😀'.repeat(21), 20), '😀'.repeat(9) + '…' + '😀'.repeat(10));
});

test('two open objects of one name in one source are qualified, the others are not', () => {
  const open = [table('stock'), table('stock', 'second'), table('trees'), table('stock', 'main', 'Other')];
  assert.deepEqual(objectTabNames(open), ['inventory.stock', 'second.stock', 'trees', 'stock']);
  assert.deepEqual(objectTabNames(open, { sources: 2 }), ['inventory.stock [Books]', 'second.stock [Books]', 'trees [Books]', 'stock [Other]']);
  // The table and its definition are one object.
  assert.deepEqual(objectTabNames([table('stock'), { ...table('stock'), mark: ' (DDL)' }]), ['stock', 'stock (DDL)']);
  assert.deepEqual(objectTabNames([{ source: 'File', schema: '', name: 'crate' }], { qualified: true }), ['crate']);
});

const uri = (path, query = 'rbDdlProfile=Books', scheme = 'rocketbrain-object-source') => ({ scheme, path, query, fragment: 'one', toString: () => `${scheme}:${path}?${query}#one` });

test('the address of a definition says what it is of', () => {
  assert.deepEqual(definitionObject(uri('/Database/Books/inventory/tables/stock')), { source: 'Books', schema: 'inventory', name: 'stock', mark: ' (DDL)' });
  assert.deepEqual(definitionObject(uri('/Database/Books/inventory/routines/add_stock', undefined, 'rocketbrain-object-edit')), { source: 'Books', schema: 'inventory', name: 'add_stock', mark: '' });
  assert.equal(definitionObject(uri('/Database/Books/inventory/users/reader')).schema, '');
  // A trigger has a source where it can be changed.
  const marks = ['/Database/Books/shop/triggers/guard', '/Database/Books/shop/sequences/ticket', '/Database/Books/shop/types/size'].map(path => definitionObject(uri(path)).mark); assert.deepEqual([...marks, definitionObject(uri('/Database/Books/shop/triggers/guard', undefined, 'rocketbrain-object-edit')).mark], [' (DDL)', ' (DDL)', ' (DDL)', '']);
  for (const other of [uri('/Database/Books/inventory/tables/stock', ''), uri('/Database/Books/stock'), uri('/Database/Books/inventory/tables/stock', undefined, 'file'), undefined]) assert.equal(definitionObject(other), undefined);
});

/** The names of an open window: two tables of the data source, a definition and a console. */
function windowOf({ sources = 1, settings = {} } = {}) {
  const ran = [], titles = new Map(), listeners = [], sourceListeners = new Set(), state = { sources, settings, tables: [{ id: 7, ...table('stock') }, { id: 8, ...table('a_table_with_a_long_name') }] };
  const definition = uri('/Database/Books/inventory/routines/add_stock'), console_ = { scheme: 'file', path: '/c:/console.sql', toString: () => 'file:///c%3A/console.sql' }, tabs = [definition, console_].map(value => ({ input: { uri: value } }));
  const vscode = { window: { tabGroups: { all: [{ tabs }], onDidChangeTabs: () => ({ dispose() {} }) } }, commands: { executeCommand: async (id, value) => { ran.push([id, value]); return true; } },
    workspace: { getConfiguration: () => ({ get: (key, fallback) => state.settings[key] ?? fallback }), onDidChangeConfiguration: listener => (listeners.push(listener), { dispose() {} }) } };
  const names = registerEditorTabNames(vscode, { desktop: true, sourceCount: () => { if (state.sources === 'unknown') throw Error('not read yet'); return state.sources; }, onDidChangeSources: listener => (sourceListeners.add(listener), { dispose: () => sourceListeners.delete(listener) }), describe: value => value === console_ ? { kind: 'console', fileName: 'console.sql', dataSource: 'a_rather_long_name_of_books_551' } : undefined,
    tables: { list: () => state.tables, title: (id, text) => titles.set(id, text) } });
  const settle = () => new Promise(resolve => setTimeout(resolve, 80)), last = id => ran.filter(item => item[0] === id).at(-1)?.[1];
  return { state, titles, names, ran, settle, sourceListeners, change: async key => { for (const listener of listeners) listener({ affectsConfiguration: asked => key === asked || key.startsWith(asked + '.') }); await settle(); },
    texts: () => last('rocketbrain.desktop.editorTabNames').map(item => item[1]), tips: () => last('rocketbrain.desktop.tableTabTips') };
}

test('tables, definitions and consoles get their texts, again when a setting changes', async t => {
  const w = windowOf(); t.after(() => w.names.dispose()); await w.settle();
  assert.deepEqual([...w.titles], [[7, 'stock'], [8, 'a_table_w…_long_name']]); assert.deepEqual(w.texts(), ['add_stock', 'console [a_rather_lon…of_books_551]']);
  // The pointer over a shortened table tells the whole name.
  assert.deepEqual(w.tips(), [['a_table_w…_long_name', 'a_table_with_a_long_name']]);
  w.state.settings = { 'editorTabs.qualifiedNames': true }; await w.change('rocketbrain.database.editorTabs.qualifiedNames');
  assert.deepEqual([...w.titles], [[7, 'inventory.stock'], [8, 'inventory.a_table_with_a_long_name']]); assert.deepEqual([w.texts()[0], w.tips()], ['inventory.add_stock', []]);
  w.state.settings = { 'editorTabs.shortenNames': false }; await w.change('rocketbrain.database.editorTabs.shortenNames');
  assert.deepEqual([...w.titles], [[7, 'stock'], [8, 'a_table_with_a_long_name']]); assert.deepEqual(w.texts(), ['add_stock', 'console [a_rather_long_name_of_books_551]']);
});

test('the source stands behind the name as soon as the project has two, or while their number is not known', async t => {
  const w = windowOf(); t.after(() => w.names.dispose()); await w.settle(); assert.equal(w.titles.get(7), 'stock');
  for (const sources of [2, 'unknown']) { w.state.sources = sources; w.names.refresh(); await w.settle(); assert.equal(w.titles.get(7), 'stock [Books]'); assert.equal(w.texts()[0], 'add_stock [Books]'); }
  // A data source that comes or goes changes the names without anything else.
  for (const [sources, text] of [[1, 'stock'], [2, 'stock [Books]']]) { w.state.sources = sources; for (const listener of w.sourceListeners) listener(); await w.settle(); assert.equal(w.titles.get(7), text); }
  w.names.dispose(); assert.equal(w.sourceListeners.size, 0);
  w.state.sources = 1; assert.equal(w.names.titleOf({ id: 9, ...table('stock', 'second') }), 'second.stock'); assert.equal(w.names.titleOf({ id: 9, ...table('trees') }), 'trees');
  assert.equal(w.names.titleOf({ id: 7, ...table('stock') }), 'stock', 'a tab is not the other object of its own name');
});

test('the template of a console keeps its name whole and shortens the source alone', () => {
  const file = { kind: 'console', fileName: 'a_console_with_a_long_name.sql', dataSource: 'a_rather_long_name_of_books_551', database: 'inventory' };
  assert.equal(tabName(file, '$NAME$ [$DATASOURCE$]', true, true), 'a_console_with_a_long_name [a_rather_lon…of_books_551]'); assert.equal(tabName(file, '$NAME$ [$DATASOURCE$]', true), 'a_console_with_a_long_name [a_rather_long_name_of_books_551]');
  assert.deepEqual(objectTabSettings({}), { qualified: false, short: true });
});
