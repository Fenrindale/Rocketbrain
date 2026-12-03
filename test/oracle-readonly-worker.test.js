'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const test = require('node:test');
const { examineJdbcDriver, runJdbc } = require('../src/db/jdbc');

const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME || process.env.JAVA_HOME;
const executable = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name);

test('owned Oracle fixture reaches JDBC worker only after a server read-only transaction',
  { skip: !javaHome }, async () => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-oracle-read-'));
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
