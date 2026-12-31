'use strict';

// Search Everywhere › Database (docs/desktop-05750-database-search.md): the names of all data sources, the scope of the search, and what opens.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createSourceSearch } = require('../src/db/source-search');
const { createJdbcSearch } = require('../src/db/jdbc-search');
const { registerNavigation } = require('../src/navigation');
const { readDdl, statementText } = require('../src/db/ddl-files');
const { countedEditor } = require('./helpers/counted-editor');

const table = (name, { columns = [], ...more } = {}) => ({ name, columns: columns.map(name => ({ name })), ...more });
const SHOP = { tables: [table('shelf', { columns: ['id', 'shelf_code'], indexes: [{ name: 'PRIMARY', primaryKey: true }, { name: 'by_code', unique: true }, { name: 'by_title' }], foreignKeys: [{ name: 'shelf_room' }], checks: [{ name: 'has_code' }] }), table('book_shelf')],
  views: [table('cheap_books', { columns: ['title'] })], routines: [{ name: 'shelf_name', type: 'FUNCTION' }, { name: 'clear_shelf', type: 'PROCEDURE' }], triggers: [{ name: 'shelf_guard', table: 'shelf' }] };

/** Two sources of MySQL and MariaDB, one of PostgreSQL, and a file of SQLite that finds nothing here. */
function started({ context, ddl } = {}) {
  const calls = [], records = [{ id: 'my-1', profile: { name: 'Books', provider: 'mysql' }, db: {} }, { id: 'my-2', profile: { name: 'Old books', provider: 'mariadb' } }, { id: 'unsaved:1' }];
  const contents = { 'my-1': { shop: SHOP }, 'my-2': { shop: { tables: [table('shelf')], views: [], routines: [], triggers: [] } } }, state = { trusted: true, context, isOpen: true, loads: [] };
  const sources = { records: () => records, has: id => records.some(one => one.id === id), record: id => records.find(one => one.id === id), isConnected: id => id === 'my-1', shown: id => Object.keys(contents[id]),
    head: async id => ({ names: id === 'my-1' ? ['shop', 'shelf_archive'] : ['shop'] }), load: async (id, schema) => { state.loads.push(`${id} ${schema}`); return contents[id][schema]; } };
  const pg = { id: 'PG-1', name: 'Shop server', engine: 'postgresql', label: 'PostgreSQL', kind: 'jdbc-profile', dialect: 'postgresql', open: 'open.pg', target: { profileId: 'PG-1' }, active: () => state.isOpen };
  const file = { id: 'file-1', name: 'notes.sqlite', engine: 'sqlite', label: 'SQLite', kind: 'sqlite-profile', active: () => true };
  const live = { rows: () => [file, pg], find: id => [file, pg].find(row => row.id === id) };
  const catalog = { connection: { schema: 'public', catalog: 'warehouse' }, schemas: ['public', 'audit', 'shelf_room'], objects: [{ schema: 'public', name: 'shelf', kind: 'TABLE' }, { schema: 'audit', name: 'shelf_log', kind: 'TABLE' }],
    routines: [{ name: 'shelf_name', type: 'function', specific: 'shelf_name_7' }], sequences: [{ name: 'shelf_seq' }], types: [{ name: 'shelf_kind' }], others: [{ name: 'audit', routines: [{ name: 'shelf_purge', type: 'procedure', specific: 'shelf_purge_9' }], sequences: [], types: [] }] };
  const execute = async (id, ...args) => { calls.push([id, ...args]); }, trusted = () => state.trusted;
  const stored = { openNamed: async target => { calls.push(['stored', target]); }, textNamed: async target => `create function ${target.name}` };
  const driverSearch = createJdbcSearch({ live, jdbc: { connectionId: () => state.isOpen ? 4 : undefined, catalog: () => catalog }, execute, trusted, stored: () => stored });
  const database = { sources, openMysqlObjectData: async (...args) => { calls.push(['data', ...args]); } };
  const sqliteTree = { search: async (term, kinds, isWanted) => { calls.push(['sqlite', isWanted('file-1')]); return []; } };
  const definitions = { open: async (...args) => { calls.push(['definition', ...args]); }, text: async (object, { sourceId }) => { if (state.fails) throw Error('Access denied for user \'root\'@\'db.internal\''); return `CREATE ${object.kind} ${object.name} -- ${sourceId}`; } };
  const search = createSourceSearch({ live, database, sqliteTree, driverSearch, execute, trusted, contextOf: () => state.context, definitions: () => definitions, ddl: () => ddl });
  const names = async (term, more = {}) => (await search.search({ term, withMysql: true, ...more })).map(({ name, kind, source }) => `${kind} ${name} [${source}]`);
  return { search, names, calls, state, records, driverSearch };
}

