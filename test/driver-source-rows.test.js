'use strict';

// The rows of the data sources that run on a JDBC driver of the user, and of PostgreSQL profiles, in Database Explorer: each table is an object
// with a place, its menu works, a double-click opens it, and what its menu changed is read again. The modules are those of the application, put
// together as src/extension.js does. The stand-ins are the editor and the driver process, which keeps its tables in a Map and does what the
// statements say.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createFirebirdProfileTree } = require('../src/db/engine-trees');
const { schemasOf } = require('../src/db/engine-tree');
const { defaults } = require('../src/db/explorer-view-options');
const { registerJdbc } = require('../src/db/jdbc-vscode');
const { createJdbcSearch } = require('../src/db/jdbc-search');
const { createJdbcDocumentation } = require('../src/db/jdbc-documentation');
const { registerSchemaDiagrams } = require('../src/db/schema-erd-vscode');
const { createSourceContents } = require('../src/db/source-contents');
const { createJdbcSources } = require('../src/db/live/jdbc-source');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { targetOf } = require('../src/db/tree-objects');
const { treePlace } = require('../src/db/tree-place');

const DRIVER = '11111111-1111-4111-8111-111111111111', PROFILE = '22222222-2222-4222-8222-222222222222', DUCK = 'jdbc:duckdb:C:/work/shop.duckdb', GENERATED = 'jdbc:firebird://127.0.0.1:3050/C:/work/shop.fdb';
class EventEmitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id) { this.id = id; } }
const labelOf = row => String(row.label?.label ?? row.label);
const columns = (...names) => names.map(name => ({ name, typeName: 'INTEGER', nullable: true }));

/**
 * A database behind a driver. `at`: the catalog and the schema the driver names for its connections and its tables. `tables`: { name: { kind, columns } }.
 * A table in `locked` keeps whoever reads it waiting until he gives up. `isDeaf`: he does not hear of it for a while.
 */
function engine(at, tables, { isDeaf = false, truncated = false, names } = {}) {
  const locked = new Set(), known = new Map(Object.entries(tables)), ran = [], asked = [], place = { catalog: at.catalog ?? null, schema: at.schema ?? null };
  const nameIn = text => text.split('.').at(-1).replaceAll('"', '');
  const found = name => known.get(name) ?? (() => { throw Error(`There is no table ${name}.`); })();
  async function report({ operation, object, credential, signal }) {
    asked.push(operation === 'describe' ? object.name : operation);
    await new Promise(setImmediate); // The answer of another process takes a moment.
    if (operation === 'describe' && locked.has(object.name)) await new Promise((_resolve, reject) => {
      const stop = () => setTimeout(() => reject(Object.assign(Error('cancelled'), { code: 'ROCKETBRAIN_JDBC_CANCELLED' })), isDeaf ? 1500 : 0);
      if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
    });
    if (credential?.password === 'wrong') throw Object.assign(Error('refused'), { code: 'ROCKETBRAIN_JDBC_CONNECTION' });
    if (operation === 'describe') { const { columns, keys = [], foreignKeys = [], indexes = [], viewDefinition, triggers } = found(object.name); return structuredClone({ columns, keys, foreignKeys, indexes, viewDefinition, triggers }); }
    return { connection: { product: 'Fixture', version: '18.1', ...place }, objects: [...known].map(([name, { kind = 'TABLE' }]) => ({ ...place, name, kind })), truncated, ...names };
  }
  async function run(sql) {
    const [, table, column] = /^alter table (\S+)\s+drop (?:column )?(\w+)$/u.exec(sql.trim()) ?? [], dropped = /^drop table (?:if exists )?(\S+)/u.exec(sql)?.[1];
    if (table) found(nameIn(table)).columns = found(nameIn(table)).columns.filter(item => item.name !== column);
    else if (dropped) { found(nameIn(dropped)); known.delete(nameIn(dropped)); } else throw Error('Syntax error.');
    ran.push(sql);
    return { results: [{ updateCount: 0 }] };
  }
  function connect() {
    let closed = false; const state = () => ({ open: !closed, inTransaction: false, ...at });
    return { server: { version: '18.1' }, state, closed: () => closed, onLost() {}, run, report, setAutocommit: async () => state(), close: async () => { closed = true; } };
  }
  return { known, ran, asked, locked, report, connect };
}

/** Database Explorer with a PostgreSQL profile and an approved driver of the user. `engines`: the database behind the start of a URL. */
function explorer(t, engines) {
  const at = url => Object.entries(engines).find(([start]) => url.startsWith(start))[1], commands = new Map(), errors = [], opened = [], windows = [], warnings = [], works = { titles: [], started: 0, cancels: [] };
  const version = (id, driverClass) => ({ id, name: 'Initial driver', driverClass, jar: path.resolve('driver.jar'), sha256: 'b'.repeat(64), size: 1024, libraries: [] });
  const state = new Map([['rocketbrain.jdbc.profiles.v1', { version: 2, profiles: [
    { id: DRIVER, name: 'Fixture driver', selectedVersion: DRIVER, versions: [version(DRIVER, 'org.fixture.Driver')], user: '', urlTemplate: 'jdbc:duckdb:' },
    { id: PROFILE, name: 'reports', selectedVersion: PROFILE, versions: [version(PROFILE, 'org.postgresql.Driver')], user: 'reader', postgresql: { host: '127.0.0.1', port: 5432, database: 'reports', schema: 'public', tls: 'loopback' } }] }]]);
  const vscode = { EventEmitter, TreeItem, ThemeIcon, TreeItemCollapsibleState: { None: 0, Collapsed: 1 }, ProgressLocation: { Notification: 1 }, Uri: { from: value => value }, env: { clipboard: { writeText: async text => { windows.push(text); } } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: () => '' }), registerTextDocumentContentProvider: () => ({ dispose() {} }) },
    window: { showErrorMessage: async text => { errors.push(text); }, showInformationMessage: async () => {}, showInputBox: async () => 'secret', showWarningMessage: async text => { warnings.push(text); },
      withProgress: (options, work) => { works.titles.push(options.title); return work({ report() {} }, { isCancellationRequested: false, onCancellationRequested: cancel => { works.cancels.push(cancel); return { dispose() {} }; } }); } },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() {} }; }, executeCommand: async (id, ...args) => commands.get(id)?.(...args) } };
  const tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode, () => defaults);
  const database = { attachJdbcSource: source => tree.attachJdbcSource(source), refreshDatabaseExplorer() {}, databaseExplorerChildren: row => tree.getChildren(row), selectedDatabaseExplorerItem: () => undefined,
    openLiveTable: async ({ source, schema, table }) => { opened.push([source.name, schema, table]); return table; } };
  const sources = createJdbcSources({ getJavaHome: () => '', read: options => { if (options.operation === 'describe') works.started++; return at(options.credential.url).report(options); },
    start: async () => ({ connect: async ({ credential }) => at(credential.url).connect(), closed: () => false, close: async () => {} }) });
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => structuredClone(state.get(key) ?? fallback), update: async (key, value) => { state.set(key, structuredClone(value)); } } };
  const jdbc = registerJdbc(vscode, context, database, { sources });
  const live = createLiveConsoles({ execute: vscode.commands.executeCommand, database, sources, jdbc });
  // As src/db/connection-profiles-vscode.js does.
  jdbc.attachTableOpener((object, id, connectionId) => {
    const row = live.find(id);
    assert.ok(row.active());
    assert.equal(jdbc.connectionId(id), connectionId);
    return live.openTable(row, object);
  });
  // The window with the statements of Drop: OK with its first choice.
  commands.set('rocketbrain.desktop.statements', async ({ texts }) => { const [key] = Object.keys(texts); windows.push(texts[key]); return { key, text: texts[key] }; });
  const actions = createTreeObjects(vscode, { database, dbConnections: { liveConsoles: live, list: () => [] }, objectSources: {}, renames: () => undefined });
  t.after(async () => { tree.dispose(); jdbc.dispose(); await sources.dispose(); });
  return { vscode, tree, jdbc, live, actions, commands, errors, opened, windows, warnings, works, state, database,
    save: (name, jdbcUrl) => jdbc.dialogSourceAdapter.save({ profile: { name, driverId: DRIVER, jdbcUrl, user: '' } }),
    connect: ({ id }) => commands.get('rocketbrain.jdbc.openSource')({ sourceId: id }),
    connectProfile: () => { const { id, revision } = jdbc.dialogAdapter.list()[0]; return jdbc.dialogAdapter.openSaved({ id, revision, password: 'secret' }); },
    /** The row at a path of labels, as Database Explorer reads it now. */
    async row(...labels) { let at; for (const label of labels) { const rows = await tree.getChildren(at); at = rows.find(row => labelOf(row) === label); assert.ok(at, `${label} is one of ${rows.map(labelOf)}`); } return at; } };
}
const shop = (more = {}) => ({ crate: { columns: columns('id', 'title') }, lamp: { columns: columns('id') }, tall: { kind: 'VIEW', columns: columns('id') }, ...more });

