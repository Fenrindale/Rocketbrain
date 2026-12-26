'use strict';

// The workbench and the store of what was read last: what goes into it while a data source is connected, what a console gets out of it in a
// window that is connected to nothing, and what Database Explorer shows once a schema cannot be read again. The workbench, its MySQL service,
// the tree and the store are the real ones; only the connection of the driver is a stand-in. No database is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const { activeDatabaseTreeSchema, registerDatabaseWorkbench } = require('../src/database-workbench');
const { identifyConnection } = require('../src/db/connection-security');
const { createDataSourcePlaces } = require('../src/db/data-source-places');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { createProfileTree } = require('../src/db/profile-session-view');
const { createSourceContents, targetOf } = require('../src/db/source-contents');
const { schemaServer, tablesOf } = require('./helpers/schema-server');
const { workstation } = require('./sql-file-profiles-host');

const pause = time => new Promise(done => { setTimeout(done, time); });
const table = (name, columns = 2) => ({ name, columns }), names = catalog => catalog?.tables.map(item => item.name);
const MARKS = { host: 'db-marker.example.test', user: 'marker_account', password: 'marker_password', text: 'marker text of the server' };
const newProfile = (more = {}) => ({ id: randomUUID(), name: 'orchard', group: '', color: 'none', host: MARKS.host, port: 3306, user: MARKS.user, database: 'app', provider: 'mariadb', tls: { mode: 'disabled' }, ssh: null, ...more });
const placeOf = profile => ({ id: profile.id, target: targetOf(profile) });
const deepFreeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(deepFreeze); } return value; };
/** Waits until something is so, for a second at most. */
async function until(isSo) { for (let turn = 0; turn < 100 && !await isSo(); turn++) await pause(10); assert.ok(await isSo()); }

/** A server whose schemas a test changes and which it lets fail: `fails` is a pattern of statements it refuses. */
function newServer(schemas) {
  const server = schemaServer(schemas, { answer: sql => server.fails?.test(sql) ? Object.assign(Error(MARKS.text), { code: 'ER_MARKER' }) : undefined });
  return Object.assign(server, { reads: () => server.asked.filter(sql => /^SELECT TABLE_NAME, TABLE_TYPE/u.test(sql)).length });
}
async function temporary(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-kept-')); t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 5 })); return folder;
}

/** A window of the desktop app over the storage in `folder`, with one saved data source. `frozen`: nobody can write into a catalog once the store has it. */
async function windowOver(t, folder, { profile, server, frozen = false, connectSource }) {
  t.mock.method(require('mysql2'), 'createConnection', server.createConnection);
  const shell = workstation(folder, new Map()), { vscode } = shell, trees = new Map(), saved = { profile };
  // The parts of the editor this host lacks do nothing here.
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder); vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = nothing; vscode.window.createTreeView = (id, options) => { trees.set(id, options.treeDataProvider); return nothing(); };
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages), TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    TreeItem: class { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }, ThemeIcon: class { constructor(id) { this.id = id; } }, ThemeColor: class { constructor(id) { this.id = id; } } });
  const contents = createSourceContents({ root: folder });
  if (frozen) { const { put } = contents; contents.put = (source, name, catalog, started) => put(source, name, deepFreeze(catalog), started); }
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, SchemaTree, undefined, undefined,
    { desktop: true, sampleData: false, datasetWorkflows: false, contents, profileOf: id => id === saved.profile.id ? saved.profile : undefined,
      ...connectSource && { connectSource: id => connectSource(id) } });
  api.attachConsoleConnector({ available: id => id === saved.profile.id, dialect: () => undefined, catalogKey: () => undefined, catalog: async () => { throw Error('Nothing is connected.'); }, columnsOf: async () => new Map(), async connect() { throw Error('Nobody asked for a connection.'); } });
  const tree = trees.get('rocketbrain.databases'), configOf = profile => identifyConnection({ host: profile.host, port: profile.port, user: profile.user, database: profile.database, password: MARKS.password }, profile);
  let isOpen = true; const close = async () => { if (isOpen) { isOpen = false; await api.dispose(); await contents.dispose(); } }; t.after(close);
  const files = createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') });
  /** A console file of the data source, as Database Explorer makes it. */
  const newConsole = async () => { const file = await files.createConsole(profile.id); await fs.writeFile(file, 'select 1;'); return vscode.Uri.file(file); };
  return { api, contents, shell, vscode, tree, saved, close, newConsole, connect: (from = saved.profile) => api.connectMysql(configOf(from)), run: (id, ...args) => shell.run(id, ...args),
    async show(uri) { const document = await vscode.workspace.openTextDocument(uri); await vscode.window.showTextDocument(document); return document; },
    openConsole: uri => api.openProfileConsole(configOf(saved.profile), { fileUri: uri.toString() }),
    /** The rows of the tables: a name, and what stands behind it. */
    rows: () => tree.tableItems({ schemaName: 'app' }, 'table').map(row => [row.label, row.description]) };
}