test('the names of all data sources are searched, also of those without a connection', async () => {
  const { names, search, calls, state } = started();
  assert.deepEqual(await names('shelf'), ['table shelf [Shop server]', 'table shelf [Books]', 'table shelf [Old books]', 'table shelf_log [Shop server]', 'table book_shelf [Books]']);
  assert.deepEqual(state.loads, ['my-1 shop', 'my-2 shop']); assert.deepEqual(calls, [['sqlite', true]], 'nothing is connected or opened by a search');
  // The beginnings of words, the place before a dot, and where nothing is skipped.
  assert.deepEqual(await names('sn', { kinds: ['function'] }), ['function shelf_name [Shop server]', 'function shelf_name [Books]']);
  assert.deepEqual(await names('shop.sh'), ['table shelf [Books]', 'table shelf [Old books]', 'table book_shelf [Books]']); assert.deepEqual(await names('warehouse.public.shelf'), ['table shelf [Shop server]']); assert.deepEqual(await names('shlf'), []);
  assert.deepEqual((await search.search({ term: 'chbo', withMysql: true })).map(({ name, marks }) => [name, marks]), [['cheap_books', [[0, 2], [6, 8]]]]);
  // Whoever asks the server of MySQL itself leaves it out here.
  assert.deepEqual(await names('shelf', { withMysql: false }), ['table shelf [Shop server]', 'table shelf_log [Shop server]']);
  for (const request of [{ term: ' ' }, { term: 'shelf', kinds: [] }, {}]) assert.deepEqual(await search.search(request), []); state.trusted = false; assert.deepEqual(await names('shelf'), []);
});

test('every kind of object has its place in the row', async () => {
  const { search } = started({}), found = async (term, kind, scope = 'my-1') => (await search.search({ term, kinds: [kind], scope, withMysql: true })).map(({ name, schema }) => [name, schema]);
  assert.deepEqual(await found('shelf', 'column'), [['shelf_code', 'shop.shelf']]); assert.deepEqual(await found('by', 'index'), [['by_code', 'shop.shelf'], ['by_title', 'shop.shelf']]);
  assert.deepEqual(await found('code', 'constraint'), [['by_code', 'shop.shelf'], ['has_code', 'shop.shelf']]); assert.deepEqual(await found('primary', 'constraint'), [['PRIMARY', 'shop.shelf']]); assert.deepEqual(await found('shelf', 'trigger'), [['shelf_guard', 'shop.shelf']]);
  // A schema that is not read has a name, too.
  assert.deepEqual(await found('shelf', 'schema'), [['shelf_archive', '']]); assert.deepEqual(await found('shelf', 'schema', 'PG-1'), [['shelf_room', 'Shop server']]); assert.deepEqual(await found('book', 'data-source', 'all'), [['Books', ''], ['Old books', '']]);
  assert.deepEqual([await found('shelf', 'procedure', 'PG-1'), await found('shelf', 'sequence', 'PG-1'), await found('shelf', 'type', 'PG-1')], [[['shelf_purge', 'audit']], [['shelf_seq', 'public']], [['shelf_kind', 'public']]]);
});

test('the scope is all sources, those that are connected, that of the editor in front, or one', async () => {
  const { search, names, state, calls } = started();
  assert.deepEqual(search.list(), { sources: [{ id: 'my-1', name: 'Books', engine: 'mysql', label: 'MySQL', isConnected: true }, { id: 'file-1', name: 'notes.sqlite', engine: 'sqlite', label: 'SQLite', isConnected: true },
    { id: 'my-2', name: 'Old books', engine: 'mariadb', label: 'MariaDB', isConnected: false }, { id: 'PG-1', name: 'Shop server', engine: 'postgresql', label: 'PostgreSQL', isConnected: true }] });
  assert.deepEqual(await names('shelf', { scope: 'connected' }), ['table shelf [Shop server]', 'table shelf [Books]', 'table shelf_log [Shop server]', 'table book_shelf [Books]']);
  state.isOpen = false; assert.deepEqual(await names('shelf', { scope: 'connected' }), ['table shelf [Books]', 'table book_shelf [Books]']); state.isOpen = true;
  assert.deepEqual(await names('shelf', { scope: 'context' }), [], 'no console is in front'); state.context = 'pg-1'; assert.deepEqual(await names('shelf', { scope: 'context' }), ['table shelf [Shop server]', 'table shelf_log [Shop server]']); assert.equal(search.list().context, 'PG-1');
  calls.length = 0; assert.deepEqual(await names('shelf', { scope: 'my-2' }), ['table shelf [Old books]']); assert.deepEqual(calls, [['sqlite', false]]); assert.deepEqual(await names('shelf', { scope: 'gone' }), []);
  // The kinds of databases that are not ticked.
  assert.deepEqual(await names('shelf', { without: ['PostgreSQL', 'MySQL'] }), ['table shelf [Old books]']); assert.deepEqual(await names('s', { kinds: ['data-source'], without: ['SQLite'] }), ['data-source Shop server []']);
  assert.deepEqual([search.isSearched('my-1', 'connected'), search.isSearched('my-2', 'connected'), search.isSearched('my-1', undefined, ['MySQL']), search.isSearched(undefined, 'my-1')], [true, false, false, true]);
});

