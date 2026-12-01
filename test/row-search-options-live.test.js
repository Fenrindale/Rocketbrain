'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../src/db/mysql');

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;

test('full-text search options execute against the owned MySQL or MariaDB server',
  { skip: !configPath, timeout: 60000 }, async () => {
    const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
    assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.database, 'rocketbrain_fixture');
    const connection = await mysql.createConnection(config);
    const service = new MysqlService(config);
    try {
      await connection.query('CREATE TABLE rb_search_options (id INT PRIMARY KEY, body TEXT NOT NULL, score INT NOT NULL, FULLTEXT KEY body_ft (body)) ENGINE=InnoDB');
      await connection.query("INSERT INTO rb_search_options VALUES (1, 'Alpha beta', 41), (2, 'alpha gamma', 42), (3, 'beta only', 43)");
      const catalog = await service.metadata();
      assert.equal(catalog.coverage.indexes, 'loaded');
      const table = catalog.tables.find(item => item.name === 'rb_search_options');
      assert.ok(table?.indexes.some(index => String(index.type).toUpperCase() === 'FULLTEXT'));
      const options = { tables: ['rb_search_options'], columnScope: 'text' };
      const prefix = await service.searchRows(catalog,
        { ...options, term: 'Alpha', matchMode: 'startsWith', caseSensitive: true });
      assert.deepEqual(prefix.rows.map(row => row[3]), ['{"id":"1"}']);
      const insensitive = await service.searchRows(catalog,
        { ...options, term: 'alpha', matchMode: 'startsWith' });
      assert.deepEqual(insensitive.rows.map(row => row[3]).sort(), ['{"id":"1"}', '{"id":"2"}']);
      const indexed = await service.searchRows(catalog,
        { tables: ['rb_search_options'], columnScope: 'fullTextIndex', term: 'alpha' });
      assert.deepEqual(indexed.rows.map(row => row[3]).sort(), ['{"id":"1"}', '{"id":"2"}']);
      const capped = await service.searchRows(catalog,
        { ...options, term: 'alpha', maxMatchesPerTable: 1 });
      assert.equal(capped.rowCount, 1);
      assert.equal(capped.coverage.tableCapsReached, 1);
    } finally {
      await service.dispose();
      await connection.end();
    }
  });