/** Every file below a folder, unpacked. */
async function textsOf(folder) {
  const texts = [];
  for (const entry of await fs.readdir(folder, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
    const bytes = await fs.readFile(path.join(entry.parentPath, entry.name)); texts.push(entry.name, (entry.name.endsWith('.gz') ? zlib.gunzipSync(bytes) : bytes).toString('utf8'));
  }
  return texts;
}

test('what was read of a data source is there for its consoles in the next window, which is connected to nothing', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('trees', 3), table('rows')] });
  const first = await windowOver(t, folder, { profile, server }); await first.connect(); await first.close();
  const texts = await textsOf(path.join(folder, 'source-contents')); assert.ok(texts.some(text => text.includes('"trees"')), 'the schema is on the disk');
  for (const mark of [MARKS.host, MARKS.user, MARKS.password, MARKS.text]) assert.ok(!texts.join('\n').includes(mark), `${mark} is not`);

  const next = newServer({}), { api, newConsole, show, shell, contents, saved } = await windowOver(t, folder, { profile, server: next }), told = []; api.onDidChangeProfileSessions(() => told.push(1));
  const document = await show(await newConsole()); assert.equal(api.profileCatalog.key(document), undefined, 'the disk was not read yet');
  await until(() => told.length); const key = api.profileCatalog.key(document); assert.ok(key); assert.equal(api.profileCatalog.key(document), key);
  const catalog = await api.profileCatalog.read(document); assert.deepEqual([names(catalog), catalog.tables[0].columns.length, catalog.semanticContextObserved], [['trees', 'rows'], 3, true]);
  assert.equal(await api.profileCatalog.read(document), catalog, 'the same object, without a copy');
  // What another window read since is seen by the same console under another key.
  await contents.put(placeOf(profile), 'app', { ...catalog, tables: catalog.tables.slice(0, 1) }); assert.notEqual(api.profileCatalog.key(document), key); assert.deepEqual(names(await api.profileCatalog.read(document)), ['trees']);
  // Another address or account in the profile may be another server.
  saved.profile = { ...profile, host: 'other.example.test' }; assert.equal(api.profileCatalog.key(document), undefined); await assert.rejects(api.profileCatalog.read(document), /Nothing is connected/);
  saved.profile = { ...profile, name: 'renamed' }; assert.ok(api.profileCatalog.key(document), 'another name is the same server');
  assert.deepEqual([next.connections.length, shell.errors], [0, []]);
});