for (const [name, source, at, connect] of [['a driver of the user', 'shop', { catalog: 'shop', schema: 'main' }, async app => { await app.connect(await app.save('shop', DUCK)); }],
  ['a PostgreSQL profile', 'reports', { catalog: 'reports', schema: 'public' }, app => app.connectProfile()]]) {
  test(`${name}: Quick Documentation uses the selected row, rejects stale responses and stays offline after disconnect`, async t => {
    const store = engine(at, shop(), { names: { routines: [{ name: 'label_of', type: 'FUNCTION' }] } });
    const app = explorer(t, { jdbc: store }), contents = createSourceContents(), { live, jdbc, vscode } = app;
    t.after(() => contents.dispose());
    const trusted = () => vscode.workspace.isTrusted, search = createJdbcSearch({ live, jdbc, contents, trusted, execute: vscode.commands.executeCommand });
    jdbc.attachOutlines(search.kept);
    live.jdbcOutline = search.kept.read;
    const docs = createJdbcDocumentation({ live, search, trusted }), show = node => docs.row(node, () => true);
    await connect(app);
    const active = live.rows().find(row => row.active());
    const atRow = (...more) => app.row(source, at.schema, ...more);
    const ofTable = (...more) => atRow('tables', 'crate', ...more);
    const profile = await show(await app.row(source));
    assert.deepEqual(profile.contents, ['1 schema', '2 tables', '1 view', '1 routine']);
    assert.equal(profile.title, source);
    const schema = await show(await atRow());
    assert.deepEqual(schema.heading, ['Schema', at.schema]);
    assert.match(schema.lines[0], /Introspected at/);
    assert.equal(await show(await atRow('tables')), undefined);
    const routine = await atRow('routines', 'label_of');
    assert.equal(app.tree.getTreeItem(routine).contextValue, `rocketbrain.names.routine.${source === 'reports' ? 'postgresql' : 'duckdb'}.function`);
    assert.deepEqual((await show(routine)).rows.at(-1), ['Routine', 'label_of']);
    const table = await ofTable(), page = await show(table);
    const where = [['Data Source', source], ['Database', at.catalog], ['Schema', at.schema], ['Table', 'crate']];
    assert.deepEqual(page.rows, where);
    assert.match(page.code, /create table crate/u);
    assert.equal(Boolean(page.preview), source === 'reports');
    assert.doesNotMatch(JSON.stringify(page), /secret|127\.0\.0\.1|jdbc:|reader/);
    const column = await show(await ofTable('columns', 'title'));
    assert.deepEqual(column.rows, [...where, ['Column', 'title']]);
    assert.match(column.code, /alter table crate\s+add title/u);
    let selected = true;
    const late = docs.row(table, () => selected);
    selected = false;
    await assert.rejects(late, /changed/);
    await live.refresh(active);
    await assert.rejects(show(table), /changed/);
    if (page.preview) assert.equal(await docs.preview(page.preview), undefined);
    await (await ofTable()).details();
    await live.close(active);
    const before = store.asked.length, saved = await show(await ofTable());
    assert.deepEqual(saved.rows, where);
    assert.match(saved.lines[0], /Last known/);
    assert.equal(saved.code, undefined);
    assert.equal(saved.preview, undefined);
    const keptColumn = await ofTable('columns', 'title');
    assert.equal(app.tree.getTreeItem(keptColumn).contextValue, 'rocketbrain.jdbcDocumentation');
    assert.deepEqual((await show(keptColumn)).rows, column.rows);
    const sql = 'select c.title from crate c';
    const savedName = await docs.editor(active, undefined, sql, sql.indexOf('title'), () => true);
    assert.deepEqual(savedName.rows, column.rows);
    assert.equal(savedName.code, undefined);
    assert.match(savedName.lines[0], /Last known/);
    assert.equal(store.asked.length, before);
    assert.equal(active.active(), false);
    vscode.workspace.isTrusted = false;
    assert.equal(await show(table), undefined);
  });

  test(`${name}: the disconnected diagram uses saved columns and checks the table again on double click`, async t => {
    const store = engine(at, shop()), app = explorer(t, { jdbc: store }), contents = createSourceContents();
    t.after(() => contents.dispose());
    const { vscode, database, live, commands } = app;
    const search = createJdbcSearch({ live, jdbc: app.jdbc, contents, trusted: () => vscode.workspace.isTrusted, execute: vscode.commands.executeCommand });
    app.jdbc.attachOutlines(search.kept);
    live.diagramOutline = search.kept.read;
    live.openDiagramObject = search.open;
    const quiet = () => ({ dispose() {} }), panels = [];
    database.onDidChangeDatabase = quiet;
    vscode.ViewColumn = { One: 1 };
    vscode.window.createWebviewPanel = (_type, title) => {
      const panel = { title, sent: [], webview: { onDidReceiveMessage(fn) { panel.receive = fn; return quiet(); }, postMessage(message) { panel.sent.push(message); } },
        onDidDispose: quiet, dispose() {} }; panels.push(panel); return panel;
    };
    const tools = registerSchemaDiagrams({ workspaceState: { get: (_key, fallback) => fallback } }, vscode, { database, live: () => live });
    t.after(() => tools.dispose());
    await connect(app);
    const active = live.rows().find(row => row.active());
    await (await app.row(source, at.schema, 'tables', 'lamp')).details();
    await live.close(active);
    const diagram = commands.get('rocketbrain.schema.diagram');
    const object = await app.row(source, at.schema, 'tables', 'lamp');
    assert.equal(app.tree.getTreeItem(object).contextValue, 'rocketbrain.jdbcOutline');
    const lamp = await diagram(object);
    assert.deepEqual(app.errors, []);
    assert.deepEqual([lamp.diagram.focus, lamp.diagram.nodes[0].columns[0].name, lamp.diagram.lastKnown, lamp.diagram.partial], ['lamp', 'id', true, true]);
    const schema = await app.row(source, at.schema);
    assert.equal(app.tree.getTreeItem(schema).contextValue, 'rocketbrain.jdbcOutline');
    const all = await diagram(schema);
    assert.deepEqual(all.diagram.nodes.map(node => node.name), ['crate', 'lamp', 'tall']);
    assert.equal(panels[1].title, at.schema);
    await panels[1].receive({ type: 'ready' });
    assert.doesNotMatch(JSON.stringify(panels[1].sent), /ticket|objectIndex|jdbc:|reader|secret|127\.0\.0\.1/iu);
    assert.deepEqual(store.asked, ['catalog', 'lamp']);
    assert.equal(active.active(), false);
    const signIn = commands.get(active.open);
    let dismissed = 0;
    commands.set(active.open, () => { dismissed++; });
    await panels[0].receive({ type: 'refresh', token: lamp.token });
    await panels[0].receive({ type: 'openTable', token: lamp.token, name: 'lamp' });
    assert.equal(dismissed, 2);
    assert.deepEqual([panels[0].sent, app.opened, app.errors], [[], [], []]);
    assert.equal(active.active(), false);
    commands.set(active.open, signIn);
    store.known.delete('lamp');
    store.known.set('lamp', { columns: columns('id') });
    await panels[0].receive({ type: 'openTable', token: lamp.token, name: 'lamp' });
    assert.deepEqual(app.opened, [[source, at.schema, 'lamp']]);
    assert.deepEqual(store.asked, ['catalog', 'lamp', 'catalog']);
  });

  test(`${name}: disconnected Explorer rows and search reconnect only on Open Data and check the new object number`, async t => {
    const store = engine(at, shop(), { names: { routines: [{ name: 'charge', type: 'FUNCTION' }], sequences: [{ name: 'receipt' }] } });
    const app = explorer(t, { jdbc: store }), contents = createSourceContents();
    t.after(() => contents.dispose());
    const search = createJdbcSearch({ live: app.live, jdbc: app.jdbc, contents, trusted: () => app.vscode.workspace.isTrusted, execute: app.vscode.commands.executeCommand });
    app.jdbc.attachOutlines(search.kept);
    await connect(app);
    const active = app.live.rows().find(row => row.active());
    await (await app.row(source, at.schema, 'tables', 'lamp')).details();
    await app.live.close(active);
    const row = await app.row(source, at.schema, 'tables', 'crate');
    assert.equal(row.description, 'last known');
    assert.equal(row.collapsibleState, 0);
    const column = await app.row(source, at.schema, 'tables', 'lamp', 'columns', 'id');
    assert.equal(treePlace(column), undefined);
    assert.equal((await app.row(source, at.schema, 'tables', 'lamp')).command.arguments[0].object.detail, undefined);
    assert.equal((await app.row(source, at.schema, 'sequences', 'receipt')).label, 'receipt');
    const [result] = await search.searchAll('crate');
    assert.deepEqual(JSON.parse(JSON.stringify(result.target)), row.command.arguments[0]);
    assert.doesNotMatch(JSON.stringify(result), /reader|127\.0\.0\.1|duckdb:|password|secret|revision|connectionId/iu);
    assert.match(await search.definitionText(result.target), /Connect/u);
    await assert.rejects(search.open({ ...result.target, objectIndex: 1 }), /changed/u);
    await assert.rejects(search.open({ ...result.target, ticket: 'expired' }), /changed/u);
    assert.deepEqual(store.asked, ['catalog', 'lamp']);
    store.known.delete('crate');
    store.known.set('crate', { columns: columns('id') });
    await search.open(result.target);
    assert.deepEqual(app.opened, [[source, at.schema, 'crate']]);
    assert.deepEqual(store.asked, ['catalog', 'lamp', 'catalog']);
    assert.equal((await search.searchAll('crate'))[0].target.objectIndex, 2);
    await app.live.close(active);
    const [next] = await search.searchAll('crate');
    store.known.set('crate', { kind: 'VIEW', columns: columns('id') });
    await assert.rejects(search.open(result.target), /changed/u);
    await assert.rejects(search.open(next.target), /changed/u);
    assert.deepEqual(store.asked, ['catalog', 'lamp', 'catalog', 'catalog']);
    assert.equal(app.opened.length, 1);
    app.vscode.workspace.isTrusted = false;
    assert.deepEqual(await search.searchAll('crate'), []);
  });

  test(`${name}: Search Everywhere uses the open catalog, reads a preview on demand and rejects stale results`, async t => {
    const store = engine(at, shop({ tall: { kind: 'VIEW', columns: columns('id'), viewDefinition: at.schema === 'main' ?
      'CREATE VIEW tall AS SELECT id FROM crate;' : 'SELECT id FROM crate' } }));
    const app = explorer(t, { jdbc: store }), search = createJdbcSearch({ live: app.live, jdbc: app.jdbc,
      trusted: () => app.vscode.workspace.isTrusted, execute: app.vscode.commands.executeCommand });
    assert.deepEqual(search.search('crate'), []);
    await connect(app);
    const found = search.search('raTe');
    assert.deepEqual(found.map(({ name, kind, schema, source }) => [name, kind, schema, source]), [['crate', 'table', at.schema, source]]);
    assert.equal(search.search('crate', ['view']).length, 0);
    const [schema] = search.search(at.schema, ['schema']);
    assert.equal(schema.source, source);
    const consoles = [];
    app.commands.set('rocketbrain.db.files.openDefaultConsole', target => consoles.push(target));
    await search.open(schema.target);
    assert.deepEqual(consoles, [{ profileId: found[0].target.profileId }]);
    assert.throws(() => search.open({ ...schema.target, schema: 'elsewhere' }), /changed/u);
    assert.doesNotMatch(JSON.stringify(found), /reader|127\.0\.0\.1|duckdb:|password|secret|revision/iu);
    const [view] = search.search('all', ['view']);
    assert.deepEqual(store.asked, ['catalog']);
    assert.match(await search.definitionText(view.target), new RegExp(`create view ${at.schema}\\.tall`, 'iu'));
    const target = JSON.parse(JSON.stringify(found[0].target));
    assert.match(await search.definitionText(target), new RegExp(`create table ${at.schema}\\.crate`, 'iu'));
    assert.deepEqual(store.asked, ['catalog', 'tall', 'crate']);
    await search.open(view.target);
    await search.open(target);
    assert.deepEqual(app.opened, [[source, at.schema, 'tall'], [source, at.schema, 'crate']]);
    assert.throws(() => search.open({ ...target, objectIndex: 1 }), /changed/u);
    assert.throws(() => search.open({ ...target, object: { ...target.object, schema: 'other' } }), /changed/u);
    await app.live.refresh(app.live.rows().find(row => row.active()));
    assert.match(await search.definitionText(target), /changed/u);
    assert.throws(() => search.open(target), /changed/u);
    assert.throws(() => search.open(schema.target), /changed/u);
    assert.equal(consoles.length, 1);
    app.vscode.workspace.isTrusted = false;
    assert.deepEqual(search.search('crate'), []);
  });

  test(`${name}: cancelling a locked search preview lets the next selection load`, { timeout: 5000 }, async t => {
    const store = engine(at, shop()), app = explorer(t, { jdbc: store });
    await connect(app);
    const search = createJdbcSearch({ live: app.live, jdbc: app.jdbc, trusted: () => true, execute: app.vscode.commands.executeCommand });
    let cancel, disposed = false;
    const token = { isCancellationRequested: false, onCancellationRequested(stop) {
      cancel = () => { token.isCancellationRequested = true; stop(); };
      return { dispose: () => { disposed = true; } };
    } };
    store.locked.add('crate');
    const first = search.definitionText(search.search('crate')[0].target, token);
    for (let turn = 0; !store.asked.includes('crate') && turn < 200; turn++) await new Promise(setImmediate);
    assert.equal(store.asked.at(-1), 'crate');
    cancel();
    assert.equal(await first, '');
    assert.equal(disposed, true);
    assert.match(await search.definitionText(search.search('lamp')[0].target), /create table .*lamp/iu);
  });

  test(`${name}: a table, a view and what is in them are objects with a place, and their menu changes them`, async t => {
    const store = engine(at, shop()), app = explorer(t, { jdbc: store });
    await connect(app);
    const table = await app.row(source, at.schema, 'tables', 'crate'), title = await app.row(source, at.schema, 'tables', 'crate', 'columns', 'title'), view = await app.row(source, at.schema, 'views', 'tall');
    // What the menu of a row goes by.
    assert.deepEqual([table, title, view].map(row => app.tree.getTreeItem(row).contextValue), ['table', 'column', 'view'].map(place => `rocketbrain.tree.jdbc.${place}${source === 'reports' ? '.postgresql' : place === 'table' ? '.importData' : ''}`));
    await assert.rejects(app.actions.importFiles(table), /writable PostgreSQL/);
    const { node: _node, ...target } = targetOf(title);
    assert.deepEqual([target.schema, target.table, target.name, target.tableKind], [at.schema, 'crate', 'title', 'table']);
    assert.equal(await app.actions.editData(table), 'crate');
    assert.deepEqual(app.opened, [[source, at.schema, 'crate']]);
    await app.actions.copyDdl(table);
    assert.match(app.windows.pop(), new RegExp(`^create table ${at.schema}\\.crate\\n`, 'u'));
    // The statement names the table of the column, the driver runs it, and nothing goes wrong when the source is read again.
    assert.deepEqual(await app.actions.drop(title), { state: 'applied' });
    assert.match(store.ran.at(-1), /^alter table \S*crate\s+drop (?:column )?title$/u);
    assert.deepEqual((await app.tree.getChildren(await app.row(source, at.schema, 'tables', 'crate', 'columns'))).map(labelOf), ['id']);
    // The row from before belongs to the connection before. What is below it is that of the table as it is now.
    assert.equal(table.isCurrent(), false); const [now] = await app.tree.getChildren(table); assert.deepEqual([now.parent.isCurrent(), (await app.tree.getChildren(now)).map(labelOf)], [true, ['id']]);
    assert.deepEqual(await app.actions.drop(await app.row(source, at.schema, 'tables', 'crate')), { state: 'applied' });
    assert.deepEqual((await app.tree.getChildren(await app.row(source, at.schema, 'tables'))).map(labelOf), ['lamp']);
    assert.deepEqual(app.errors, []);
  });

  test(`${name}: tables that are opened together are read one after the other, and a new connection does not wait for them`, async t => {
    const store = engine(at, shop()), app = explorer(t, { jdbc: store });
    await connect(app);
    const rows = await app.tree.getChildren(await app.row(source, at.schema, 'tables'));
    const names = async found => (await Promise.all(found.map(row => row.details()))).map(detail => detail.columns?.map(column => column.name));
    assert.deepEqual(await names(rows), [['id', 'title'], ['id']]);
    const reading = names(rows), [item] = app.live.rows().filter(row => row.active());
    await app.live.refresh(item);
    // They belong to the connection before, so the first is stopped and the second is not asked for.
    assert.deepEqual(await reading, [undefined, undefined]);
    assert.deepEqual(store.asked.filter(name => name === 'catalog').length, 2);
    store.asked.splice(0, store.asked.length - 1);
    // While the source is read again a row waits, and then belongs to the connection before: it asks for nothing.
    const again = app.live.refresh(item), late = rows[0].details();
    await again;
    assert.deepEqual(await late, {});
    assert.deepEqual(store.asked, ['catalog', 'catalog']);
  });

  test(`${name}: a table that waits for a lock keeps neither the next connection nor its Cancel waiting`, { timeout: 20000 }, async t => {
    const store = engine(at, shop(), { isDeaf: true }), app = explorer(t, { jdbc: store });
    await connect(app);
    const [crate, lamp] = await app.tree.getChildren(await app.row(source, at.schema, 'tables')), [item] = app.live.rows().filter(row => row.active());
    store.locked.add('crate');
    const waiting = [crate.details(), lamp.details()].map(work => work.then(detail => detail.columns?.length, error => error.message));
    await new Promise(setImmediate);
    // Whoever cancels Connect has it back at once, although the driver has not let go of the table yet.
    const stop = new AbortController(), began = Date.now(), opening = app.jdbc.open(item.driverId ?? item.id, { url: DUCK, user: '', password: '' }, { signal: stop.signal, sourceId: item.id });
    stop.abort();
    await assert.rejects(opening, { code: 'ROCKETBRAIN_JDBC_CANCELLED' });
    assert.ok(Date.now() - began < 1000, 'the lock was not waited for');
    // The connection is the same as before, so its rows say why they have nothing.
    const sentence = 'This table was not read, because another data source was being connected. Open the row again.';
    assert.deepEqual(await Promise.all(waiting), [sentence, sentence]);
    assert.deepEqual((await lamp.details()).columns.map(column => column.name), ['id']);
    // And a connection that is made ends the wait of the row.
    const again = crate.details();
    await app.live.refresh(item);
    assert.deepEqual(await again, {});
  });

  test(`${name}: while a console is open, a table that waits for a lock does not hold up the others`, { timeout: 20000 }, async t => {
    const store = engine(at, shop()), app = explorer(t, { jdbc: store });
    await connect(app);
    const [crate, lamp] = await app.tree.getChildren(await app.row(source, at.schema, 'tables')), [item] = app.live.rows().filter(row => row.active());
    store.locked.add('crate');
    await app.live.lend(item, async service => {
      await service.describe({ name: 'lamp', ...at });
      const waiting = crate.details().then(() => 'read', error => error.message);
      assert.deepEqual((await lamp.details()).columns.map(column => column.name), ['id']);
      assert.equal(await Promise.race([waiting, new Promise(resolve => setTimeout(resolve, 50, 'waits'))]), 'waits');
      app.jdbc.close();
      assert.equal(await waiting.then(() => 'ended'), 'ended', 'closing the connection ends the wait');
    });
  });
}

