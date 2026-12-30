'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { attachCheckMetadata } = require('../src/db/metadata');
const { runCatalogOperation, selectedNames } = require('../src/db/catalog-refresh');
const { MysqlService } = require('../src/db/mysql');
const { stableCreate } = require('../src/db/schema-rename');
const { schemaServer, tablesOf } = require('./helpers/schema-server');
const { keptTableDdl } = require('../src/db/kept-table-ddl');

test('only a top-level, volatile AUTO_INCREMENT option is excluded from refresh signatures', () => {
  const base = "CREATE TABLE `p` (id INT AUTO_INCREMENT) ENGINE=InnoDB COMMENT='AUTO_INCREMENT=<counter>'";
  const next = base.replace(' COMMENT', ' AUTO_INCREMENT=815 COMMENT');
  assert.equal(stableCreate(next, { omitCounter: true }), base);
  assert.match(stableCreate(next), /ENGINE=InnoDB AUTO_INCREMENT=<counter> COMMENT/);
  assert.notEqual(stableCreate(next.replace('COMMENT=', 'COMMENT="different" #'), { omitCounter: true }), base);
});

test('check metadata branches by dialect and keeps the exact table association', async () => {
  for (const dialect of ['mysql', 'mariadb']) {
    const catalog = { database: 'app', dialect, tables: [{ name: 'p' }, { name: 'P' }],
      views: [], coverage: {}, warnings: [], complete: true };
    await attachCheckMetadata(async (sql, parameters) => {
      assert.deepEqual(parameters, ['app', 'app', 'p', 'p']);
      assert.match(sql, dialect === 'mariadb' ? /WHERE CONSTRAINT_SCHEMA = \? AND CAST\(CONSTRAINT_SCHEMA AS BINARY\)/ : /tc.ENFORCED/);
      return { rows: [['p', 'bounded', 'id > 0', dialect === 'mysql' ? 'YES' : null]] };
    }, catalog, 'p');
    assert.deepEqual(catalog.tables[0].checks, [{ name: 'bounded', expression: 'id > 0', enforced: dialect === 'mysql' ? true : null }]);
    assert.deepEqual(catalog.tables[1].checks, []);
    assert.equal(catalog.coverage.checks, 'loaded');
  }
});

test('a refresh holds the catalog slot, rejects stale source identity and releases after failure', async () => {
  let resume;
  const paused = new Promise(resolve => { resume = resolve; });
  const state = { db: {}, epoch: 4, mysql: true, metadata: {}, running: new Set(), work: new Set() };
  const options = { needsMysql: true, trusted: () => true, busy: () => false, assertReady: () => {}, updateStatus: () => {} };
  const first = runCatalogOperation(state, async ({ assertCurrent }) => {
    await paused;
    assertCurrent();
  }, options);
  await assert.rejects(runCatalogOperation(state, () => assert.fail('unexpected work'), options), /Another metadata refresh/);
  state.metadata = {};
  resume();
  await assert.rejects(first, /live catalog changed/);
  assert.equal(state.work.size, 0);
  assert.deepEqual(selectedNames(['T', 't']), ['T', 't']);
  assert.throws(() => selectedNames(['T', 'T']), /different/);
});

test('one refresh runs for each data source, whatever another one does', async () => {
  const options = { needsMysql: true, trusted: () => true, busy: () => false, assertReady: () => {}, updateStatus: () => {} };
  const sourceOf = epoch => ({ db: {}, epoch, mysql: true, metadata: {}, work: new Set() }), one = sourceOf(1), other = sourceOf(2), { promise, resolve } = Promise.withResolvers();
  const first = runCatalogOperation(one, () => promise, options); assert.deepEqual([...one.work], ['metadata-refresh']);
  assert.equal(await runCatalogOperation(other, async ({ db }) => db === other.db, options), true);
  await assert.rejects(runCatalogOperation(one, () => assert.fail('unexpected work'), options), /Another metadata refresh/);
  resolve('done'); assert.equal(await first, 'done'); assert.deepEqual([one.work.size, other.work.size], [0, 0]);
});

