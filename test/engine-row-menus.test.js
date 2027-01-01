'use strict';

// The menus of the rows below PostgreSQL, Oracle, SQL Server and H2 in Database Explorer (docs/desktop-05670-engine-row-menus.md), and what is behind their new rows.
// fixtures/engine-row-menus.json holds the rows DataGrip 2026.3 had on 2026-12-31: live.* over a connection, ddl.* below a DDL data source.

const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { buildSync } = require('esbuild');
const templates = 'Select all rows from a table; Select first N rows from a table; Insert rows into a table; Update values in a table; Delete rows from a table; New view definition';
const made = 'Data Source>; Data Source from Cloud Provider>; Data Source Templates; Workspace Data Source; Data Source from File/Folder; Data Source from URL; DDL Data Source; |; Driver';
const recorded = JSON.parse(JSON.stringify(require('./fixtures/engine-row-menus.json')).replaceAll('{sources}', made).replaceAll('{templates}', templates));
const { treePlace, placeValue, namePlace, nameValue, guardMark } = require('../src/db/tree-place');
const { namesOf, refreshSql, renamer } = require('../src/db/tree-objects');
const { ROW_COMMANDS } = require('../src/db/live-row');
const { registerNameRows } = require('../src/db/name-rows-vscode');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');

const bundle = file => {
  const code = buildSync({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', file)], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vs/*'] }).outputFiles[0].text, module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  return module.exports;
};
const { databaseTreeMenus, treeEngines, namePlaces } = bundle('rocketbrainDatabaseTreeMenu.ts');
const sources = ['Data Source>', 'Data Source from Cloud Provider>', 'Data Source Templates', 'Workspace Data Source', 'Data Source from File/Folder', 'Data Source from URL', 'DDL Data Source'].map(t => t.endsWith('>') ? { t: t.slice(0, -1), s: ['-'] } : { t });
const menus = new Map(databaseTreeMenus(sources).map(menu => [menu.place.replace(/^database-/u, '').replace('-', '.'), menu]));
/** The rows a menu shows, as they were recorded. `off`: what is off in the original; more is off here. */
const line = (items, off, value) => items.filter(item => item.w !== 'rocketbrain.databaseTreeSeveral' && (!item.w?.includes('viewItem') || item.w.startsWith('!') !== new RegExp(/\/(.+)\//u.exec(item.w)[1], 'u').test(value)))
  .map(item => item === '-' ? '|' : (off.has(item.t) ? '~' : '') + item.t + (item.s ? '>' : '') + (item.k ? ` [${item.k}]` : ''));
const offIn = text => new Set([...text.matchAll(/(?:^|; )~([^;[>]+?)(?= \[|>|;|$)/gu)].map(found => found[1]));
const itemsAt = (menu, title) => title ? menu.items.find(item => item.t === title)?.s : menu.items;
/** Whether a row can be used in the menu of a row with this value. */
const isOnAt = (item, value) => Boolean(item?.c) && (!item.e || item.e.split(' && ').every(one => one.startsWith('!') !== new RegExp(/\/(.+)\//u.exec(one)[1], 'u').test(value)));
const engineOf = name => ({ pg: 'postgresql' })[name] ?? name;

// H2 has a statement for another name of a domain, which DataGrip does not offer (docs/desktop-05830-engine-definitions.md).
const MORE = new Set(['live.h2.type › Rename…']);
test('the rows below PostgreSQL and H2 have the menus DataGrip showed over a connection, item for item', () => {
  let count = 0;
  for (const [key, lists] of Object.entries(recorded)) {
    const [way, name, place, ...marks] = key.split('.'), value = ['x', ...marks].join('.'); if (way !== 'live') continue;
    const menu = menus.get(`${engineOf(name)}.${place}`); assert.ok(menu, key);
    for (const [title, text] of Object.entries(lists)) {
      const items = itemsAt(menu, title), off = offIn(text); assert.ok(items, `${key} › ${title}`);
      assert.equal(line(items, off, value).join('; '), text, `${key} › ${title}`); count++;
      for (const item of items) if (off.has(item.t) && !MORE.has(`${key} › ${item.t}`)) assert.ok(!item.c && !item.s?.length, `${key} › ${title} › ${item.t} is off in the original`);
    }
  }
  assert.ok(count > 250, String(count));
});

// A DDL data source has no connection: these rows stood in the live menus of PostgreSQL and H2 and not in the ones of their DDL data sources.
const NEEDS = new Set(['Query Console [Ctrl+Shift+Q]', 'Query File… [Ctrl+Alt+Shift+Q]', 'Virtual Column', 'Virtual View', 'Jump to Query Console… [Ctrl+Shift+F10]', 'Edit Data [F4]', 'Join Across Data Sources…', 'Import/Export>', 'Run SQL Script…', 'Truncate…', 'Drop Primary Key',
  'Manage Shown Schemas…', 'Full-Text Search… [Ctrl+Alt+Shift+F]', 'Modify Comment…', 'Refresh Materialized View', 'Disable triggers/constraints', 'Introspection Level>', 'Object Actions>', 'Hide Schemas']);
test('the rows below Oracle and SQL Server have what DataGrip showed below their DDL data sources, and nothing more than a connection adds', () => {
  let count = 0;
  for (const [key, lists] of Object.entries(recorded)) {
    const [way, name, place, ...marks] = key.split('.'), value = ['x', ...marks].join('.'); if (way !== 'ddl') continue;
    const menu = menus.get(`${name}.${place}`); assert.ok(menu, key);
    for (const [title, text] of Object.entries(lists)) {
      const items = itemsAt(menu, title); assert.ok(items, `${key} › ${title}`);
      const plain = all => all.map(item => item.replace(/^~/u, '')).filter(item => item !== '|'), ours = plain(line(items, new Set(), value)), theirs = plain(text.split('; ')).filter(item => item !== 'Regenerate DDL files');
      assert.deepEqual(ours.filter(item => !NEEDS.has(item) || theirs.includes(item)), theirs, `${key} › ${title}`); count++;
    }
  }
  assert.ok(count > 200, String(count));
});

test('a row of a recorded engine has one menu, and the other engines keep the one of SQLite', () => {
  const pattern = menu => { const [, one, exact] = /viewItem (?:=~ \/(.+)\/|== (\S+))$/u.exec(menu.scope); return new RegExp(one ?? `^${exact.replaceAll('.', '\\.')}$`, 'u'); };
  const at = value => [...menus].filter(([, menu]) => pattern(menu).test(value)).map(([place]) => place);
  assert.deepEqual([...treeEngines], ['postgresql', 'oracle', 'sqlserver', 'h2']);
  for (const engine of treeEngines) for (const more of ['', '.fixed', '.importData', '.noViewDdl.importData', '.guarded', '.importData.guarded']) {
    for (const place of ['schema', 'tables', 'table', 'views', 'view', 'column', 'indexes', 'index', 'triggers']) assert.deepEqual(at(`rocketbrain.tree.jdbc.${place}.${engine}${more}`), [`${engine}.${place}`]);
    for (const place of namePlaces) assert.deepEqual(at(`rocketbrain.names.${place}.${engine}`), [`${engine}.${place}`]);
  }
  for (const engine of ['postgresql', 'oracle']) assert.deepEqual(['views', 'view'].map(place => at(`rocketbrain.tree.jdbc.${place}.${engine}.materialized`)), [[`${engine}.materializedViews`], [`${engine}.materializedView`]]);
  for (const engine of ['hsqldb', 'derby', 'firebird', 'duckdb']) for (const place of namePlaces) assert.deepEqual(at(`rocketbrain.names.${place}.${engine}.noRename`), [`sqlite.name-${place}`]);
  assert.deepEqual([at('rocketbrain.tree.jdbc.table'), at('rocketbrain.tree.jdbc.view.fixed'), at('rocketbrain.tree.sqlite.table')], [['sqlite.table'], ['sqlite.view'], ['sqlite.table']]);
});

test('every command of these menus is known for its rows, and a row the driver only names has none that needs an object', () => {
  const flat = items => items.flatMap(item => item === '-' ? [] : item.s ? flat(item.s) : [item]);
  for (const engine of treeEngines) for (const [place, menu] of menus) {
    if (!place.startsWith(engine + '.')) continue;
    const ids = [...new Set(flat(menu.items).map(item => item.c).filter(Boolean))], isName = namePlaces.includes(place.split('.')[1]);
    for (const id of ids.filter(id => /^rocketbrain\.db\.(?:tree|names)\./u.test(id))) assert.ok(ROW_COMMANDS[id], `${place}: ${id}`);
    if (isName) assert.deepEqual(ids.filter(id => id.startsWith('rocketbrain.db.tree.') && !id.startsWith('rocketbrain.db.tree.key.')), [], place);
  }
  const has = (place, ...way) => way.reduce((items, title) => { const found = items.find(item => item.t === title); return found?.s ?? found; }, menus.get(place).items)?.c;
  assert.equal(has('postgresql.materializedView', 'Object Actions', 'Refresh Materialized View'), 'rocketbrain.db.tree.refreshView');
  assert.equal(has('postgresql.table', 'Object Actions', 'Disable triggers/constraints'), undefined);
  assert.deepEqual([has('postgresql.index', 'Rename…'), has('oracle.view', 'Rename…'), has('h2.trigger', 'Rename…'), has('postgresql.schema', 'Drop…'), has('h2.key', 'Drop…')], ['rocketbrain.db.tree.rename', undefined, undefined, undefined, 'rocketbrain.db.tree.drop']);
  assert.deepEqual(['Copy/Paste', 'Refresh'].map(title => has('h2.sequence', ...title === 'Refresh' ? [title] : [title, 'Copy Reference'])), ['rocketbrain.db.names.copyReference', 'rocketbrain.db.explorer.refresh']);
});

test('Go to DDL, Generate DDL, Drop and Rename are on for what a driver only names, and Rename only where the engine has a statement', () => {
  const row = (place, ...way) => way.reduce((items, title) => { const found = items.find(item => item.t === title); return found?.s ?? found; }, menus.get(place).items);
  for (const [place, value] of [['postgresql.rule', 'rocketbrain.names.rule.postgresql'], ['oracle.package', 'rocketbrain.names.package.oracle'], ['sqlserver.synonym', 'rocketbrain.names.synonym.sqlserver'], ['h2.routine', 'rocketbrain.names.routine.h2.function'], ['sqlite.name-sequence', 'rocketbrain.names.sequence.derby']]) {
    assert.deepEqual([['Navigation', 'Go to DDL'], ['SQL Scripts', 'Generate DDL to Clipboard'], ['Drop…'], ['Rename…']].map(way => row(place, ...way).c), ['goToDdl', 'copyDdl', 'drop', 'rename'].map(name => `rocketbrain.db.names.${name}`), place);
    assert.deepEqual(['Drop…', 'Rename…'].map(title => ['', '.noRename', '.fixed', '.guarded'].map(mark => isOnAt(row(place, title), value + mark))), [[true, true, false, false], [true, false, false, true]], place);
  }
  // H2 changes the name of neither, as in the original.
  assert.deepEqual(['h2.sequence', 'h2.constant'].map(place => row(place, 'Rename…').c), [undefined, undefined]);
  // A rule stands in its table: like a trigger it has no Generate DDL to Query Console.
  assert.equal(row('postgresql.rule', 'SQL Scripts').some(item => item.t === 'Generate DDL to Query Console'), false);
});
test('the text of a trigger can be read below every engine whose catalog has it', () => {
  const way = (place, title, inside) => menus.get(place).items.find(item => item.t === title).s.find(item => item.t === inside), at = (place, value) => [way(place, 'Navigation', 'Go to DDL'), way(place, 'SQL Scripts', 'Generate DDL to Clipboard')].map(item => isOnAt(item, value));
  for (const engine of treeEngines) assert.deepEqual(at(`${engine}.trigger`, `rocketbrain.tree.jdbc.trigger.${engine}`), [true, true], engine);
  assert.deepEqual([at('sqlite.trigger', 'rocketbrain.tree.jdbc.trigger.defined'), at('sqlite.trigger', 'rocketbrain.tree.jdbc.trigger'), at('sqlite.trigger', 'rocketbrain.tree.sqlite.trigger')], [[true, true], [false, false], [true, true]]);
  const table = root => ({ kind: 'x-object', objectTarget: { object: { name: 'crate', kind: 'TABLE' } }, parent: schema(root) }), trigger = root => placeValue(treePlace({ kind: 'source-element', elementKind: 'trigger', element: { name: 't' }, parent: table(root) }));
  assert.deepEqual(['hsqldb', 'derby', 'firebird'].map(engine => trigger(source(`${engine}-profile`)).includes('.defined')), [true, true, true]);
  assert.deepEqual([trigger(source('h2-profile')).includes('.defined'), trigger(source('cockroach-profile'))], [false, 'rocketbrain.tree.jdbc.trigger']);
});

const source = (kind, more = {}) => ({ kind, profileId: 'p', ...more }), schema = parent => ({ kind: 'source-schema', label: 'public', isCurrent: () => true, parent });
test('a row tells its engine where the menus of that engine are known', () => {
  const table = root => ({ kind: 'x-object', objectTarget: { object: { name: 'crate', kind: 'TABLE' } }, parent: schema(root) }), value = row => placeValue(treePlace(row));
  assert.equal(value(table(source('h2-profile'))), 'rocketbrain.tree.jdbc.table.h2.importData');
  assert.equal(value(table(source('jdbc-profile', { dialect: 'postgresql' }))), 'rocketbrain.tree.jdbc.table.postgresql');
  assert.equal(value(table(source('sqlserver-profile'))), 'rocketbrain.tree.jdbc.table.sqlserver');
  // Nobody saw the menus of these.
  for (const root of [source('jdbc-profile', { dialect: 'duckdb' }), source('jdbc-profile'), source('cockroach-profile')]) assert.equal(value(table(root)), 'rocketbrain.tree.jdbc.table');
  // Firebird has no schemas to choose from, and files and tables are copied into it.
  assert.equal(value(table(source('firebird-profile'))), 'rocketbrain.tree.jdbc.table.importData.noSchemas');
  assert.equal(value({ kind: 'source-element', elementKind: 'index', element: { name: 'i' }, parent: table(source('oracle-profile')) }), 'rocketbrain.tree.jdbc.index.oracle');
  assert.equal(value(table(source('sqlite-profile'))), 'rocketbrain.tree.sqlite.table');
});
test('a materialized view and its folder are told apart from a view', () => {
  const root = source('jdbc-profile', { dialect: 'postgresql' }), of = kind => ({ kind: 'jdbc-object', objectTarget: { object: { name: 'counts', kind } }, parent: schema(root) }), folder = objectKind => ({ kind: 'source-folder', objectKind, parent: schema(root) });
  assert.deepEqual([of('MATERIALIZED VIEW'), of('VIEW'), folder('materialized view'), folder('view')].map(row => treePlace(row).materialized), [true, undefined, true, undefined]);
  assert.equal(placeValue(treePlace(of('MATERIALIZED VIEW'))), 'rocketbrain.tree.jdbc.view.postgresql.materialized.noViewDdl');
});
test('a row below a read-only source has the menu DataGrip showed there', () => {
  // Recorded on 2026-12-31 below a PostgreSQL source with Read-only (docs/desktop-05720-data-source-options.md): what is off, and what is not there at all.
  const items = menus.get('postgresql.table').items, value = 'rocketbrain.tree.jdbc.table.postgresql.guarded', all = way => way.reduce((rows, title) => rows.find(item => item.t === title).s, items);
  const shows = (item, at = value) => !item.w?.includes('viewItem') || item.w.startsWith('!') !== new RegExp(/\/(.+)\//u.exec(item.w)[1], 'u').test(at), isOn = (item, at = value) => item.c && (!item.e || !new RegExp(/\/(.+)\//u.exec(item.e)[1], 'u').test(at));
  const titles = way => all(way).filter(item => item !== '-' && shows(item)).map(({ t }) => t);
  assert.ok(!titles([]).includes('Object Actions') && titles([]).includes('Rename…'));
  assert.deepEqual(titles(['Import/Export']).filter(title => /^(?:Import|Restore)/u.test(title)), []); assert.ok(titles(['Import/Export']).includes("Export with 'pg_dump'…"));
  const row = (title, way = []) => all(way).find(item => item.t === title);
  for (const [title, way] of [['Modify Table…'], ['Drop…'], ['Column', ['New']], ['Table', ['New']], ['View', ['New']]]) assert.deepEqual([Boolean(isOn(row(title, way))), Boolean(isOn(row(title, way), value.replace('.guarded', '')))], [false, true], title);
  assert.deepEqual([Boolean(isOn(row('Rename…'))), Boolean(isOn(row('Rename…'), value.replace('.guarded', '.fixed'))), Boolean(isOn(row('Edit Data')))], [true, false, true]);
  const folder = menus.get('postgresql.tables').items; assert.ok(!folder.find(item => item.t === 'SQL Scripts').s.some(item => item.t === 'Run SQL Script…' && shows(item)));
});
test('the rows below a read-only source say so, the row of the source itself does not', () => {
  const root = { ...source('jdbc-profile', { dialect: 'postgresql' }), sourceId: 's' }, table = { kind: 'jdbc-object', objectTarget: { object: { name: 'crate', kind: 'TABLE' } }, parent: schema(root) }, isReadOnly = id => id === 's';
  assert.deepEqual([guardMark(table, isReadOnly), guardMark(root, isReadOnly), guardMark(table, () => false), guardMark(table), guardMark(undefined, isReadOnly)], ['.guarded', '', '', '', '']);
  assert.equal(guardMark({ kind: 'table', parent: { kind: 'schema', parent: { kind: 'profile', profileId: 's' } } }, isReadOnly), '.guarded');
});
test('routines, sequences, types and the like and their folders are named below the engines whose catalogs are read', () => {
  const at = (root, more) => namePlace({ parent: schema(root), ...more }), pg = source('jdbc-profile', { dialect: 'postgresql' }), routine = { kind: 'source-name', elementKind: 'routine', element: { name: 'f', type: 'FUNCTION' } };
  assert.deepEqual(at(pg, routine), { place: 'routine', engine: 'postgresql', type: 'function' });
  assert.deepEqual(['routines', 'procedures', 'functions', 'sequences', 'types'].map(label => at(pg, { kind: 'source-folder', label })?.place), ['routines', 'routines', 'routines', 'sequences', 'types']);
  // The DuckDB program behind a source without a driver answers no questions about these.
  assert.deepEqual([at(source('jdbc-profile', { dialect: 'duckdb' }), routine), at(source('duckdb-profile'), routine)], [{ place: 'routine', engine: 'duckdb', type: 'function' }, undefined]);
  // The label of the folder of types is another one than up to 0.582.
  const h2 = source('h2-profile'); assert.deepEqual(['object types', 'synonyms', 'constants', 'packages'].map(label => at(h2, { kind: 'source-folder', label })?.place), ['types', 'synonyms', 'constants', undefined]);
  assert.equal(at(source('firebird-profile'), { kind: 'source-folder', label: 'packages', description: '1' }).place, 'packages');
  // H2 has no statement for another name of a sequence, PostgreSQL has one.
  const sequence = { kind: 'source-name', elementKind: 'sequence', element: { name: 's' } }; assert.deepEqual([at(h2, sequence), at(pg, sequence)].map(nameValue), ['rocketbrain.names.sequence.h2.noRename', 'rocketbrain.names.sequence.postgresql']);
  const rule = { kind: 'source-element', elementKind: 'rule', element: { name: 'keep' } }; assert.equal(nameValue(at(pg, rule)), 'rocketbrain.names.rule.postgresql'); assert.equal(at(h2, rule), undefined);
  const closed = source('jdbc-profile', { dialect: 'postgresql', contextValue: 'rocketbrain.jdbcProfileReadOnly' }); assert.equal(nameValue(at(closed, sequence)), 'rocketbrain.names.sequence.postgresql.fixed');
  assert.deepEqual([at(source('cockroach-profile'), routine), at(pg, { kind: 'source-folder', label: 'tables', objectKind: 'table' }), at(pg, { kind: 'source-folder', label: 'routines', prefixFolder: true }), namePlace({ ...routine, parent: { ...schema(pg), lastKnown: true } })], [undefined, undefined, undefined, undefined]);
});

test('Refresh Materialized View writes the statement of DataGrip', () => {
  const names = namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'public' }), view = { kind: 'view', type: 'materialized view', schema: 'public', name: 'shelf_counts' };
  assert.equal(refreshSql(view, names), 'refresh materialized view shelf_counts;');
  assert.equal(refreshSql(view, names, { qualify: 'always', noData: true }), 'refresh materialized view public.shelf_counts with no data;');
  assert.equal(refreshSql({ ...view, schema: 'stock' }, names), 'refresh materialized view stock.shelf_counts;');
});

test('a statement leaves out the schema the connection works in, also where the profile names none', async () => {
  const { createLiveConsoles } = require('../src/db/live/live-consoles'); let connection = { schema: 'PUBLIC', names: { mark: '"' } }, isOpen = true;
  const saved = { id: 'h', revision: 1, profile: { name: 'books', database: '/data/books' } }, adapter = { list: () => [saved], active: () => isOpen && { id: 'h', revision: 1 }, session: () => isOpen ? { id: 'h', revision: 1, connection } : undefined };
  const live = createLiveConsoles({ adapters: { h2: adapter }, database: {} }), of = () => live.workingSchema(live.find('h'));
  assert.equal(of(), 'PUBLIC'); assert.deepEqual(live.namingOf(live.find('h')), { mark: '"' }); connection = { schema: '' }; assert.equal(of(), undefined); isOpen = false; assert.equal(of(), undefined); assert.equal(live.namingOf(live.find('h')), undefined);
  // From the row to the statement: the database of this profile is a file, and no schema.
  const root = source('jdbc-profile', { dialect: 'postgresql' }), whole = { ...schema(root), id: 'public' }, folder = { id: 'mv', kind: 'source-folder', label: 'materialized views', objectKind: 'materialized view', parent: whole };
  const view = { id: 'one', kind: 'jdbc-object', objectTarget: { object: { name: 'totals', kind: 'MATERIALIZED VIEW', schema: 'public' } }, isCurrent: () => true, parent: folder }, ran = [], item = { id: 'p', name: 'books', dialect: 'postgresql', database: 'library', revision: 1 };
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, usual) => usual }) }, ProgressLocation: { Notification: 15 }, window: { showErrorMessage: async said => assert.fail(said), withProgress: async (_options, task) => task({ report() {} }, { onCancellationRequested: () => ({ dispose() {} }) }) },
    commands: { executeCommand: async (command, request) => command === 'rocketbrain.desktop.statements' ? { key: 'auto.0', text: request.texts['auto.0'], console: false } : undefined } };
  const refresh = async more => { const liveConsoles = { ofNode: () => item, find: () => item, run: async (_item, statements) => { ran.push(statements[0]); return { state: 'applied', completed: 1 }; }, ...more };
    await createTreeObjects(vscode, { database: { databaseExplorerChildren: async () => [], selectedDatabaseExplorerItems: () => [] }, dbConnections: { liveConsoles }, objectSources: {}, subscriptions: [] }).refreshView(view); };
  await refresh({ workingSchema: () => 'public' }); await refresh({ workingSchema: () => 'stock' }); await refresh({ workingSchema: () => undefined });
  assert.deepEqual(ran, ['refresh materialized view totals;', 'refresh materialized view public.totals;', 'refresh materialized view public.totals;']);
});

test('Refresh Materialized View asks with its statements and runs them for a view, a folder and a schema', async () => {
  const root = source('jdbc-profile', { dialect: 'postgresql' }), whole = { ...schema(root), id: 'public' }, folder = { id: 'mv', kind: 'source-folder', label: 'materialized views', objectKind: 'materialized view', parent: whole }, plain = { id: 'v', kind: 'source-folder', label: 'views', objectKind: 'view', parent: whole };
  const view = (name, kind, parent) => ({ id: name, kind: 'jdbc-object', objectTarget: { object: { name, kind, schema: 'public' } }, isCurrent: () => true, parent }), one = view('shelf_counts', 'MATERIALIZED VIEW', folder), two = view('totals', 'MATERIALIZED VIEW', folder), other = view('thick', 'VIEW', plain);
  const below = new Map([[whole, [plain, folder]], [folder, [one, two]], [plain, [other]]]), item = { id: 'p', name: 'books', dialect: 'postgresql', database: 'public', revision: 1 }, asked = [], ran = []; let choice = 'auto.0';
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, usual) => usual }) }, ProgressLocation: { Notification: 15 }, window: { showErrorMessage: async text => assert.fail(text), withProgress: async (_options, task) => task({ report() {} }, { onCancellationRequested: () => ({ dispose() {} }) }) },
    commands: { executeCommand: async (command, request) => { if (command === 'rocketbrain.desktop.statements') { asked.push(request); return choice && { key: choice, text: request.texts[choice], console: false }; } } } };
  const live = { ofNode: () => item, find: () => item, run: async (_item, statements) => { ran.push(statements); return { state: 'applied', completed: statements.length }; } };
  const actions = createTreeObjects(vscode, { database: { databaseExplorerChildren: async row => below.get(row) ?? [], selectedDatabaseExplorerItems: () => [] }, dbConnections: { liveConsoles: live }, objectSources: {}, subscriptions: [] });
  await actions.refreshView(one);
  assert.deepEqual([asked[0].title, asked[0].qualify, asked[0].boxes, asked[0].reformat], ['Refresh Materialized View…', true, ['Add WITH NO DATA clause'], true]);
  assert.deepEqual(asked[0].texts, { 'auto.0': 'refresh materialized view shelf_counts;', 'auto.1': 'refresh materialized view shelf_counts with no data;', 'never.0': 'refresh materialized view shelf_counts;', 'never.1': 'refresh materialized view shelf_counts with no data;',
    'always.0': 'refresh materialized view public.shelf_counts;', 'always.1': 'refresh materialized view public.shelf_counts with no data;' });
  await actions.refreshView(folder); choice = 'always.1'; await actions.refreshView(whole);
  assert.deepEqual(ran, [['refresh materialized view shelf_counts;'], ['refresh materialized view shelf_counts;', 'refresh materialized view totals;'], ['refresh materialized view public.shelf_counts with no data;', 'refresh materialized view public.totals with no data;']]);
  choice = undefined; assert.deepEqual(await actions.refreshView(one), { state: 'cancelled' });
  await assert.rejects(actions.refreshView(other), { message: 'There is no materialized view here.' });
  item.readOnly = true; await assert.rejects(actions.refreshView(one), { message: 'The selected data source is read only.' });
  assert.equal(ran.length, 3);
});

