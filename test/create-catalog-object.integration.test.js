'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../src/db/mysql');
const { generatedCreateSql } = require('../src/db/confirm-create');

test('owned MySQL or MariaDB server creates database, schema and view through reviewed SQL', {
  skip: !process.env.ROCKETBRAIN_CREATE_FIXTURE_MODULE,
  timeout: 180000
}, async () => {
  const fixtureModule = require(process.env.ROCKETBRAIN_CREATE_FIXTURE_MODULE);
  const fixture = process.env.ROCKETBRAIN_CREATE_ENGINE === 'mysql'
    ? await fixtureModule.startMysqlFixture() : await fixtureModule.startFixture();
  let service, actor;
  try {
    await fixture.withAdmin(admin => admin.query('GRANT CREATE ON *.* TO ?@?', [fixture.config.user, '127.0.0.1']));
    service = new MysqlService(fixture.config);
    actor = await mysql.createConnection(fixture.config);
    const suffix = crypto.randomBytes(5).toString('hex');
    for (const kind of ['database', 'schema', 'view']) {
      const target = { kind, name: `${kind === 'database' ? 'RB_Create' : 'rb_create'}_${kind}_${suffix}`,
        schema: fixture.config.database };
      const sql = generatedCreateSql(target, kind === 'view' ? 'SELECT id FROM people' : '');
      const report = await service.createCatalogObject({ ...target, sql, guard: () => true });
      assert.equal(report.verified, true);
      const [rows] = kind === 'view'
        ? await actor.execute('SELECT TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [target.schema, target.name])
        : await actor.execute('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [target.name]);
      assert.equal(rows.length, 1);
      const observed = rows[0][kind === 'view' ? 'TABLE_TYPE' : 'SCHEMA_NAME'];
      assert.equal(kind === 'view' ? observed : String(observed).toLowerCase(),
        kind === 'view' ? 'VIEW' : target.name.toLowerCase());
      if (kind === 'view') {
        const [data] = await actor.query(`SELECT COUNT(*) AS total FROM \`${target.name}\``);
        assert.equal(Number(data[0].total), 3);
      }
      await assert.rejects(() => service.createCatalogObject({ ...target, sql, guard: () => true }), /already exists/);
    }
  } finally {
    if (actor) await actor.end();
    if (service) await service.dispose();
    await fixture.stop();
  }
});
