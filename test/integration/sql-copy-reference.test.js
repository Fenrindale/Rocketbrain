'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { liveNavigation } = require('../../src/db/sql-live-navigation');
const { qualifiedSqlName } = require('../../src/db/object-reference');
const { observedObjectReference, scopedSqlReference } = require('../../src/db/sql-copy-reference');
const { MysqlService } = require('../../src/db/mysql');

const cfg = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;
const cross = process.env.ROCKETBRAIN_SCHEMA_CROSS_CONFIG;
test('Copy Reference resolves physical and quoted names from actual server metadata', {
  skip: !cfg, timeout: 20000
}, async t => {
  const profile = JSON.parse(fs.readFileSync(cfg, 'utf8'));
  const folder = path.dirname(cfg);
  const owner = JSON.parse(fs.readFileSync(path.join(folder, 'owner.json'), 'utf8'));
  assert.equal(owner.id, path.basename(folder));
  assert.ok(['RocketbrainDisposableOracleMysqlFixture-v1', 'RocketbrainDisposableMariaDbFixture-v1'].includes(owner.kind));
  assert.equal(profile.host, '127.0.0.1');
  assert.equal(profile.database, 'rocketbrain_fixture');
  const connection = await require('mysql2/promise').createConnection(profile);
  t.after(() => connection.end());
  const [[{ datadir, port }]] = await connection.query('SELECT @@datadir AS datadir, @@port AS port');
  assert.equal(Number(port), profile.port);
  assert.equal(fs.realpathSync(datadir).toLowerCase(), fs.realpathSync(path.join(folder, 'data')).toLowerCase());

  const table = 'rb_copy_reference' + String.fromCharCode(96) + 'probe';
  const column = 'value' + String.fromCharCode(96) + 'name';
  const routine = 'rb_copy_reference_procedure';
  const name = (...segments) => qualifiedSqlName('mysql', ...segments);
  await connection.query('CREATE TABLE ' + name(table) + ' (' + name(column) + ' VARCHAR(30))');
  await connection.query('CREATE PROCEDURE ' + routine + '() SELECT 1');
  await connection.query('CREATE VIEW rb_copy_reference_view AS SELECT id FROM transaction_probe');
  if (cross) {
    const crossFixture = JSON.parse(fs.readFileSync(cross, 'utf8'));
    assert.equal(crossFixture.fixtureId, owner.id);
    assert.deepEqual(crossFixture.schemas, [profile.database, 'rocketbrain_related']);
    await connection.query('CREATE TABLE rocketbrain_related.rb_copy_reference_foreign (foreign_id INT)');
  }

  const service = new MysqlService(profile);
  t.after(() => service.dispose());
  const catalog = await service.metadata();
  const options = { dialect: catalog.dialect, sqlMode: catalog.sqlMode, tableNameCaseSensitive: catalog.tableNameCaseSensitive };
  const bind = (sql, token, observed) => liveNavigation(sql, sql.indexOf(token) + 1, catalog, options, observed);
  const copy = (sql, token, observed) => observedObjectReference(bind(sql, token, observed), options.dialect);
  assert.equal(copy('SELECT p.' + name(column) + ' FROM ' + name(table) + ' p', name(column)),
    name(profile.database, table, column));
  assert.equal(copy('SELECT * FROM ' + name(table), name(table)), name(profile.database, table));
  assert.equal(copy('SELECT v.id FROM rb_copy_reference_view v', 'id'), name(profile.database, 'rb_copy_reference_view', 'id'));
  assert.equal(copy('CALL ' + routine + '()', routine), name(profile.database, routine));
  assert.equal(copy('SELECT unknown_reference FROM transaction_probe', 'unknown_reference'), undefined);
  assert.equal(copy("SELECT 'transaction_probe' FROM people", 'transaction_probe'), undefined);
  const dedicated = await service.openSession('owned-copy-reference', { readOnly: true });
  const context = await service.observeSqlReferenceContext(dedicated.id);
  assert.equal(context.connectionId, dedicated.connectionId);
  assert.equal(context.database, profile.database);
  assert.equal(context.dialect, catalog.dialect);
  const boundQuery = 'SELECT p.' + name(column) + ' FROM ' + name(table) + ' p;';
  const exactReference = { text: name(profile.database, table, column) };
  assert.deepEqual(scopedSqlReference(boundQuery,boundQuery.indexOf(name(column))+1,{...catalog,sqlMode:context.sqlMode}),
    exactReference);
  await service.closeSession(dedicated.id);
  await assert.rejects(service.observeSqlReferenceContext(dedicated.id),/Open this console session/);
  if (cross) {
    const sql = 'SELECT r.foreign_id FROM rocketbrain_related.rb_copy_reference_foreign r';
    const pending = bind(sql, 'foreign_id');
    assert.deepEqual(pending.endpoints, [{ schema: 'rocketbrain_related', table: 'rb_copy_reference_foreign' }]);
    const metadata = await service.joinCompletionCatalog({ endpoints: pending.endpoints, includeEdges: false });
    assert.equal(copy(sql, 'foreign_id', metadata.tables), name('rocketbrain_related', 'rb_copy_reference_foreign', 'foreign_id'));
  }
  t.diagnostic(catalog.serverVersion + ' identified exact table, view, column and routine names using live server metadata.');
});