const PARTS = { view: { kind: 'view', name: 'tall' }, materialized: { kind: 'view', type: 'materialized view', name: 'tall' }, index: { kind: 'index', name: 'by_note', table: 'crate' }, trigger: { kind: 'trigger', name: 'stamp', table: 'crate' }, key: { kind: 'key', name: 'crate_uq', table: 'crate' }, foreignKey: { kind: 'foreignKey', name: 'crate_fk', table: 'crate' }, check: { kind: 'check', name: 'crate_ck', table: 'crate' } };
test('Rename of what is no table and no column has the words of the engine', async () => {
  const texts = async dialect => Object.fromEntries(await Promise.all(Object.entries(PARTS).map(async ([part, target]) => [part, await renamer({ ...target, schema: 'stock' }, namesOf({ family: 'jdbc', dialect, current: 'stock' })).then(write => write('other')[0].replace(/\s*\n\s*/gu, ' ').replaceAll('"', ''), error => `! ${error.message}`)])));
  const constraint = name => `alter table crate rename constraint ${name} to other;`, constraints = { key: constraint('crate_uq'), foreignKey: constraint('crate_fk'), check: constraint('crate_ck') };
  assert.deepEqual(await texts('postgresql'), { view: 'alter table tall rename to other;', materialized: 'alter table tall rename to other;', index: 'alter index by_note rename to other;', trigger: 'alter trigger stamp on crate rename to other;', ...constraints });
  assert.deepEqual(await texts('h2'), { view: 'alter view tall rename to other;', materialized: 'alter view tall rename to other;', index: 'alter index by_note rename to other;', trigger: '! Rocketbrain cannot rename a trigger of this engine.', ...constraints });
  const oracle = await texts('oracle'); assert.deepEqual([oracle.view, oracle.trigger, oracle.key], ['! Rocketbrain cannot rename a view of this engine.', 'alter trigger stamp rename to other;', constraint('crate_uq')]);
  const server = await texts('sqlserver'); assert.deepEqual([server.view, server.index, server.key], ["exec sp_rename 'tall', 'other';", "exec sp_rename 'crate.by_note', 'other', 'INDEX';", "exec sp_rename 'crate_uq', 'other';"]);
  // Without its table and without its name nothing is written.
  const names = namesOf({ family: 'jdbc', dialect: 'postgresql' });
  await assert.rejects(renamer({ kind: 'index', name: 'by_note' }, names), { message: 'Database Explorer does not know the table of by_note. Refresh Database Explorer.' });
  await assert.rejects(renamer({ kind: 'key', primary: true, table: 'crate' }, names), { message: 'The name of this primary key is not known, so it cannot be renamed.' });
  for (const dialect of ['derby', 'duckdb', 'firebird']) await assert.rejects(renamer(PARTS.index, namesOf({ family: 'jdbc', dialect })), { message: 'Rocketbrain cannot rename an index of this engine.' });
});

