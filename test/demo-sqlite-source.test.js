'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createDemoSqliteSource } = require('../src/db/demo-sqlite-source');
const { createSqliteDialogAdapter } = require('../src/db/sqlite-dialog-adapter');

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-demo-sqlite-'));
  t.after(async () => { await fs.rm(directory, { recursive: true, force: true }); });
  const values = new Map();
  const state = { get: key => values.get(key), update: async (key, value) => values.set(key, structuredClone(value)) };
  let trusted = true;
  const adapter = createSqliteDialogAdapter({ state, isTrusted: () => trusted,
    openSnapshot: async file => {
      const db = new DatabaseSync(file);
      const count = db.prepare('SELECT count(*) AS count FROM actor').get().count;
      db.close();
      assert.equal(count, 3);
      return { source: { version: '3.0.0', snapshotSha256: 'demo' }, async stop() {} };
    } });
  const opened = [], queries = [];
  const sqlite = { async open(file) {
    const db = new DatabaseSync(file);
    const actor = db.prepare('SELECT first_name, last_name FROM actor ORDER BY actor_id').all();
    const filmCount = db.prepare('SELECT count(*) AS count FROM film').get().count;
    db.close();
    opened.push(file);
    return { actor, filmCount };
  } };
  const openQuery = async name => { queries.push(name); };
  const run = createDemoSqliteSource({ directory, adapter, sqlite, openQuery,
    isTrusted: () => trusted });
  return { directory, state, adapter, opened, queries, sqlite, openQuery, run,
    setTrusted(value) { trusted = value; } };
}

test('Demo SQLite one-click action creates, saves and reopens one local sample', async t => {
  const f = await fixture(t);
  const [first, duplicate] = await Promise.all([f.run(), f.run()]);
  assert.equal(first, duplicate);
  assert.equal(first.reused, false);
  assert.equal(first.source.filmCount, 2);
  assert.deepEqual(first.source.actor.map(row => row.first_name), ['Mira', 'Elias', 'Amara']);
  assert.equal(f.adapter.list().length, 1);
  assert.equal(f.adapter.list()[0].profile.file, first.row.profile.file);
  assert.equal(path.dirname(first.row.profile.file), f.directory);
  assert.equal((await fs.stat(first.row.profile.file)).size > 0, true);
  assert.deepEqual(f.queries.map(row => row.id), [first.row.id], 'its console opens');

  const restartedAdapter = createSqliteDialogAdapter({ state: f.state });
  const restarted = createDemoSqliteSource({ directory: f.directory, adapter: restartedAdapter,
    sqlite: f.sqlite, openQuery: f.openQuery });
  const reopened = await restarted();
  assert.equal(reopened.reused, true);
  assert.equal(reopened.row.id, first.row.id);
  assert.deepEqual(f.opened, [first.row.profile.file, first.row.profile.file]);
  assert.deepEqual(f.queries.map(row => row.id), [first.row.id, first.row.id]);
  assert.equal((await fs.readdir(f.directory)).length, 1);
});

test('Demo SQLite cancellation and failed profile save leave no generated file', async t => {
  const f = await fixture(t);
  let release;
  const loadSql = () => new Promise(resolve => { release = resolve; });
  const run = createDemoSqliteSource({ directory: f.directory, adapter: f.adapter,
    sqlite: f.sqlite, openQuery: f.openQuery, loadSql });
  const controller = new AbortController();
  const canceled = run(controller.signal);
  controller.abort();
  release({ Database: class { constructor() { assert.fail('Canceled work created a database.'); } } });
  await assert.rejects(canceled, { code: 'ROCKETBRAIN_SQLITE_CANCELED' });
  assert.deepEqual(await fs.readdir(f.directory), []);
  assert.equal(f.adapter.list().length, 0);

  const failing = createDemoSqliteSource({ directory: f.directory,
    adapter: { list: () => [], async save() { throw Error('Storage failed'); } },
    sqlite: f.sqlite, openQuery: f.openQuery });
  await assert.rejects(failing(), /Storage failed/);
  assert.deepEqual(await fs.readdir(f.directory), []);
  assert.equal(f.adapter.list().length, 0);
});

test('Demo SQLite keeps committed file if opening its console fails; untrusted creation is rejected', async t => {
  const f = await fixture(t);
  f.setTrusted(false);
  await assert.rejects(f.run(), /Trust this open workspace/);
  assert.deepEqual(await fs.readdir(f.directory), []);
  f.setTrusted(true);
  const run = createDemoSqliteSource({ directory: f.directory, adapter: f.adapter,
    sqlite: { async open() { throw Error('Console failed'); } }, openQuery: f.openQuery });
  await assert.rejects(run(), /Console failed/);
  assert.equal(f.adapter.list().length, 1);
  assert.equal((await fs.readdir(f.directory)).length, 1);
  assert.equal(f.queries.length, 0);
});
