'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../../src/db/mysql');
const { registerDatabaseWorkbench } = require('../../src/database-workbench');
const { workstation } = require('../sql-file-profiles-host');
const { generatedDropBatchSql, validateDropBatchSql, executeDropBatch } = require('../../src/db/confirm-drop');

class Tree { refresh() {} dispose() {} }

const enabled = process.env.ROCKETBRAIN_DB_DISPOSABLE === '1' &&
  Boolean(process.env.ROCKETBRAIN_TEST_MYSQL_JSON);

test('owned MySQL/MariaDB table and view drop only after one reviewed batch', {
  skip: enabled ? false : 'Requires a disposable owned database fixture', timeout: 120000
}, async t => {
  const config = JSON.parse(process.env.ROCKETBRAIN_TEST_MYSQL_JSON);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  assert.equal(config.user, 'rb_fixture');
  const suffix = randomBytes(5).toString('hex');
  const tableName = 'rb_drop_batch_t_' + suffix, viewName = 'rb_drop_batch_v_' + suffix;
  const stoppedName = 'rb_drop_batch_s_' + suffix, retainedName = 'rb_drop_batch_r_' + suffix;
  const managedTable = 'rb_drop_batch_mt_' + suffix, managedView = 'rb_drop_batch_mv_' + suffix;
  const targets = [{ schema: config.database, name: viewName, kind: 'view' },
    { schema: config.database, name: tableName, kind: 'table' }];
  const actor = await mysql.createConnection(config);
  const service = new MysqlService({ ...config, readOnly: false });
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-drop-batch-host-'));
  let workbench;
  const observed = async name => {
    const [rows] = await actor.query('SELECT TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?',
      [config.database, name]);
    return rows[0]?.TABLE_TYPE || null;
  };
  try {
    const [versions] = await actor.query('SELECT VERSION() AS version');
    t.diagnostic('Disposable server: ' + versions[0].version);
    await actor.query('CREATE TABLE `' + tableName + '` (id INT PRIMARY KEY) ENGINE=InnoDB');
    await actor.query('CREATE VIEW `' + viewName + '` AS SELECT id FROM `' + tableName + '`');
    const sql = generatedDropBatchSql(targets, { qualify: 'always' });
    const plans = validateDropBatchSql(sql, targets);
    const result = await executeDropBatch(plans,
      plan => service.dropCatalogObject({ ...plan, guard: () => true }), () => {});
    assert.equal(result.failure, undefined);
    assert.equal(result.completed, 2);
    assert.equal(await observed(viewName), null);
    assert.equal(await observed(tableName), null);
    await actor.query('CREATE TABLE `' + stoppedName + '` (id INT PRIMARY KEY) ENGINE=InnoDB');
    await actor.query('CREATE TABLE `' + retainedName + '` (id INT PRIMARY KEY) ENGINE=InnoDB');
    const partialTargets = [{ schema: config.database, name: stoppedName, kind: 'table' },
      { schema: config.database, name: retainedName, kind: 'table' }];
    let completed = 0;
    const partial = await executeDropBatch(validateDropBatchSql(generatedDropBatchSql(partialTargets), partialTargets),
      async plan => { await service.dropCatalogObject({ ...plan, guard: () => true }); completed++; },
      () => { if (completed) throw Error('Selection changed'); });
    assert.equal(partial.completed, 1);
    assert.match(partial.failure.message, /Selection changed/);
    assert.equal(await observed(stoppedName), null);
    assert.equal(await observed(retainedName), 'BASE TABLE');
    await actor.query('CREATE TABLE `' + managedTable + '` (id INT PRIMARY KEY) ENGINE=InnoDB');
    await actor.query('CREATE VIEW `' + managedView + '` AS SELECT id FROM `' + managedTable + '`');
    const shell = workstation(folder, new Map());
    workbench = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree);
    await workbench.connectMysql(config);
    const identity = workbench.liveCatalogIdentity();
    assert.ok(identity && identity.database === config.database);
    const managedTargets = [{ schema: config.database, name: managedView, kind: 'view' },
      { schema: config.database, name: managedTable, kind: 'table' }];
    const report = await workbench.applyCatalogDropBatch({ targets: managedTargets,
      sql: generatedDropBatchSql(managedTargets), connectionEpoch: identity.epoch,
      catalogConnection: identity.connection, assertSource: () => true });
    assert.equal(report.state, 'applied');
    assert.equal(report.completedStatements, 2);
    assert.equal(report.verifiedRemoved, 2);
    assert.equal(await observed(managedView), null);
    assert.equal(await observed(managedTable), null);
  } finally {
    await workbench?.dispose();
    await service.dispose().catch(() => {});
    await actor.query('DROP VIEW IF EXISTS `' + viewName + '`').catch(() => {});
    await actor.query('DROP TABLE IF EXISTS `' + tableName + '`').catch(() => {});
    await actor.query('DROP TABLE IF EXISTS `' + stoppedName + '`').catch(() => {});
    await actor.query('DROP TABLE IF EXISTS `' + retainedName + '`').catch(() => {});
    await actor.query('DROP VIEW IF EXISTS `' + managedView + '`').catch(() => {});
    await actor.query('DROP TABLE IF EXISTS `' + managedTable + '`').catch(() => {});
    await actor.end();
    const actual = await fs.realpath(folder);
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(actual), /^rb-drop-batch-host-/);
    await fs.rm(actual, { recursive: true, force: true });
  }
});
