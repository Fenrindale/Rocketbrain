'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../src/db/mysql');
const { contextOf, loadSource } = require('../src/db/object-source');
const { captureSchema } = require('../src/db/schema-diff');
const { buildDdlExport } = require('../src/db/schema-ddl-export');

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;

test('SQL Generator source and replay inputs come from the current MySQL or MariaDB server',
  { skip: !configPath, timeout: 60000 }, async () => {
    const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
    assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.database, 'rocketbrain_fixture');
    const connection = await mysql.createConnection(config);
    const service = new MysqlService(config);
    try {
      await connection.query('CREATE TABLE rb_sql_generator (id INT PRIMARY KEY, label VARCHAR(40)) ENGINE=InnoDB');
      await connection.query('CREATE VIEW rb_sql_generator_v AS SELECT id, label FROM rb_sql_generator');
      const read = (sql, values) => service._metadataQuery(sql, values);
      const context = await contextOf(read);
      assert.equal(context.database, config.database);
      const table = await loadSource(read, context,
        { schema: config.database, name: 'rb_sql_generator', kind: 'table' });
      const view = await loadSource(read, context,
        { schema: config.database, name: 'rb_sql_generator_v', kind: 'view' });
      const [shownTable] = await connection.query('SHOW CREATE TABLE rb_sql_generator');
      const [shownView] = await connection.query('SHOW CREATE VIEW rb_sql_generator_v');
      assert.equal(table.source, shownTable[0]['Create Table']);
      assert.equal(view.source, shownView[0]['Create View']);
      const report = buildDdlExport(await captureSchema(service, { tables: ['rb_sql_generator'] }));
      assert.equal(report.state, 'account-visible-scope', JSON.stringify(report.omitted));
      assert.equal(report.executedSql, false);
      assert.equal(report.rowDataIncluded, false);
      assert.ok(report.statements.some(item => item.kind === 'table' && item.name === 'rb_sql_generator'));
      assert.match(report.sql, /CREATE TABLE `rb_sql_generator`/);
    } finally {
      await service.dispose();
      await connection.end();
    }
  });
