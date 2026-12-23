'use strict';

// Enter on a table that Search Everywhere found in a connected MySQL or MariaDB opens its data, as the tables of SQLite do.

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerUnifiedSearch } = require('../src/db/unified-search-vscode');

function searchOf({ desktop = true, withData = true, connected = true } = {}) {
  const noop = { dispose() {} }, opened = [], registered = new Map(), ran = [];
  let changed;
  const vscode = { workspace: { isTrusted: true, workspaceFolders: [] }, window: { showErrorMessage: async message => { ran.push(['error', message]); } },
    commands: { registerCommand: (id, run) => { registered.set(id, run); return noop; }, executeCommand: async (...call) => { ran.push(call); } } };
  const table = { kind: 'table', schema: 'shop', name: 'crate' }, view = { kind: 'view', schema: 'shop', name: 'crate_sizes' };
  const found = [table, view, { kind: 'column', schema: 'shop', name: 'crate_label', owner: table }, { kind: 'index', schema: 'shop', name: 'crate_by_label', owner: table },
    { kind: 'procedure', schema: 'shop', name: 'crate_count' }];
  const database = { liveCatalogSnapshot: () => connected ? { dialect: 'mariadb', database: 'shop' } : undefined, onDidChangeDatabase(callback) { changed = callback; return noop; },
    ...(withData && { openMysqlObjectData: async (object, where, options) => { opened.push(['data', object, where, options]); return 'tab'; } }) };
  const objectSources = {
    async listSchemas() { return { items: [{ name: 'shop', schema: 'shop', kind: 'schema' }], next: null }; },
    async search() { return { names: found.map(object => ({ type: 'database-name', label: object.name, object })), ddl: [{ type: 'database-ddl', label: 'crate', object: table, hash: 'h', start: 0, end: 5 }],
      coverage: { activeSchema: 'shop', scopes: ['shop'], unavailableSchemas: [] } }; },
    async openSearchResult(result) { opened.push(['definition', result.object.name]); return 'definition'; }
  };
  const api = registerUnifiedSearch({ subscriptions: [] }, vscode, { database, objectSources, desktop });
  return { api, opened, registered, ran, change: () => changed() };
}

test('a table, a view and a column open the data tab; other rows open the definition', async () => {
  const { api, opened, change } = searchOf(), report = await api.search({ term: 'crate', roots: [], schemas: ['shop'] });
  const at = name => report.results.findIndex(item => item.type === 'database-name' && item.object.name === name);
  assert.equal(await api.open(report.id, at('crate')), 'tab');
  await api.open(report.id, at('crate_sizes'));
  await api.open(report.id, at('crate_label'));
  await api.open(report.id, at('crate_by_label'));
  await api.open(report.id, at('crate_count'));
  await api.open(report.id, report.results.findIndex(item => item.type === 'database-ddl'));
  assert.deepEqual(opened, [['data', { name: 'crate', schema: 'shop', kind: 'table' }, undefined, {}], ['data', { name: 'crate_sizes', schema: 'shop', kind: 'view' }, undefined, {}],
    // The column's first cell is chosen in the tab of its table.
    ['data', { name: 'crate', schema: 'shop', kind: 'table' }, undefined, { column: 'crate_label' }],
    ['definition', 'crate_by_label'], ['definition', 'crate_count'], ['definition', 'crate']]);
  // A search of another connection opens nothing.
  change();
  await assert.rejects(api.open(report.id, at('crate')), /active database changed/u);
  assert.equal(opened.length, 6);
});

test('outside the desktop app the definition opens as before', async () => {
  for (const options of [{ desktop: false }, { withData: false }]) {
    const { api, opened } = searchOf(options), report = await api.search({ term: 'crate', roots: [], schemas: ['shop'] });
    await api.open(report.id, 0);
    assert.deepEqual(opened, [['definition', 'crate']]);
  }
});

test('Go to Symbol in a SQL editor without a connected source opens Search Everywhere on its tab', async () => {
  const { registered, ran } = searchOf({ connected: false });
  await registered.get('rocketbrain.sql.goToSymbol')();
  // No list of Code OSS: the same window the key opens outside a SQL editor.
  assert.deepEqual(ran, [['rocketbrain.desktop.searchEverywhereDialog', { tab: 'symbols' }]]);
});