test('a data source that opens with no schema, and a workspace that is not trusted, get nothing out of the store', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('trees')] });
  const before = createSourceContents({ root: folder }); await before.put(placeOf(profile), 'app', { database: 'app', scope: 'database', tables: [], views: [], semanticContextObserved: true }); await before.dispose();
  const { api, newConsole, show, contents, saved, vscode } = await windowOver(t, folder, { profile, server }), document = await show(await newConsole()), asked = [], { schema } = contents;
  contents.schema = (...given) => { asked.push(given); return schema(...given); };
  saved.profile = { ...profile, database: '' }; assert.equal(api.profileCatalog.key(document), undefined);
  saved.profile = profile; vscode.workspace.isTrusted = false; assert.equal(api.profileCatalog.key(document), undefined); assert.deepEqual(asked, []);
  vscode.workspace.isTrusted = true; api.profileCatalog.key(document); assert.equal(asked.length, 1);
  await until(() => api.profileCatalog.key(document)); assert.deepEqual(names(await api.profileCatalog.read(document)), []);
  vscode.workspace.isTrusted = false; await assert.rejects(api.profileCatalog.read(document), /Nothing is connected/, 'also what is in the memory');
});

test('what a console reads over its own connection is kept as well, for the schema it stands in', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('trees')] }), one = await windowOver(t, folder, { profile, server });
  const uri = await one.newConsole(); await one.openConsole(uri); const document = await one.show(uri);
  assert.equal(one.contents.peek(placeOf(profile), 'app'), undefined); server.schemas.app.push(table('rows'));
  assert.deepEqual(names(await one.api.profileCatalog.read(document)), ['trees', 'rows']);
  assert.deepEqual(names(one.contents.peek(placeOf(profile), 'app')), ['trees', 'rows']);
  await one.close(); const next = createSourceContents({ root: folder }); assert.deepEqual(names(await next.schema(placeOf(profile), 'app')), ['trees', 'rows']); await next.dispose();
});

test('a connection that was opened before its data source was changed puts nothing where the changed one looks', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('trees')] }), asked = [];
  const { api, saved, contents, shell, connect, run } = await windowOver(t, folder, { profile, server, connectSource: async id => { asked.push(id); await connect(); } });
  await connect(); const changed = { ...profile, host: 'other.example.test' }, create = assertSource => api.runCatalogStatements({ statements: ['CREATE TABLE `rows` (id INT)'], assertSource });
  // It is changed while a statement runs over the old connection. That does not send the source elsewhere, nothing is read over it any more, and no other statement goes there.
  server.schemas.app.push(table('rows')); await create(() => { saved.profile = changed; }); await assert.rejects(create(() => {}), /^Error: The settings of this data source were changed/u);
  assert.deepEqual([asked, names(api.liveCatalogSnapshot()), await contents.schema(placeOf(changed), 'app')], [[], ['trees'], undefined]);
  // Refresh connects the source to the place its row names now, before it reads.
  await run('rocketbrain.db.forceRefreshMetadata'); assert.deepEqual([asked, server.connections.at(-1).options.host, shell.errors], [[profile.id], 'other.example.test', []]);
  assert.deepEqual([names(api.liveCatalogSnapshot()), names(await contents.schema(placeOf(changed), 'app')), names(await contents.schema(placeOf(profile), 'app'))], [['trees', 'rows'], ['trees', 'rows'], ['trees']]);
  // The profile was changed after its connection had begun.
  await contents.forget(profile.id); await connect(profile); assert.deepEqual(names(api.liveCatalogSnapshot()), ['trees', 'rows']); assert.equal(contents.peek(placeOf(changed), 'app'), undefined);
});

test('an answer without the rules for names replaces nothing that was kept', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('trees')] }), { contents, connect, run } = await windowOver(t, folder, { profile, server });
  await connect(); const kept = contents.peek(placeOf(profile), 'app'); assert.deepEqual(names(kept), ['trees']);
  server.fails = /^SELECT VERSION\(\), @@sql_mode/u; await run('rocketbrain.db.forceRefreshMetadata'); assert.equal(contents.peek(placeOf(profile), 'app'), kept);
});