/** The real service on a stand-in server with these tables. */
function serviceOf(t, tables, options) {
  const server = schemaServer({ app: tables }, options), service = new MysqlService({ host: '127.0.0.1', user: 'tester', password: 'test-only', database: 'app' }, server);
  t.after(() => service.dispose()); return { server, service, tables, shown: () => server.asked.filter(sql => sql.startsWith('SHOW CREATE')).length };
}

test('an exact refresh outside the default schema uses qualified names and the same metadata connection', async t => {
  const other = tablesOf(2, { columns: 2 }), server = schemaServer({ app: tablesOf(2, { columns: 1 }), other });
  const service = new MysqlService({ host: '127.0.0.1', user: 'tester', password: 'test-only', database: 'app' }, server);
  t.after(() => service.dispose());
  const before = await service.metadata('other');
  other[0].columns = 4; other[1].columns = 5;
  const names = ['t_00000'];
  const { report, catalog } = await service.refreshCatalog({ before, schema: 'other', names });
  assert.deepEqual([report.database, report.refreshed, report.failed], ['other', names, []]);
  assert.deepEqual(catalog.tables.map(table => table.columns.length), [4, 2]);
  assert.strictEqual(catalog.tables[1], before.tables[1]);
  assert.deepEqual(server.asked.filter(sql => sql.startsWith('SHOW CREATE')), Array(2).fill('SHOW CREATE TABLE `other`.`t_00000`'));
  await assert.rejects(service.refreshCatalog({ before, schema: 'app', names }), /full live catalog/);
  await assert.rejects(service.refreshCatalog({ before: structuredClone(before), schema: 'other', names }), /metadata session changed/);
});

test('offline table definitions follow the chosen schema, generated column and storage on a partial refresh', async t => {
  let factor = 2, options = 'row_format=COMPACT', collation = 'utf8mb4_bin', race = false;
  const defaults = [];
  const server = schemaServer({ app: [], other: [{ name: 'orders', columns: 2 }] }, { answer(sql, values) {
    if (sql.includes('DEFAULT_COLLATION_NAME')) {
      defaults.push(values);
      const result = [['other', collation, 'InnoDB']];
      if (race) collation = 'utf8mb4_unicode_ci';
      return result;
    }
    if (sql.includes('CREATE_OPTIONS')) return [['orders', 'BASE TABLE', 'InnoDB', 'utf8mb4_bin', '', options]];
    if (sql.includes('GENERATION_EXPRESSION')) return [
      ['orders', 'c0', 'int', 'NO', null, 'PRI', '', 1, '', null, null, null],
      ['orders', 'total', 'int', 'YES', null, '', 'STORED GENERATED', 2, '', null, null, '`c0` * ' + factor]
    ];
  } });
  const db = new MysqlService({ host: '127.0.0.1', user: 'tester', password: 'test-only', database: 'app' }, server);
  t.after(() => db.dispose());
  const before = await db.metadata('other');
  assert.equal(before.collation, 'utf8mb4_bin');
  assert.equal(before.engine, 'InnoDB');
  assert.deepEqual(defaults, [['other', 'other']]);
  const ddl = catalog => keptTableDdl(catalog, 'orders')?.text;
  assert.match(ddl(before), /total +int as \(`c0` \* 2\) stored/u);
  assert.match(ddl(before), /row_format = COMPACT/u);
  assert.doesNotMatch(ddl(before), /collate/iu);
  const refresh = before => db.refreshCatalog({ schema: 'other', names: ['orders'], before });
  factor = 3; options = ''; collation = 'utf8mb4_general_ci';
  const { catalog } = await refresh(before);
  assert.match(ddl(catalog), /as \(`c0` \* 3\) stored/u);
  assert.match(ddl(catalog), /collate = utf8mb4_bin/u);
  assert.doesNotMatch(ddl(catalog), /row_format/u);
  assert.equal(before.tables[0].columns[1].generationExpression, '`c0` * 2');
  options = 'partitioned';
  assert.equal(ddl((await refresh(catalog)).catalog), undefined);
  race = true;
  await assert.rejects(refresh(catalog), /changed during refresh/u);
});

