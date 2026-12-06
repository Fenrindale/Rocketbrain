'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { validUrlTemplate } = require('../src/db/jdbc-profiles');
const { validSourceJdbcUrl } = require('../src/db/custom-jdbc-source-adapter');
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
