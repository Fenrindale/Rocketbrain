'use strict';

// Reading a whole schema of MySQL or MariaDB: in parts, up to a size and a time of its own, and in place of a refresh of single objects where
// there are too many of them. The real MysqlService over a stand-in for the driver.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const test = require('node:test');
const mysql2 = require('mysql2');
const { MysqlService } = require('../src/db/mysql');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { schemaServer, tablesOf } = require('./helpers/schema-server');
const { workstation } = require('./sql-file-profiles-host');

const MiB = 1024 * 1024, columnsAsked = /information_schema\.COLUMNS/u, indexesAsked = /information_schema\.STATISTICS/u;
const turn = () => new Promise(resolve => { setImmediate(resolve); });
function serviceOn(t, server, { sharedSessionId, ...config } = {}) {
  const service = new MysqlService({ host: '127.0.0.1', port: 3306, user: 'tester', password: 'test-only', database: 'app', ...config }, { createConnection: server.createConnection, sharedSessionId });
  t.after(() => service.dispose()); return service;
}

test('3,000 tables with 36,000 columns are read in parts, for which the server waits', async t => {
  const server = schemaServer({ app: tablesOf(3000, { indexes: 3 }), other: tablesOf(2, { columns: 3 }) }), service = serviceOn(t, server), catalog = await service.metadata();
  assert.equal(catalog.tables.length, 3000);
  assert.ok(catalog.tables.every(table => table.columns.length === 12 && table.columns.at(-1).ordinal === 12 && table.indexes.length === 3));
  assert.deepEqual([catalog.database, catalog.complete, catalog.warnings, catalog.semanticContextObserved], ['app', true, [], true]);
  assert.equal(server.asked.filter(sql => columnsAsked.test(sql)).length, 1);
  // 36,000 columns and 9,000 keys, 5,000 at most at a time.
  assert.ok(server.connections[0].pauses >= 8, `${server.connections[0].pauses} waits`);
  assert.equal((await service.schema()).length, 3000);
  // Another schema is read as before, over the same connection.
  const other = await service.metadata('other');
  assert.deepEqual([other.database, other.tables.map(table => table.columns.length)], ['other', [3, 3]]);
  assert.equal(server.connections.length, 1);
});

test('a console reads a large schema whole too, over its own connection', async t => {
  const server = schemaServer({ app: tablesOf(3000) }), service = serviceOn(t, server);
  await service.openSession('one'); const { catalog } = await service.captureSqlTypeCompletionCatalog('one');
  assert.deepEqual([catalog.tables.length, catalog.tables.at(-1).columns.length], [3000, 12]);
  assert.equal(server.connections.length, 1); assert.equal(service.getMetadataSessionState().connected, false);
});

test('columns of more than 64 MiB are refused and the connection stays', async t => {
  const large = tablesOf(3000, { note: 'x'.repeat(2048) }), server = schemaServer({ app: large, small: tablesOf(1) }), service = serviceOn(t, server);
  await assert.rejects(service.metadata(), { code: 'ROCKETBRAIN_RESULT_LIMIT', message: /64 MiB/u });
  assert.equal((await service.metadata('small')).tables.length, 1);
  assert.deepEqual(server.connections.map(connection => connection.isDestroyed), [false]);
  // A little less than the limit is read.
  for (const table of large) table.note = 'x'.repeat(1700);
  const catalog = await service.metadata(), size = Buffer.byteLength(JSON.stringify(catalog));
  assert.ok(size > 58 * MiB, `${size} bytes`); assert.equal(catalog.tables.at(-1).columns.at(-1).comment.length, 1700);
});