test('older catalogs without generation metadata still load; table or column errors cannot disappear', async t => {
  let unavailable = true, reads = 0;
  const { service } = serviceOf(t, tablesOf(1), { answer(sql) {
    if (/GENERATION_EXPRESSION/u.test(sql)) {
      reads++;
      return Object.assign(Error('column query'), { code: unavailable ? 'ER_BAD_FIELD_ERROR' : 'ER_ACCESS_DENIED_ERROR' });
    }
    if (/DEFAULT_COLLATION_NAME/u.test(sql)) return [['another', 'utf8mb4_bin', 'InnoDB']];
  } });
  const catalog = await service.metadata();
  assert.equal(reads, 1);
  assert.equal(catalog.coverage.columns, 'loaded');
  assert.equal(catalog.collation, undefined);
  assert.equal(catalog.tables[0].columns.length, 12);
  unavailable = false;
  await assert.rejects(service.metadata(), { code: 'ER_ACCESS_DENIED_ERROR' });
});

test('120 objects are compared one by one, and with one more the schema is to be read whole', async t => {
  const { server, service, tables, shown } = serviceOf(t, tablesOf(120, { columns: 2 })), before = await service.metadata();
  const first = await service.refreshCatalog({ before });
  assert.deepEqual([first.full, first.report.checked, first.report.refreshed.length], [undefined, 120, 120]);
  tables[7].columns = 3;
  const second = await service.refreshCatalog({ before: first.catalog, fingerprints: first.fingerprints });
  assert.deepEqual([second.report.refreshed, second.report.unchanged.length, second.catalog.tables[7].columns.length], [['t_00007'], 119, 3]);
  assert.strictEqual(second.catalog.tables[8], first.catalog.tables[8]);
  tables.push({ name: 't_00120', columns: 2 }); const asked = shown();
  assert.deepEqual(await service.refreshCatalog({ before: second.catalog, fingerprints: second.fingerprints }), { full: true });
  assert.equal(shown(), asked, 'no object was looked at'); assert.equal((await service.metadata()).tables.length, 121); assert.equal(server.connections.length, 1);
});

test('a server without check constraints is refreshed by object too, and one that no longer gives them is not', async t => {
  const missing = Object.assign(Error("Unknown table 'CHECK_CONSTRAINTS' in information_schema"), { code: 'ER_UNKNOWN_TABLE', errno: 1109 }); let checks = missing;
  const { service, tables } = serviceOf(t, tablesOf(2, { columns: 2 }), { version: '5.7.44-log', answer: sql => /CHECK_CONSTRAINTS/u.test(sql) ? checks : undefined });
  let before = await service.metadata(); assert.equal(before.coverage.checks, 'unavailable');
  for (const names of [['t_00001'], undefined]) {
    tables[1].columns++; const { catalog, report } = await service.refreshCatalog({ before, names }); before = catalog;
    assert.deepEqual([report.failed, report.refreshed.includes('t_00001'), catalog.tables[1].columns.length, catalog.refresh.staleObjects], [[], true, tables[1].columns, []]);
    assert.deepEqual([catalog.coverage.checks, catalog.coverage.columns], ['unavailable', 'loaded'], 'nobody says that they were read');
  }
  checks = [['t_00001', 'positive', 'c1 > 0', 'YES']]; before = await service.metadata(); assert.equal(before.tables[1].checks.length, 1); checks = missing;
  const { catalog, report } = await service.refreshCatalog({ before, names: ['t_00001'] });
  assert.deepEqual([report.failed.map(({ name }) => name), catalog.tables[1].checks.length], [['t_00001'], 1], 'what was known of them stays');
});

test('objects that come while a refresh runs end it, also when they are too many then', async t => {
  let counted = 0; const made = serviceOf(t, tablesOf(120, { columns: 2 }), { answer: sql => {
    if (/^SELECT TABLE_NAME,TABLE_TYPE FROM/u.test(sql) && ++counted === 2) made.tables.push({ name: 't_00120', columns: 2 });
  } });
  await assert.rejects(made.service.refreshCatalog({ before: await made.service.metadata() }), /changed during refresh/u); assert.equal(counted, 2);
});

test('a catalog too large to put one object into is read whole', async t => {
  const { service } = serviceOf(t, tablesOf(3000, { note: 'x'.repeat(1024) })), before = await service.metadata();
  assert.ok(Buffer.byteLength(JSON.stringify(before)) > 32 * 1024 * 1024);
  assert.deepEqual(await service.refreshCatalog({ before, names: ['t_00001'] }), { full: true });
});
