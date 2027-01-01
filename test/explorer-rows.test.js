'use strict';

// Scroll from Editor of Database Explorer: which row stands for what the editor in front shows (docs/desktop-05790-files-menus.md).
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { SCROLL, createExplorerRows, registerScrollFromEditor } = require('../src/db/explorer-rows');

const link = (row, parent) => { row.parent = parent; for (const child of row.children ?? []) link(child, row); return row; };
const table = (name, schema, kind = 'table') => ({ kind: 'h2-object', label: name, objectTarget: { object: { schema, name, kind } } });
const folder = (label, objectKind, children) => ({ kind: 'source-folder', label, objectKind, children }), schema = (label, children) => ({ kind: 'source-schema', label, schemaName: label, children });
function host({ front, uri, table: tab, trusted = true } = {}) {
  const books = { kind: 'h2-profile', profileId: 'books', label: 'Books', children: [schema('PUBLIC', [folder('tables', 'table', [{ ...folder('a…', undefined, [table('AUTHORS', 'PUBLIC')]), prefixFolder: true }, table('BOOKS', 'PUBLIC')]), folder('views', 'view', [table('RECENT', 'PUBLIC', 'view')])]),
    schema('ARCHIVE', [folder('tables', 'table', [table('BOOKS', 'ARCHIVE')])])] };
  const shop = { kind: 'profile', profileId: 'shop', label: 'Shop', children: [] }, model = { kind: 'ddl-source', ddlSourceId: 'model', label: 'Model', children: [] };
  const rows = [{ kind: 'source-folder', folderPath: 'work', label: 'work', children: [books] }, shop, model].map(row => link(row)), read = [], revealed = [], errors = [], executed = [], view = { visible: true };
  const document = uri && { uri }, database = { databaseExplorerChildren: async row => { read.push(row?.label); return row ? row.children : rows; }, frontTable: () => tab, consoleSourceId: given => given === document ? front : undefined, describeEditorFile: () => undefined,
    sources: { has: id => id === 'shop' }, liveRows: { rowOf: async address => address.name === 'orders' ? { label: 'orders', address } : undefined }, revealDatabaseTreeItem: async row => { if (!view.visible) return false; revealed.push(row); return true; } };
  const dbConnections = { list: () => [{ id: 'shop', profile: { name: 'Shop' } }], liveConsoles: { ofNode: row => row?.kind === 'h2-profile' ? { id: row.profileId } : undefined, ofFile: () => undefined, rows: () => [{ id: 'books', name: 'Books' }, { id: 'twin', name: 'Twin' }, { id: 'twin-2', name: 'Twin' }] },
    ddlSources: { store: { list: () => [{ id: 'model', files: [path.resolve('model')] }] } } };
  const commands = new Map(), vscode = { workspace: { isTrusted: trusted }, window: { activeTextEditor: document && { document }, showErrorMessage: async text => { errors.push(text); } }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, executeCommand: async id => { executed.push(id); view.visible = true; } } };
  const explorer = createExplorerRows(vscode, { database, dbConnections }); registerScrollFromEditor(vscode, explorer);
  return { explorer, database, read, revealed, errors, executed, view, scroll: () => commands.get(SCROLL)(), nameOf: row => row && [row.parent?.parent?.label, row.label].filter(Boolean).join('/') };
}
const file = (...names) => { const fsPath = path.resolve(...names); return { scheme: 'file', fsPath, path: '/' + fsPath.replaceAll('\\', '/'), query: '', toString: () => fsPath }; };

test('the data of a table chooses its row, in its own schema and also below a folder of names that begin alike', async () => {
  const at = async table => { const h = host({ table }); assert.equal(await h.scroll(), true); return h; };
  let h = await at({ sourceId: 'books', schema: 'ARCHIVE', name: 'BOOKS', kind: 'table' }); assert.equal(h.nameOf(h.revealed[0]), 'ARCHIVE/BOOKS'); assert.ok(!h.read.includes('PUBLIC') && !h.read.includes('views'), 'other schemas and folders are not opened');
  h = await at({ sourceId: 'books', schema: 'PUBLIC', name: 'AUTHORS', kind: 'table' }); assert.equal(h.revealed[0].label, 'AUTHORS');
  h = await at({ sourceId: 'BOOKS', schema: 'PUBLIC', name: 'RECENT', kind: 'view' }); assert.equal(h.revealed[0].label, 'RECENT');
  // MySQL finds it by its address, and a table the tree does not show leaves its data source.
  h = await at({ sourceId: 'shop', schema: 'sales', name: 'orders', kind: 'table' }); assert.deepEqual(h.revealed[0].address, { sourceId: 'shop', schema: 'sales', kind: 'table', name: 'orders' });
  h = await at({ sourceId: 'shop', schema: 'sales', name: 'hidden', kind: 'table' }); assert.equal(h.revealed[0].label, 'Shop');
  h = await at({ sourceId: 'books', schema: 'PUBLIC', name: 'GONE', kind: 'table' }); assert.equal(h.revealed[0].label, 'Books');
});

test('a console and a file of a data source choose the row of the source, and other files nothing', async () => {
  let h = host({ uri: file('console.sql'), front: 'books' }); assert.equal(await h.scroll(), true); assert.equal(h.revealed[0].label, 'Books');
  h = host({ uri: file('model', 'sql', 'orders.sql') }); assert.equal(await h.scroll(), true); assert.equal(h.revealed[0].label, 'Model');
  h = host({ uri: file('notes', 'orders.sql') }); assert.equal(await h.scroll(), false); assert.deepEqual([h.revealed, h.errors], [[], []]);
  h = host(); assert.equal(await h.scroll(), false);
  h = host({ uri: file('console.sql'), front: 'books', trusted: false }); assert.equal(await h.scroll(), false); assert.deepEqual(h.read, []);
});

test('a definition chooses its object, unless two data sources have that name', async () => {
  const definition = (source, folder, name) => ({ scheme: 'rocketbrain-object-source', path: `/Database/${source}/PUBLIC/${folder}/${name}`, query: `rbDdlProfile=${source}`, toString: () => name });
  let h = host({ uri: definition('Books', 'tables', 'BOOKS') }); assert.equal(await h.scroll(), true); assert.equal(h.nameOf(h.revealed[0]), 'PUBLIC/BOOKS');
  h = host({ uri: definition('Books', 'routines', 'total') }); assert.equal(await h.scroll(), true); assert.equal(h.revealed[0].label, 'Books');
  h = host({ uri: definition('Twin', 'tables', 'BOOKS') }); assert.equal(await h.scroll(), false);
});

test('Database Explorer opens for it when it is closed, and a failure is told', async () => {
  let h = host({ uri: file('console.sql'), front: 'shop' }); h.view.visible = false; assert.equal(await h.scroll(), true); assert.deepEqual(h.executed, ['rocketbrain.databases.focus']); assert.equal(h.revealed[0].label, 'Shop');
  assert.equal(await h.explorer.revealSource('nothing'), false);
  h = host({ uri: file('console.sql'), front: 'shop' }); h.database.databaseExplorerChildren = async () => { throw Error('no rows'); }; assert.equal(await h.scroll(), false); assert.deepEqual(h.errors, ['Scroll from Editor: no rows']);
});
