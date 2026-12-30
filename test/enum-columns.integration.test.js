'use strict';

// The values of ENUM columns, and what is written into cells of dates and truth values, with the real drivers. Each engine is skipped without its files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { gridStatements } = require('../src/db/grid-statements');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_H2_TEST_JAR: h2, ROCKETBRAIN_DUCKDB_TEST_JAR: duckdb,
  ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: postgres } = process.env;

/** A console over the driver of an engine. */
async function consoleOf(t, dialect, jar, driverClass, credential) {
  const source = createJdbcSource({ engine: dialect, dialect, profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass, libraries: [] }, credential, getJavaHome: () => javaHome });
  const service = new LiveConsoleService(source);
  t.after(async () => { await service.dispose(); await source.close(); });
  await service.openSession('a', { readOnly: false });
  return { service, run: sql => service.query(sql, { sessionId: 'a', allowUnboundedDml: true }) };
}
const choices = table => Object.fromEntries(table.columns.filter(column => column.choices).map(column => [column.name, column.choices]));

/** Writes a cell as the grid does and reads it again. */
async function writes(made, dialect, name, rows) {
  const { service, run } = made, table = await service.gridTable({ table: name }, 'a');
  assert.ok(table, `${dialect} knows the table ${name}`);
  for (const [column, text] of rows) {
    const read = await run(`SELECT * FROM ${name} ORDER BY id`);
    const [statement] = gridStatements({ dialect, name, columns: table.columns, keySize: table.keySize, rowIds: ['one'], rows: read.rows.slice(0, 1) }, { updates: [{ rowId: 'one', values: { [column]: { kind: 'value', text } } }] });
    await service.submitRows([statement], { sessionId: 'a' });
    const at = table.columns.findIndex(item => item.name === column);
    assert.equal(String((await run(`SELECT * FROM ${name} ORDER BY id`)).rows[0][at]).slice(0, text.length), text, `${dialect} ${column}`);
  }
  return table;
}

test('H2 tells the values of its ENUM columns, and the texts of the calendar go into its cells', { skip: !h2 || !javaHome, timeout: 90000 }, async t => {
  const made = await consoleOf(t, 'h2', h2, 'org.h2.Driver', { url: 'jdbc:h2:mem:cells', user: 'sa', password: '' });
  await made.run("CREATE TABLE ENTRY(ID INT PRIMARY KEY, KIND ENUM('draft', 'it''s', 'closed'), SIZES ENUM('S', 'M'), BORN DATE, AT_TIME TIME, SEEN TIMESTAMP, IS_OPEN BOOLEAN, NOTE VARCHAR(20))");
  await made.run("INSERT INTO ENTRY VALUES (1, 'draft', 'M', DATE '2026-03-04', TIME '13:05:09', TIMESTAMP '2026-03-04 13:05:09', TRUE, 'x')");
  const table = await writes(made, 'h2', 'ENTRY', [['KIND', 'closed'], ['BORN', '2026-12-31'], ['AT_TIME', '07:08:09'], ['SEEN', '2026-04-30 01:02:03']]);
  assert.deepEqual(choices(table), { KIND: ['draft', "it's", 'closed'], SIZES: ['S', 'M'] });
  assert.deepEqual(table.columns.map(column => column.kind).slice(3, 7), ['datetime', 'datetime', 'datetime', 'boolean']);
});

test('DuckDB writes the values into the type', { skip: !duckdb || !javaHome, timeout: 90000 }, async t => {
  const made = await consoleOf(t, 'duckdb', duckdb, 'org.duckdb.DuckDBDriver', { url: 'jdbc:duckdb:', user: '', password: '' });
  await made.run("CREATE TYPE mood AS ENUM ('sad', 'it''s', 'happy')");
  await made.run("CREATE TABLE entry(id INT PRIMARY KEY, kind mood, born DATE, seen TIMESTAMP, is_open BOOLEAN)");
  await made.run("INSERT INTO entry VALUES (1, 'sad', DATE '2026-03-04', TIMESTAMP '2026-03-04 13:05:09', TRUE)");
  const table = await writes(made, 'duckdb', 'entry', [['kind', 'happy'], ['born', '2026-12-31'], ['is_open', 'false']]);
  t.diagnostic(JSON.stringify(table.columns.map(column => [column.name, column.type, column.kind])));
  assert.match(table.columns[1].type, /^ENUM\('sad', 'it''s', 'happy'\)$/u);
});

test('PostgreSQL tells the values of the ENUM types of a table in their order', { skip: !bin || !postgres || !javaHome, timeout: 180000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin);
  t.after(() => fixture.close());
  await fixture.ownerQuery(`CREATE TYPE pilot.mood AS ENUM ('sad', 'happy'); ALTER TYPE pilot.mood ADD VALUE 'it''s' BEFORE 'happy'; CREATE TYPE hidden.mood AS ENUM ('other');
    CREATE TABLE pilot.entry(id int PRIMARY KEY, kind pilot.mood, "Far one" hidden.mood, born date, at_time time, seen timestamptz, is_open boolean, note varchar(20));
    INSERT INTO pilot.entry VALUES (1, 'sad', 'other', '2026-03-04', '13:05:09', '2026-03-04 13:05:09+09', true, 'x');
    GRANT USAGE ON SCHEMA hidden TO rb_fixture; GRANT SELECT, UPDATE ON pilot.entry TO rb_fixture;`);
  const { route, auth } = fixture;
  const made = await consoleOf(t, 'postgresql', postgres, 'org.postgresql.Driver', { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=pilot`, user: auth.user, password: auth.password });
  const table = await writes(made, 'postgresql', 'entry', [['kind', 'happy'], ['born', '2026-12-31'], ['at_time', '07:08:09']]);
  assert.deepEqual(choices(table), { kind: ['sad', "it's", 'happy'], 'Far one': ['other'] });
  // A table without such a column asks nothing more.
  assert.deepEqual(choices(await made.service.gridTable({ table: 'events' }, 'a')), {});
});
