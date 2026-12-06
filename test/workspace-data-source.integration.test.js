'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { MysqlService } = require('../src/db/mysql');
const { executeWorkspaceSelect } = require('../src/db/workspace-data-source');

const file = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG || process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG;
const config = process.env.ROCKETBRAIN_TEST_MYSQL_JSON ? JSON.parse(process.env.ROCKETBRAIN_TEST_MYSQL_JSON) :
  file ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;

test('owned MySQL/MariaDB Workspace source filters, queries and joins without writes', {
  skip: !config && 'Run under the owned integration-db or integration-mysql fixture.'
}, async () => {
  const profiles = [{ id: 'owned', revision: 1, profile: { name: 'Fixture', database: config.database } }];
  const withProfile = async (binding, action) => {
    assert.equal(binding.id, 'owned');
    const db = new MysqlService({ ...config, readOnly: true,
      writeProtection: { connectionReadOnly: true } });
    try { return await action({ db, guard: () => true }); }
    finally { await db.dispose(); }
  };
  const sql = `SELECT a.id, a.name, b.name AS same_name
    FROM #Fixture.${config.database}.departments.#filter('id >= 1') a
    JOIN #Fixture.${config.database}.#query($$SELECT id, name FROM departments$$) b ON a.id = b.id
    ORDER BY a.id`;
  const result = await executeWorkspaceSelect(sql, { profiles, withProfile });
  assert.deepEqual(result.rows, [[1, 'Engineering', 'Engineering'], [2, '데이터', '데이터']]);
  assert.equal(result.crossServerSnapshot, false);
  await assert.rejects(executeWorkspaceSelect('SELECT * FROM #Fixture.departments.#filter(\'id = 1 OR 1 = 1\')',
    { profiles, withProfile }), /simple predicates/);
  await assert.rejects(executeWorkspaceSelect('SELECT * FROM #Fixture.#query($$DELETE FROM departments$$)',
    { profiles, withProfile }), /read-only|SELECT/);
  const verify = new MysqlService({ ...config, readOnly: true });
  try { assert.deepEqual((await verify.query('SELECT COUNT(*) FROM departments')).rows, [['2']]); }
  finally { await verify.dispose(); }
});