test('the commands of a named row copy its reference and go to its data source', async t => {
  const commands = new Map(), copied = [], ran = [], errors = [], root = { ...source('jdbc-profile', { dialect: 'postgresql' }), contextValue: 'rocketbrain.jdbcProfileActive' }, folder = { kind: 'source-folder', label: 'sequences', parent: schema(root) };
  const vscode = { workspace: { isTrusted: true }, env: { clipboard: { writeText: async text => { copied.push(text); } } }, window: { showErrorMessage: async text => { errors.push(text); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, row) => { ran.push([id, row]); } } };
  const one = { kind: 'source-name', elementKind: 'sequence', element: { name: 'numbers' }, parent: folder }, two = { ...one, element: { name: 'Odd Name' } };
  const held = registerNameRows(vscode, { database: { selectedDatabaseExplorerItem: () => one }, namesOf: () => namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'public' }) });
  await commands.get('rocketbrain.db.names.copyReference')(); await commands.get('rocketbrain.db.names.copyReference')(two, [one, two]);
  assert.deepEqual(copied, ['public.numbers', 'public.numbers\npublic."Odd Name"']);
  await commands.get('rocketbrain.db.names.newConsole')(folder); await commands.get('rocketbrain.db.names.runScript')(one);
  assert.deepEqual(ran, [['rocketbrain.db.explorer.newConsole', root], ['rocketbrain.sql.runScriptOnSource', root]]);
  await commands.get('rocketbrain.db.names.copyReference')(folder); await commands.get('rocketbrain.db.names.newConsole')({ kind: 'jdbc-object' });
  assert.deepEqual(errors, ['Select a routine, a sequence or a type in Database Explorer.', 'Select a routine, a sequence or a type in Database Explorer.']);
  held.dispose(); assert.equal(commands.size, 0);
});

