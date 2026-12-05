'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { examineJdbcDriver, runJdbc } = require('../src/db/jdbc');
const { startMysqlFixture } = require('../scripts/integration-mysql');

const javaHome = process.env.RB_JDBC_LOG_JAVA_HOME;
const drivers = [
  { name: 'MariaDB Connector/J', env: 'RB_JDBC_LOG_MARIADB_JAR', className: 'org.mariadb.jdbc.Driver',
    provider: 'mariadb', scheme: 'jdbc:mariadb://' },
  { name: 'MySQL Connector/J', env: 'RB_JDBC_LOG_MYSQL_JAR', className: 'com.mysql.cj.jdbc.Driver',
    provider: 'mysql', scheme: 'jdbc:mysql://' }
];

const available = Boolean(javaHome && fs.existsSync(path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')) &&
  drivers.every(item => process.env[item.env] && fs.existsSync(process.env[item.env])));
test('owned MySQL server yields real JUL records from MariaDB and MySQL JDBC drivers',
  { skip: available ? false : 'Opt-in owned driver JARs and JDK required.' }, async t => {
  const fixture = await startMysqlFixture();
  t.after(() => fixture.stop());
  const safeOutcome = cause => /^The JDBC operation failed \(SQLSTATE ([A-Z0-9]{5})\)\.$/u.exec(cause?.message || '')?.[1] || cause?.code || 'unknown';
  for (const item of drivers) {
    const jar = process.env[item.env];
    const profile = await examineJdbcDriver(jar, item.className);
    const events = [];
    const url = item.scheme + fixture.config.host + ':' + fixture.config.port + '/' + fixture.config.database;
    let outcome;
    try {
      await runJdbc({ javaHome, profile, operation: 'catalog',
        credential: { url, user: fixture.config.user, password: fixture.config.password }, logLevel: 'FINEST',
        onDriverLog: event => events.push(event) });
      outcome = 'catalog';
    } catch (cause) { outcome = safeOutcome(cause); }
    assert.ok(events.length > 0, item.name + ' must emit a real JUL record (' + outcome + ').');
    assert.ok(events.length <= 128);
    assert.ok(events.every(event => event.provider === item.provider &&
      ['SEVERE', 'WARNING', 'INFO', 'CONFIG', 'FINE', 'FINER', 'FINEST'].includes(event.level)));
    assert.equal(JSON.stringify(events).includes(fixture.config.password), false);
    assert.equal(JSON.stringify(events).includes(url), false);
    t.diagnostic(item.name + ': ' + outcome + ', JUL records ' + events.length);
    const filtered = [];
    await runJdbc({ javaHome, profile, operation: 'catalog',
      credential: { url, user: fixture.config.user, password: fixture.config.password }, logLevel: 'INFO',
      onDriverLog: event => filtered.push(event) }).catch(() => {});
    assert.ok(filtered.every(event => ['SEVERE', 'WARNING', 'INFO'].includes(event.level)));
    const disabled = [];
    let baseline = 'catalog';
    await runJdbc({ javaHome, profile, operation: 'catalog',
      credential: { url, user: fixture.config.user, password: fixture.config.password },
      onDriverLog: event => disabled.push(event) }).catch(cause => { baseline = safeOutcome(cause); });
    assert.deepEqual(disabled, []);
    assert.equal(outcome, baseline, item.name + ' logging must not change the catalog outcome.');
    if (item.provider === 'mysql') {
      assert.equal(outcome, 'catalog', 'MySQL Connector/J must complete the catalog with JUL enabled.');
      assert.equal(baseline, 'catalog', 'MySQL Connector/J must complete the catalog with JUL disabled.');
    }
    t.diagnostic(item.name + ': baseline ' + baseline);
  }
});
