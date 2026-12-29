'use strict';

// The service, the Explorer commands and the persistent store are real. Only
// the MySQL driver is replaced, so we can change the account between queries.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { MysqlService } = require('../src/db/mysql');
const { originOf, hasRetainedObjects } = require('../src/db/catalog-origin');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');
const { fakeSources, settle } = require('./helpers/mysql-sources-fake');

const config = { host: 'db.example.test', port: 3306, user: 'tester', database: 'app' };
function fixture(version = '11.4.8-MariaDB') {
  const tables = () => [{ name: 'trees', columns: 2 }, { name: 'stones', columns: 3 }];
  const login = ['server-marker', 'tester@localhost', 'role-marker', version, 'STRICT_TRANS_TABLES', 0];
  const variable = version.includes('MariaDB') ? '@@server_uid' : '@@server_uuid';
  const server = schemaServer({ app: tables(), other: tables(), information_schema: [], mysql: [] }, {
    version, answer(sql, values) {
      if (sql.startsWith(`SELECT ${variable}, CURRENT_USER(), CURRENT_ROLE()`)) return server.observe?.() ?? [[...login]];
      if (sql === `SELECT ${variable}`) return [[login[0]]];
      if (sql.includes('information_schema.COLUMNS')) server.columns.push([...new Set(values)]);
      return server.extra?.(sql);
    }
  });
  return Object.assign(server, { login, columns: [], service(t) {
    const db = new MysqlService({ ...config, password: 'test-only' }, server);
    t.after(() => db.dispose());
    return db;
  } });
}
const names = ['trees'];
const sizes = catalog => Object.fromEntries(catalog.tables.map(table => [table.name, table.columns.length]));

test('selection cannot follow a changed profile during login or while refreshing a table', async t => {
  for (const where of ['login', 'shop']) {
    const { sources, ids, servers, rows } = fakeSources();
    t.after(() => sources.dispose());
    if (where === 'shop') await sources.connect(ids.a);
    const open = servers.a.shut(where);
    const read = sources.refresh(ids.a, { names: ['orders'] });
    await settle();
    assert.equal(servers.a.logins, 1);
    if (where === 'shop') assert.deepEqual(servers.a.refreshed, [['orders']]);
    rows[0].profile.host = 'b.test'; rows[0].revision = 'moved';
    open();
    await assert.rejects(read, { code: 'ROCKETBRAIN_CANCELLED' });
    assert.equal(servers.b.logins, 0);
    if (where === 'login') assert.equal(sources.isConnected(ids.a), false);
  }
});

for (const version of ['8.4.3', '11.4.8-MariaDB']) {
  test(`${version}: selected rows after restart refresh only their tables; Force Refresh reads all shown schemas`, { timeout: 60000 }, async t => {
    const server = fixture(version), place = await createPlace(t);
    t.mock.method(require('mysql2'), 'createConnection', server.createConnection);
    const first = await place.open();
    const id = await first.addSource({ password: 'test-only', profile: () => ({ ...config, id: randomUUID(), name: 'A', tls: { mode: 'disabled' } }) });
    await first.refresh('A');
    await first.schemaCatalog.select(['app', 'other'], id);
    await first.settled();
    await first.refresh('A');
    await first.close();
    const saved = (await place.disk()).filter(file => file.name.endsWith('.gz')).map(file => file.text).join('\n');
    assert.match(saved, /"stamp":"[a-f0-9]{64}"/u);
    assert.doesNotMatch(saved, /server-marker|tester@localhost|role-marker|test-only/u);
    const next = await place.open(), { sources } = next.database;
    const select = async (schema, action = 'refresh') => {
      const row = await next.row('A', schema, 'tables', 'trees');
      const { said } = await next.watch(() => next.onRow('rocketbrain.db.explorer.' + action, row));
      await next.settled(); assert.deepEqual(said, []);
    };
    server.columns.length = 0;
    for (const schema of ['app', 'other']) {
      const before = await sources.load(id, schema);
      assert.ok(originOf(before));
      assert.equal(sources.isConnected(id), schema === 'other');
      server.schemas[schema][0].columns = 5;
      server.schemas[schema][1].columns = 6;
      await select(schema);
      assert.deepEqual(server.columns.splice(0), [[schema, 'trees']]);
      const after = sources.peek(id, schema);
      assert.deepEqual(sizes(after), { trees: 5, stones: 3 });
      assert.equal(after.loadedAt, before.loadedAt);
      assert.ok(hasRetainedObjects(after));
      assert.equal((await next.row('A', schema, 'tables', 'trees')).description, undefined);
      assert.equal((await next.row('A', schema, 'tables', 'stones')).description, 'last known');
      assert.equal(sources.forConsole(sources.record(id), schema), undefined);
    }
    await select('app', 'forceRefresh');
    assert.deepEqual(server.columns, [['app'], ['other']]);
    for (const schema of ['app', 'other']) {
      const after = sources.peek(id, schema);
      assert.deepEqual(sizes(after), { trees: 5, stones: 6 });
      assert.equal((await next.row('A', schema, 'tables', 'stones')).description, undefined);
      assert.equal(sources.forConsole(sources.record(id), schema), after);
    }
  });
}