test('what was found opens in its own data source', async () => {
  const { search, calls, state, records, driverSearch } = started(), find = async (term, kind, scope = 'my-1') => (await search.search({ term, kinds: [kind], scope, withMysql: true }))[0].target, opened = async (...args) => { const target = await find(...args); calls.length = 0; await search.open(target); return calls; };
  assert.deepEqual(await opened('shelf', 'table', 'my-2'), [['data', { name: 'shelf', schema: 'shop', kind: 'table' }, undefined, { sourceId: 'my-2' }]]);
  assert.deepEqual(await opened('shelf_code', 'column'), [['data', { name: 'shelf', schema: 'shop', kind: 'table' }, undefined, { sourceId: 'my-1', column: 'shelf_code' }]]);
  assert.deepEqual(await opened('by_title', 'index'), [['data', { name: 'shelf', schema: 'shop', kind: 'table' }, undefined, { sourceId: 'my-1' }]]);
  assert.deepEqual(await opened('sn', 'function'), [['definition', { schema: 'shop', name: 'shelf_name', kind: 'function' }, undefined, undefined, { sourceId: 'my-1' }]]);
  assert.deepEqual(await opened('sg', 'trigger'), [['definition', { schema: 'shop', name: 'shelf_guard', kind: 'trigger' }, undefined, { name: 'shelf', kind: 'table' }, { sourceId: 'my-1' }]]);
  assert.deepEqual(await opened('shop', 'schema'), [['rocketbrain.db.files.openDefaultConsole', { profileId: 'my-1' }]]);
  // The preview asks a source that is connected, and no other one. What a server says of a failure stays out of it.
  assert.equal(await search.definitionText(await find('by_title', 'index')), 'CREATE table shelf -- my-1'); assert.equal(await search.definitionText(await find('shelf', 'table', 'my-2')), '-- Connect the data source to see the definition.'); assert.equal(await search.definitionText(await find('shop', 'schema')), '-- A schema has no definition');
  state.fails = true; assert.equal(await search.definitionText(await find('shelf', 'table')), '-- The definition could not be read.');
  const gone = await find('shelf', 'table', 'my-2'); records.splice(1, 1); await assert.rejects(search.open(gone), /removed or changed/); assert.match(await search.definitionText(gone), /^-- This data source was removed/);
  // A routine of PostgreSQL: its source is connected first.
  const routine = await find('shelf_name', 'function', 'PG-1'); assert.deepEqual(routine, { jdbc: true, profileId: 'PG-1', stored: { kind: 'routines', schema: 'public', name: 'shelf_name', specific: 'shelf_name_7', own: 'function' } });
  calls.length = 0; await driverSearch.open(routine); assert.deepEqual(calls, [['stored', { id: 'PG-1', ...routine.stored }]]); assert.equal(await driverSearch.definitionText(routine), 'create function shelf_name');
  state.isOpen = false; calls.length = 0; await driverSearch.open(routine); assert.deepEqual(calls, [['open.pg', { profileId: 'PG-1' }]], 'without a connection nothing is read'); assert.equal(await driverSearch.definitionText(routine), '-- Connect to read the current definition.');
});

