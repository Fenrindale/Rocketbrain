'use strict';

// The options of a data source (docs/desktop-05720-data-source-options.md) on real connections: a throwaway PostgreSQL with its driver, and H2 in the
// memory of its driver. Skipped without the files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { DEFAULTS } = require('../src/db/source-options');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: postgresJar, ROCKETBRAIN_H2_TEST_JAR: h2Jar } = process.env;
const until = async (work, what) => { for (const end = Date.now() + 20_000; ;) { if (await work()) return; if (Date.now() > end) assert.fail(`Waited for ${what}`); await new Promise(done => setTimeout(done, 100)); } };
const pause = ms => new Promise(done => setTimeout(done, ms));

function consoles(t, { dialect, jar, driverClass, credential }) {
  const open = [];
  t.after(async () => { for (const [service, source] of open) { await service.dispose(); await source.close(); } });
  return async (values, begins = true) => {
    const source = createJdbcSource({ engine: dialect, dialect, profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass, libraries: [] }, credential, getJavaHome: () => javaHome });
    const watchers = new Set(), told = []; let now = { ...DEFAULTS, ...values };
    const service = new LiveConsoleService(source, { options: { read: () => now, onDidChange: watch => { watchers.add(watch); return { dispose: () => watchers.delete(watch) }; } }, reportStartup: messages => told.push(...messages), begins });
    open.push([service, source]); await service.openSession('a', { readOnly: false });
    const run = (sql, more) => service.query(sql, { ...service.consoleQueryLimits, sessionId: 'a', allowUnboundedDml: true, ...more });
    return { service, told, run, value: async sql => (await run(sql)).rows[0]?.[0], state: () => service.getSessionState('a'), change(next) { now = { ...now, ...next }; for (const watch of watchers) watch(); } };
  };
}