test('a server, account, role, version, SQL mode or case rule change prevents reuse before any object is queried', async t => {
  const server = fixture(), first = server.service(t);
  const before = await first.metadata('app', { remember: true });
  await first.dispose();
  const current = server.service(t); await current.connectMetadata();
  server.asked.length = 0;
  for (const [index, change] of ['other-server', 'other@localhost', null, '11.4.7-MariaDB', 'ANSI_QUOTES', 2].entries()) {
    server.observe = () => [server.login.with(index, change)];
    assert.deepEqual(await current.adoptCatalog({ before, names }), { full: true });
  }
  for (const reply of [[], [[null]], [server.login, server.login], Error('denied')]) {
    server.observe = () => reply;
    assert.deepEqual(await current.adoptCatalog({ before, names }), { full: true });
  }
  assert.equal(server.asked.some(sql => sql.includes('information_schema.')), false);
  assert.equal(current.isCurrentCatalog(before), false);
  await assert.rejects(current.refreshCatalog({ before, names }), /metadata session changed/);
});

test('adoption rechecks the role after the last column read and cannot continue after cancellation', async t => {
  const server = fixture(), first = server.service(t), before = await first.metadata('app', { remember: true });
  const db = server.service(t); await db.connectMetadata();
  let observations = 0;
  server.observe = () => [++observations === 1 ? server.login : server.login.with(2, null)];
  assert.deepEqual(await db.adoptCatalog({ before, names }), { full: true });
  assert.equal(observations, 2);
  server.observe = () => { db.stopMetadata(); return [server.login]; };
  await assert.rejects(db.adoptCatalog({ before, names }), { code: 'ROCKETBRAIN_CANCELLED' });
  assert.equal(db.isCurrentCatalog(before), false);
});

test('a partial refresh never makes untouched objects current for a console; a successful comparison of all objects does', async t => {
  const server = fixture(), first = server.service(t), before = await first.metadata('app', { remember: true });
  const db = server.service(t); await db.connectMetadata();
  const one = await db.adoptCatalog({ before, names });
  assert.equal(db.isCurrentCatalog(one.catalog), false);
  const two = await db.refreshCatalog({ before: one.catalog, names });
  assert.equal(db.isCurrentCatalog(two.catalog), false);
  server.schemas.app[1].columns = 8;
  const all = await db.refreshCatalog({ before: two.catalog, fingerprints: two.fingerprints });
  assert.deepEqual(sizes(all.catalog), { trees: 2, stones: 8 });
  assert.equal(db.isCurrentCatalog(all.catalog), true);
});

test('a write to a retained table checks the whole schema and refuses a table dropped since the previous login', async t => {
  const server = fixture(), place = await createPlace(t);
  t.mock.method(require('mysql2'), 'createConnection', server.createConnection);
  const window = await place.open();
  const id = await window.addSource({ password: 'test-only', profile: () => ({ ...config, id: randomUUID(), name: 'A', tls: { mode: 'disabled' } }) });
  const { sources, liveRows } = window.database;
  await window.refresh('A');
  await window.deactivate('A');
  server.schemas.app.pop();
  server.columns.length = 0;
  const result = await sources.refresh(id, { names });
  assert.deepEqual(result.report.refreshed, names);
  const row = await window.row('A', 'app', 'tables', 'stones');
  await assert.rejects(liveRows.ready(row, { fresh: true }), { code: 'ROCKETBRAIN_ROW_GONE' });
  assert.deepEqual(server.columns, [['app', 'trees'], ['app']]);
});

test('a missing stamp, incomplete structure, changed schema or stale object requires a full read', async t => {
  const server = fixture(), db = server.service(t);
  const before = await db.metadata('app', { remember: true });
  server.asked.length = 0;
  assert.deepEqual(await db.adoptCatalog({ before: structuredClone(before), names }), { full: true });
  assert.deepEqual(await db.adoptCatalog({ before, names, schema: 'other' }), { full: true });
  before.coverage.checks = 'unavailable';
  assert.deepEqual(await db.adoptCatalog({ before, names }), { full: true });
  before.coverage.checks = 'loaded';
  before.refresh = { stableCoverage: before.coverage, staleObjects: [{ name: 'trees' }] };
  assert.deepEqual(await db.adoptCatalog({ before, names }), { full: true });
  assert.deepEqual(server.asked, []);
});