test('one refreshed table does not make the rest of the schema newer than what another window read since', async t => {
  const folder = await temporary(t), profile = newProfile(), place = placeOf(profile), server = newServer({ app: [table('trees')] }), one = await windowOver(t, folder, { profile, server });
  const atNextStart = async () => { const store = createSourceContents({ root: folder }), catalog = await store.schema(place, 'app'); await store.dispose(); return catalog?.tables.map(item => [item.name, item.columns.length]) ?? []; };
  const refresh = async () => { const report = await one.run('rocketbrain.db.refreshObjectMetadata', { table: { name: 'trees' } }); assert.deepEqual([report.mode, report.refreshed, one.shell.errors], ['object', ['trees'], []]); };
  await one.connect();
  // The table itself is kept as it was read last, also the second time.
  for (const columns of [4, 5]) { server.schemas.app[0] = table('trees', columns); await refresh(); assert.equal(one.contents.peek(place, 'app').tables[0].columns.length, columns); }
  await until(async () => (await atNextStart())[0]?.[1] === 5);
  server.schemas.app.push(table('baskets')); await pause(5); const other = await windowOver(t, folder, { profile, server }); await other.connect(); await other.close();
  assert.deepEqual(await atNextStart(), [['trees', 5], ['baskets', 2]]);
  await refresh(); assert.deepEqual(one.rows().map(([name]) => name), ['trees'], 'the first window has not read the schema again'); await one.close();
  assert.deepEqual(await atNextStart(), [['trees', 5], ['baskets', 2]]);
});

test('a schema that cannot be read again stays in Database Explorer as the last known one, and the next read is a whole one', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('rows'), table('trees')] }), { api, contents, connect, run, rows, tree, shell } = await windowOver(t, folder, { profile, server, frozen: true });
  await connect(); assert.deepEqual(rows(), [['rows', undefined], ['trees', undefined]]);
  const place = placeOf(profile), told = [], before = tree.tableItems({ schemaName: 'app' }, 'table')[0].table; api.onDidChangeDatabase(event => told.push(event));
  server.fails = /information_schema/u; await run('rocketbrain.db.forceRefreshMetadata'); assert.equal(shell.errors.splice(0).length, 1, 'the user is told');
  assert.deepEqual(rows(), [['rows', 'last known'], ['trees', 'last known']]);
  assert.equal(tree.tableItems({ schemaName: 'app' }, 'table')[0].table, before, 'the row is that of the same table');
  assert.deepEqual([told, names(api.liveCatalogSnapshot())], [[], ['rows', 'trees']], 'nobody is told of a catalog, so the editors keep the names'); assert.ok(contents.staleReason(place, 'app'));
  assert.equal(contents.peek(place, 'app').refresh, undefined, 'the store has it as it was read');
  await run('rocketbrain.db.forceRefreshMetadata'); assert.deepEqual([shell.errors.splice(0).length, told.length, rows()[0]], [1, 0, ['rows', 'last known']], 'a second failure changes nothing');
  // A refresh of one object cannot be compared with it, so the schema is read whole.
  server.fails = undefined; server.schemas.app.splice(1, 1, table('trees', 4)); const reads = server.reads();
  assert.deepEqual(await run('rocketbrain.db.refreshObjectMetadata', { names: ['trees'] }).then(report => [report.mode, report.refreshed, report.failed, report.removedFromView]), ['full', ['trees'], [], []]);
  assert.equal(server.reads(), reads + 1); assert.deepEqual(rows(), [['rows', undefined], ['trees', undefined]]); assert.equal(contents.staleReason(place, 'app'), undefined);
  assert.equal(contents.peek(place, 'app').tables[1].columns.length, 4); assert.deepEqual(shell.errors, []);
});

test('statements that changed the schema leave the rows as they were when it cannot be read again', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('trees')] }), { api, newConsole, show, connect, rows } = await windowOver(t, folder, { profile, server });
  await connect(); const document = await show(await newConsole()), key = api.profileCatalog.key(document); assert.deepEqual(names(await api.profileCatalog.read(document)), ['trees']);
  const told = []; api.onDidChangeDatabase(event => told.push(names(event.metadata)));
  server.fails = /information_schema/u; for (const count of [1, 2]) {
    await api.runCatalogStatements({ statements: ['CREATE TABLE baskets (id INT)'], assertSource() {} }); assert.deepEqual(told, Array(count).fill(['trees']), 'each time the others are told that something ran');
  }
  assert.deepEqual(rows(), [['trees', 'last known']]); assert.deepEqual(names(api.liveCatalogSnapshot()), ['trees']);
  assert.notEqual(api.profileCatalog.key(document), key); assert.deepEqual(names(await api.profileCatalog.read(document)), ['trees'], 'a console of the source knows them too');
  server.fails = undefined; server.schemas.app.push(table('baskets')); await api.runCatalogStatements({ statements: ['CREATE TABLE baskets (id INT)'], assertSource() {} });
  assert.deepEqual(rows(), [['baskets', undefined], ['trees', undefined]]);
});

