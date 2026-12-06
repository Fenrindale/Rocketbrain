'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { examineJdbcDriver, openJdbcSession } = require('../src/db/jdbc');
const { createClickHouseDialogAdapter, storageKey } = require('../src/db/clickhouse-dialog-adapter');

// The real worker requires JDK 25. Keep CI without this fixture JDK functional.
const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME;
const executable = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name);

test('ClickHouse dialog and persistent session run the actual JDBC worker without transactions',
  { skip: !javaHome, timeout: 120000 }, async () => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-clickhouse-worker-'));
    const classes = path.join(folder, 'classes');
    const jar = path.join(folder, 'clickhouse-fixture.jar');
    const compiled = path.join(classes, 'com', 'clickhouse', 'jdbc', 'ClickHouseDriver.class');
    let adapter, session;
    try {
      await fs.mkdir(classes);
      const source = path.join(__dirname, 'fixtures', 'clickhouse-readonly-driver', 'ClickHouseDriver.java');
      execFileSync(executable('javac'), ['-d', classes, source], { windowsHide: true });
      execFileSync(executable('jar'), ['--create', '--file', jar, '-C', classes, '.'], { windowsHide: true });
      const plan = await examineJdbcDriver(jar, 'com.clickhouse.jdbc.ClickHouseDriver');
      const values = new Map();
      const state = { get: key => values.get(key),
        async update(key, value) { values.set(key, structuredClone(value)); } };
      let driverApprovals = 0, endpointApprovals = 0;
      adapter = createClickHouseDialogAdapter({ state, getJavaHome: () => javaHome,
        approve: async () => { driverApprovals++; return true; },
        approveSource: async () => { endpointApprovals++; return true; } });
      const profile = { id: randomUUID(), name: 'Owned ClickHouse fixture', host: 'mock',
        port: 8123, database: 'fixture', user: 'reader', jar, connectionType: 'default' };
      assert.equal((await adapter.test({ profile, password: 'ephemeral' })).database, 'fixture');
      const saved = await adapter.save({ profile });
      const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision,
        password: 'ephemeral' });
      assert.deepEqual(opened.objects.map(row => row.name), ['events']);
      const target = { profileId: saved.id, revision: saved.revision, connectionId: opened.connectionId,
        objectIndex: 0, object: opened.objects[0] };
      assert.deepEqual((await adapter.objectRequest(target).load()).rows, [['7']]);
      assert.deepEqual((await adapter.querySaved({ connectionId: opened.connectionId,
        sql: 'SELECT id FROM fixture.events;' })).rows, [['7']]);
      await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
        sql: 'DELETE FROM fixture.events' }), /simple SELECT/);
      assert.equal(driverApprovals, 1);
      assert.equal(endpointApprovals, 1);
      assert.equal(JSON.stringify(values.get(storageKey)).includes('ephemeral'), false);

      session = await openJdbcSession({ javaHome, profile: { ...plan, libraries: [] },
        credential: { url: 'jdbc:clickhouse://mock:8123/fixture', user: 'reader',
          password: 'ephemeral' } });
      assert.equal(session.catalog.connection.product, 'ClickHouse');
      assert.deepEqual((await session.run({ operation: 'query', sql: 'SELECT currentDatabase()' })).rows,
        [['fixture']]);
    } finally {
      await session?.close();
      adapter?.dispose();
      await fs.unlink(jar).catch(error => { if (error.code !== 'ENOENT') throw error; });
      await fs.unlink(compiled).catch(error => { if (error.code !== 'ENOENT') throw error; });
      for (const dir of [path.dirname(compiled), path.join(classes, 'com', 'clickhouse'),
        path.join(classes, 'com'), classes, folder]) {
        await fs.rmdir(dir).catch(error => { if (error.code !== 'ENOENT') throw error; });
      }
    }
  });
