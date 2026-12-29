'use strict';

// Full-text Search of a data source whose engine has no schemas. The rows of Database Explorer, the service and the search are the real ones; the
// driver is a stand-in that answers as the one of Firebird does: it names no schema, knows none, and lists the tables of the system first.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createFirebirdProfileTree } = require('../src/db/engine-trees');
const { defaults } = require('../src/db/explorer-view-options');
const { registerFullTextSearch } = require('../src/db/full-text-search-vscode');
const { LiveConsoleService } = require('../src/db/live/console-service');

class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id) { this.id = id; } }
const TABLES = [{ name: 'RDB$RELATIONS', kind: 'SYSTEM TABLE' }, { name: 'BOOKS', kind: 'TABLE' }, { name: 'LOANS', kind: 'TABLE' }];

function library(t, rows = {}) {
  const asked = [], opened = [], ran = [], commands = new Map();
  const connection = () => ({ server: { version: '5.0' }, state: () => ({ open: true, autocommit: true, inTransaction: false, readOnly: true, catalog: null, schema: null }), closed: () => false, onLost() {}, close: async () => {}, setReadOnly: async () => {},
    tables: async ({ schema }) => ({ tables: schema ? [] : rows.tables ?? TABLES, truncated: false }), columns: async ({ schema }) => ({ columns: schema ? [] : rows.columns ?? TABLES.map(({ name }) => ({ table: name, name: 'TITLE', typeName: 'VARCHAR', jdbcType: 12, precision: 40 })), truncated: false }),
    run: async sql => { asked.push(sql); return { results: [{ columns: [{ name: 'TITLE', typeName: 'VARCHAR', jdbcType: 12 }], rows: /BOOKS/u.test(sql) ? [['the one']] : [] }] }; } });
  const vscode = { TreeItem, ThemeIcon, TreeItemCollapsibleState: { None: 0, Collapsed: 1 }, ProgressLocation: { Notification: 15 }, Uri: { parse: text => ({ toString: () => text }) },
    workspace: { isTrusted: true, registerTextDocumentContentProvider: () => ({ dispose() {} }) }, window: { withProgress: (_options, work) => work({ report() {} }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }) },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, executeCommand: async (id, ...args) => { ran.push([id, ...args]); return commands.get(id)?.(...args); } } };
  const adapter = { list: () => [{ id: 'fb', revision: 'r1', profile: { name: 'library' } }], describeObject: async () => ({ columns: [] }),
    session: () => ({ profileId: 'fb', revision: 'r1', connectionId: 'c1', connection: { catalog: '', schema: '' }, objects: TABLES.filter(item => item.kind === 'TABLE') }) };
  const tree = createFirebirdProfileTree(vscode, { adapter, options: () => defaults }), item = { id: 'fb', revision: 'r1', name: 'library', engine: 'firebird', dialect: 'firebird', active: () => true, database: '' };
  const source = { engine: 'firebird', dialect: 'firebird', label: 'Firebird', switches: null, connect: async () => connection(), close: async () => {} };
  const live = { rows: () => [item], find: id => id === 'fb' ? item : undefined, ofNode: () => item, openTable: async (_item, object, where) => { opened.push([object, where]); },
    async lend(_item, work) { const service = new LiveConsoleService(source); try { return await work(service); } finally { await service.dispose(); } } };
  let selected = []; const definitions = [];
  const search = registerFullTextSearch(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, live: () => live, definition: async about => { definitions.push(about.schema); return undefined; },
    database: { selectedDatabaseExplorerItems: () => selected, databaseExplorerChildren: async row => tree.getChildren(row), describeEditorFile: () => undefined } });
  const below = async (...labels) => { let at; for (const label of labels) at = (await tree.getChildren(at)).find(row => row.label === label); return at; };
  return { search, below, asked, opened, ran, commands, definitions, live, item, choose: (...rows) => { selected = rows; } };
}

