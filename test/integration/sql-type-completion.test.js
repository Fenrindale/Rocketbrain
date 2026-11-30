'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { contextOf } = require('../../src/db/object-source');
const { readMetadata } = require('../../src/db/metadata');
const { analyzeSql } = require('../../src/db/sql-analysis');
const { comparisonCompletion, routineArgumentCompletion } = require('../../src/db/sql-type-completion');
const { MysqlService } = require('../../src/db/mysql');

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

test('live SQL routine argument completion reads declared slots and inserts runnable typed values', {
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
  const db = new MysqlService(config);
  t.after(async () => { await db.dispose(); await connection.end(); });
  const [[{ datadir, port }]] = await connection.query('SELECT @@datadir AS datadir, @@port AS port');
  assert.equal(fs.realpathSync(datadir).toLowerCase(), fs.realpathSync(path.join(folder, 'data')).toLowerCase());
  assert.equal(Number(port), config.port);
  await connection.query('CREATE PROCEDURE rb_typed_argument(IN wanted DATE, OUT actual DATE) SET actual = wanted');
  await connection.query('CREATE FUNCTION rb_typed_argument(wanted VARCHAR(100)) RETURNS VARCHAR(100) ' +
    'DETERMINISTIC NO SQL RETURN CONCAT(wanted, \'!\')');
  try {
    const catalog = await db.metadata();
    const options = { dialect: catalog.dialect, sqlMode: catalog.sqlMode, database: catalog.database,
      tableNameCaseSensitive: catalog.tableNameCaseSensitive };
    const requests = [];
    async function complete(marked) {
      const offset = marked.indexOf('|'), text = marked.replace('|', '');
      const result = await routineArgumentCompletion(analyzeSql(text, catalog, options), offset, options, catalog, target => {
        requests.push(target);
        return db.routineArgumentTypes(target);
      });
      return { result, text };
    }
    const fill = (text, result, expected) => text.slice(0, result.start) +
      result.choices.find(item => item.label === expected).insert + text.slice(result.end);
    const call = await complete('CALL rb_typed_argument(CUR|, @rb_type_day);');
    assert.equal(call.result.expected, 'date');
    assert.deepEqual(call.result.choices.map(item => item.label), ['CURRENT_DATE']);
    assert.deepEqual(requests[0], { schema: catalog.database, name: 'rb_typed_argument', kind: 'PROCEDURE' });
    assert.equal((await complete('CALL rb_typed_argument(CURRENT_DATE, |);')).result, undefined);
    await connection.query(fill(call.text, call.result, 'CURRENT_DATE'));
    const [[{ matches }]] = await connection.query('SELECT @rb_type_day = CURRENT_DATE AS matches');
    assert.equal(matches, 1);
    const statement = 'SELECT rocketbrain_fixture.rb_typed_argument(p.v|) AS result, p.value_text AS original ' +
      'FROM transaction_probe p ORDER BY p.id LIMIT 1;';
    const fn = await complete(statement);
    assert.match(fn.result.expected, /^varchar\(100\)$/);
    assert.deepEqual(fn.result.choices.map(item => item.label), ['value_text']);
    assert.equal(requests.at(-1).kind, 'FUNCTION');
    const [[row]] = await connection.query(fill(fn.text, fn.result, 'value_text'));
    assert.ok(row, 'transaction_probe has a fixture row');
    assert.equal(row.result, row.original + '!');
    assert.equal((await complete(statement.replace('rocketbrain_fixture.', 'foreign_schema.'))).result, undefined);
    assert.equal(await db.routineArgumentTypes({ schema: 'foreign_schema', name: 'rb_typed_argument', kind: 'FUNCTION' }), undefined);
    t.diagnostic(catalog.dialect + ' ' + catalog.serverVersion + ' loaded distinct same-named PROCEDURE/FUNCTION signatures and ran both completed values.');
  } finally {
    await connection.query('DROP PROCEDURE rb_typed_argument');
    await connection.query('DROP FUNCTION rb_typed_argument');
  }
});

