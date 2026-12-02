'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { MysqlService } = require('../src/db/mysql');
const { startFixture } = require('../scripts/integration-db');
const { startMysqlFixture } = require('../scripts/integration-mysql');

function profileManager() {
  const values = new Map(), secretValues = new Map();
  const state = {
    get: (key, fallback) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    update: async (key, value) => { values.set(key, structuredClone(value)); }
  };
  const secrets = {
    get: async key => secretValues.get(key),
    store: async (key, value) => { secretValues.set(key, value); },
    delete: async key => { secretValues.delete(key); }
  };
  const manager = createConnectionProfiles({ state, secrets,
    isTrusted: () => true, getActiveProfile: () => null,
    connect: async () => {}, disconnect: async () => {},
    createService: config => new MysqlService(config) });
  return { manager, secretValues };
}

test('central data source session tests and saves against owned MySQL and MariaDB servers',
  { timeout: 240000 }, async t => {
    for (const engine of ['mysql', 'mariadb']) {
      await t.test(engine, { timeout: 120000 }, async () => {
        const fixture = engine === 'mysql' ? await startMysqlFixture() : await startFixture();
        const { manager, secretValues } = profileManager();
        try {
          const dialog = createDataSourceDialogSession(manager, { engine });
          const added = dialog.snapshot();
          assert.equal(added.dataSources.length, 1);
          assert.equal(added.selected.engine, engine);
          const id = added.selectedId;
          const originalName = `${engine} live dialog`;
          await dialog.dispatch({ action: 'edit', values: {
            name: originalName, host: fixture.config.host, port: fixture.config.port,
            user: fixture.config.user, database: fixture.config.database
          } });
          const tested = await dialog.dispatch({ action: 'test', password: fixture.config.password });
          assert.equal(tested.selected.test.ok, true, JSON.stringify(tested.selected.problems));
          assert.equal(tested.selected.test.database, fixture.config.database);
          await dialog.dispatch({ action: 'passwordPolicy', value: 'forever' });
          const applied = await dialog.dispatch({ action: 'apply',
            credentialsById: { [id]: { password: fixture.config.password } } });
          assert.equal(applied.problem, null);
          assert.equal(applied.dataSources.length, 1);
          assert.equal(manager.list()[0].profile.name, originalName);
          assert.equal(manager.list()[0].hasSavedPassword, true);
          assert.equal(secretValues.size, 1);
          await dialog.dispatch({ action: 'edit', values: { name: 'discarded edit' } });
          assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: true });
          assert.equal(manager.list()[0].profile.name, originalName);

          const reopened = createDataSourceDialogSession(manager, { selectedId: id });
          const retested = await reopened.dispatch({ action: 'test' });
          assert.equal(retested.selected.test.ok, true);
          assert.equal((await reopened.dispatch({ action: 'ok' })).closed, true);
        } finally {
          await manager.dispose();
          await fixture.stop();
        }
      });
    }
  });
