'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDuckDbDialogAdapter } = require('../src/db/duckdb-dialog-adapter');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { openDuckDb } = require('../src/db/duckdb-cli');
const { fixture } = require('./duckdb-fixture');
const { randomUUID } = require('node:crypto');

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

test('DuckDB in-memory and local URL modes run bounded queries with the official CLI',
  { skip: !process.env.ROCKETBRAIN_DUCKDB_TEST_BIN && 'Provide the official DuckDB CLI path.' }, async () => {
    await fixture(process.env.ROCKETBRAIN_DUCKDB_TEST_BIN, async owned => {
      const data = new Map();
      const state = { get: key => data.get(key), update: async (key, value) => data.set(key, structuredClone(value)) };
      const adapter = createDuckDbDialogAdapter({ state });
      const memory = { id: randomUUID(), name: 'Scratch', client: owned.binary,
        file: ':memory:', connectionType: 'in-memory' };
      const memoryTest = await adapter.test({ profile: memory });
      assert.match(memoryTest.serverVersion, /^1\.5\.6$/);
      const selected = await openDuckDb(owned.binary, ':memory:');
      assert.equal(selected.source.path, ':memory:');
      assert.deepEqual((await selected.query('SELECT 7 AS answer')).rows, [['7']]);
      assert.deepEqual((await selected.catalog()).objects, []);
      await assert.rejects(selected.query('CREATE TABLE scratch(id INTEGER)'), /Expected a single SELECT/);
      await assert.rejects(selected.query("SELECT * FROM read_csv('" +
        owned.csv.replaceAll("'", "''") + "')"), /file system operations are disabled/);

      const url = { id: randomUUID(), name: 'Local URL', client: owned.binary,
        file: '', connectionType: 'url-only', jdbcUrl: 'jdbc:duckdb:' + owned.database };
      const saved = await adapter.save({ profile: url });
      assert.equal(saved.profile.file, owned.database);
      const opened = await openDuckDb(saved.profile.client, saved.profile.file);
      const result = await opened.query('SELECT id FROM fixtures."events table" ORDER BY id LIMIT 1');
      assert.deepEqual(result.rows, [['9007199254740994']]);
      adapter.dispose();
    });
  });
