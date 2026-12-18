'use strict';

// The statements of Full-text Search on the throwaway MariaDB or MySQL server of the integration tests, run the way the extension runs them
// (MysqlService.searchRows, a read-only session of its own).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../src/db/mysql');
const { fullTextStatements } = require('../src/db/full-text-search');

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;

test('Full-text Search finds rows by text, number, prefix and full-text index on the owned server', { skip: !configPath, timeout: 60000 }, async () => {
  const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(config.host, '127.0.0.1');
  const connection = await mysql.createConnection(config);
  const service = new MysqlService(config);
  try {
    await connection.query('DROP TABLE IF EXISTS rb_full_text');
    await connection.query('CREATE TABLE rb_full_text (id INT PRIMARY KEY, body TEXT NOT NULL, score INT NOT NULL, `key` VARCHAR(20), FULLTEXT KEY body_ft (body)) ENGINE=InnoDB');
    await connection.query("INSERT INTO rb_full_text VALUES (1, 'Alpha beta', 41, 'it''s'), (2, 'alpha gamma', 42, 'a\\\\b'), (3, 'beta only', 12, '50%')");
    const catalog = await service.metadata();
    const own = catalog.tables.find(item => item.name === 'rb_full_text');
    const table = { name: own.name, schema: config.database, columns: own.columns.map(({ name, type }) => ({ name, type })),
      fullTextIndexes: own.indexes.filter(index => String(index.type).toUpperCase() === 'FULLTEXT').map(index => index.columns.map(column => column.name)) };
    const run = async (text, more = {}) => {
      const [statement] = fullTextStatements({ dialect: 'mariadb', tables: [table], text, ...more });
      const seen = [];
      await service.searchRows([statement.sql.replace(/;$/u, '')], { maxRows: more.limit ?? 10, each: (index, result, error) => { if (error) throw error; seen.push(...result.rows.map(row => Number(row[0]))); } });
      return seen.sort();
    };
    assert.deepEqual(await run('alpha'), [1, 2]);
    assert.deepEqual(await run('12'), [3]);
    assert.deepEqual(await run('42', { columns: 'numeric' }), [2]);
    assert.deepEqual(await run('beta', { mode: 'startsWith' }), [3]);
    assert.deepEqual(await run("it's"), [1]);
    // The text is the body of the LIKE pattern as it was typed: % and _ are wildcards and a backslash keeps the next sign as it is.
    assert.deepEqual(await run('a\\\\b'), [2]);
    assert.deepEqual(await run('50\\%'), [3]);
    assert.deepEqual(await run('a_pha'), [1, 2]);
    assert.deepEqual(await run('alpha', { columns: 'index' }), [1, 2]);
    assert.deepEqual(await run('alpha', { limit: 1 }), [1]);
  } finally {
    await connection.query('DROP TABLE IF EXISTS rb_full_text').catch(() => undefined);
    await service.dispose();
    await connection.end();
  }
});