test('several tables are read over one connection, with a progress that can be cancelled, and not by a process for each', async t => {
  const link = { foreignKeys: [{ name: 'TO_CRATE', columns: ['id'], schema: 'main', table: 'crate', referenced: ['id'] }] };
  const store = engine({ catalog: 'shop', schema: 'main' }, { crate: { columns: columns('id') }, lamp: { columns: columns('id'), ...link }, mat: { columns: columns('id') } }), app = explorer(t, { jdbc: store });
  await app.connect(await app.save('shop', DUCK));
  const tables = await app.row('shop', 'main', 'tables');
  app.works.titles.splice(0);
  await app.actions.copyDdl(tables);
  assert.equal(app.windows.pop().match(/^create table/gmu).length, 3);
  // The foreign keys say which table is dropped first.
  assert.deepEqual(await app.actions.drop(tables), { state: 'applied' });
  assert.deepEqual([app.windows.pop().match(/\w+(?=;)/gu), app.works.started, app.works.titles.slice(0, 2)], [['lamp', 'crate', 'mat'], 0, ['Read Tables', 'Read Tables']]);
  // Cancel ends the wait for a table that another connection has locked, and nothing is said or done.
  for (const name of ['one', 'two']) store.known.set(name, { columns: columns('id') });
  await app.live.refresh(app.live.rows().find(row => row.active()));
  store.locked.add('two'); app.works.cancels.splice(0);
  const stopped = app.actions.drop(await app.row('shop', 'main', 'tables'));
  for (let turn = 0; !store.asked.includes('two') && turn < 200; turn++) await new Promise(setImmediate);
  for (const cancel of app.works.cancels) cancel();
  await assert.rejects(stopped, { code: 'ROCKETBRAIN_JDBC_CANCELLED' });
  assert.deepEqual([[...store.known.keys()], app.windows, app.errors], [['one', 'two'], [], []]);
});

