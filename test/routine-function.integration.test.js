'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../src/db/mysql');

test('owned MySQL or MariaDB function review and scalar execution', {
  skip: !process.env.ROCKETBRAIN_CREATE_FIXTURE_MODULE,
  timeout: 180000
}, async () => {
  const fixtureModule = require(process.env.ROCKETBRAIN_CREATE_FIXTURE_MODULE);
  const fixture = process.env.ROCKETBRAIN_CREATE_ENGINE === 'mysql'
    ? await fixtureModule.startMysqlFixture() : await fixtureModule.startFixture();
  let service, actor;
  try {
    service = new MysqlService(fixture.config);
    actor = await mysql.createConnection(fixture.config);
    const name = 'rb_routine_' + crypto.randomBytes(5).toString('hex');
    await actor.query('CREATE FUNCTION `' + name +
      '`(amount BIGINT) RETURNS BIGINT DETERMINISTIC NO SQL SQL SECURITY INVOKER RETURN amount + 1');
    const target = { schema: fixture.config.database, name, kind: 'function' };
    const inspected = await service.inspectProcedureCall(target);
    assert.equal(inspected.object.kind, 'function');
    assert.equal(inspected.sqlDataAccess, 'NO SQL');
    assert.deepEqual(inspected.parameters.map(item => [item.mode, item.kind]), [['IN', 'integer']]);
    assert.equal(inspected.returns.kind, 'integer');
    const result = await service.runProcedureCall(inspected, [{ kind: 'integer', value: '9007199254740992' }]);
    assert.equal(result.state, 'completed');
    assert.equal(result.readOnlyInvocation, true);
    assert.equal(result.callerTransactionCommitted, false);
    assert.deepEqual(result.resultSets[0].columns, ['return_value']);
    assert.deepEqual(result.resultSets[0].rows, [['9007199254740993']]);
    await actor.query('DROP FUNCTION `' + name + '`');
    await actor.query('CREATE FUNCTION `' + name +
      '`(amount BIGINT) RETURNS BIGINT DETERMINISTIC NO SQL SQL SECURITY INVOKER RETURN amount + 2');
    await assert.rejects(service.runProcedureCall(inspected, [{ kind: 'integer', value: '1' }]), /definition|review/i);
    const [versionRows] = await actor.query('SELECT VERSION() AS version');
    console.log(JSON.stringify({ engine: process.env.ROCKETBRAIN_CREATE_ENGINE, version: versionRows[0].version,
      scalar: result.resultSets[0].rows[0][0], staleReviewRejected: true }));
  } finally {
    if (actor) await actor.end();
    if (service) await service.dispose();
    await fixture.stop();
  }
});
