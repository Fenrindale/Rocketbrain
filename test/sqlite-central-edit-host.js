'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { openSqliteSnapshot } = require('../src/db/sqlite-file');
const { createSqliteCellEditor } = require('../src/db/sqlite-cell-editor');
const { sqliteObjectTableRequest } = require('../src/db/sqlite-object-data');

test('central SQLite cell review commits one owned file row and reloads the same tab request',
  { skip: process.env.ROCKETBRAIN_SQLITE_EDIT_NODE ? false : 'An official pinned Node runtime is required.' }, async t => {
    const fixtureRoot = path.join(__dirname, '..', '.local-fixtures');
    await fs.mkdir(fixtureRoot, { recursive: true });
    const folder = await fs.mkdtemp(path.join(fixtureRoot, 'sqlite-central-'));
    const file = path.join(folder, 'owned.db');
    const db = new DatabaseSync(file);
    try { db.exec("CREATE TABLE sample(id INTEGER PRIMARY KEY, label TEXT) STRICT; INSERT INTO sample VALUES(1,'before');"); }
    finally { db.close(); }
    let snapshot = await openSqliteSnapshot(file);
    const editor = createSqliteCellEditor({ isTrusted: () => true, currentSnapshot: () => ({
      session: snapshot, file, fileIdentity: snapshot.source.fileIdentity, name: snapshot.source.name }) });
    t.after(async () => {
      editor.dispose();
      await snapshot.stop();
      assert.deepEqual(await fs.readdir(folder), ['owned.db']);
      await fs.unlink(file);
      await fs.rmdir(folder);
    });
    await editor.selectRuntime(process.env.ROCKETBRAIN_SQLITE_EDIT_NODE);
    const profile = { id: 'owned-profile', revision: 'revision-1', profile: { file, name: 'Owned SQLite' } };
    const adapter = { list: () => [profile] };
    const sqlite = { file: () => file, source: () => snapshot.source,
      catalog: () => snapshot.catalog(), describe: name => snapshot.describe(name),
      async readTable(sql) {
        const review = await snapshot.prepare(sql, { maxRows: 500 });
        try { return await snapshot.execute(review.reviewId); }
        finally { snapshot.discard(review.reviewId); }
      },
      async refresh() {
        await snapshot.stop();
        snapshot = await openSqliteSnapshot(file);
        return snapshot.source;
      } };
    const object = (await snapshot.catalog()).objects.find(item => item.name === 'sample');
    const target = { profileId: profile.id, revision: profile.revision, objectIndex: 0,
      object: { name: object.name, kind: object.kind }, snapshotSha256: snapshot.source.snapshotSha256 };
    const request = await sqliteObjectTableRequest({ adapter, sqlite, target,
      editCell: async ({ table, key, column, isCurrent }) => {
        const row = await editor.inspect({ table, key });
        const review = editor.review(row.id, column, { kind: 'TEXT', value: 'after' });
        isCurrent();
        return editor.apply(review.id, true);
      } });
    const before = await request.load();
    assert.deepEqual(before.rows, [['1', 'before']]);
    assert.equal((await request.editCell({ rowNumber: 1, column: 1, expectedValue: 'before' })).state, 'applied');
    assert.deepEqual((await request.load()).rows, [['1', 'after']]);
    const verify = new DatabaseSync(file, { readOnly: true });
    try { assert.equal(verify.prepare('SELECT label FROM sample WHERE id=1').get().label, 'after'); }
    finally { verify.close(); }
    await assert.rejects(request.editCell({ rowNumber: 1, column: 1, expectedValue: 'before' }),
      /selected SQLite cell changed/u);
    const currentTarget = { ...target, snapshotSha256: snapshot.source.snapshotSha256 };
    const conflict = await sqliteObjectTableRequest({ adapter, sqlite, target: currentTarget,
      editCell: async ({ table, key, column }) => {
        const row = await editor.inspect({ table, key });
        const review = editor.review(row.id, column, { kind: 'TEXT', value: 'candidate' });
        const other = new DatabaseSync(file);
        try { other.prepare('UPDATE sample SET label=? WHERE id=1').run('external'); }
        finally { other.close(); }
        return editor.apply(review.id, true);
      } });
    await conflict.load();
    await assert.rejects(conflict.editCell({ rowNumber: 1, column: 1, expectedValue: 'after' }),
      { code: 'ROCKETBRAIN_SQLITE_EDIT_STALE' });
    const external = new DatabaseSync(file, { readOnly: true });
    try { assert.equal(external.prepare('SELECT label FROM sample WHERE id=1').get().label, 'external'); }
    finally { external.close(); }
  });