test('where only the keys are too much, the rest of the schema is there', async t => {
  const wide = Array.from({ length: 34 }, (_, at) => ['t_00000', `by_${at}`, 1, 1, 'x'.repeat(2 * MiB), null, 'BTREE', 'A']);
  const server = schemaServer({ app: tablesOf(200) }, { answer: sql => indexesAsked.test(sql) ? wide : undefined }), catalog = await serviceOn(t, server).metadata();
  assert.deepEqual([catalog.tables.length, catalog.tables[0].columns.length, catalog.tables[0].indexes], [200, 12, []]);
  assert.deepEqual([catalog.coverage.columns, catalog.coverage.indexes, catalog.coverage.foreignKeys, catalog.complete], ['loaded', 'unavailable', 'loaded', false]);
  assert.deepEqual(catalog.warnings.map(({ area, code }) => ({ area, code })), [{ area: 'indexes', code: 'ROCKETBRAIN_RESULT_LIMIT' }]);
  assert.equal(server.connections.length, 1);
});

test('a schema that is too large does not end the transaction of the user in a shared session', async t => {
  const server = schemaServer({ app: tablesOf(3000, { note: 'x'.repeat(2048) }) }), service = serviceOn(t, server, { sessionControl: 'single-shared', sharedSessionId: 'source-1', readOnly: false });
  assert.equal(service.sharedSessionId, 'source-1'); assert.equal(service.getMetadataSessionState().id, service.sharedSessionId);
  assert.equal(service.clientSessionId('console', 'one'), service.sharedSessionId);
  await service.openSession('source-1'); await service.begin({ sessionId: 'source-1' });
  await assert.rejects(service.metadata(), /64 MiB/u);
  const { connected, inTransaction, needsReconnect } = service.getSessionState('source-1');
  assert.deepEqual([connected, inTransaction, needsReconnect], [true, true, false]);
  await service.commit({ sessionId: 'source-1' });
  assert.equal(serviceOn(t, server).sharedSessionId, 'default');
});

for (const [what, silent] of [['columns', columnsAsked], ['keys', indexesAsked]]) test(`the ${what} of a schema have two minutes, and then the reason is given`, async t => {
  let isSilent = true; const server = schemaServer({ app: tablesOf(3) }, { answer: sql => isSilent && silent.test(sql) ? 'nothing' : undefined }), service = serviceOn(t, server);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let error, isDone = false; const reading = service.metadata().then(() => { isDone = true; }, reason => { isDone = true; error = reason; });
  for (let at = 0; at < 100 && !server.asked.some(sql => silent.test(sql)); at++) await turn();
  t.mock.timers.tick(119999); await turn(); assert.equal(isDone, false);
  t.mock.timers.tick(1); await reading;
  assert.equal(error?.code, 'ROCKETBRAIN_TIMEOUT'); assert.match(error.message, /120000 ms/u);
  // What is left of the schema is not asked for over a new connection, which would be another reading.
  assert.match(server.asked.at(-1), silent); assert.deepEqual(server.connections.map(connection => connection.isDestroyed), [true]);
  isSilent = false; assert.equal((await service.metadata()).tables.length, 3); assert.equal(server.connections.length, 2);
});

const show = name => `SHOW CREATE TABLE \`app\`.\`${name}\``, killsOf = server => server.asked.filter(sql => sql.startsWith('KILL'));
/** Lets everything go on that waits for no clock, until `isSo`. */
async function settle(isSo = () => false) { for (let at = 0; at < 200 && !isSo(); at++) await turn(); }

test('a question that takes too long is ended on the server, and what waits behind it is answered over the same connection', async t => {
  const server = schemaServer({ app: tablesOf(3) }, { answer: sql => sql === show('t_00001') ? 'nothing' : undefined }), service = serviceOn(t, server); await service.metadata();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const late = service._metadataQuery(show('t_00001')).catch(error => error), whole = service.metadata(), next = service._metadataQuery(show('t_00002')); await settle();
  t.mock.timers.tick(9999); await settle(); assert.deepEqual(killsOf(server), []); t.mock.timers.tick(1);
  const error = await late; assert.equal(error.code, 'ROCKETBRAIN_TIMEOUT'); assert.match(error.message, /10000 ms/u); assert.doesNotMatch(error.message, /reconnect/iu, 'nothing is to be reconnected');
  assert.deepEqual([(await whole).tables.length, (await next).rows[0][0]], [3, 't_00002']);
  // The number is that of the first connection. The one that ended the question is closed.
  assert.deepEqual([killsOf(server), server.connections.map(connection => connection.isDestroyed)], [['KILL QUERY 7'], [false, true]]);
});