test('the options of a PostgreSQL source reach its connections', { skip: (!bin || !postgresJar || !javaHome) && 'needs PostgreSQL and its driver', timeout: 240_000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close());
  await fixture.ownerQuery('create schema shop authorization rb_fixture; create schema store authorization rb_fixture;');
  const { route, auth } = fixture, open = consoles(t, { dialect: 'postgresql', jar: postgresJar, driverClass: 'org.postgresql.Driver', credential: { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=shop`, user: auth.user, password: auth.password } });
  const watcher = await open({}, false), alive = async pid => Number(await watcher.value(`select count(*) from pg_stat_activity where pid = ${pid}`)) === 1;

  await t.test('the time zone and the startup script begin every connection', async () => {
    const one = await open({ timeZone: 'Asia/Seoul', startupScript: "set statement_timeout = '7s';\nselect * from nowhere;\nset application_name = 'rb; one';" });
    assert.deepEqual([await one.value('show time zone'), await one.value('show statement_timeout'), await one.value('show application_name')], ['Asia/Seoul', '7s', 'rb; one']);
    assert.equal(one.told.length, 1); assert.match(one.told[0], /nowhere/u);
    const wrong = await open({ timeZone: 'Asia/Nowhere' }); assert.equal(wrong.told.length, 1); assert.match(wrong.told[0], /Asia\/Nowhere/u); assert.equal(await wrong.value('select 1'), '1', 'the console works all the same');
  });

  await t.test('Transaction control is that of the server', async () => {
    const one = await open({ transaction: 'manual', isolation: 'SERIALIZABLE', startupScript: 'create table if not exists begun (id integer)' });
    assert.equal(await one.value('show transaction_isolation'), 'serializable'); await one.run('insert into begun values (1)');
    assert.equal(Number(await watcher.value('select count(*) from shop.begun')), 0, 'the script is committed, what the console wrote is not'); assert.equal(one.state().inTransaction, true);
    await one.service.commit({ sessionId: 'a' }); assert.equal(Number(await watcher.value('select count(*) from shop.begun')), 1);
  });

  await t.test('an idle connection ends at the server and comes back as it was', async () => {
    const one = await open({ autoDisconnect: true, autoDisconnectSeconds: 1, startupScript: "set application_name = 'rb rested'" }), before = one.state();
    await one.service.setConsoleSchema('store', { sessionId: 'a', expectedDatabase: before.database }); await one.service.setAutocommit(false, { sessionId: 'a' }); await one.service.setTransactionIsolation('REPEATABLE READ', { sessionId: 'a' });
    const pid = await one.value('select pg_backend_pid()'); await one.service.rollback({ sessionId: 'a' }); assert.equal(await alive(pid), true);
    await until(async () => !await alive(pid), 'the end of the connection');
    assert.deepEqual([one.state().connected, one.state().connectionId, one.state().database, one.state().autocommit], [true, before.connectionId, 'store', false]);
    const next = await one.value('select pg_backend_pid()'); assert.notEqual(next, pid);
    assert.deepEqual([await one.value('select current_schema()'), await one.value('show transaction_isolation'), await one.value('show application_name'), one.state().autocommit], ['store', 'repeatable read', 'rb rested', false]);
    // The transaction that these queries began keeps the connection.
    assert.equal(one.state().inTransaction, true); await pause(2500); assert.equal(await alive(next), true); assert.equal(one.service.takeLoss('a'), undefined);
    await one.service.rollback({ sessionId: 'a' }); await until(async () => !await alive(next), 'the end of the connection after its transaction');
  });

  await t.test('the keep-alive query runs, leaves no transaction, and stops with its option', async () => {
    const one = await open({ transaction: 'manual' }), pid = await one.value('select pg_backend_pid()'); await one.service.rollback({ sessionId: 'a' });
    const seen = async () => (await watcher.run(`select state, to_char(state_change, 'HH24:MI:SS.US') from pg_stat_activity where pid = ${pid}`)).rows[0], [, first] = await seen();
    await pause(1500); assert.equal((await seen())[1], first); one.change({ keepAlive: true, keepAliveSeconds: 1 }); await until(async () => (await seen())[1] !== first, 'the keep-alive query');
    await until(async () => (await seen())[0] === 'idle', 'an idle connection'); assert.equal(one.state().inTransaction, false);
    one.change({ keepAlive: false }); await pause(300); const [, last] = await seen(); await pause(1700); assert.equal((await seen())[1], last);
  });

  await t.test('a server that is gone says so, and the console goes on after a new connection', async () => {
    const one = await open({ keepAlive: true, keepAliveSeconds: 1 }), pid = await one.value('select pg_backend_pid()'); await fixture.ownerQuery(`select pg_terminate_backend(${pid})`);
    await until(() => !one.state().connected, 'the lost connection'); await one.service.reconnect('a'); assert.notEqual(await one.value('select pg_backend_pid()'), pid);
  });
});

test('H2 comes back with its schema, time zone and script', { skip: (!h2Jar || !javaHome) && 'needs H2', timeout: 120_000 }, async t => {
  const open = consoles(t, { dialect: 'h2', jar: h2Jar, driverClass: 'org.h2.Driver', credential: { url: 'jdbc:h2:mem:', user: '', password: '' } });
  const one = await open({ autoDisconnect: true, autoDisconnectSeconds: 1, timeZone: 'Asia/Seoul', startupScript: 'create schema if not exists shop; create table if not exists shop.made (id integer);' });
  assert.equal(await one.value("select setting_value from information_schema.settings where setting_name = 'TIME ZONE'"), 'Asia/Seoul'); assert.deepEqual(one.told, []);
  await one.service.setConsoleSchema('SHOP', { sessionId: 'a', expectedDatabase: one.state().database }); await one.run('insert into made values (1)'); assert.equal(Number(await one.value('select count(*) from made')), 1);
  await pause(3000); assert.equal(Number(await one.value('select count(*) from made')), 0, 'a database of the memory is a new one'); assert.equal(one.state().database, 'SHOP');
});