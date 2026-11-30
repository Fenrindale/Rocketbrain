'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { contextOf } = require('../../src/db/object-source');
const { readMetadata } = require('../../src/db/metadata');
const { analyzeSql } = require('../../src/db/sql-analysis');
const { comparisonCompletion } = require('../../src/db/sql-type-completion');

const configJson = process.env.ROCKETBRAIN_TEST_MYSQL_JSON;
const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;

test('live SQL type completion uses writable contexts, later operands and native function argument types', {
  skip: !configJson || !configPath, timeout: 25_000
}, async t => {
  const config = JSON.parse(configJson), folder = path.dirname(configPath);
  const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const marker = JSON.parse(fs.readFileSync(path.join(folder, 'owner.json'), 'utf8'));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(marker.kind));
  assert.equal(marker.id, path.basename(folder));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  assert.equal(config.port, saved.port);
  const connection = await require('mysql2/promise').createConnection(config);
  t.after(() => connection.end());

  try {
    const query = async (sql, parameters) => ({ rows: (await connection.execute({ sql, rowsAsArray: true }, parameters))[0] });
    const context = await contextOf(query);
    const { rows: [[datadir, mode, folding]] } = await query('SELECT @@datadir, @@session.sql_mode, @@lower_case_table_names');
    assert.equal(fs.realpathSync(datadir).toLowerCase(), fs.realpathSync(path.join(folder, 'data')).toLowerCase());
    await connection.query('CREATE TABLE rb_typed_scope (id INT PRIMARY KEY, counter BIGINT DEFAULT 0, label VARCHAR(32), ' +
      'secret VARCHAR(32) INVISIBLE, started DATE, finished DATE, start_time TIME, amount DECIMAL(12, 2))');
    await connection.query('CREATE TABLE rb_typed_origin (id INT PRIMARY KEY, source_name VARCHAR(32), source_day DATE, source_clock TIME)');
    await connection.query('CREATE TABLE rb_typed_sink (id INT PRIMARY KEY, label VARCHAR(32), ' +
      "secret VARCHAR(32) INVISIBLE DEFAULT 'hidden', scheduled DATE)");
    await connection.query("INSERT INTO rb_typed_origin VALUES (1,'alpha','2026-01-02','10:02:00'),(2,'beta','2026-06-07','11:03:00')");
    const catalog = await readMetadata(query, config.database, 1);
    const options = { ...context, catalogComplete: true, tableNameCaseSensitive: Number(folding) === 0,
      sqlMode: String(mode).split(',').filter(Boolean) };
    const fill = async (marked, label, allowed, excluded, expected) => {
      const offset = marked.indexOf('|'), text = marked.replace('|', '');
      const completion = comparisonCompletion(analyzeSql(text, catalog, options), offset, options, catalog);
      assert.ok(completion, marked);
      assert.match(completion.expected, expected, marked);
      const labels = completion.choices.map(item => item.label);
      assert.ok(allowed.every(item => labels.includes(item)), marked + ' produced ' + labels.join(','));
      assert.ok(excluded.every(item => !labels.includes(item)), marked);
      const selected = completion.choices.find(item => item.label === label);
      assert.ok(selected, marked);
      const resolved = text.slice(0, completion.start) + selected.insert + text.slice(completion.end);
      assert.ok((await connection.query('EXPLAIN ' + resolved))[0].length, resolved);
      return resolved;
    };
    const table = 'rb_typed_scope';
    await fill('UPDATE ' + table + ' s SET s.counter = s.i|;', 'id', ['id'], ['label'], /bigint/);
    await fill('INSERT INTO ' + table + ' (id,label,counter) VALUES (8,\'demo\',i|),(9,\'other\',1);',
      'id', ['id'], ['label', 'counter'], /bigint/);
    await fill('INSERT INTO ' + table + ' VALUES (8,1,\'demo\',CURRENT_DATE,CUR|,CURRENT_TIME,2.00);',
      'CURRENT_DATE', ['CURRENT_DATE'], ['CURRENT_TIME', 'label'], /^date$/);
    await fill('SELECT s.id FROM ' + table + ' s WHERE s.counter IN (1,ABS(2),s.i|, 4);',
      'id', ['id'], ['label'], /bigint/);
    await fill("SELECT s.id FROM " + table + " s WHERE s.started BETWEEN CAST('2026-01-01' AS DATE) AND s.fin|;",
      'finished', ['finished'], ['start_time'], /^date$/);
    await fill('SELECT s.id FROM ' + table + ' s WHERE s.| BETWEEN s.started AND s.finished;',
      'finished', ['started', 'finished'], ['start_time', 'counter'], /^date$/);
    await fill('SELECT CAST(s.cou| AS SIGNED INTEGER) FROM ' + table + ' s;', 'counter', ['counter'], ['amount'], /bigint/);
    await fill('SELECT LOWER(s.la|) FROM ' + table + ' s;', 'label', ['label'], ['counter'], /^character$/);
    assert.equal(Number((await query('SELECT COUNT(*) FROM rb_typed_scope')).rows[0][0]), 0);
    const explicit = await fill('INSERT INTO rb_typed_sink (scheduled,id,label) ' +
      'SELECT s.source_| AS day_value, s.id, s.source_name FROM rb_typed_origin s WHERE s.id=1;',
      'source_day', ['source_day'], ['source_clock', 'source_name'], /^date$/);
    const implicitCte = await fill('INSERT INTO rb_typed_sink WITH incoming AS (SELECT id,source_name,source_day,source_clock FROM rb_typed_origin) ' +
      'SELECT s.id+10, s.source_name, s.source_| FROM incoming s WHERE s.id=2;',
      'source_day', ['source_day'], ['source_clock', 'source_name', 'id'], /^date$/);
    const union = await fill('INSERT INTO rb_typed_sink (id,label,scheduled) ' +
      'WITH incoming AS (SELECT id,source_name,source_day,source_clock FROM rb_typed_origin) ' +
      'SELECT a.id+20, a.source_name, a.source_day FROM incoming a WHERE a.id=1 UNION ALL ' +
      'SELECT b.id+20, b.source_name, b.source_| FROM incoming b WHERE b.id=2 ORDER BY 1;',
      'source_day', ['source_day'], ['source_clock', 'source_name', 'id'], /^date$/);
    await connection.query(explicit);
    await connection.query(implicitCte);
    await connection.query(union);
    assert.deepEqual((await query("SELECT id,label,DATE_FORMAT(scheduled,'%Y-%m-%d'),secret FROM rb_typed_sink ORDER BY id")).rows,
      [[1, 'alpha', '2026-01-02', 'hidden'], [12, 'beta', '2026-06-07', 'hidden'],
        [21, 'alpha', '2026-01-02', 'hidden'], [22, 'beta', '2026-06-07', 'hidden']]);
    t.diagnostic(context.dialect + ' ' + context.version + ' explained and inserted matching DATE values through explicit, CTE and UNION source projections.');
  } catch (error) {
    if (error instanceof assert.AssertionError) throw error;
    throw Error(error.code ? 'SQL fixture rejected a completion (' + error.code + '): ' + error.message : error.message);
  }
});