test('the files of a DDL data source are searched as well', async () => {
  const file = 'C:\\scripts\\shop.sql', text = '-- the shop\ncreate table shelf (id int, shelf_no int);\n\ncreate view cheap_shelf as select id from shelf;\n', source = { id: 'ddl-1', name: 'shop files', files: [file], dialect: 'PostgreSQL' }, read = [];
  const ddl = { store: { list: () => [source, { id: 'ddl-2', name: 'empty', files: [], dialect: '' }], find: id => id === 'ddl-1' ? source : undefined }, tree: { outline: async one => { read.push(one.id); return readDdl([{ file, text }], { dialect: 'postgresql' }); }, textAt: (_source, { offset }) => statementText(text, offset, 'postgresql') } };
  const { search, names, calls } = started({ ddl }), scope = 'ddl-1', target = async (term, kind) => (await search.search({ term, kinds: [kind], scope }))[0].target;
  assert.deepEqual(await names('shelf', { scope }), ['table shelf [shop files]', 'view cheap_shelf [shop files]']); assert.deepEqual((await names('shelf')).filter(name => name.endsWith('files]')).length, 2);
  assert.deepEqual((await search.search({ term: 'sn', kinds: ['column'], scope })).map(({ name, schema, marks }) => [name, schema, marks]), [['shelf_no', 'public.shelf', [[0, 1], [6, 7]]]]);
  assert.deepEqual(search.list().sources.filter(row => row.engine === 'ddl').map(({ name, label }) => [name, label]), [['empty', 'Generic SQL'], ['shop files', 'PostgreSQL']]); assert.deepEqual(await names('shelf', { scope: 'connected', kinds: ['view'] }), []); assert.ok(!read.includes('ddl-2'));
  const view = await target('cheap', 'view'); calls.length = 0; await search.open(view); assert.deepEqual(calls, [['rocketbrain.db.ddl.open', { file, offset: text.indexOf('cheap_shelf') }]]);
  assert.equal(await search.definitionText(view), 'create view cheap_shelf as select id from shelf;'); assert.equal(await search.definitionText(await target('shelf_no', 'column')), 'create table shelf (id int, shelf_no int);'); assert.match(await search.definitionText({ ...view, profileId: 'gone' }), /^-- Connect/);
});

test('the window hands the scope on and gets the found letters; the server is only asked for what is not kept', async t => {
  const editor = countedEditor(t, {}), asked = [], live = [], opened = [], run = (id, ...args) => editor.vscode.commands.executeCommand(id, ...args); let revision = 0, inScope = true;
  editor.vscode.commands.registerCommand('rocketbrain.db.searchSavedObjects', request => { asked.push(request); return request.term === 'none' ? [] : [{ name: 'shelf_name', kind: 'function', schema: 'shop', source: 'Books', rank: 2, marks: [[0, 1], [6, 7]], target: { mysql: true, profileId: 'my-1' } }]; });
  editor.vscode.commands.registerCommand('rocketbrain.db.openNamedSearchResult', target => { opened.push(target); });
  const databaseSearch = { search: async ({ term }) => { live.push(term); return { id: 'r', results: [{ object: { name: 'sn_nightly', kind: 'event', schema: 'shop' } }, { object: { name: 'sn', kind: 'table', schema: 'shop' } }] }; } };
  const navigation = registerNavigation(editor.vscode, { workspaceState: { get: (key, fallback) => fallback, async update() {} } }, { desktop: true, databaseSearch, hasLiveDatabase: () => true, liveSourceName: () => 'Books', getMode: () => 'datagrip', keepsMysqlNames: true, isSourceSearched: () => inScope }); t.after(() => navigation.dispose());
  const collect = (query, more) => run('rocketbrain.searchEverywhere.collect', { sessionId: 'w:1', revision: revision++, query, tab: 'database', scope: 'project', ...more }), names = answer => answer.items.map(item => [item.label, item.kind, item.marks]);
  const first = await collect('sn', { databaseKinds: ['function'], databaseSource: 'connected', databaseWithout: ['H2', 7] }); assert.deepEqual(names(first), [['shelf_name', 'function', [[0, 1], [6, 7]]]]);
  assert.deepEqual(asked.at(-1), { term: 'sn', kinds: ['function'], withMysql: true, scope: 'connected', without: ['H2'] }); assert.deepEqual(live, []);
  await run('rocketbrain.searchEverywhere.openResult', { sessionId: 'w:1', id: first.items[0].id }); assert.deepEqual(opened, [{ mysql: true, profileId: 'my-1' }]);
  // Events are not among the names that are kept. The best name is first, and a table of the server is not there twice.
  assert.deepEqual(names(await collect('sn', { databaseKinds: ['function', 'event'], databaseSource: 'all' })), [['sn_nightly', 'event', [[0, 2]]], ['shelf_name', 'function', [[0, 1], [6, 7]]]]); assert.deepEqual(live, ['sn']); assert.equal('scope' in asked.at(-1), false);
  inScope = false; await collect('sn', { databaseKinds: ['event'], databaseSource: 'PG-1' }); inScope = true; await collect('s', { databaseKinds: ['event'] }); assert.deepEqual(live, ['sn'], 'its source is not in the scope, or one letter was typed'); assert.equal(asked.at(-1).term, 's');
  // All asks with the kinds that are ticked and keeps the names that are found by the beginnings of their words.
  const all = await collect('sn', { tab: 'all', databaseKinds: ['function'] }); assert.deepEqual(names(all).filter(([name]) => name === 'shelf_name'), [['shelf_name', 'function', [[0, 1], [6, 7]]]]); assert.deepEqual(asked.at(-1).kinds, ['function']);
  assert.deepEqual((await collect('none', { databaseKinds: ['table'] })).items, []);
});
