'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { providers, providerFor, userJdbcEntryAvailable } =
  require('../src/db/data-source-provider-catalog');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

const manager = () => ({ list: () => [], async test() {}, async save() {}, async remove() {} });

test('only 21 Basic families without a dedicated adapter expose the user JDBC entry', () => {
  const driver = { list() {}, normalize() {}, test() {}, save() {} };
  const source = { list() {}, normalize() {}, test() {}, save() {}, open() {} };
  const eligible = providers.filter(provider => userJdbcEntryAvailable(provider, driver, source));
  assert.equal(eligible.length, 21);
  assert.ok(eligible.some(provider => provider.name === 'TiDB'));
  assert.equal(userJdbcEntryAvailable(providerFor('Firebird'), driver, source), false);
  assert.equal(userJdbcEntryAvailable(providerFor('Snowflake'), driver, source), false);
  assert.equal(userJdbcEntryAvailable(providerFor('TiDB'), driver, null), false);
  assert.equal(userJdbcEntryAvailable(providerFor('TiDB'), null, source), false);
});

test('TiDB Basic route reaches generic JDBC driver, Test and Apply without claiming a TiDB adapter', async () => {
  const drivers = new Map(), sources = new Map(), attempts = [];
  const driverAdapter = {
    list: () => [...drivers.values()].map(row => structuredClone(row)),
    normalize: profile => profile,
    async test() {},
    async save({ profile }) {
      const row = { id: profile.id, profile: structuredClone(profile), revision: 'driver-v1' };
      drivers.set(row.id, row);
      return structuredClone(row);
    }
  };
  const sourceAdapter = {
    list: () => [...sources.values()].map(row => structuredClone(row)),
    normalize: profile => profile,
    async open() {},
    async test({ profile, password }) {
      attempts.push({ url: profile.jdbcUrl, user: profile.user, password });
      return { database: 'app', serverVersion: 'fixture', product: 'TiDB fixture' };
    },
    async save({ profile, rememberPassword, passwordPolicy }) {
      assert.equal(rememberPassword, false);
      assert.equal(passwordPolicy, 'never');
      const row = { id: profile.id, profile: structuredClone(profile), revision: 'source-v1',
        engine: 'custom-jdbc', driverStatus: 'ready', hasSavedPassword: false };
      sources.set(row.id, row);
      return structuredClone(row);
    }
  };
  const dialog = createDataSourceDialogSession(manager(), { engine: 'TiDB', driverAdapter,
    customJdbcAdapter: sourceAdapter });
  let view = dialog.snapshot();
  assert.equal(view.section, 'Drivers');
  assert.equal(view.problem, null);
  assert.equal(view.drivers.find(provider => provider.name === 'TiDB').dialogAdapter, null);
  assert.equal(view.drivers.find(provider => provider.name === 'TiDB').rocketbrainDialogStatus,
    'user-jdbc-entry');

  view = await dialog.dispatch({ action: 'driverAdd' });
  assert.equal(view.selectedDriver.profile.name, 'TiDB');
  view = await dialog.dispatch({ action: 'driverEdit', values: {
    driverClass: 'com.mysql.cj.jdbc.Driver', jar: 'C:\\drivers\\mysql.jar',
    urlTemplate: 'jdbc:mysql://localhost:4000/app', user: 'reader' } });
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.lastApply.failed, false);
  assert.equal(drivers.size, 1);
  view = await dialog.dispatch({ action: 'addCustomSource', driverId: view.selectedDriverId });
  assert.equal(view.selected.engine, 'custom-jdbc');
  assert.equal(view.selected.profile.name, 'New TiDB Data Source');
  view = await dialog.dispatch({ action: 'edit', values: {
    jdbcUrl: 'jdbc:mysql://localhost:4000/app', user: 'reader' } });
  view = await dialog.dispatch({ action: 'test', password: 'ephemeral-secret' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(sources.size, 0);
  assert.equal(JSON.stringify(view).includes('ephemeral-secret'), false);
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.lastApply.failed, false);
  assert.equal(sources.size, 1);
  assert.equal(JSON.stringify([...sources.values()]).includes('ephemeral-secret'), false);
  assert.deepEqual(attempts, [{ url: 'jdbc:mysql://localhost:4000/app',
    user: 'reader', password: 'ephemeral-secret' }]);
});