test('New and Modify are on for the tables and views of PostgreSQL, and off for the engines whose statements are not written', () => {
  const rows = new Map(databaseTreeMenus([]).map(({ place, items }) => [place, items])), on = (place, title) => { const all = rows.get(place), found = all.concat(all.find(row => row.t === 'New')?.s ?? []).filter(row => row.t === title); assert.equal(found.length, 1, `${place} ${title}`); return found[0].c?.replace('rocketbrain.db.tree.', ''); };
  const free = "!(viewItem =~ /\\.(?:fixed|guarded)/)", made = { Column: 'newColumn', 'Unique Key': 'newKey', 'Foreign Key': 'newForeignKey', Index: 'newIndex', Check: 'newCheck', Table: 'newTable', View: 'newView', 'Materialized View': 'newMaterializedView' };
  for (const [title, command] of Object.entries(made)) { assert.equal(on('database-postgresql-table', title), command); const row = rows.get('database-postgresql-table').find(({ t }) => t === 'New').s.find(({ t }) => t === title); assert.equal(row.e, free, 'only a source that cannot be changed turns it off'); }
  for (const [place, title] of [['table', 'Table'], ['view', 'View'], ['materializedView', 'Materialized View'], ['column', 'Column'], ['key', 'Key'], ['foreignKey', 'Foreign Key'], ['index', 'Index'], ['check', 'Check']]) { assert.equal(on(`database-postgresql-${place}`, `Modify ${title}…`), 'modify'); assert.equal(rows.get(`database-postgresql-${place}`).find(({ t }) => t === `Modify ${title}…`).e, free); }
  // The window has no place for the index of a materialized view, nor for a schema or a sequence.
  assert.equal(on('database-postgresql-materializedView', 'Index'), undefined); for (const title of ['Schema', 'Sequence', 'Operator']) assert.equal(on('database-postgresql-schema', title), undefined);
  for (const engine of ['oracle', 'sqlserver', 'h2']) { const { e } = rows.get(`database-${engine}-table`).find(({ t }) => t === 'Modify Table…'); assert.match(e, /tree\\\.jdbc/u); }
});
