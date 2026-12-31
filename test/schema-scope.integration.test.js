'use strict';

// Several schemas of one data source, read from PostgreSQL and H2 with their own drivers (docs/desktop-05740-schemas-to-read.md). Each engine is skipped
// without its files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { runJdbc, examineJdbcDriver } = require('../src/db/jdbc');
const { createH2DialogAdapter } = require('../src/db/h2-dialog-adapter');
const { createSchemaScopes } = require('../src/db/schema-scope');
const { schemasOf, schemaCount } = require('../src/db/engine-tree');
const { plainKind } = require('../src/db/jdbc-schema-names');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_H2_TEST_JAR: h2, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: postgres } = process.env;
const memento = () => { const kept = new Map(); return { get: key => kept.get(key), update: async (key, value) => { if (value === undefined) kept.delete(key); else kept.set(key, value); } }; };
const names = (catalog, schema) => catalog.objects.filter(item => item.schema === schema).map(item => `${plainKind(item.kind)} ${item.name}`).sort();
async function statements(t, dialect, profile, credential, list) {
  const source = createJdbcSource({ engine: dialect, dialect, profile, credential, getJavaHome: () => javaHome }), service = new LiveConsoleService(source);
  try { await service.openSession('a', { readOnly: false }); for (const sql of list) await service.query(sql, { sessionId: 'a', allowUnboundedDml: true }); } finally { await service.dispose(); await source.close(); }
}

test('PostgreSQL: each schema of the scope comes with its own tables, routines, sequences and types', { skip: !bin || !postgres || !javaHome, timeout: 180000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close());
  for (const name of ['stock', 'sales_2025', 'sales_2026', '"Mixed Case"']) await fixture.ownerQuery(`CREATE SCHEMA ${name} AUTHORIZATION rb_fixture;`);
  const { route, auth } = fixture, credential = { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=stock`, user: auth.user, password: auth.password };
  const profile = { jar: postgres, sha256: createHash('sha256').update(fs.readFileSync(postgres)).digest('hex'), driverClass: 'org.postgresql.Driver', libraries: [] };
  await statements(t, 'postgresql', profile, credential, ['create table stock.item(id int primary key)', 'create sequence stock.counter', 'create table sales_2025.item(id int, name text)', 'create view sales_2025.names as select name from sales_2025.item',
    'create materialized view sales_2025.kept as select 1 as one', "create function sales_2025.total(a int) returns int language sql as 'select a'", 'create sequence sales_2025.numbers', "create type sales_2025.mood as enum ('sad', 'ok')", 'create table "Mixed Case"."T x"(id int)']);
  const read = scope => runJdbc({ javaHome, profile, credential, operation: 'catalog', scope });

  const usual = await read(); assert.deepEqual([names(usual, 'stock'), usual.others], [['TABLE item'], undefined]);
  for (const name of ['stock', 'sales_2025', 'sales_2026', 'Mixed Case', 'public', 'pg_catalog', 'information_schema']) assert.ok(usual.schemas.includes(name), name);
  const two = await read({ standard: true, names: ['Mixed Case', 'not there'], patterns: ['sales_.*'] }); assert.deepEqual(two.others.map(one => one.name).sort(), ['Mixed Case', 'sales_2025', 'sales_2026']);
  const [sales] = two.others.filter(one => one.name === 'sales_2025');
  assert.deepEqual([names(two, 'stock'), names(two, 'sales_2025'), names(two, 'Mixed Case'), names(two, 'sales_2026')], [['TABLE item'], ['MATERIALIZED VIEW kept', 'TABLE item', 'VIEW names'], ['TABLE T x'], []]);
  assert.deepEqual([sales.routines.map(item => item.name), sales.sequences.map(item => item.name), sales.types.map(item => item.name)], [['total'], ['numbers'], ['mood']]);
  assert.deepEqual(two.sequences.map(item => item.name), ['counter'], 'the names of the default schema stay its own');
  const rows = schemasOf(two.objects, two.connection, () => ({}), two); assert.deepEqual([rows.map(row => row.name).sort(), schemaCount(rows.length, two)], [['Mixed Case', 'sales_2025', 'sales_2026', 'stock'], `4 of ${two.schemas.length}`]);
  // The server's own schema is read when it is asked for.
  const own = await read({ names: ['pg_catalog'] }); assert.equal(own.withoutCurrent, true); assert.ok(names(own, 'pg_catalog').includes('TABLE pg_class')); assert.deepEqual(names(own, 'stock'), []);
  const all = await read({ all: true }); assert.ok(names(all, 'information_schema').includes('VIEW tables')); assert.equal(all.others.length + 1, all.schemas.length);
  t.diagnostic(`${all.schemas.length} schemas, ${all.objects.length} tables and views, truncated ${all.truncated}`);
});

test('H2: the saved source reads what is chosen for it, also when it is refreshed, and a table of another schema opens', { skip: !h2 || !javaHome, timeout: 120000 }, async t => {
  const folder = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'rb-scope-h2-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const file = path.join(folder, 'shop').replaceAll('\\', '/'), driver = await examineJdbcDriver(h2, 'org.h2.Driver');
  await statements(t, 'h2', driver, { url: `jdbc:h2:file:${file}`, user: 'sa', password: '' }, ['CREATE TABLE ITEM(ID INT)', 'CREATE SCHEMA AUDIT', 'CREATE TABLE AUDIT.LOG(AT INT, TEXT VARCHAR(20))', "CREATE ALIAS AUDIT.TWICE AS 'int twice(int a) { return a * 2; }'", 'CREATE SEQUENCE AUDIT.NUMBERS']);
  const scopes = createSchemaScopes({ memento: memento() }), adapter = createH2DialogAdapter({ scopeOf: scopes.get, state: memento(), getJavaHome: () => javaHome, approve: async () => true, approveSource: async () => true }); t.after(() => adapter.dispose());
  const row = await adapter.save({ profile: { id: randomUUID(), name: 'Shop', connectionType: 'embedded', file: `${file}.mv.db`, user: 'sa', jar: h2 } }).catch(error => { t.diagnostic(error.message); throw error; });
  await scopes.set(row.id, { standard: true, names: ['AUDIT'] }); await adapter.openSaved({ id: row.id, revision: row.revision, password: '' });
  let opened = adapter.session(row.id); assert.deepEqual(opened.objects.map(item => `${item.schema}.${item.name}`).sort(), ['AUDIT.LOG', 'PUBLIC.ITEM']);
  assert.deepEqual([opened.others.map(one => [one.name, one.routines.map(item => item.name), one.sequences.map(item => item.name)]), opened.schemas.includes('INFORMATION_SCHEMA')], [[['AUDIT', ['TWICE'], ['NUMBERS']]], true]);
  await scopes.set(row.id, {}); const { connectionId } = adapter.status(row.id); assert.ok(await adapter.refreshCatalog(row.id, connectionId)); opened = adapter.session(row.id);
  assert.deepEqual([opened.objects.map(item => item.name), opened.others], [['ITEM'], undefined]); assert.notEqual(opened.connectionId, connectionId);
  await scopes.set(row.id, { names: ['INFORMATION_SCHEMA'] }); await adapter.refreshCatalog(row.id, opened.connectionId); opened = adapter.session(row.id);
  assert.ok(opened.objects.length > 5 && opened.objects.every(item => item.schema === 'INFORMATION_SCHEMA')); assert.equal(opened.withoutCurrent, true);
});