test('a table that is dropped takes its column with it, so one statement is enough', async t => {
  const store = engine({ catalog: 'shop', schema: 'main' }, shop()), app = explorer(t, { jdbc: store });
  await app.connect(await app.save('shop', DUCK));
  const title = await app.row('shop', 'main', 'tables', 'crate', 'columns', 'title'), crate = await app.row('shop', 'main', 'tables', 'crate');
  assert.deepEqual(await app.actions.drop(crate, [title, crate]), { state: 'applied' });
  assert.deepEqual([store.ran, app.errors], [['drop table crate'], []]);
});

test('a table keeps its folders while its source reads the list again, so those that are open stay open', async t => {
  const store = engine({ catalog: 'shop', schema: 'main' }, shop()), app = explorer(t, { jdbc: store }); await app.connect(await app.save('shop', DUCK));
  const crate = await app.row('shop', 'main', 'tables', 'crate'), ids = async row => (await app.tree.getChildren(row)).map(({ id }) => id), before = await ids(crate), item = () => app.live.rows().find(row => row.active());
  assert.ok(before.length);
  // The list is read again while the view asks what is in the table, and once more before it asks.
  store.locked.add('crate'); const asked = store.asked.length, reading = ids(crate); while (!store.asked.slice(asked).includes('crate')) await new Promise(setImmediate);
  const again = app.live.refresh(item()); store.locked.delete('crate'); assert.deepEqual(await reading, before); await again;
  assert.equal(crate.isCurrent(), false); const [first] = await app.tree.getChildren(crate); assert.equal(first.id, before[0]); assert.equal(first.parent.isCurrent(), true, 'what is done with it goes to the connection of now');
  // One that is gone has nothing in it, nor has one of a source that was disconnected.
  const lamp = await app.row('shop', 'main', 'tables', 'lamp'); store.known.delete('lamp'); await app.live.refresh(item()); assert.deepEqual(await ids(lamp), []);
  await app.live.close(item()); assert.deepEqual(await ids(crate), []); assert.deepEqual(app.errors, []);
});

