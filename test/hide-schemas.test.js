'use strict';

// Hide Schemas of Database Explorer (docs/desktop-06010-tool-windows.md): what it takes out of the shown schemas, what it closes, and what the workers and the tree make of a source without any.
const test = require('node:test'), assert = require('node:assert/strict');
const { registerHideSchemas } = require('../src/db/hide-schemas');
const { hideIn, isUsual, scopeOf, wireScope } = require('../src/db/schema-scope');
const { schemasOf } = require('../src/db/engine-tree');

const schema = (parent, name) => ({ kind: parent.kind === 'profile' ? 'catalogSchema' : 'source-schema', label: name, schemaName: name, parent });
function host({ shown = ['sales', 'audit', 'temp'], scope = { names: ['A', 'B'], standard: true }, tabs = [], trusted = true } = {}) {
  const shop = { kind: 'profile', profileId: 'shop', label: 'Shop' }, books = { kind: 'h2-profile', profileId: 'books', label: 'Books' }, lite = { kind: 'h2-profile', profileId: 'lite', label: 'Lite' };
  const at = { shown, scope: scopeOf(scope) }, calls = [], errors = [], told = [], closed = [], commands = new Map(), sources = [{ id: 'books', name: 'Books', engine: 'h2' }, { id: 'lite', name: 'Lite', engine: 'sqlite' }, { id: 'twin', name: 'Twin', engine: 'h2' }, { id: 'twin-2', name: 'Twin', engine: 'h2' }];
  const database = { selectedDatabaseExplorerItem: () => undefined, selectedDatabaseExplorerItems: () => [], tableTabs: { closeOf: (id, schemas) => { calls.push(['close', id, schemas]); } } };
  const dbConnections = { list: () => [{ id: 'shop', profile: { name: 'Shop' } }], liveConsoles: { rows: () => sources, ofNode: row => { for (let one = row; one; one = one.parent) if (one.kind === 'h2-profile') return sources.find(source => source.id === one.profileId); } },
    schemaScopes: { takes: engine => engine === 'h2', get: () => at.scope, put: async (id, next) => { calls.push(['put', id, next]); at.scope = next; return true; } } };
  const schemaCatalog = { selection: () => ({ schemas: at.shown }), select: async (names, id) => { calls.push(['select', id, names]); at.shown = names; } };
  const vscode = { workspace: { isTrusted: trusted }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; } },
    window: { showErrorMessage: async text => { errors.push(text); }, setStatusBarMessage: text => { told.push(text); }, tabGroups: { all: [{ tabs }], close: async list => { closed.push(...list); } } } };
  registerHideSchemas(vscode, { database, dbConnections, schemaCatalog });
  return { shop, books, lite, at, calls, errors, told, closed, hide: (...values) => commands.get('rocketbrain.db.tree.hideSchemas')(...values) };
}
const definition = (source, schema, more) => ({ input: { uri: { scheme: 'rocketbrain-object-source', path: `/Database/${source}/${schema}/tables/T`, query: `rbDdlProfile=${source}`, toString: () => 'T' } }, ...more });

test('the chosen schemas of MySQL go at once, also the last one', async () => {
  const h = host(), rows = ['sales', 'audit'].map(name => schema(h.shop, name));
  assert.deepEqual(await h.hide(rows[0], rows), { hidden: ['sales', 'audit'] }); assert.deepEqual(h.calls.splice(0), [['select', 'shop', ['temp']], ['close', 'shop', ['sales', 'audit']]]);
  assert.deepEqual(await h.hide(schema(h.shop, 'temp')), { hidden: ['temp'] }); assert.deepEqual(h.at.shown, []);
  assert.deepEqual(await h.hide(schema(h.shop, 'temp')), { hidden: [] }); assert.deepEqual(h.errors, []);
});

test('a schema that is there by its name goes, and one that a rule shows stays', async () => {
  const h = host(); assert.deepEqual(await h.hide(schema(h.books, 'A')), { hidden: ['A'] }); assert.deepEqual(h.calls.splice(0), [['put', 'books', scopeOf({ standard: true, names: ['B'] })], ['close', 'books', ['A']]]);
  assert.deepEqual(await h.hide(schema(h.books, 'PUBLIC')), { hidden: [] }); assert.deepEqual(h.calls, []); assert.match(h.told[0], /^PUBLIC: shown by a rule of Manage Shown Schemas/u);
  // A driver without schemas to choose from has no such row; a source below it is left alone anyway.
  assert.deepEqual(await h.hide(schema(h.lite, 'main')), { hidden: [] }); assert.deepEqual(h.calls, []);
  assert.equal(await h.hide(h.books), undefined); assert.deepEqual(h.errors, ['Hide Schemas: Select a schema in Database Explorer.']);
  const other = host({ trusted: false }); assert.equal(await other.hide(schema(other.shop, 'sales')), undefined); assert.match(other.errors[0], /^Hide Schemas: Trust this workspace/u); assert.deepEqual(other.calls, []);
});

test('the definitions of a hidden schema are closed, unless they were changed or the name of the source says too little', async () => {
  const tabs = [definition('Books', 'A'), definition('Books', 'B'), definition('Books', 'A', { isDirty: true }), definition('Twin', 'A'), { input: { uri: { scheme: 'file', path: '/a.sql', query: '', toString: () => 'a' } } }, { input: undefined }];
  const h = host({ tabs }); await h.hide(schema(h.books, 'A')); assert.deepEqual(h.closed, [tabs[0]]);
  const twin = host({ tabs, scope: { names: ['A'] } }); await twin.hide(schema({ kind: 'h2-profile', profileId: 'twin', label: 'Twin' }, 'A')); assert.deepEqual([twin.closed, twin.at.scope.none], [[], true]);
});

test('a scope whose last name was hidden reads nothing until a schema is chosen again', () => {
  const none = hideIn({ names: ['A'] }, ['A']); assert.deepEqual(none, { all: false, standard: false, names: [], patterns: [], none: true }); assert.deepEqual(scopeOf(none), none);
  assert.deepEqual([wireScope(none), isUsual(none), wireScope({}), hideIn(undefined, ['A']), hideIn({ all: true }, ['A'])], ['X', false, '', undefined, undefined]);
  assert.equal(scopeOf({ ...none, names: ['B'] }).none, undefined); assert.equal(scopeOf({ ...none, standard: true }).none, undefined);
  assert.equal(hideIn({ patterns: ['A.*'], names: ['A'] }, ['A']).none, undefined, 'a rule is left');
  assert.deepEqual(schemasOf([], { schema: 'PUBLIC' }, () => ({}), { withoutCurrent: true, others: [], schemas: ['A'] }), []);
});