test('same-named tables and routine arguments complete against the dedicated physical profile session', {
  skip: !configJson || !configPath || !process.env.ROCKETBRAIN_SCHEMA_CROSS_CONFIG, timeout: 30_000
}, async t => {
  const fixture = require('../helpers/schema-cross-fixture').ownedConfig();
  assert.ok(fixture);
  const { config, related } = fixture;
  const root = path.dirname(configPath);
  const actor = await require('mysql2/promise').createConnection(config);
  const bound = new MysqlService({ ...config, database: related });
  t.after(async () => { await bound.dispose(); await actor.end(); });
  const [[{ datadir, port }]] = await actor.query('SELECT @@datadir AS datadir, @@port AS port');
  assert.equal(Number(port), config.port);
  assert.equal(fs.realpathSync(datadir).toLowerCase(), fs.realpathSync(path.join(root, 'data')).toLowerCase());

  const name = 'rb_profile_type_023';
  for (const [database, type] of [[config.database, 'TIME'], [related, 'DATE']]) {
    await actor.query('CREATE TABLE ' + database + '.' + name + ' (probe ' + type + ', value_day DATE, value_clock TIME)');
    await actor.query('CREATE PROCEDURE ' + database + '.' + name + '(IN wanted ' + type + ', OUT received ' + type + ') SET received = wanted');
  }

  const id = 'owned-type-profile';
  const session = await bound.openSession(id, { readOnly: true });
  // Use the owned server wire to change just this console's mode for the test.
  const connection = bound._session(id).connection.promise();
  await connection.query("SET SESSION sql_mode = 'ANSI_QUOTES'");
  const captured = await bound.captureSqlTypeCompletionCatalog(id);
  assert.equal(captured.referenceContext.connectionId, session.connectionId);
  assert.equal(captured.catalog.database, related);
  assert.deepEqual(captured.catalog.sqlMode, ['ANSI_QUOTES']);
  const [[[thread]]] = await connection.query('SELECT CONNECTION_ID() AS thread');
  assert.equal(captured.referenceContext.serverConnectionId, String(thread));

  const primary = await readMetadata(async (sql, parameters) =>
    ({ rows: (await actor.execute({ sql, rowsAsArray: true }, parameters))[0] }), config.database, 1);
  const options = catalog => ({ dialect: captured.catalog.dialect, database: catalog.database, sqlMode: ['ANSI_QUOTES'],
    tableNameCaseSensitive: captured.catalog.tableNameCaseSensitive });
  const complete = (source, catalog) => comparisonCompletion(analyzeSql(source, catalog, options(catalog)),
    source.lastIndexOf('value_') + 'value_'.length, options(catalog), catalog);
  const source = 'SELECT p."probe" FROM ' + name + ' p WHERE p."probe" = p.value_;';
  assert.deepEqual(complete(source, primary).choices.map(item => item.label), ['value_clock']);
  const completion = complete(source, captured.catalog);
  assert.deepEqual(completion.choices.map(item => item.label), ['value_day']);
  const filled = source.slice(0, completion.start) + completion.choices[0].insert + source.slice(completion.end);
  assert.ok((await connection.query('EXPLAIN ' + filled))[0].length);

  const call = 'CALL ' + name + '(CUR, @actual_day);';
  const typed = await routineArgumentCompletion(analyzeSql(call, captured.catalog, options(captured.catalog)),
    call.indexOf('CUR') + 3, options(captured.catalog), captured.catalog, captured.routineArgumentTypes);
  assert.deepEqual(typed.choices.map(item => item.label), ['CURRENT_DATE']);
  assert.equal(await captured.routineArgumentTypes({ schema: config.database, kind: 'PROCEDURE', name }), undefined);
  assert.equal(await captured.revalidate(), true);
  await connection.query('SET SESSION sql_mode = \'\'');
  await assert.rejects(captured.revalidate(), /SQL mode changed/);
  await assert.rejects(captured.routineArgumentTypes({ schema: related, kind: 'PROCEDURE', name }), /SQL mode changed/);

  const refreshed = await bound.captureSqlTypeCompletionCatalog(id);
  await bound.setReadOnly(false, { sessionId: id });
  await bound.setReadOnly(true, { sessionId: id });
  await assert.rejects(refreshed.revalidate(), /fresh read-only console/);
  t.diagnostic(captured.catalog.dialect + ' ' + captured.catalog.serverVersion +
    ' completed the dedicated DATE column and procedure and rejected stale session modes and previously writable connections.');
});
