'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { contextOf } = require('../../src/db/object-source');
const { analyzeSql, completionsAt } = require('../../src/db/sql-analysis');
const { completionRelations, relationCompletion } = require('../../src/db/sql-second-completion');
const { comparisonCompletion } = require('../../src/db/sql-type-completion');

const configJson = process.env.ROCKETBRAIN_TEST_MYSQL_JSON;
const crossConfig = process.env.ROCKETBRAIN_SCHEMA_CROSS_CONFIG;

test('live metadata expands SQL completion to qualified cross-schema tables and views', {
  skip: !configJson || !crossConfig, timeout: 20000
}, async t => {
  const config = JSON.parse(configJson);
  const { schemas, fixtureId } = JSON.parse(fs.readFileSync(crossConfig, 'utf8'));
  const folder = path.dirname(crossConfig);
  const marker = JSON.parse(fs.readFileSync(path.join(folder, 'owner.json'), 'utf8'));
  assert.equal(marker.id, fixtureId);
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(marker.kind));
  assert.equal(config.host, '127.0.0.1');
  assert.deepEqual(schemas, ['rocketbrain_fixture', 'rocketbrain_related']);
  assert.equal(config.database, schemas[0]);
  const mysql = require('mysql2/promise');
  const connection = await mysql.createConnection(config);
  t.after(() => connection.end());
  const [[{ datadir, port }]] = await connection.query('SELECT @@datadir AS datadir, @@port AS port');
  assert.equal(Number(port), config.port);
  assert.equal(fs.realpathSync(datadir).toLowerCase(), fs.realpathSync(path.join(folder, 'data')).toLowerCase());
  await connection.query('CREATE TABLE rocketbrain_related.rb_second_completion_log (id INT PRIMARY KEY)');
  await connection.query('CREATE VIEW rocketbrain_related.rb_second_completion_view AS SELECT id FROM rocketbrain_related.rb_second_completion_log');
  const query = async (sql, parameters) => ({ rows: (await connection.execute({ sql, rowsAsArray: true }, parameters))[0] });
  const context = await contextOf(query);
  const { rows: [[mode, folding]] } = await query('SELECT @@SESSION.sql_mode, @@lower_case_table_names');
  const options = { ...context, catalogComplete: true, tableNameCaseSensitive: Number(folding) === 0,
    sqlMode: String(mode).split(',').filter(Boolean) };
  const readRequest = sql => relationCompletion(sql, sql.indexOf(';'), options).request;
  const open = 'SELECT * FROM rb_second_completion_;';
  const ordinary = completionsAt(analyzeSql(open, { tables: [] }, options), open.indexOf(';'));
  assert.equal(ordinary.some(item => item.label.startsWith('rb_second_completion_')), false);
  const all = await completionRelations(query, context, readRequest(open));
  assert.deepEqual(all, { items: [
    { schema: schemas[1], name: 'rb_second_completion_log', kind: 'Table' },
    { schema: schemas[1], name: 'rb_second_completion_view', kind: 'View' }
  ], truncated: false });
  const schema = options.tableNameCaseSensitive ? schemas[1] : schemas[1].toUpperCase();
  assert.deepEqual(await completionRelations(query, context,
    readRequest('SELECT * FROM `' + schema + '`.rb_second_completion_;')), all);
  const write = 'UPDATE rocketbrain_related.rb_second_completion_ SET id = 1';
  const writeRequest = relationCompletion(write, write.indexOf(' SET'), options).request;
  assert.deepEqual((await completionRelations(query, context, writeRequest)).items, all.items.slice(0, 1));

  const { rows: columns } = await query('SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS ' +
    'WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY ORDINAL_POSITION', [config.database, 'transaction_probe']);
  const catalog = { tables: [{ name: 'transaction_probe', columns: columns.map(([name, type]) => ({ name, type })) }] };
  const statement = 'SELECT p.id FROM transaction_probe p WHERE p.id BETWEEN 1 AND ;';
  const expected = comparisonCompletion(analyzeSql(statement, catalog, options), statement.indexOf(';'), options);
  assert.deepEqual(expected.choices.map(item => item.label), ['id', 'version']);
  t.diagnostic(context.dialect + ' ' + context.version + ' returned live cross-schema table/view names and expected integer columns.');
});
