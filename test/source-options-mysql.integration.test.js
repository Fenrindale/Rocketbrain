'use strict';

// The options of a MySQL or MariaDB source (docs/desktop-05720-data-source-options.md) on a server of each. Runs with ROCKETBRAIN_DDL_DISPLAY_LIVE=1.
const assert = require('node:assert/strict');
const test = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { DEFAULTS } = require('../src/db/source-options');

const pause = ms => new Promise(done => setTimeout(done, ms));
const until = async (work, what) => { for (const end = Date.now() + 20_000; ;) { if (await work()) return; if (Date.now() > end) assert.fail(`Waited for ${what}`); await pause(100); } };

for (const engine of ['mysql', 'mariadb']) {
  test(`${engine}: the options of a source reach its connections`, { skip: process.env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 360000 }, async () => {
    const fixture = await (engine === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() : require('../scripts/integration-db').startFixture()), services = [];
    const connection = await require('mysql2/promise').createConnection(fixture.config), schema = fixture.config.database;
    const value = async sql => { const [rows] = await connection.query({ sql, rowsAsArray: true }); return rows[0]?.[0]; }, alive = async id => Number(await value(`select count(*) from information_schema.processlist where id = ${id}`)) === 1;
    const open = async (values, begins = true) => {
      const watchers = new Set(), told = []; let now = { ...DEFAULTS, ...values };
      const service = new MysqlService(fixture.config, { options: { read: () => now, onDidChange: watch => { watchers.add(watch); return { dispose: () => watchers.delete(watch) }; } }, reportStartup: messages => told.push(...messages), begins });
      services.push(service); await service.openSession('a', { readOnly: false });
      const run = (sql, more) => service.query(sql, { sessionId: 'a', allowUnboundedDml: true, ...more });
      return { service, told, run, value: async sql => (await run(sql)).rows[0]?.[0], state: () => service.getSessionState('a'), change(next) { now = { ...now, ...next }; for (const watch of watchers) watch(); } };
    };
    try {
      await connection.query('create table opt_box (id int primary key) engine = innodb');
      const one = await open({ timeZone: '+09:00', startupScript: "set @kept = 'a;b';\nselect * from nowhere;\nset session sql_mode = 'ANSI_QUOTES';", transaction: 'manual', isolation: 'SERIALIZABLE' });
      assert.deepEqual([await one.value('select @@session.time_zone'), await one.value('select @kept'), await one.value('select @@session.sql_mode'), Number(await one.value('select @@session.autocommit'))], ['+09:00', 'a;b', 'ANSI_QUOTES', 0]);
      assert.match(String(await one.value(engine === 'mysql' ? 'select @@session.transaction_isolation' : 'select @@session.tx_isolation')), /SERIALIZABLE/u); assert.equal(one.told.length, 1); assert.match(one.told[0], /nowhere/u);
      await one.run('insert into opt_box values (1)'); assert.equal(Number(await value('select count(*) from opt_box')), 0); await one.service.commit({ sessionId: 'a' }); assert.equal(Number(await value('select count(*) from opt_box')), 1);
      const table = await open({ transaction: 'manual' }, false); assert.equal(Number(await table.value('select @@session.autocommit')), 1, 'only a console begins with Transaction control');

      // An idle connection ends at the server. Its user sees no difference, and the next statement makes another that is as it was.
      const idle = await open({ autoDisconnect: true, autoDisconnectSeconds: 1, startupScript: "set @kept = 'again'" }), before = idle.state(), id = await idle.value('select connection_id()'); await idle.service.setAutocommit(false, { sessionId: 'a' });
      await until(async () => !await alive(id), 'the end of the connection');
      assert.deepEqual([idle.state().connected, idle.state().connectionId, idle.state().database, idle.state().autocommit, idle.state().inTransaction], [true, before.connectionId, schema, false, false]);
      const next = await idle.value('select connection_id()'); assert.notEqual(next, id); assert.deepEqual([await idle.value('select @kept'), Number(await idle.value('select @@session.autocommit')), idle.state().connectionId], ['again', 0, before.connectionId]);
      await idle.run('insert into opt_box values (2)'); assert.equal(idle.state().inTransaction, true); await pause(2500); assert.equal(await alive(next), true, 'a transaction keeps its connection');
      await idle.service.rollback({ sessionId: 'a' }); await until(async () => !await alive(next), 'the end of the connection after its transaction');
      // Stop reaches the statement of the new connection.
      const slow = idle.run('select sleep(20)').then(() => 'ended', error => error.code), started = Date.now(); await until(async () => Number(await value("select count(*) from information_schema.processlist where info like 'select sleep(20)%'")) === 1, 'the slow statement'); await idle.service.cancel('a');
      await slow; assert.ok(Date.now() - started < 15_000, 'the statement was stopped');

      const ping = await open({ keepAlive: true, keepAliveSeconds: 1, transaction: 'manual' }), own = await ping.value('select connection_id()'); await ping.service.rollback({ sessionId: 'a' });
      await pause(2600); assert.equal(await alive(own), true); assert.equal(ping.state().inTransaction, false); assert.ok(Number(await value(`select time from information_schema.processlist where id = ${own}`)) <= 1, 'it was heard of just now');
      ping.change({ keepAlive: false }); await pause(3200); assert.ok(Number(await value(`select time from information_schema.processlist where id = ${own}`)) >= 2, 'no query runs after the option is off');
    } finally { for (const service of services) await service.dispose(); await connection.end(); await fixture.stop(); }
  });
}