test('an offline Firebird schema uses its display name only in the tree and reads the columns after login', async t => {
  const at = library(t), row = await at.below('library', 'default');
  row.lastKnown = true;
  let open = false;
  at.item.active = () => open;
  const lend = at.live.lend;
  at.live.lend = (...args) => { open = true; return lend(...args); };
  at.live.jdbcOutline = async () => ({ ticket: 'old', objects: TABLES });
  at.live.jdbcCatalog = () => ({ objects: TABLES });
  at.choose(row);
  const facts = await at.search.start();
  assert.deepEqual(facts.sources[0].schemas, [{ name: 'default', tables: [{ name: 'BOOKS', kind: 'table' }, { name: 'LOANS', kind: 'table' }] }]);
  const request = { token: facts.token, picked: [{ source: 'fb', schema: 'default', table: 'BOOKS' }], text: 'one', mode: 'contains', columns: 'text', limit: 4 };
  assert.match((await at.search.preview(request)).text, /Last known/);
  assert.equal(open, false);
  assert.deepEqual(await at.search.search(request), { found: 1 });
  assert.deepEqual(at.asked.map(sql => /FROM (\S+) t/u.exec(sql)[1]), ['BOOKS']);
  assert.deepEqual(at.definitions, ['']);
});

test('JDBC results cannot merge a selected table with another catalog or its columns before Full-text Search', async t => {
  const other = { ...TABLES[1], catalog: 'another' };
  const column = { table: 'BOOKS', name: 'TITLE', typeName: 'VARCHAR', jdbcType: 12, precision: 40 };
  for (const changed of [
    { tables: [...TABLES, other] }, { tables: [other] }, { tables: [{ ...TABLES[1], kind: 'GLOBAL TEMPORARY' }] },
    { columns: [{ ...column, schema: 'another' }] }, { columns: [{ ...column, catalog: 'another' }] }, { columns: [column, column] }
  ]) {
    const rows = {}, at = library(t, rows);
    at.live.jdbcCatalog = () => ({ objects: TABLES });
    at.choose(await at.below('library', 'default', 'tables', 'BOOKS'));
    const facts = await at.search.start();
    Object.assign(rows, changed);
    await assert.rejects(at.search.search({ token: facts.token, picked: facts.chosen, text: 'one', mode: 'contains', columns: 'all', limit: 10 }), /changed/);
    assert.deepEqual(at.asked, []);
  }
});

test('a data source without schemas is searched by the names of its tables, and those of the system are left out', async t => {
  const at = library(t);
  for (const [labels, tables] of [[['library'], ['BOOKS', 'LOANS']], [['library', 'default'], ['BOOKS', 'LOANS']], [['library', 'default', 'tables', 'BOOKS'], ['BOOKS']]]) {
    at.choose(await at.below(...labels));
    const facts = await at.search.start(); at.asked.length = 0;
    assert.deepEqual(facts.sources[0].schemas.map(schema => [schema.name, schema.tables.map(table => table.name)]), [['default', tables]], labels.join(' > '));
    // The window calls the place as Database Explorer does, and sends that name back.
    const picked = [{ source: 'fb', schema: 'default' }], request = { token: facts.token, picked, text: 'one', mode: 'contains', columns: 'all', limit: 10 };
    assert.deepEqual(await at.search.search(request), { found: 1 });
    assert.deepEqual(at.asked.map(sql => /FROM (\S+) t/u.exec(sql)[1]), tables, 'no statement holds the name that is for the eye only');
  }
  const [, usages] = at.ran.findLast(([id]) => id === 'rocketbrain.desktop.findUsagesWindow'), [place] = usages.places;
  assert.deepEqual([place.table.schema, place.table.name, new Set(at.definitions)], ['default', 'BOOKS', new Set([''])]);
  await at.commands.get(place.table.command)(...place.table.args);
  assert.deepEqual(at.opened.map(([object]) => [object.name, object.schema || undefined]), [['BOOKS', undefined]]);
});