test('a catalog question that takes too long does not end the transaction of the user in a shared session', async t => {
  let silent = /^SHOW CREATE/u; const server = schemaServer({ app: tablesOf(3) }, { answer: sql => silent.test(sql) ? 'nothing' : undefined });
  const service = serviceOn(t, server, { sessionControl: 'single-shared', sharedSessionId: 'source-1', readOnly: false }), sessionId = 'source-1';
  const state = () => { const { connected, inTransaction, needsReconnect, outcomeUnknown, connectionId } = service.getSessionState(sessionId); return { connected, inTransaction, needsReconnect, outcomeUnknown, connectionId }; };
  await service.openSession(sessionId); await service.begin({ sessionId }); const before = state(); assert.deepEqual([before.inTransaction, before.connectionId], [true, 7]);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const late = service._metadataQuery(show('t_00001')).catch(error => error); await settle(); t.mock.timers.tick(10000); assert.equal((await late).code, 'ROCKETBRAIN_TIMEOUT'); assert.deepEqual(state(), before);
  // So it is with the two minutes a whole schema has. The rest of it is not asked for, as each part might take as long.
  silent = columnsAsked; const whole = service.metadata().catch(error => error); await settle(() => columnsAsked.test(server.asked.at(-1))); t.mock.timers.tick(120000); const error = await whole;
  assert.deepEqual([error.code, server.asked.filter(sql => indexesAsked.test(sql)).length], ['ROCKETBRAIN_TIMEOUT', 0]); assert.match(error.message, /120000 ms/u); assert.deepEqual(state(), before);
  await service.commit({ sessionId }); assert.equal(state().inTransaction, false); assert.equal(killsOf(server).length, 2);
});

test('a read of a schema that is ended goes no further, and the session of the user stays as it is', async t => {
  let silent = columnsAsked; const server = schemaServer({ app: tablesOf(3) }, { answer: sql => silent.test(sql) ? 'nothing' : undefined });
  const sessionId = 'source-1', service = serviceOn(t, server, { sessionControl: 'single-shared', sharedSessionId: sessionId, readOnly: false }), state = () => service.getSessionState(sessionId);
  service.stopMetadata(); assert.equal(server.connections.length, 0, 'nothing is read');
  await service.openSession(sessionId); await service.begin({ sessionId }); const before = state(), whole = service.metadata().catch(error => error); await settle(() => columnsAsked.test(server.asked.at(-1)));
  service.stopMetadata(); assert.equal((await whole).code, 'ROCKETBRAIN_CANCELLED'); assert.deepEqual([killsOf(server), state(), server.asked.some(sql => indexesAsked.test(sql))], [['KILL QUERY 7'], before, false]);
  // One question about an object is somebody else's.
  silent = /^SHOW CREATE/u; const one = service._metadataQuery(show('t_00001')); await settle(() => server.connections[0].waiting); service.stopMetadata(); await settle(); assert.equal(killsOf(server).length, 1);
  const { waiting } = server.connections[0]; server.connections[0].waiting = undefined; waiting.emit('fields', [{ name: 'f0' }]); waiting.emit('result', ['text']); waiting.emit('end'); assert.deepEqual((await one).rows, [['text']]);
  silent = /^nothing$/u; assert.equal((await service.metadata()).tables.length, 3); await service.rollback({ sessionId });
});