test('a list of tables that was cut says so on its folder, and before statements are written for it', async t => {
  const store = engine({ catalog: 'shop', schema: 'main' }, shop(), { truncated: true }), app = explorer(t, { jdbc: store }), cut = 'Only the first 5,000 tables and views of this data source are shown.';
  await app.connect(await app.save('shop', DUCK));
  const tables = await app.row('shop', 'main', 'tables'), item = app.tree.getTreeItem(tables);
  assert.deepEqual([item.description, item.tooltip], ['2+', cut]);
  await app.actions.copyDdl(tables);
  assert.deepEqual(app.warnings, [`${cut} The statements are for these alone.`]);
  await app.actions.copyDdl(await app.row('shop', 'main', 'tables', 'crate'));
  assert.equal(app.warnings.length, 1, 'one table is whole');
  const whole = explorer(t, { jdbc: engine({ catalog: 'shop', schema: 'main' }, shop()) });
  await whole.connect(await whole.save('shop', DUCK));
  assert.equal(whole.tree.getTreeItem(await whole.row('shop', 'main', 'tables')).description, '2');
});

// The stand-in answers no question about a catalog, as a server that refuses one: the tables are written all the same.
const UNREAD = 'The catalog of the server could not be read: Syntax error.';
test('the definition of a schema says how many views it leaves out', async t => {
  const store = engine({ catalog: 'shop', schema: 'main' }, shop()), app = explorer(t, { jdbc: store });
  await app.connect(await app.save('shop', DUCK));
  await app.actions.copyDdl(await app.row('shop', 'main'));
  assert.deepEqual(app.warnings.splice(0), ['Database Explorer could not read one view definition. The script omits that view. ' + UNREAD]);
  store.known.set('wide', { kind: 'VIEW', columns: columns('id') });
  await app.live.refresh(app.live.rows().find(row => row.active()));
  await app.actions.copyDdl(await app.row('shop', 'main'));
  assert.deepEqual(app.warnings.splice(0), ['Database Explorer could not read 2 view definitions. The script omits those views. ' + UNREAD]);
  // Whoever asks for the tables gets them all.
  await app.actions.copyDdl(await app.row('shop', 'main', 'tables'));
  assert.deepEqual(app.warnings, []);
});