test('a change that ends while a Refresh reads is read after it', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('trees')] }), { api, connect, rows, run, shell } = await windowOver(t, folder, { profile, server });
  await connect(); let finish, goOn; const change = api.lendCatalogService(() => new Promise(done => { finish = done; }), { assertSource() {}, writes: true }); await until(() => finish);
  // The names are read already, and the server takes its time with the columns.
  const { MysqlService } = require('../src/db/mysql'), { _stream } = MysqlService.prototype; let isSlow = true;
  t.mock.method(MysqlService.prototype, '_stream', async function (session, sql, ...rest) { if (isSlow && /COLUMN_COMMENT/u.test(sql)) await new Promise(done => { goOn = done; }); return _stream.call(this, session, sql, ...rest); });
  const reads = server.reads(), refreshing = run('rocketbrain.db.forceRefreshMetadata'); await until(() => goOn);
  server.schemas.app.push(table('baskets')); finish(); await pause(20); isSlow = false; goOn(); await Promise.all([change, refreshing]);
  assert.deepEqual([rows(), server.reads() - reads, shell.errors], [[['baskets', undefined], ['trees', undefined]], 2, []]);
});

test('a schema with too many objects to look at one by one is read whole by a refresh of its objects', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: tablesOf(130, { columns: 2 }) }), { api, contents, connect, run } = await windowOver(t, folder, { profile, server });
  await connect(); server.schemas.app.pop(); server.schemas.app.push(table('added'));
  const report = await run('rocketbrain.db.refreshIncrementalMetadata');
  assert.deepEqual([report.mode, report.checked, report.refreshed.length, report.removedFromView, report.notVisible], ['full', 130, 130, ['t_00129'], []]);
  assert.equal(names(api.liveCatalogSnapshot()).at(-1), 'added'); assert.equal(names(contents.peek(placeOf(profile), 'app')).at(-1), 'added');
});

test('the schema of the connected data source is found in folders and in folders of folders', async t => {
  const folder = await temporary(t), profile = newProfile(), server = newServer({ app: [table('trees')] }), { vscode } = await windowOver(t, folder, { profile, server });
  const values = new Map(), places = createDataSourcePlaces({ get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, value); } });
  const state = { mysql: true, desktop: true, sampleData: false, label: 'orchard', profile: { ...profile, writeProtection: {} }, tableLayoutConnection: 'connection', epoch: 1, metadata: { database: 'app' }, schema: [] };
  const tree = Object.assign(new SchemaTree(state, vscode), { places }); t.after(() => tree.dispose());
  tree.attachConnectionTree(createProfileTree(vscode, { changes: new vscode.EventEmitter().event, listProfiles: () => [{ id: profile.id, revision: 1, profile }], activeProfile: () => state.profile, listSessions: () => [] }));
  const found = () => { const { source, schema } = activeDatabaseTreeSchema(tree, state), way = []; for (let row = schema; row; row = tree.getParent(row)) way.unshift(row.label); assert.equal(source?.profileId, profile.id); return way; };
  assert.deepEqual(found(), ['orchard', 'app']);
  await places.toFolder(profile.id, 'Work'); assert.deepEqual(found(), ['Work', 'orchard', 'app']);
  await places.toFolder(profile.id, 'Work/Reports'); assert.deepEqual(found(), ['Work', 'Reports', 'orchard', 'app']);
});