for (const [what, refusal, wait] of [['refuses to end it', Object.assign(Error('denied'), { code: 'ER_KILL_DENIED_ERROR', errno: 1095 }), 0], ['does not answer to that either', 'nothing', 5000]]) test(`where the server ${what}, the connection goes with the question, and the next one opens another`, async t => {
  const server = schemaServer({ app: tablesOf(3) }, { answer: sql => sql === show('t_00001') ? 'nothing' : sql.startsWith('KILL') ? refusal : undefined }), service = serviceOn(t, server); await service.metadata();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const late = service._metadataQuery(show('t_00001')).catch(error => error), whole = service.metadata(), next = service._metadataQuery(show('t_00002')); await settle(); t.mock.timers.tick(10000);
  await settle(() => killsOf(server).length); await settle(); if (wait) { assert.equal(server.connections[0].isDestroyed, false); t.mock.timers.tick(wait); }
  assert.match((await late).message, /server session was closed/u); assert.deepEqual([(await whole).tables.length, (await next).rows[0][0]], [3, 't_00002']);
  assert.deepEqual(server.connections.map(connection => connection.isDestroyed), [true, true, false]);
});

test('a refresh of more than 120 objects asks for the whole schema, and the named ones are still read alone', async t => {
  const server = schemaServer({ app: tablesOf(3000) }), service = serviceOn(t, server), before = await service.metadata(), asked = server.asked.length;
  assert.deepEqual(await service.refreshCatalog({ before }), { full: true });
  assert.equal(server.asked.length - asked, 2, 'who answers there and how many objects there are, and no more');
  server.schemas.app[2999].columns = 13; server.schemas.app[5].columns = 14;
  const { full, catalog, report } = await service.refreshCatalog({ before, names: ['t_02999'] });
  assert.deepEqual([full, report.mode, report.refreshed, catalog.tables.length], [undefined, 'object', ['t_02999'], 3000]);
  assert.deepEqual([catalog.tables.at(-1).columns.length, catalog.tables[5].columns.length], [13, 12]);
  // The catalog that was read whole is the next one to compare with, as the refreshed one is.
  const whole = await service.metadata(); assert.equal(whole.tables[5].columns.length, 14);
  for (const base of [catalog, whole]) assert.deepEqual((await service.refreshCatalog({ before: base, names: ['t_00005'] })).report.refreshed, ['t_00005']);
});

test('a catalog that another connection read is no base for a refresh, however large the schema is', async t => {
  const server = schemaServer({ app: tablesOf(3000) }), service = serviceOn(t, server), before = await service.metadata(), stranger = serviceOn(t, server);
  assert.equal(service.isCurrentCatalog(before), true);
  assert.equal(stranger.isCurrentCatalog(before), false);
  await assert.rejects(stranger.refreshCatalog({ before }), /metadata session changed/u);
  await stranger.metadata(); await assert.rejects(stranger.refreshCatalog({ before }), /metadata session changed/u);
  server.connections[0].emit('end');
  assert.equal(service.isCurrentCatalog(before), false);
  await assert.rejects(service.refreshCatalog({ before }), /metadata session changed/u);
  assert.deepEqual(await service.refreshCatalog({ before: await service.metadata() }), { full: true });
});

test('Database Explorer connects a source with 6,000 columns and Refresh reads it again', async t => {
  const server = schemaServer({ app: tablesOf(500) }), place = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-large-refresh-')), { context, vscode } = workstation(place, new Map());
  t.mock.method(mysql2, 'createConnection', server.createConnection);
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  context.extensionUri = vscode.Uri.file(place); vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
  const api = await registerDatabaseWorkbench(context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  t.after(async () => { await api.dispose(); await fs.rm(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  await api.connectMysql({ host: '127.0.0.1', port: 3306, user: 'tester', password: 'test-only', database: 'app' });
  assert.equal(api.schema().reduce((sum, table) => sum + table.columns.length, 0), 6000);
  server.schemas.app[3].columns = 13; server.schemas.app.push({ name: 'zz', columns: 1 }); server.schemas.app.shift();
  const all = await api.refreshIncremental(), widthOf = name => api.schema().find(table => table.name === name)?.columns.length;
  assert.deepEqual([all.refreshed.length, all.removedFromView, all.failed, widthOf('t_00003'), widthOf('zz'), widthOf('t_00000')], [500, ['t_00000'], [], 13, 1, undefined]);
  server.schemas.app.at(-1).columns = 2;
  assert.deepEqual((await api.refreshObjects({ names: ['zz'] })).refreshed, ['zz']); assert.equal(widthOf('zz'), 2);
});