test('a schema reports names without definitions in both a script and a dump, without reading tables twice', async t => {
  const names = { routines: [{ name: 'quoted', type: 'FUNCTION' }], types: [], typesTruncated: true, sequences: [{ name: 'counter' }] };
  const store = engine({ catalog: 'shop', schema: 'main' }, { crate: { columns: columns('id'), triggers: [{ name: 'changed' }] } }, { names });
  const app = explorer(t, { jdbc: store });
  await app.connect(await app.save('shop', DUCK));
  const schema = await app.row('shop', 'main');
  await app.actions.copyDdl(schema);
  assert.deepEqual(app.warnings, ['The script does not include definitions for: routines, sequences, types, triggers. ' + UNREAD]);
  const dump = await app.actions.dumpOf(schema);
  assert.equal(dump.objects.length, 1);
  await dump.objects[0].write();
  assert.deepEqual([...dump.skipped], ['routines', 'sequences', 'types', 'triggers']);
  assert.equal(store.asked.filter(name => name === 'crate').length, 2);
});

test('a schema and a folder put views after their dependencies; a dump writes those with a definition', async t => {
  const view = (name, from) => ({ kind: 'VIEW', columns: columns('id'), viewDefinition: `CREATE VIEW ${name} AS SELECT id FROM ${from};` });
  const store = engine({ catalog: 'shop', schema: 'main' }, shop({ tall: view('tall', 'crate'), above: view('above', 'main.tall') })), app = explorer(t, { jdbc: store });
  await app.connect(await app.save('shop', DUCK));
  const schema = await app.row('shop', 'main'), folder = await app.row('shop', 'main', 'views');
  await app.actions.copyDdl(schema);
  assert.deepEqual(app.windows.pop().match(/^create \w+ \w+/gmu), ['create table crate', 'create table lamp', 'create view tall', 'create view above']);
  assert.deepEqual([app.works.started, app.warnings.splice(0)], [0, [UNREAD]]);
  await app.actions.copyDdl(folder); assert.deepEqual(app.warnings, []);
  assert.deepEqual(app.windows.pop().match(/^create view \S+/gmu), ['create view main.tall', 'create view main.above']);
  store.known.get('above').viewDefinition = undefined;
  await app.actions.copyDdl(schema);
  assert.deepEqual(app.windows.pop().match(/^create view \w+/gmu), ['create view tall']);
  assert.equal(app.warnings.length, 1);
  await assert.rejects(app.actions.copyDdl(folder), /no definition/u);
  assert.deepEqual(app.windows, []);
  const { objects } = await app.actions.dumpOf(schema), text = name => objects.find(object => object.name === name).write();
  assert.equal(await text('above'), undefined);
  assert.equal(await text('tall'), 'create view main.tall AS SELECT id FROM crate;\n\n');
});

test('the type of a column has the digits its engine keeps, as the URL of the source tells it', async t => {
  const clock = { clock: { columns: [{ name: 'SEEN', typeName: 'TIMESTAMP', jdbcType: 93, precision: 29, scale: 9, nullable: true }] } }, at = { catalog: 'TIMES', schema: 'PUBLIC' };
  const app = explorer(t, { 'jdbc:h2:': engine(at, clock), 'jdbc:derby:': engine(at, clock) });
  for (const [name, url, type] of [['times', 'jdbc:h2:C:/work/times', 'TIMESTAMP(9)'], ['moments', 'jdbc:derby:C:/work/times', 'TIMESTAMP']]) {
    await app.connect(await app.save(name, url));
    assert.equal((await app.row(name, 'PUBLIC', 'tables', 'clock', 'columns', 'SEEN')).description, type);
    await app.actions.copyDdl(await app.row(name, 'PUBLIC', 'tables', 'clock'));
    assert.ok(app.windows.pop().includes(`SEEN ${type}\n`), type);
  }
});

test('a double-click opens the source of its own row while two sources share a driver and PostgreSQL is also connected', async t => {
  const duck = engine({ catalog: 'shop', schema: 'main' }, shop()), other = engine({ catalog: 'shop', schema: 'main' }, shop()), post = engine({ catalog: 'reports', schema: 'public' }, shop({ parted: { kind: 'PARTITIONED TABLE', columns: columns('id') } }));
  const app = explorer(t, { [DUCK]: duck, 'jdbc:duckdb:': other, 'jdbc:postgresql:': post }), click = row => app.commands.get(row.command.command)(...row.command.arguments);
  const first = await app.save('shop', DUCK), second = await app.save('copy', 'jdbc:duckdb:C:/work/copy.duckdb');
  await app.connect(first);
  const table = await app.row('shop', 'main', 'tables', 'crate');
  assert.equal(await click(table), 'crate');
  assert.equal(await click(await app.row('shop', 'main', 'views', 'tall')), 'tall');
  assert.deepEqual(app.opened.splice(0), [['shop', 'main', 'crate'], ['shop', 'main', 'tall']]);
  // The other source has the same driver and a table of the same name in the same place of its list. It must not be opened for this row.
  await app.connect(second);
  assert.equal(await click(table), 'crate');
  const otherTable = await app.row('copy', 'main', 'tables', 'crate');
  assert.equal(await click(otherTable), 'crate');
  await app.connectProfile();
  assert.equal(await click(table), 'crate');
  assert.deepEqual(app.opened.splice(0), [['shop', 'main', 'crate'], ['copy', 'main', 'crate'], ['shop', 'main', 'crate']]);
  assert.equal(app.live.ofNode(otherTable).id, second.id);
  assert.equal(app.live.ofNode(table).id, first.id);
  assert.equal(app.live.rows().filter(item => item.active()).length, 3);
  await app.connect(first);
  assert.equal(await click(table), undefined);
  assert.equal(app.errors.pop(), 'Rocketbrain JDBC: The catalog changed. Refresh and select the object again.');
  await app.live.close(app.live.find(first.id));
  assert.equal(await click(table), undefined);
  assert.equal(app.errors.pop(), 'Rocketbrain JDBC: Select a table or view from the connected data source.');
  assert.deepEqual(app.opened, []);
  assert.equal(app.live.find(second.id).active(), true);
  // A row of a PostgreSQL profile is opened by its context value (src/db/explorer-selection-vscode.js), so a command would open it twice.
  const row = await app.row('reports', 'public', 'tables', 'crate');
  assert.deepEqual([row.contextValue, row.command], ['rocketbrain.jdbcObjectTable', undefined]);
  assert.equal(await app.commands.get('rocketbrain.jdbc.openObjectData')(row), 'crate');
  assert.equal(await click(await app.row('reports', 'public', 'tables', 'parted')), 'parted');
  assert.deepEqual([app.opened, app.errors], [[['reports', 'public', 'crate'], ['reports', 'public', 'parted']], []]);
});

