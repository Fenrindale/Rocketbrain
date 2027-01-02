'use strict';

// The statements of the Generate list run on the engine they are written for, once their names mean something. Each engine is skipped without its files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { generateRows } = require('../src/db/sql-generate');
const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_H2_TEST_JAR: h2, ROCKETBRAIN_HSQLDB_TEST_JAR: hsqldb, ROCKETBRAIN_DERBY_TEST_JAR: derby, ROCKETBRAIN_POSTGRES_TEST_BIN: bin } = process.env;

/**
 * Runs every row once. `names` puts names that exist in place of those to type over, for all rows or for one; `first` are rows that others need;
 * `refused` says with which words a server may refuse a row that lacks something outside SQL, such as a class or a folder.
 */
async function check(dialect, run, { before = [], first = [], names = {}, refused = {}, tail = '' }) {
  for (const sql of before) await run(sql);
  const rows = generateRows(dialect), order = [...first.map(label => rows.find(row => row.label === label)), ...rows.filter(row => !first.includes(row.label))], failed = [], held = [];
  for (const { label, text } of order) {
    let sql = text.replace(/\{([^{}]+)\}/gu, '$1'); for (const [from, to] of [...Object.entries(names[label] ?? {}), ...Object.entries(names['*'] ?? {})]) sql = sql.replaceAll(from, to);
    try { await run(sql.replace(/;$/u, '') + tail); } catch (error) { if (refused[label]?.test(error.message)) held.push(label); else failed.push(`${label}: ${error.message}\n${sql}`); }
  }
  assert.equal(failed.join('\n\n'), ''); assert.deepEqual(held.sort(), Object.keys(refused).sort());
}
async function jdbc(t, dialect, jar, driverClass, credential, options, libraries = []) {
  const source = createJdbcSource({ engine: dialect, dialect, profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass, libraries }, credential, getJavaHome: () => javaHome }), service = new LiveConsoleService(source);
  t.after(async () => { await service.dispose(); await source.close(); }); await service.openSession('a', { readOnly: false });
  await check(dialect, sql => service.query(sql, { sessionId: 'a', allowUnboundedDml: true }), options);
}
const before = ['create table my_table(id int)'], shared = { idx_column: 'column_name', object_name: 'table_name' };

test('H2', { skip: !h2 || !javaHome, timeout: 90000 }, t => jdbc(t, 'h2', h2, 'org.h2.Driver', { url: 'jdbc:h2:mem:generate', user: 'sa', password: '' }, { before, names: { '*': shared }, refused: { Trigger: /class|trigger/iu, Aggregate: /class/iu } }));
test('HSQLDB', { skip: !hsqldb || !javaHome, timeout: 90000 }, t => jdbc(t, 'hsqldb', hsqldb, 'org.hsqldb.jdbc.JDBCDriver', { url: 'jdbc:hsqldb:mem:generate', user: 'SA', password: '' },
  { before, names: { '*': shared, Procedure: { '-- todo: implement': 'insert into my_table values (arg1);' }, Trigger: { '-- todo: implement': 'insert into my_table values (1);' } }, refused: {} }));
test('Derby', { skip: !derby || !javaHome, timeout: 90000 }, t => jdbc(t, 'derby', derby, 'org.apache.derby.iapi.jdbc.AutoloadedDriver', { url: 'jdbc:derby:memory:generate;create=true', user: '', password: '' },
  { before, names: { '*': shared, Trigger: { '-- todo: implement': 'insert into my_table values (1)' } }, refused: { Role: /authorization/iu } }, [derby.replace('derby-10', 'derbyshared-10')].map(own => ({ jar: own, sha256: createHash('sha256').update(fs.readFileSync(own)).digest('hex') }))));
test('PostgreSQL', { skip: !bin, timeout: 180000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close());
  await check('postgresql', sql => fixture.ownerQuery(sql), { first: ['Foreign Data Wrapper', 'Server'], tail: ';',
    before: [...before, 'create function on_row() returns trigger language plpgsql as $$ begin return new; end $$', 'create function on_command() returns event_trigger language plpgsql as $$ begin end $$'],
    names: { '*': shared, Trigger: { routine_name: 'on_row' }, 'Event Trigger': { trigger_name: 'command_trigger', routine_name: 'on_command' }, Procedure: { routine_name: 'procedure_name' }, 'Foreign Table': { table_name: 'foreign_table' }, 'Composite Type': { type_name: 'pair_type' }, Cast: { source_type: 'int', target_type: 'xid' } },
    refused: { Extension: /extension/u, Tablespace: /directory/u } });
});
