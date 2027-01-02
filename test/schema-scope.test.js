'use strict';

// Which schemas are read of a data source whose driver tells the catalog (docs/desktop-05740-schemas-to-read.md): the rules, what the workers read by
// them in a real JVM, and what the tree, the search and the saved outline make of several schemas. The driver is a stand-in, but for the test of H2.

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { examineJdbcDriver, runJdbc, openJdbcSession } = require('../src/db/jdbc');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { createSchemaScopes, scopeOf, isUsual, wireScope, whyNoPattern } = require('../src/db/schema-scope');
const { schemasOf, schemaCount } = require('../src/db/engine-tree');
const { keepOutline } = require('../src/db/kept-outline');
const { createSchemaScopeChooser } = require('../src/db/schema-scope-vscode');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { catalogNames, schemaList, plainKind } = require('../src/db/jdbc-schema-names');

const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME || process.env.ROCKETBRAIN_JDBC_JAVA_HOME, needs = { skip: !javaHome, timeout: 120000 };
let folder, profile, files = 0;
test.after(() => { if (folder) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
async function database({ product = 'H2', schema = 'SHOP', rows = [] }) {
  if (!profile) {
    folder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rb-scope-driver-'));
    const tool = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name), classes = path.join(folder, 'classes'), jar = path.join(folder, 'driver.jar');
    execFileSync(tool('javac'), ['-encoding', 'UTF-8', '-d', classes, path.join(__dirname, 'fixtures', 'catalog-driver', 'CatalogDriver.java')], { windowsHide: true });
    execFileSync(tool('jar'), ['--create', '--file', jar, '-C', classes, '.'], { windowsHide: true });
    profile = await examineJdbcDriver(jar, 'fixture.CatalogDriver');
  }
  const file = path.join(folder, `scope-${++files}.txt`), told = { getDatabaseProductName: product, getDatabaseProductVersion: '1', getDriverName: 'Fixture', getDriverVersion: '1', getSchema: schema, getIdentifierQuoteString: '"' };
  fs.writeFileSync(file, [...Object.entries(told).map(pair => ['says', ...pair]), ...rows.map(([question, row]) => [question, ...Object.entries(row).map(pair => pair.join('='))])].map(line => line.join('\t')).join('\n'));
  return { javaHome, profile, credential: { url: 'jdbc:catalog:' + file, user: 'reader', password: 'none' } };
}
const schemaRow = (name, catalog) => ['getSchemas', { TABLE_SCHEM: name, ...(catalog && { TABLE_CATALOG: catalog }) }];
const table = (schema, name, kind = 'TABLE') => ['getTables', { TABLE_SCHEM: schema, TABLE_NAME: name, TABLE_TYPE: kind }];
const routine = (schema, name) => ['getProcedures', { PROCEDURE_SCHEM: schema, PROCEDURE_NAME: name, PROCEDURE_TYPE: '2', SPECIFIC_NAME: name + '_1' }];
const read = ({ objects }) => objects.map(item => `${item.schema}.${item.name}`);

test('a scope keeps its rules only, and one without a rule reads the default schema', async () => {
  assert.deepEqual(scopeOf(undefined), { all: false, standard: true, names: [], patterns: [] });
  assert.deepEqual(scopeOf({ all: 'yes', names: ['a', 'a', '', 7, 'x\0y'], patterns: ['b.*'], more: 1 }), { all: false, standard: false, names: ['a'], patterns: ['b.*'] });
  assert.ok(isUsual({}) && isUsual({ standard: true }) && !isUsual({ standard: true, names: ['a'] }) && !isUsual({ names: ['a'] }));
  assert.equal(wireScope({ standard: true }), '');
  assert.equal(wireScope({ all: true, standard: true, names: ['a b'], patterns: ['c.*'] }), 'A\0D\0Na b\0Pc.*');
  assert.ok(whyNoPattern('(') && whyNoPattern('') && !whyNoPattern('sales_.*'));
  const kept = new Map(), memento = { get: key => kept.get(key), update: async (key, value) => { if (value === undefined) kept.delete(key); else kept.set(key, value); } }, scopes = createSchemaScopes({ memento });
  assert.equal(await scopes.set('one', { standard: true, names: ['a'] }), true);
  assert.equal(await scopes.set('one', { standard: true, names: ['a'] }), false);
  assert.deepEqual([scopes.get('one').names, scopes.get('other').names], [['a'], []]);
  await scopes.set('one', {});
  assert.equal(kept.size, 0, 'what everyone has is not kept');
});

test('the worker reads the default schema and those of the scope, and names all schemas', needs, async t => {
  const db = await database({ rows: ['SHOP', 'AUDIT', 'SALES_1', 'SALES_2', 'EMPTY'].map(name => schemaRow(name)).concat([schemaRow('ELSEWHERE', 'other'), table('SHOP', 'ITEM'), table('AUDIT', 'LOG'), table('SALES_1', 'A'), table('SALES_2', 'B'),
    table('AUDIT', 'KEPT', 'SYSTEM TABLE'), table('SHOP', 'OWN', 'SYSTEM TABLE'), routine('SHOP', 'TOTAL'), routine('AUDIT', 'SEEN')]) });
  const ask = scope => runJdbc({ ...db, operation: 'catalog', scope });
  const usual = await ask();
  assert.deepEqual(read(usual), ['SHOP.ITEM', 'SHOP.OWN'].filter(name => read(usual).includes(name)));
  assert.deepEqual([usual.others, usual.withoutCurrent, usual.schemasTruncated], [undefined, undefined, false]);
  const all = usual.schemas; assert.deepEqual(all, ['AUDIT', 'ELSEWHERE', 'EMPTY', 'SALES_1', 'SALES_2', 'SHOP']);
  const two = await ask({ standard: true, names: ['AUDIT', 'GONE', 'EMPTY'] });
  assert.deepEqual(two.others.map(one => one.name), ['AUDIT', 'EMPTY'], 'a schema the server does not have is no error');
  assert.deepEqual([two.routines.map(item => item.name), two.others[0].routines.map(item => item.name)], [['TOTAL'], ['SEEN']]);
  assert.ok(read(two).includes('SHOP.ITEM') && read(two).includes('AUDIT.LOG') && !read(two).includes('SALES_1.A'));
  assert.deepEqual((await ask({ patterns: ['SALES_\\d'] })).others.map(one => one.name), ['SALES_1', 'SALES_2']);
  const without = await ask({ patterns: ['SALES_\\d'] });
  assert.deepEqual([without.withoutCurrent, read(without)], [true, ['SALES_1.A', 'SALES_2.B']]);
  assert.equal((await ask({ names: ['GONE'] })).withoutCurrent, undefined, 'where the rules find nothing the default schema is read');
  assert.equal((await ask({ all: true })).others.length, 5);
  // Every shown schema was hidden: the names of all are there and nothing else.
  const none = await ask({ none: true }); assert.deepEqual([none.withoutCurrent, read(none), none.others, none.schemas], [true, [], undefined, all]);
  assert.equal((await ask({ patterns: ['('], names: ['AUDIT'] })).others.length, 1);

  const session = await openJdbcSession({ ...db, scope: { standard: true, names: ['AUDIT'] } });
  try {
    assert.deepEqual(session.catalog.others.map(one => one.name), ['AUDIT']);
    assert.deepEqual((await session.run({ operation: 'catalog', scope: { names: ['SALES_1'] } })).others.map(one => one.name), ['SALES_1']);
    assert.equal((await session.run({ operation: 'catalog' })).others, undefined);
  } finally { await session.close(); }
  const source = createJdbcSource({ engine: 'h2', dialect: 'h2', profile: db.profile, credential: db.credential, getJavaHome: () => javaHome }); t.after(() => source.close());
  const live = await source.connect({ autocommit: true });
  assert.deepEqual(await live.report({ operation: 'catalog', scope: { standard: true, names: ['AUDIT', 'EMPTY'] } }), two, 'the process of a console reads the same');
});

test('a driver without a list of schemas is read as before', needs, async () => {
  const db = await database({ schema: 'MAIN', rows: [table('MAIN', 'T')] }), found = await runJdbc({ ...db, operation: 'catalog', scope: { all: true } });
  assert.deepEqual([read(found), found.schemas, found.others], [['MAIN.T'], undefined, undefined]);
});

const catalog = { connection: { catalog: 'db', schema: 'public' }, objects: [{ catalog: 'db', schema: 'public', name: 'a', kind: 'TABLE' }, { catalog: 'db', schema: 'second', name: 'b', kind: 'SYSTEM VIEW' }], truncated: false,
  routines: [{ type: 'FUNCTION', name: 'f' }], routinesTruncated: false, schemas: ['audit', 'public', 'second', 'third'], schemasTruncated: false, others: [{ name: 'second', routines: [{ type: 'PROCEDURE', name: 'p' }], routinesTruncated: false }, { name: 'third' }] };
test('the tree has a row for every schema that was read, each with its own names', () => {
  const rows = schemasOf(catalog.objects, catalog.connection, () => ({}), catalog);
  assert.deepEqual(rows.map(row => [row.name, row.objects.map(item => [item.name, item.kind]), row.routines?.map(item => item.name)]), [['public', [['a', 'table']], ['f']], ['second', [['b', 'view']], ['p']], ['third', [], undefined]]);
  assert.ok(rows.every(row => !row.nameless));
  assert.deepEqual([schemaCount(3, catalog), schemaCount(4, catalog), schemaCount(1, undefined), schemaCount(2, { schemas: ['a', 'b'], schemasTruncated: true })], ['3 of 4', '4', '1', '2 of 2+']);
  const without = schemasOf([catalog.objects[1]], catalog.connection, () => ({}), { ...catalog, routines: undefined, withoutCurrent: true });
  assert.deepEqual(without.map(row => row.name), ['second', 'third']);
  assert.deepEqual(schemasOf([], catalog.connection, () => ({}), { others: [{ name: 'second' }] }).map(row => row.name), ['public', 'second'], 'an empty default schema that was read is shown');
  assert.equal(plainKind('SYSTEM VIEW'), 'VIEW');
});

test('the saved outline keeps the schemas and nothing of the connection', () => {
  const kept = keepOutline({ ...catalog, jdbc: true, loadedAt: '2026-12-31T00:00:00.000Z', connectionId: 'secret' });
  assert.deepEqual([kept.schemas, kept.others, kept.connectionId], [catalog.schemas, [{ name: 'second', routines: [{ name: 'p', type: 'PROCEDURE' }], routinesTruncated: false }, { name: 'third' }], undefined]);
  assert.equal(keepOutline({ ...catalog, jdbc: true, loadedAt: '2026-12-31T00:00:00.000Z', others: [{ name: 7 }] }), undefined);
  assert.deepEqual(schemaList(catalog).others, [{ name: 'second' }, { name: 'third' }]);
  assert.notEqual(catalogNames(catalog).others[0].routines[0], catalog.others[0].routines[0], 'a session gives copies away');
});
/** The chooser over sources of one window. `answer` is what the list of the window gives. */
function chooserOver(items, { answer, kept } = {}) {
  const memory = new Map(), calls = [], at = { answer, trusted: true }, memento = { get: key => memory.get(key), update: async (key, value) => { if (value === undefined) memory.delete(key); else memory.set(key, value); } };
  const rows = items.map(item => ({ kind: 'h2-profile', engine: 'h2', dialect: 'h2', isOpen: false, active() { return this.isOpen; }, ...item })), scopes = createSchemaScopes({ memento });
  const live = { find: id => rows.find(row => row.id === id), async refresh(row) { calls.push(['refresh', row.id, scopes.get(row.id)]); if (at.fails) throw Error(at.fails); } };
  const vscode = { commands: { async executeCommand(command, state) { calls.push([command, state]); return at.answer; } }, window: { showWarningMessage: message => { calls.push(['warning', message]); }, async showQuickPick(list, options) { calls.push(['pick', list.map(item => [item.label, item.picked]), options.canPickMany]); return at.answer?.(list); } }, workspace: { isTrusted: true } };
  const make = more => createSchemaScopeChooser(vscode, { scopes, live, catalogOf: row => row.catalog, outlineOf: async () => kept, isTrusted: () => at.trusted, ...more });
  return { rows, calls, at, scopes, make, chooser: make() };
}
const OPEN = { id: 'a', name: 'Shop', isOpen: true, catalog: { connection: { schema: 'PUBLIC' }, schemas: ['AUDIT', 'INFORMATION_SCHEMA', 'PUBLIC'] } };

test('what is chosen at a connected source is kept and read at once, and any other source reads it when it connects', async () => {
  const at = chooserOver([OPEN, { id: 'b', name: 'Closed' }, { id: 'c', name: 'File', engine: 'firebird' }], { answer: { all: false, standard: true, names: ['AUDIT'], patterns: [] }, kept: { connection: { schema: 'PUBLIC' }, schemas: ['PUBLIC', 'OLD'] } });
  assert.equal(await at.chooser.choose('a'), true);
  assert.deepEqual(at.calls.splice(0), [['rocketbrain.desktop.schemaScope', { id: 'a', name: 'Shop', scope: scopeOf(), current: 'PUBLIC', isConnected: true, schemas: ['AUDIT', 'INFORMATION_SCHEMA', 'PUBLIC'], truncated: false, system: ['INFORMATION_SCHEMA'] }], ['refresh', 'a', scopeOf({ standard: true, names: ['AUDIT'] })]]);
  assert.equal(await at.chooser.choose('a'), false, 'the same again reads nothing'); assert.equal(at.calls.splice(0).length, 1);
  assert.equal(await at.chooser.choose('b'), true); const [[, state], ...rest] = at.calls.splice(0); assert.deepEqual([state.schemas, state.isConnected, rest], [['PUBLIC', 'OLD'], false, []]);
  at.at.answer = undefined; assert.equal(await at.chooser.choose('a'), false, 'Escape changes nothing'); assert.deepEqual(at.scopes.get('a').names, ['AUDIT']);
  await assert.rejects(at.chooser.choose('c'), { message: 'File has no schemas to choose from.' }); await assert.rejects(at.chooser.choose('gone'), /was removed or changed/u); await assert.rejects(at.chooser.refresh('b'), { message: 'Connect Closed to read its schemas.' });
  at.at.trusted = false; await assert.rejects(at.chooser.choose('a'), /Trust this workspace/u);
});

test('a driver that lists no schemas is told, and the plain extension offers the same rules in a list of its own', async () => {
  const at = chooserOver([{ ...OPEN, catalog: { connection: { catalog: 'main' } } }], { answer: list => list.filter(item => item.all || item.own === 'x') }); at.scopes.set('a', { standard: true, names: ['x'], patterns: ['s_.*'] });
  assert.deepEqual([(await at.chooser.stateOf('a')).problem, at.chooser.known('a').current], ['The driver of this data source does not list its schemas.', 'main']);
  assert.equal(await at.make({ isDesktop: false }).choose('a'), true); assert.deepEqual(at.calls[0], ['pick', [['All schemas', false], ['Default schema (main)', true], ['x', true]], true]);
  assert.deepEqual(at.scopes.get('a'), { all: true, standard: false, names: ['x'], patterns: ['s_.*'] }, 'an expression stays, though that list cannot show it');
});

test('the page Schemas waits for Apply, reads a connected source again and leaves its settings alone', async () => {
  const id = '22222222-2222-4222-8222-222222222222', at = chooserOver([{ ...OPEN, id }]), saves = [], row = { id, revision: 1, engine: 'h2', passwordPolicy: 'never', hasSavedPassword: false, driverStatus: 'ready', profile: { id, name: 'Shop', host: 'localhost', port: 9092, database: 'shop', file: '', user: 'sa', jar: 'h2.jar', connectionType: 'remote' } };
  let rows = [row]; const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const h2Adapter = { list: () => structuredClone(rows), normalize: profile => profile, async test() {}, async save(request) { saves.push(request.profile.name); }, async remove() { rows = []; } };
  // The sources of the database service are those of MySQL and MariaDB: this one is not among them.
  const database = { sources: { has: () => false }, activeConnectionProfile: () => undefined }, open = () => createDataSourceDialogSession(manager, { selectedId: id, h2Adapter, database, schemaScopes: at.chooser, connectSaved: async () => assert.fail('nothing is connected') });
  let dialog = open(), state = await dialog.dispatch({ action: 'tab', value: 'Schemas' });
  assert.deepEqual([state.schemaScope.schemas, state.schemaScope.scope, state.schemaScope.isConnected, state.actions.apply], [['AUDIT', 'INFORMATION_SCHEMA', 'PUBLIC'], scopeOf(), true, false]);
  state = await dialog.dispatch({ action: 'edit', values: { schemaScope: { standard: true, names: ['AUDIT'], patterns: [] } } }); assert.deepEqual([state.schemaScope.scope.names, state.actions.apply, state.dataSources[0].dirty, at.scopes.get(id).names], [['AUDIT'], true, true, []]);
  await assert.rejects(dialog.dispatch({ action: 'edit', values: { schemaScope: { patterns: ['('] } } }), { message: 'This is not a regular expression.' });
  await dialog.dispatch({ action: 'cancel' }); assert.deepEqual(at.scopes.get(id).names, []);
  dialog = open(); await dialog.dispatch({ action: 'edit', values: { schemaScope: { standard: true, names: ['AUDIT'] } } }); at.at.fails = 'The server went away.'; state = await dialog.dispatch({ action: 'apply' }); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([at.scopes.get(id).names, state.lastApply, state.actions.apply, saves], [['AUDIT'], { attempted: 1, applied: 1, partial: false, failed: false }, false, []]);
  assert.deepEqual(at.calls, [['refresh', id, scopeOf({ standard: true, names: ['AUDIT'] })], ['warning', 'The schemas of Shop were chosen, but could not be read: The server went away.']]);
  await dialog.dispatch({ action: 'duplicate' }); state = dialog.snapshot(); assert.deepEqual([state.schemaScope.scope.names, state.schemaScope.isConnected, state.schemaScope.schemas], [['AUDIT'], false, undefined], 'a copy reads the same schemas');
  await dialog.dispatch({ action: 'cancel' }); dialog = open(); await dialog.dispatch({ action: 'remove' }); await dialog.dispatch({ action: 'apply' }); assert.deepEqual(at.scopes.get(id).names, [], 'a removed source leaves nothing behind');
});