test('two PostgreSQL profiles and two sources of one driver keep their own schema, search, results and credentials', async t => {
  const stores = ['store', 'copy', 'reports', 'archive'].map(name => engine({ catalog: 'shop', schema: 'public' }, { crate: { columns: columns('id', name) } }));
  const app = explorer(t, { [DUCK]: stores[0], 'jdbc:duckdb:': stores[1], 'jdbc:postgresql://127.0.0.1:5432/reports': stores[2], 'jdbc:postgresql:': stores[3] });
  const profiles = app.state.get('rocketbrain.jdbc.profiles.v1').profiles, other = structuredClone(profiles[1]);
  other.id = '33333333-3333-4333-8333-333333333333';
  other.postgresql.database = other.name = 'archive';
  profiles.push(other);
  const search = createJdbcSearch({ live: app.live, jdbc: app.jdbc, trusted: () => true, execute: app.vscode.commands.executeCommand });
  const custom = app.jdbc.dialogSourceAdapter;
  const saved = await Promise.all([DUCK, 'jdbc:duckdb:C:/work/copy.duckdb'].map((jdbcUrl, index) =>
    custom.save({ profile: { id: require('node:crypto').randomUUID(), name: index ? 'copy' : 'store', driverId: DRIVER, jdbcUrl, user: '' },
      password: 'own' + index, passwordPolicy: 'forSession' })));
  const pg = app.jdbc.dialogAdapter.list();
  await Promise.all([...saved.map(row => custom.openSaved(row)), ...pg.map((row, index) => app.jdbc.dialogAdapter.openSaved({ ...row, password: 'own' + (index + 2) }))]);
  const rows = [...saved, ...pg].map(row => app.live.find(row.id));
  const targets = search.search('crate');
  assert.equal(targets.length, 4);
  const tokens = rows.map(row => app.jdbc.connectionId(row.id));
  assert.equal(new Set(tokens).size, 4);
  for (const [index, row] of rows.entries()) {
    assert.equal(row.active(), true);
    assert.equal(row.route().credential.password, 'own' + index);
    const { target } = targets.find(item => item.source === row.name);
    assert.match(await search.definitionText(target), new RegExp(`\\b${row.name}\\b`, 'iu'));
    await search.open(target);
    assert.deepEqual(app.opened.pop(), [row.name, 'public', 'crate']);
    assert.throws(() => search.open({ ...target, profileId: rows[(index + 1) % 4].id }), /changed/u);
  }
  await app.live.close(rows[0]);
  await app.live.close(rows[2]);
  assert.deepEqual(rows.map(row => row.active()), [false, true, false, true]);
  assert.deepEqual(custom.list().map(item => item.hasAvailablePassword), [false, true]);
  await assert.rejects(custom.openSaved(saved[0]), { passwordNeeded: true });
  for (const i of [1, 3]) assert.equal(app.jdbc.connectionId(rows[i].id), tokens[i]);
  await app.live.refresh(rows[1]);
  assert.notEqual(app.jdbc.connectionId(rows[1].id), tokens[1]);
  assert.equal(app.jdbc.connectionId(rows[3].id), tokens[3]);
  await app.jdbc.remove(DRIVER);
  assert.equal(rows[1].active(), false);
  assert.equal(custom.list()[1].hasAvailablePassword, false);
  assert.equal(rows[3].active(), true);
  assert.deepEqual(app.errors, []);
});

test('a locked read of one JDBC source does not block or get cancelled by connecting and refreshing another', { timeout: 5000 }, async t => {
  const store = engine({ schema: 'main' }, shop()), copy = engine({ schema: 'main' }, shop());
  const app = explorer(t, { [DUCK]: store, 'jdbc:duckdb:': copy });
  const first = await app.save('shop', DUCK), second = await app.save('copy', 'jdbc:duckdb:C:/work/copy.duckdb');
  await app.connect(first);
  store.locked.add('crate');
  const row = await app.row('shop', 'main', 'tables', 'crate');
  let ended = false;
  const reading = row.details().finally(() => { ended = true; });
  while (!store.asked.includes('crate')) await new Promise(setImmediate);
  await app.connect(second);
  await app.live.refresh(app.live.find(second.id));
  assert.deepEqual((await (await app.row('copy', 'main', 'tables', 'crate')).details()).columns.map(column => column.name), ['id', 'title']);
  await app.live.close(app.live.find(second.id));
  assert.equal(ended, false);
  await app.live.close(app.live.find(first.id));
  assert.deepEqual(await reading, {});
});

test('a JDBC editor uses its assigned source across other connections, and never falls back after disconnect', async t => {
  const app = explorer(t, { [DUCK]: engine({ schema: 'main' }, shop()), 'jdbc:postgresql:': engine({ schema: 'public' }, shop()) });
  const first = await app.save('shop', DUCK);
  await app.connect(first);
  await app.connectProfile();
  const { jdbc, database, commands, vscode, errors } = app;
  const editor = { document: { languageId: 'rocketbrain-jdbc', getText: () => 'select 1' }, selection: { isEmpty: true } };
  vscode.window.activeTextEditor = editor;
  database.consoleSourceId = doc => doc === editor.document ? first.id : undefined;
  const results = [];
  database.publishJdbcResult = ({ source }) => results.push(source);
  await commands.get('rocketbrain.jdbc.run')();
  assert.deepEqual(results, ['shop']);
  assert.equal(jdbc.sourceId(), PROFILE);
  const newConsoles = [];
  commands.set('rocketbrain.db.files.newConsole', row => newConsoles.push(row.profileId));
  const node = await app.row('shop');
  await commands.get('rocketbrain.jdbc.newQuery')(node);
  await commands.get('rocketbrain.jdbc.newQuery')(first.id);
  assert.deepEqual(newConsoles, [first.id, first.id]);
  await commands.get('rocketbrain.jdbc.close')({});
  assert.equal(jdbc.sourceId(), PROFILE);
  await commands.get('rocketbrain.jdbc.close')(first.id);
  assert.equal(jdbc.active(first.id), null);
  assert.equal(jdbc.sourceId(), PROFILE);
  await commands.get('rocketbrain.jdbc.run')();
  assert.equal(errors.length, 1);
  assert.deepEqual(results, ['shop']);
});

