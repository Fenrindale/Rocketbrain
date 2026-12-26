'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { examineJdbcDriver, runJdbc } = require('../src/db/jdbc');
const { createOracleDialogAdapter, storageKey } = require('../src/db/oracle-dialog-adapter');

// CI may set JAVA_HOME to a toolchain below the independent JDBC worker's
// required JDK 25. Run this real worker case only with an explicit fixture JDK.
const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME;
const executable = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name);

test('owned Oracle fixture reaches JDBC worker only after a server read-only transaction',
  { skip: !javaHome }, async () => {
    const folder = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rocketbrain-oracle-read-'));
    const classes = path.join(folder, 'classes'), jar = path.join(folder, 'oracle-fixture.jar');
    try {
      await fs.mkdir(classes);
      const source = path.join(__dirname, 'fixtures', 'oracle-readonly-driver', 'OracleDriver.java');
      execFileSync(executable('javac'), ['-d', classes, source], { windowsHide: true });
      execFileSync(executable('jar'), ['--create', '--file', jar, '-C', classes, '.'], { windowsHide: true });
      const plan = await examineJdbcDriver(jar, 'oracle.jdbc.OracleDriver');
      const profile = { ...plan, libraries: [] };
      const credential = { url: 'jdbc:oracle:thin:@mock:1521:ORCL', user: 'reader', password: 'ephemeral' };
      const result = await runJdbc({ javaHome, profile, credential, operation: 'query',
        sql: 'SELECT ID FROM HR.PEOPLE', maxRows: 10 });
      assert.deepEqual(result.rows, [['7']]);
      assert.equal(result.columns[0].name, 'ID');
      const id = randomUUID(), revision = randomUUID();
      const saved = { id, revision, name: 'Owned Oracle fixture', host: 'mock', port: 1521,
        connectionType: 'sid', sid: 'ORCL', user: 'reader', jar,
        sha256: plan.sha256, size: plan.size, classpathFingerprint: plan.classpathFingerprint };
      const state = { get: key => key === storageKey ? { version: 1, profiles: [saved] } : undefined };
      const adapter = createOracleDialogAdapter({ state, getJavaHome: () => javaHome,
        examine: async () => plan, run: async request => request.operation === 'catalog'
          ? { connection: { product: 'Oracle Database', catalog: 'ORCL' },
            objects: [{ schema: 'HR', name: 'PEOPLE', kind: 'TABLE' }] }
          : runJdbc(request) });
      try {
        await adapter.openSaved({ id, revision, password: 'ephemeral' });
        const { id: profileId, connectionId, catalog } = adapter.active();
        const table = adapter.objectRequest({ profileId, revision, connectionId, objectIndex: 0, object: catalog.objects[0] });
        assert.equal(table.sql, 'SELECT * FROM HR.PEOPLE');
        assert.deepEqual((await table.load()).rows, [['7']]);
      } finally { adapter.dispose(); }
      await assert.rejects(runJdbc({ javaHome, profile,
        credential: { ...credential, url: 'jdbc:oracle:thin:@mock:1521:FAIL' },
        operation: 'query', sql: 'SELECT ID FROM HR.PEOPLE', maxRows: 10 }),
      { code: 'ROCKETBRAIN_JDBC_READ_ONLY' });
    } finally {
      for (const file of [jar, path.join(classes, 'oracle', 'jdbc', 'OracleDriver.class')])
        await fs.unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
      for (const dir of [path.join(classes, 'oracle', 'jdbc'), path.join(classes, 'oracle'), classes, folder])
        await fs.rmdir(dir).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  });
