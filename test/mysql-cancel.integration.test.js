'use strict';

// Cancel on a real MySQL and MariaDB: what the server says of the statement afterwards. ROCKETBRAIN_MYSQL_TEST_CONFIG names the connection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { MysqlService } = require('../src/db/mysql');

const file = process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG, live = (name, run) => test(name, { skip: !file && 'needs a disposable server', timeout: 60000 }, run), pause = ms => new Promise(done => setTimeout(done, ms));

live('Cancel, Close and Disconnect leave nothing running on the server', async t => {
  const config = JSON.parse(fs.readFileSync(file, 'utf8')), service = new MysqlService(config), observer = new MysqlService(config); t.after(() => Promise.all([service.dispose(), observer.dispose()]));
  await service.openSession('one', { readOnly: false }); await observer.openSession('see', { readOnly: false }); const run = (sql, more) => service.query(sql, { sessionId: 'one', allowUnboundedDml: true, ...more });
  const see = async sql => (await observer.query(sql, { sessionId: 'see' })).rows, busy = async id => (await see('SELECT INFO FROM information_schema.PROCESSLIST WHERE ID = ' + id)).filter(([info]) => info !== null).length;
  await run('DROP TABLE IF EXISTS cancel_probe'); await run('CREATE TABLE cancel_probe(id INT PRIMARY KEY, room INT) ENGINE=InnoDB'); t.after(() => observer.query('DROP TABLE IF EXISTS cancel_probe', { sessionId: 'see' }).catch(() => {}));
  await run('INSERT INTO cancel_probe VALUES (1, 0), (2, 0), (3, 0)'); const id = service.getSessionState('one').connectionId;
  const cancelled = async (sql, want = { code: 'ROCKETBRAIN_CANCELLED' }) => { const ended = assert.rejects(run(sql), want); for (let turn = 0; turn < 100 && !await busy(id); turn++) await pause(20); assert.equal(await busy(id), 1); const from = Date.now(); await service.cancel('one'); await ended; assert.ok(Date.now() - from < 3000, 'it ends at once'); assert.equal(await busy(id), 0); };
  await cancelled('SELECT SLEEP(30)'); await cancelled('SELECT id, SLEEP(10) FROM cancel_probe');
  // The statement alone is taken back. What the transaction had done before stays in it.
  await service.begin({ sessionId: 'one' }); await run('UPDATE cancel_probe SET room = 1 WHERE id = 1'); await cancelled('UPDATE cancel_probe SET room = 2 WHERE SLEEP(10) = 0');
  assert.deepEqual([service.getSessionState('one').inTransaction, service.getSessionState('one').connectionId], [true, id]); await service.commit({ sessionId: 'one' }); assert.deepEqual(await see('SELECT id, room FROM cancel_probe ORDER BY id').then(rows => rows.map(row => row.map(Number))), [[1, 1], [2, 0], [3, 0]]);
  // A statement that waits for the row of another session.
  await observer.begin({ sessionId: 'see' }); await see('SELECT room FROM cancel_probe WHERE id = 2 FOR UPDATE'); await cancelled('UPDATE cancel_probe SET room = 5 WHERE id = 2'); await observer.rollback({ sessionId: 'see' }); assert.equal((await run('SELECT room FROM cancel_probe WHERE id = 2')).rows[0][0], 0);
  const closed = assert.rejects(run('SELECT SLEEP(31)'), { code: 'ROCKETBRAIN_SESSION_CLOSED' }); await pause(200); await service.closeSession('one'); await closed; assert.equal(await busy(id), 0);
  await service.openSession('two'); const last = service.getSessionState('two').connectionId, gone = assert.rejects(service.query('SELECT SLEEP(32)', { sessionId: 'two' }), { code: 'ROCKETBRAIN_CLOSED' }); await pause(200); await service.dispose(); await gone; await pause(100); assert.equal(await busy(last), 0);
});
