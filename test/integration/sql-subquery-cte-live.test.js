'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { prepareSubqueryAsCte } = require('../../src/db/sql-subquery-cte');

const configFile = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;

test('owned MySQL or MariaDB returns the same rows after derived-table CTE extraction', {
  skip: !configFile, timeout: 15000
}, async t => {
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const folder = path.dirname(configFile);
  const owner = JSON.parse(fs.readFileSync(path.join(folder, 'owner.json'), 'utf8'));
  assert.equal(owner.id, path.basename(folder));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  const connection = await require('mysql2/promise').createConnection(config);
  t.after(() => connection.end());
  const [[{ datadir, port }]] = await connection.query('SELECT @@datadir AS datadir, @@port AS port');
  assert.equal(fs.realpathSync(datadir).toLowerCase(), fs.realpathSync(path.join(folder, 'data')).toLowerCase());
  assert.equal(Number(port), config.port);

  await connection.query('CREATE TEMPORARY TABLE rb_cte_source (id INT PRIMARY KEY, label VARCHAR(20))');
  await connection.query("INSERT INTO rb_cte_source VALUES (1, 'one'), (2, 'two'), (3, 'three')");
  const source = 'SELECT d.id, d.label FROM (SELECT id, label FROM rb_cte_source WHERE id >= 2) AS d ORDER BY d.id';
  const cursor = source.indexOf('SELECT id');
  const prepared = prepareSubqueryAsCte(source, { start: cursor, end: cursor });
  assert.ok(prepared);
  const transformed = prepared.plan('selected_rows').preview;
  const [before] = await connection.query(source);
  const [after] = await connection.query(transformed);
  assert.deepEqual(after, before);
});
