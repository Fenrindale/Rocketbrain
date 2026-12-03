'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDuckDbDialogAdapter } = require('../src/db/duckdb-dialog-adapter');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { openDuckDb } = require('../src/db/duckdb-cli');
const { fixture } = require('./duckdb-fixture');

test('central DuckDB Test and Apply reopen the same owned file for a real bounded query',
  { skip: !process.env.ROCKETBRAIN_DUCKDB_TEST_BIN && 'Provide the official DuckDB CLI path.' }, async () => {
    await fixture(process.env.ROCKETBRAIN_DUCKDB_TEST_BIN, async owned => {
      const data = new Map();
      const state = { get: key => data.get(key), update: async (key, value) => data.set(key, structuredClone(value)) };
      const adapter = createDuckDbDialogAdapter({ state });
      const manager = { list: () => [], test: () => assert.fail('No MySQL'),
        save: () => assert.fail('No MySQL'), remove: () => assert.fail('No MySQL') };
      const dialog = createDataSourceDialogSession(manager, { duckDbAdapter: adapter });
      await dialog.dispatch({ action: 'add', provider: 'DuckDB' });
      await dialog.dispatch({ action: 'edit', values: { name: 'Owned fixture',
        client: owned.binary, file: owned.database } });
      const tested = await dialog.dispatch({ action: 'test' });
      assert.equal(tested.selected.test.ok, true, tested.selected.problems[0]?.message);
      assert.match(tested.selected.test.serverVersion, /^1\.5\.6$/);
      assert.equal(adapter.list().length, 0);
      const applied = await dialog.dispatch({ action: 'apply' });
      assert.equal(applied.appliedChanges, 1, applied.problem?.message);
      const saved = adapter.list()[0];
      assert.equal(saved.profile.file, owned.database);
      const database = await openDuckDb(saved.profile.client, saved.profile.file);
      const result = await database.query('SELECT id, cents FROM fixtures."events table" ORDER BY id LIMIT 1');
      assert.deepEqual(result.rows, [['9007199254740994', '123456.7890']]);
      assert.equal(result.truncated, false);
      await dialog.dispatch({ action: 'cancel' });
      adapter.dispose();
    });
  });
