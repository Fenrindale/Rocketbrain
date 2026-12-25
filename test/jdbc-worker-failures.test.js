'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const test = require('node:test');

// The workers in a real JVM with a driver that only fails. They need JDK 25, like the other tests of the workers.
const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME;
const tool = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name);

test('a worker of a real JVM says what the driver said, in English, and leaves no file behind', { skip: !javaHome, timeout: 240000 }, async t => {
  const folder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rocketbrain-failing-driver-')), temp = path.join(folder, 'temp');
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.mkdirSync(temp);
  for (const name of ['TEMP', 'TMP', 'TMPDIR']) process.env[name] = temp;
  const { examineJdbcDriver, runJdbc, openJdbcSession } = require('../src/db/jdbc');
  const { safeJdbcError } = require('../src/db/jdbc-safe-error');
  const classes = path.join(folder, 'classes'), jar = path.join(folder, 'failing.jar');
  execFileSync(tool('javac'), ['-d', classes, path.join(__dirname, 'fixtures', 'failing-driver', 'FailingDriver.java')], { windowsHide: true });
  execFileSync(tool('jar'), ['--create', '--file', jar, '-C', classes, '.'], { windowsHide: true });
  const profile = await examineJdbcDriver(jar, 'lab.sql.FailingDriver');
  for (const open of [runJdbc, openJdbcSession]) {
    const fails = async (how, password = 'not-shown-here') => {
      const error = await open({ javaHome, profile, credential: { url: 'jdbc:lab:' + how, user: 'reader', password }, operation: 'catalog' }).then(() => assert.fail('The driver never connects.'), cause => cause);
      return { code: error.code, sqlState: error.sqlState, message: error.message, window: safeJdbcError(error) };
    };
    assert.deepEqual(await fails('cause'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '08001', message: 'The JDBC operation failed (SQLSTATE 08001).',
      window: '[08001][7] The attempt failed.\njava.net.UnknownHostException: db.example.test' });
    assert.deepEqual(await fails('stateless'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: undefined, message: 'The JDBC operation failed.', window: 'IO Error: the file is locked' });
    assert.equal((await fails('chain')).window, '[XJ040][40000] The database did not start.\nAnother process holds it.');
    assert.equal((await fails('language')).window, '[42000] Language en');
    const echoed = (await fails('echo')).window;
    assert.match(echoed, /^\[28000\]\[1045\] Refused \{.*password=\*\*\*/u);
    assert.doesNotMatch(echoed, /not-shown-here/u);
    const unloaded = await fails('unloaded');
    assert.equal(unloaded.code, 'ROCKETBRAIN_JDBC_DRIVER');
    assert.equal(unloaded.window, 'The JDBC driver could not be initialized. Check its class and separate dependencies.\njava.lang.NoClassDefFoundError: org/example/Missing');
    assert.equal((await fails('silent')).window, 'The JDBC operation failed (SQLSTATE HY000).');
    assert.deepEqual(fs.readdirSync(temp).filter(name => name.startsWith('rocketbrain-')), []);
  }
});
