'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { createJdbcSource, createJdbcSources, consoleUrl, dialectOf } = require('../src/db/live/jdbc-source');
const { createLiveConsoles } = require('../src/db/live/live-consoles');

async function sqlite(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-live-console-')), file = path.join(folder, 'live.sqlite');
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE city(id INTEGER PRIMARY KEY, name TEXT NOT NULL); INSERT INTO city VALUES (1,'Busan'),(2,'Daegu'),(3,'Seoul'); CREATE VIEW big AS SELECT * FROM city WHERE id > 1");
  db.close();
  const service = new LiveConsoleService(createSqliteSource({ file }));
  t.after(async () => { await service.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  await service.openSession('a', { readOnly: false });
  return { service, file, run: (sql, options) => service.query(sql, { sessionId: 'a', ...options }) };
}

test('the data of a table tells where its data source leads, so that a tab of the place before is not taken for it', async () => {
  const opened = [], saved = { id: 'lite-1', revision: 'r1', profile: { name: 'Local', group: '', file: 'one.sqlite' } };
  const live = createLiveConsoles({ execute: async () => {}, database: { openLiveTable: async request => { opened.push(request.server); } }, sources: {}, sqliteAdapter: { list: () => [saved] } }), open = () => live.openTable(live.find('lite-1'), { name: 'city', schema: 'main' });
  await open(); Object.assign(saved, { revision: 'r2', profile: { ...saved.profile, name: 'Cities', group: 'work' } }); await open(); Object.assign(saved, { revision: 'r3', profile: { ...saved.profile, file: 'two.sqlite' } }); await open();
  assert.equal(opened[0], opened[1], 'another name is no other place'); assert.notEqual(opened[1], opened[2]);
});

test('a SQLite console runs any statement, a page at a time', async t => {
  const { service, run } = await sqlite(t);
  const end = await run('SELECT * FROM city ORDER BY id;', { maxRows: 2, skipRows: -2 }), whole = await run('SELECT * FROM city ORDER BY id;', { maxRows: 500, skipRows: -500 });
  assert.deepEqual([end.rows, end.startRow, end.totalRowCount, end.truncated], [whole.rows.slice(-2), whole.rows.length > 2 ? whole.rows.length - 1 : undefined, whole.rows.length, false]);
  assert.deepEqual([whole.startRow, whole.totalRowCount], [undefined, whole.rows.length]);
  const page = await run('SELECT * FROM city ORDER BY id;', { maxRows: 1, skipRows: 1 });
  assert.deepEqual(page.columns, ['id', 'name']);
  assert.deepEqual(page.rows.map(row => String(row[1])), ['Daegu']);
  assert.equal(page.truncated, true);
  assert.equal(page.startRow, 2);
  assert.equal((await run("INSERT INTO city VALUES (4,'Ulsan'), (5,'Jeju')")).affectedRows, 2);
  assert.equal((await run('SELECT count(*) FROM city')).rows[0][0].toString(), '5');
  await run('CREATE TABLE log(what TEXT); ');
  await run("CREATE TRIGGER seen AFTER DELETE ON city BEGIN INSERT INTO log VALUES (old.name); INSERT INTO log VALUES ('done'); END;");
  await run('DELETE FROM city WHERE id = 4');
  assert.deepEqual((await run('SELECT what FROM log')).rows.flat().map(String), ['Ulsan', 'done']);
  await assert.rejects(run('DELETE FROM city'), { code: 'ROCKETBRAIN_UNBOUNDED_DML' });
  assert.equal((await run('DELETE FROM city', { allowUnboundedDml: true })).affectedRows, 4);
  await assert.rejects(run('SELECT nope FROM city'), error => /no such column: nope/u.test(error.message) && error.state.connected);
  assert.equal(service.countRowsSql('SELECT * FROM city ORDER BY id'), 'SELECT COUNT(*) FROM (SELECT * FROM city) t');
});

test('a transaction belongs to its console', async t => {
  const { service, run } = await sqlite(t);
  await service.openSession('b', { readOnly: false });
  const count = async id => Number((await service.query('SELECT count(*) FROM city', { sessionId: id })).rows[0][0]);
  await service.setAutocommit(false, { sessionId: 'a' });
  await run('DELETE FROM city WHERE id = 1');
  assert.equal(service.getSessionState('a').inTransaction, true);
  assert.equal(service.getSessionState('b').inTransaction, false);
  await assert.rejects(service.setAutocommit(true, { sessionId: 'a' }), /Commit or roll back/u);
  assert.deepEqual([await count('a'), await count('b')], [2, 3]);
  await service.rollback({ sessionId: 'a' });
  assert.equal(await count('a'), 3);
  await run('DELETE FROM city WHERE id = 1');
  await service.commit({ sessionId: 'a' });
  assert.equal(await count('b'), 2);
});

test('a read-only console refuses writing, and a cancelled statement leaves the console usable', async t => {
  const { service, run } = await sqlite(t);
  await service.setReadOnly(true, { sessionId: 'a' });
  await assert.rejects(run("INSERT INTO city VALUES (9,'x')"), /readonly|read-only/iu);
  await service.setReadOnly(false, { sessionId: 'a' });
  const endless = run('WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM r) SELECT count(*) FROM r');
  setTimeout(() => service.cancel('a'), 200);
  await assert.rejects(endless, { code: 'ROCKETBRAIN_CANCELLED' });
  assert.equal((await run('SELECT name FROM city WHERE id = 2')).rows[0][0], 'Daegu');
});

test('the tables and columns are read for completion', async t => {
  const { service } = await sqlite(t);
  const found = await service.metadata();
  assert.deepEqual([found.tables, found.views].map(list => list.map(item => item.name)), [['city'], ['big']]);
  assert.deepEqual(found.tables.find(item => item.name === 'city').columns.map(item => [item.name, item.type, item.primaryKey]), [['id', 'INTEGER', true], ['name', 'TEXT', false]]);
});

// A driver process that only counts what is asked of it.
function driver() {
  const log = { started: 0, closed: 0, connected: [], failures: [] };
  return { log, start: async () => {
    log.started++; let closed = false;
    return { closed: () => closed, close: async () => { closed = true; log.closed++; }, connect: async options => {
      const failure = log.failures.shift(); if (failure) throw failure;
      log.connected.push(options);
      return { server: { product: 'Fixture', version: '1' }, state: () => ({ open: true, inTransaction: false }), closed: () => false, onLost() {}, close: async () => {}, report: async request => ({ from: 'process', operation: request.operation }) };
    } };
  } };
}

test('the consoles of one data source share a driver process, which ends with the last of them', async () => {
  const { log, start } = driver(), profile = {}, credential = { url: 'jdbc:postgresql://db.example.test/app', user: 'reader', password: 'one' };
  const reads = [], sources = createJdbcSources({ getJavaHome: () => 'jdk', start, read: async options => { reads.push(options.operation); return 'own process'; } });
  const source = () => sources.source({ engine: 'postgresql', profile, credential });
  assert.equal(await sources.run({ operation: 'catalog', credential }), 'own process');
  const first = await source().connect({ autocommit: true }), second = await source().connect({ autocommit: true });
  assert.equal(log.started, 1);
  assert.deepEqual(await sources.run({ operation: 'catalog', credential }), { from: 'process', operation: 'catalog' });
  // Another password is another source.
  assert.equal(await sources.run({ operation: 'catalog', credential: { ...credential, password: 'two' } }), 'own process');
  await first.close(); await first.close();
  assert.equal(log.closed, 0);
  await second.close();
  assert.equal(log.closed, 1);
  await (await source().connect({})).close();
  assert.equal(log.started, 2);
  assert.deepEqual(reads, ['catalog', 'catalog']);
  await sources.dispose();
});

test('a driver process gets the memory that is set when it starts', async () => {
  const { start } = driver(), asked = []; let memory = 900;
  const sources = createJdbcSources({ getJavaHome: () => 'jdk', getMemory: () => memory, start: options => { asked.push(options.memory); return start(options); }, read: async () => undefined });
  const open = async () => (await sources.source({ engine: 'postgresql', profile: {}, credential: { url: 'jdbc:postgresql://db.example.test/app', user: 'reader', password: 'one' } }).connect({})).close();
  await open(); memory = 1200; await open();
  assert.deepEqual(asked, [900, 1200]);
  await sources.dispose();
});

test('a database file that Database Explorer still reads is tried again', async () => {
  const { log, start } = driver(), waits = [];
  const make = url => createJdbcSource({ engine: 'h2', profile: {}, credential: { url, user: 'sa', password: '' }, getJavaHome: () => 'jdk', start, wait: async ms => { waits.push(ms); } });
  const busy = () => Object.assign(Error('Database may be already in use'), { vendorCode: 90020 });
  log.failures.push(busy(), busy());
  await (await make('jdbc:h2:file:C:/data/app').connect({})).close();
  assert.equal(waits.length, 2);
  log.failures.push(busy());
  await assert.rejects(make('jdbc:h2:tcp://db.example.test/app').connect({}), /already in use/u);
  log.failures.push(Error('Wrong user name or password'));
  await assert.rejects(make('jdbc:h2:file:C:/data/app').connect({}), /Wrong user name/u);
  assert.equal(waits.length, 2);
});

test('a console leaves out the URL options that keep Database Explorer from writing', () => {
  assert.equal(consoleUrl('jdbc:h2:file:C:/data/app;IFEXISTS=TRUE;ACCESS_MODE_DATA=r'), 'jdbc:h2:file:C:/data/app;IFEXISTS=TRUE');
  assert.equal(consoleUrl('jdbc:hsqldb:file:C:/data/app;ifexists=true;readonly=true'), 'jdbc:hsqldb:file:C:/data/app;ifexists=true;shutdown=true');
  assert.equal(consoleUrl('jdbc:postgresql://h/d?socketTimeout=10&readOnlyMode=always&ssl=true'), 'jdbc:postgresql://h/d?ssl=true');
  assert.equal(consoleUrl('jdbc:postgresql://h/d?readOnlyMode=always&socketTimeout=20'), 'jdbc:postgresql://h/d?socketTimeout=20');
  assert.equal(consoleUrl('jdbc:oracle:thin:@//h/s'), 'jdbc:oracle:thin:@//h/s');
  assert.deepEqual(['jdbc:ch://h', 'jdbc:firebirdsql://h/d', 'jdbc:other:x'].map(dialectOf), ['clickhouse', 'firebird', 'generic']);
});

function consoles(overrides = {}) {
  const ran = [], opened = [];
  let connected = false;
  const adapter = { list: () => [{ id: 'ora-1', revision: 'r1', profile: { name: 'Orders', schema: 'SHOP' } }], session: () => connected ? { profileId: 'ora-1', revision: 'r1' } : null,
    consoleRoute: request => { ran.push(['route', request]); return { profile: { jar: 'x' }, credential: { url: 'jdbc:oracle:thin:@//h/s', user: 'u', password: 'p' }, database: 'SHOP' }; }, closeSaved() { connected = false; } };
  const live = createLiveConsoles({ execute: async (...call) => { ran.push(call); if (call[0] === 'rocketbrain.oracle.openSaved') connected = overrides.answers !== false; },
    database: { openLiveConsole: async (record, options) => { opened.push({ record, options }); return overrides.open?.() ?? 'opened'; }, describeEditorFile: uri => uri.profile }, sources: { source: given => ({ ...given, close: async () => {} }) },
    sqlite: { file: () => null }, sqliteAdapter: { list: () => [{ id: 'lite-1', revision: 'r1', profile: { name: 'Local', file: 'C:/data/local.sqlite' } }] }, adapters: { oracle: adapter }, isTrusted: () => overrides.trusted !== false });
  return { live, ran, opened };
}

test('every saved data source has consoles, found from any row below it', () => {
  const { live } = consoles();
  assert.deepEqual(live.rows().map(row => [row.engine, row.name, row.dialect]), [['sqlite', 'Local', 'sqlite'], ['oracle', 'Orders', 'oracle']]);
  assert.equal(live.ofNode({ kind: 'oracle-column', parent: { kind: 'oracle-object', parent: { profileId: 'ora-1' } } }).name, 'Orders');
  assert.equal(live.ofNode({ kind: 'profile', profileId: 'mysql-1' }), undefined);
  assert.equal(live.ofFile({ profile: { profileId: 'LITE-1' } }).engine, 'sqlite');
  assert.deepEqual(consoles({ trusted: false }).live.rows(), []);
});

test('a console connects its data source first and stops when no password is given', async () => {
  const { live, ran, opened } = consoles();
  assert.equal(await live.openConsole(live.find('ora-1'), { fileUri: 'file:///c.sql' }), 'opened');
  assert.deepEqual(ran[0], ['rocketbrain.oracle.openSaved', { profileId: 'ora-1', revision: 'r1' }]);
  assert.equal(opened[0].record.dialect, 'oracle');
  assert.equal(opened[0].record.routeKey, 'oracle:ora-1:r1');
  assert.equal(opened[0].record.openDefinition, undefined);
  // The DDL button of a SQLite result opens the definition of its table.
  await live.openConsole(live.find('lite-1'), { fileUri: 'file:///d.sql' });
  await opened[1].record.openDefinition({ schema: 'main', name: 'crate' });
  assert.deepEqual(ran.at(-1), ['rocketbrain.sqlite.openSavedDefinition', { profileId: 'lite-1', revision: 'r1', name: 'crate', kind: undefined }]);
  const refused = consoles({ answers: false });
  assert.equal(await refused.live.openConsole(refused.live.find('ora-1'), {}), undefined);
  assert.equal(refused.opened.length, 0);
  await assert.rejects(live.openConsole({ ...live.find('ora-1'), revision: 'old' }, {}), /The data source changed/u);
});

test('a statement that runs while its console still connects goes on with that connection', async () => {
  const waiting = [], { live, opened } = consoles({ open: () => new Promise((resolve, reject) => { waiting.push({ resolve, reject }); }) });
  const lite = live.find('lite-1'), options = { fileUri: 'file:///d.sql', right: false, preview: false, shown: true };
  const quiet = live.openConsole(lite, options), run = live.openConsole(live.find('lite-1'), { ...options });
  await new Promise(setImmediate);
  assert.equal(opened.length, 1, 'one connection, not one for each');
  const other = live.openConsole(lite, { ...options, fileUri: 'file:///e.sql' });
  await new Promise(setImmediate);
  assert.equal(opened.length, 2, 'another console has its own');
  waiting[0].resolve('one'); waiting[1].resolve('two');
  assert.deepEqual(await Promise.all([quiet, run, other]), ['one', 'one', 'two']);
  // One that failed is over: the next run tries again.
  const failed = live.openConsole(lite, options); await new Promise(setImmediate); waiting[2].reject(Error('away'));
  await assert.rejects(failed, /away/u);
  const again = live.openConsole(lite, options); await new Promise(setImmediate); waiting[3].resolve('three');
  assert.equal(await again, 'three');
});

test('the menu of a data source row works for every engine', async () => {
  const { createDatabaseExplorerActions } = require('../src/db/database-explorer-actions-vscode');
  const ran = [], clipboard = [], opens = [], removed = [];
  let connected = false, selected = { kind: 'h2-profile', profileId: 'h2-1' };
  const adapter = { list: () => [{ id: 'h2-1', revision: 'r1', profile: { name: 'Stock' } }], session: () => connected ? { profileId: 'h2-1', revision: 'r1' } : null,
    consoleRoute: () => ({ profile: {}, credential: { url: 'jdbc:h2:file:C:/data/app', user: 'sa', password: 'kept' } }), openSaved: async request => { opens.push(request); }, remove: async request => { removed.push(request); } };
  const execute = async (...call) => { ran.push(call); };
  const live = createLiveConsoles({ execute, database: {}, sources: {}, adapters: { h2: adapter } });
  const actions = createDatabaseExplorerActions({ workspace: { isTrusted: true }, env: { clipboard: { writeText: async text => { clipboard.push(text); } } }, commands: { executeCommand: execute } },
    { database: { selectedDatabaseExplorerItem: () => selected }, dbConnections: { list: () => [], liveConsoles: live } });
  await actions.newConsole(selected); await actions.properties(selected); await actions.duplicateSource(selected); await actions.disconnectSource(selected); await actions.removeSource(); await actions.copyReference(selected);
  assert.deepEqual(ran, [['rocketbrain.db.files.newConsole', { profileId: 'h2-1' }], ['rocketbrain.desktop.dataSourcesDialog', { selectedId: 'h2-1' }], ['rocketbrain.desktop.dataSourcesDialog', { selectedId: 'h2-1', startDuplicate: true }],
    ['rocketbrain.connections.disconnectSelectedSource', selected], ['rocketbrain.connections.remove', { profileId: 'h2-1' }]]);
  assert.deepEqual(clipboard, ['Stock']);
  ran.length = 0;
  // Refresh connects a source without a connection, and reads a connected one again with the password it has.
  await actions.refresh();
  assert.deepEqual(ran, [['rocketbrain.h2.openSaved', { profileId: 'h2-1', revision: 'r1' }]]);
  connected = true; await actions.refresh();
  assert.deepEqual(opens, [{ id: 'h2-1', revision: 'r1', password: 'kept' }]);
  selected = { kind: 'h2-object', parent: selected, objectTarget: {} };
  ran.length = 0; await actions.editData();
  assert.deepEqual(ran, [['rocketbrain.connections.openFocusedDatabaseObject']]);
  await live.remove(live.find('h2-1'));
  assert.deepEqual(removed, [{ id: 'h2-1', expectedRevision: 'r1' }]);
});

test('a console without a connection sees what its data source holds, and again after a change made here', async t => {
  const { file } = await sqlite(t), live = createLiveConsoles({ execute: async () => {}, database: {}, sources: {}, sqliteAdapter: { list: () => [{ id: 'lite-1', revision: 'r1', profile: { name: 'Local', file } }] } });
  const key = live.catalogKey('lite-1'), names = async () => { const { tables, views } = await live.catalog('lite-1'); return [...tables, ...views].map(item => item.name); };
  assert.deepEqual(await names(), ['city', 'big']); assert.equal(live.catalogKey('lite-1'), key);
  await live.run(live.find('lite-1'), ['CREATE TABLE crate(id INTEGER)']); assert.notEqual(live.catalogKey('lite-1'), key); assert.ok((await names()).includes('crate'));
  // A source that isn't connected in Database Explorer is left alone.
  const closed = consoles(); assert.equal(closed.live.catalogKey('ora-1'), undefined); await assert.rejects(closed.live.catalog('ora-1'), /^Error: Orders is not connected in Database Explorer\./u); assert.deepEqual(closed.ran, []); assert.equal(closed.live.catalogKey('nobody'), undefined);
});

test('Deactivate in the Services window ends a connect that still runs', async () => {
  const stopped = [], live = createLiveConsoles({ execute: async () => {}, database: {}, sources: {}, adapters: { h2: { list: () => [{ id: 'h2-1', revision: 'r1', profile: { name: 'shop' } }], session: () => null,
    stopConnecting: id => stopped.push(id), closeSaved: () => stopped.push('closed') } } });
  await live.close(live.find('h2-1'));
  assert.deepEqual(stopped, ['h2-1'], 'nothing is open, so nothing is closed');
});

test('open consoles are told when a window or Database Explorer changes the objects of their data source', async t => {
  let told = 0;
  const { file } = await sqlite(t), live = createLiveConsoles({ execute: async () => {}, database: { consoleObjectsChanged: () => { told++; }, refreshDatabaseExplorer() {} }, sources: {},
    sqliteAdapter: { list: () => [{ id: 'lite-1', revision: 'r1', profile: { name: 'lite', file } }], consoleRoute: () => ({ file }) } });
  const item = live.find('lite-1');
  await live.run(item, ['alter table city rename to town']);
  assert.equal(told, 1);
  await live.lend(item, service => service.metadata());
  assert.equal(told, 1, 'reading changes nothing');
});
