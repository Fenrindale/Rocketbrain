'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createJdbcProfiles, validUrlTemplate } = require('../src/db/jdbc-profiles');
const { createCustomJdbcSourceAdapter, validSourceJdbcUrl } = require('../src/db/custom-jdbc-source-adapter');
const { credentialFreeJdbcUrl } = require('../src/db/jdbc-url-credentials');
const { normalizeCustomDriver } = require('../src/db/custom-driver-dialog-adapter');

const driver = { name: 'Fixture', driverClass: 'fixture.sql.Driver',
  jar: path.resolve('fixture.jar'), libraries: [], user: 'reader', urlTemplate: '' };

test('driver templates and source URLs reject the same credential parameters', () => {
  for (const url of [
    'jdbc:fixture:memory?user=reader',
    'jdbc:fixture:memory?username=reader',
    'jdbc:fixture:memory?password=example',
    'jdbc:fixture:memory?pass%77ord=example',
    'jdbc:fixture:memory;TrustStorePassword=example',
    'jdbc:fixture:memory?api_key=example',
    'jdbc:fixture:memory?authorization=example',
    'jdbc:fixture://reader:example@localhost/demo'
  ]) {
    assert.equal(validUrlTemplate(url), false, url);
    assert.equal(validSourceJdbcUrl(url), false, url);
    assert.throws(() => normalizeCustomDriver({ ...driver, urlTemplate: url }),
      /credential-free/, url);
  }
});

test('a password behind a comma or a slash is not written, and what an older version wrote is still read', async () => {
  const id = '11111111-1111-4111-8111-111111111111', driverApi = { list: () => [{ id, selectedVersion: id, versions: [{ id, classpathFingerprint: 'a'.repeat(64) }] }],
    async testSaved() {}, async open() {}, active() {}, connectionId() {}, close() {} };
  let saved;
  const adapter = createCustomJdbcSourceAdapter({ driverApi, state: { get: () => saved && structuredClone(saved), async update(_key, value) { saved = structuredClone(value); } } });
  const profiles = createJdbcProfiles({ state: { get: () => undefined, async update() { assert.fail('nothing is written'); } }, isTrusted: () => true, getJavaHome: () => 'java' });
  for (const jdbcUrl of ['jdbc:mysql://(host=db.example.org,port=3306,password=example)/shop', 'jdbc:teradata://db.example.org/USER=reader,PASSWORD=example',
    'jdbc:teradata://db.example.org/DATABASE=shop,PASSWORD=example', 'jdbc:fixture:db.example.org:8563;schema=x,password=example']) {
    assert.equal(credentialFreeJdbcUrl(jdbcUrl, true), false, jdbcUrl);
    await assert.rejects(adapter.save({ profile: { name: 'Own', driverId: id, jdbcUrl, user: 'reader' } }), /credential-free/, jdbcUrl);
    assert.equal(saved, undefined);
    await assert.rejects(profiles.prepare({ name: 'Fixture', user: 'reader', urlTemplate: jdbcUrl, jar: path.resolve('fixture.jar'), driverClass: 'fixture.sql.Driver', libraries: [] }), /without embedded credentials/, jdbcUrl);
  }
  saved = { version: 1, sources: [{ id, revision: id, name: 'Old', driverId: id, driverVersionId: id, driverFingerprint: 'a'.repeat(64), jdbcUrl: 'jdbc:fixture:db;schema=x,password=example', user: 'reader' }] };
  assert.deepEqual(adapter.list().map(row => row.profile.name), ['Old']);
  await assert.rejects(adapter.save({ profile: { ...adapter.list()[0].profile, name: 'Renamed' }, expectedRevision: id }), /credential-free/);
  for (const url of ['jdbc:mysql://(host=db.example.org,port=3306)/shop', 'jdbc:teradata://db.example.org/DATABASE=shop,TMODE=ANSI', 'jdbc:postgresql://db.example.org:5432/shop?sslmode=require', 'jdbc:sqlserver://db.example.org:1433;databaseName=shop;encrypt=true',
    'jdbc:oracle:thin:@(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=db.example.org)(PORT=1521))(CONNECT_DATA=(SERVICE_NAME=shop)))', 'jdbc:oracle:thin:@//db.example.org:1521/shop', 'jdbc:h2:file:C:/data/password/shop',
    'jdbc:hive2://a.example.org:2181,b.example.org:2181/;serviceDiscoveryMode=zooKeeper;zooKeeperNamespace=hiveserver2']) assert.equal(credentialFreeJdbcUrl(url, true), true, url);
});

test('ordinary JDBC options and template placeholders remain available', () => {
  for (const url of [
    'jdbc:fixture:memory?currentSchema=app&sslmode=verify-full',
    'jdbc:fixture:memory;applicationName=Rocketbrain;encrypt=true',
    'jdbc:oracle:thin:@//localhost:1521/orcl'
  ]) {
    assert.equal(validUrlTemplate(url), true, url);
    assert.equal(validSourceJdbcUrl(url), true, url);
  }
  assert.equal(validUrlTemplate('jdbc:fixture://{host}/{database}?sslmode=verify-full'), true);
  assert.equal(validSourceJdbcUrl('jdbc:fixture://{host}/{database}?sslmode=verify-full'), false);
  assert.equal(validUrlTemplate(''), true);
});
