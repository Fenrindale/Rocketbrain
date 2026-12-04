'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../../src/db/mysql');
const { generatedDropSql } = require('../../src/db/confirm-drop');

const enabled = process.env.ROCKETBRAIN_DB_DISPOSABLE === '1' &&
  Boolean(process.env.ROCKETBRAIN_TEST_MYSQL_JSON);

test('Confirm Drop protects the selected object on a disposable MySQL/MariaDB server', {
  skip: enabled ? false : 'Requires ROCKETBRAIN_DB_DISPOSABLE=1 and ROCKETBRAIN_TEST_MYSQL_JSON',
  timeout: 120000
}, async t => {
  const config = JSON.parse(process.env.ROCKETBRAIN_TEST_MYSQL_JSON);
  // The integration runner owns a fresh local server. Refuse an accidental
  // production profile even when someone sets the opt-in flag manually.
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  assert.equal(config.user, 'rb_fixture');
  assert.ok(Number.isInteger(config.port) && config.port > 0);

  const suffix = randomBytes(5).toString('hex');
  const tableName = `rb_confirm_drop_${suffix}`;
  const viewName = `rb_confirm_view_${suffix}`;
  const table = { schema: config.database, name: tableName, kind: 'table' };
  const view = { schema: config.database, name: viewName, kind: 'view' };
  const direct = await mysql.createConnection(config);
  const service = new MysqlService({ ...config, readOnly: false });
  const serverType = async name => {
    const [rows] = await direct.query(
      'SELECT TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
      [config.database, name]);
    assert.ok(rows.length <= 1);
    return rows[0]?.TABLE_TYPE ?? null;
  };

  try {
    const [versions] = await direct.query('SELECT VERSION() AS version');
    t.diagnostic(`server version: ${versions[0].version}`);
    await direct.query(`CREATE TABLE \`${tableName}\` (id INT PRIMARY KEY, value_text VARCHAR(32)) ENGINE=InnoDB`);
    await direct.query(`CREATE VIEW \`${viewName}\` AS SELECT id, value_text FROM \`${tableName}\``);
    assert.equal(await serverType(tableName), 'BASE TABLE');
    assert.equal(await serverType(viewName), 'VIEW');

    await assert.rejects(
      service.dropCatalogObject({ ...table, sql: 'DROP TABLE `people`;', guard: () => true }),
      /selected table or view/);
    assert.equal(await serverType(tableName), 'BASE TABLE');
    assert.equal(await serverType('people'), 'BASE TABLE');
    t.diagnostic('wrong-target SQL rejected; selected table and fixture table preserved');

    await assert.rejects(
      service.dropCatalogObject({ ...view, kind: 'table', sql: generatedDropSql({ ...view, kind: 'table' }), guard: () => true }),
      /server object type or identity changed/);
    assert.equal(await serverType(viewName), 'VIEW');
    t.diagnostic('server object-type mismatch rejected before DDL');

    let guardChecks = 0;
    await assert.rejects(
      service.dropCatalogObject({ ...view, sql: generatedDropSql(view, { qualify: 'always' }),
        guard: () => ++guardChecks < 3 }),
      /selected object changed/);
    assert.equal(guardChecks, 3);
    assert.equal(await serverType(viewName), 'VIEW');
    t.diagnostic('stale guard rejected immediately before DDL; view preserved');

    await service.dropCatalogObject({ ...view, sql: generatedDropSql(view, { qualify: 'always' }),
      guard: () => true });
    assert.equal(await serverType(viewName), null);
    assert.equal(await serverType(tableName), 'BASE TABLE');
    t.diagnostic('view deleted; independent connection confirms absence');

    await service.dropCatalogObject({ ...table, sql: generatedDropSql(table, { qualify: 'always' }),
      guard: () => true });
    assert.equal(await serverType(tableName), null);
    assert.equal(await serverType('people'), 'BASE TABLE');
    t.diagnostic('table deleted; independent connection confirms absence');
  } finally {
    await service.dispose().catch(() => {});
    await direct.query(`DROP VIEW IF EXISTS \`${viewName}\``).catch(() => {});
    await direct.query(`DROP TABLE IF EXISTS \`${tableName}\``).catch(() => {});
    await direct.end();
  }
});