test('DDL from a console refreshes only its source after commit and leaves the other source and its search results alone', async t => {
  const store = engine({ schema: 'main' }, shop()), pg = engine({ schema: 'public' }, shop());
  const app = explorer(t, { [DUCK]: store, 'jdbc:postgresql:': pg });
  const source = await app.save('shop', DUCK);
  await app.connect(source);
  await app.connectProfile();
  const { jdbc, database, live } = app, search = createJdbcSearch({ live, jdbc, trusted: () => true });
  database.openLiveConsole = ({ changed }) => changed;
  const change = await live.openConsole(live.find(source.id));
  const other = live.catalogKey(PROFILE), before = live.catalogKey(source.id);
  const [old] = search.search('crate').filter(item => item.source === 'shop');
  await change({ schema: true, inTransaction: true });
  assert.notEqual(live.catalogKey(source.id), before);
  assert.deepEqual(store.asked, ['catalog']);
  store.known.set('committed', { columns: columns('id') });
  const first = change({ schema: true });
  assert.equal(change({ schema: true }), first);
  await first;
  assert.deepEqual(store.asked, ['catalog', 'catalog']);
  assert.deepEqual(search.search('committed').map(item => item.source), ['shop']);
  assert.throws(() => search.open(old.target), /changed/u);
  assert.equal(jdbc.sourceId(), PROFILE);
  assert.equal(live.catalogKey(PROFILE), other);
  assert.deepEqual(pg.asked, ['catalog']);
  const pending = change({ schema: true });
  await live.close(live.find(source.id));
  await pending;
  assert.equal(jdbc.active(source.id), null);
  assert.deepEqual(store.asked, ['catalog', 'catalog']);
});

test('a second DDL statement completed during a catalog read triggers another pass, but a disconnect discards the late reply', async t => {
  const pg = engine({ schema: 'public' }, shop());
  const app = explorer(t, { jdbc: pg });
  await app.connectProfile();
  const { jdbc, database, live } = app;
  database.openLiveConsole = ({ changed }) => changed;
  const change = await live.openConsole(live.find(PROFILE));
  const read = pg.report;
  function hold() {
    const started = Promise.withResolvers(), finish = Promise.withResolvers();
    pg.report = async options => {
      const answer = await read(options);
      pg.report = read;
      started.resolve();
      await finish.promise;
      return answer;
    };
    return { started: started.promise, release: finish.resolve };
  }
  const one = hold(), pending = change({ schema: true });
  await one.started;
  pg.known.set('later', { columns: columns('id') });
  change({ schema: true });
  one.release();
  await pending;
  assert.deepEqual(pg.asked, ['catalog', 'catalog', 'catalog']);
  assert.equal(jdbc.catalog(PROFILE).objects.at(-1).name, 'later');
  const two = hold(), late = change({ schema: true });
  await two.started;
  await live.close(live.find(PROFILE));
  two.release();
  await late;
  assert.equal(jdbc.active(PROFILE), null);
});

test('Refresh of a source with a driver of the user reads it again, and keeps what was read when that fails', async t => {
  const store = engine({ catalog: 'shop', schema: 'main' }, shop()), app = explorer(t, { jdbc: store }), saved = await app.save('shop', DUCK);
  await app.connect(saved);
  store.known.set('fresh', { columns: columns('id') });
  await app.live.refresh(app.live.find(saved.id));
  const tables = async () => (await app.tree.getChildren(await app.row('shop', 'main', 'tables'))).map(labelOf);
  assert.deepEqual(await tables(), ['crate', 'fresh', 'lamp']);
  const adapter = app.jdbc.dialogSourceAdapter, asked = store.asked.length;
  await assert.rejects(adapter.openSaved({ id: saved.id, revision: DRIVER, password: 'secret' }), { message: 'The custom JDBC data source changed. Reopen its settings.' });
  assert.equal(store.asked.length, asked, 'the driver is not asked for a source that was changed');
  await assert.rejects(adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'wrong' }), /connection failed/u);
  assert.equal(adapter.active().id, saved.id);
  assert.deepEqual(await tables(), ['crate', 'fresh', 'lamp']);
});

test('an engine without schemas: the row that holds its tables gives its name to no statement', async t => {
  // Firebird through a driver of the user, and through the entry of its own.
  const store = engine({}, { CRATE: { columns: columns('ID', 'TITLE') } }), app = explorer(t, { jdbc: store });
  await app.connect(await app.save('shop', GENERATED));
  const { connection, objects } = await store.report({ operation: 'catalog' });
  app.tree.attachFirebirdSource(createFirebirdProfileTree(app.vscode, { options: () => defaults, adapter: { list: () => [{ id: 'fire', revision: 'r1', profile: { name: 'fire' } }],
    session: () => ({ profileId: 'fire', revision: 'r1', connectionId: 'c1', connection, objects }), describeObject: ({ object }) => store.report({ operation: 'describe', object }) } }));
  for (const source of ['shop', 'fire']) for (const labels of [['CRATE'], ['CRATE', 'columns', 'TITLE']]) {
    const row = await app.row(source, 'default', 'tables', ...labels), schema = await app.row(source, 'default');
    assert.equal(schema.schemaName, '', source);
    assert.ok(!targetOf(row).schema, `${source} ${labels} is in no schema`);
    assert.equal(treePlace(schema).place, 'schema');
  }
  const table = await app.row('shop', 'default', 'tables', 'CRATE');
  await app.actions.copyDdl(table);
  assert.match(app.windows.pop(), /^create table CRATE\n/u);
  await app.actions.copyReference(await app.row('shop', 'default', 'tables', 'CRATE', 'columns', 'TITLE'));
  assert.equal(app.windows.pop(), 'CRATE.TITLE');
  await assert.rejects(async () => app.actions.copyReference(await app.row('shop', 'default')), { message: 'This engine has no schemas, so this row has no name to copy.' });
  assert.deepEqual(await app.actions.drop(table), { state: 'applied' });
  assert.match(store.ran.at(-1), /^drop table (?:if exists )?CRATE\b/u);
  assert.deepEqual(app.errors, []);
});

test('a schema has no name of its own where the driver names none', () => {
  const nameless = (objects, connection) => schemasOf(objects, connection, () => ({})).map(({ name, nameless = false }) => [name, nameless]);
  assert.deepEqual(nameless([{ name: 'T' }], {}), [['default', true]]);
  assert.deepEqual(nameless([], undefined), [['default', true]]);
  // The catalog of the connection is a file for some drivers, which their tables are not in.
  assert.deepEqual(nameless([{ name: 'T' }], { catalog: 'C:/work/shop.mdb' }), [['C:/work/shop.mdb', true]]);
  assert.deepEqual(nameless([], { catalog: 'shop' }), [['shop', false]]);
  assert.deepEqual(nameless([{ name: 'T' }, { name: 'U', schema: 'B' }], { schema: 'A' }), [['A', false], ['B', false]]);
  // A schema that really is called default, as the first one of ClickHouse.
  assert.deepEqual(nameless([{ name: 'T', schema: 'default' }], {}), [['default', false]]);
});
