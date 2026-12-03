'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const initSqlJs = require('sql.js');
const { openSqliteSnapshot } = require('../src/db/sqlite-file');
const { quoteIdentifier, sqliteObjectTableRequest } = require('../src/db/sqlite-object-data');

const objectName = 'odd";DROP TABLE safe;--';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

test('saved SQLite tree object loads bounded table and view data from an owned file without modifying it', async t => {
  const folder = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rocketbrain-sqlite-table-'));
  const file = path.join(folder, 'owned.sqlite');
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  let bytes;
  try {
    db.run(`CREATE TABLE "odd"";DROP TABLE safe;--" (id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE safe (id INTEGER PRIMARY KEY);
      INSERT INTO "odd"";DROP TABLE safe;--" VALUES (1, 'alpha'), (2, 'beta');
      CREATE TABLE many (id INTEGER PRIMARY KEY);
      WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x < 501)
        INSERT INTO many SELECT x FROM n;
      CREATE VIEW projection AS SELECT name FROM "odd"";DROP TABLE safe;--" WHERE id = 2;`);
    bytes = db.export();
  } finally { db.close(); }
  await fs.writeFile(file, bytes);
  const snapshot = await openSqliteSnapshot(file);
  t.after(async () => { await snapshot.stop(); await fs.rm(folder, { recursive: true, force: true }); });
  const row = { id: 'sqlite-1', revision: 'rev-1', profile: { name: 'Owned file', file } };
  let rows = [row], activeSource = snapshot.source;
  const adapter = { list: () => rows };
  const sqlite = {
    file: () => file,
    source: () => activeSource,
    catalog: () => snapshot.catalog(),
    describe: name => snapshot.describe(name),
    async readTable(sql, options) {
      const review = await snapshot.prepare(sql, options);
      try { return await snapshot.execute(review.reviewId); }
      finally { snapshot.discard(review.reviewId); }
    }
  };
  const objects = (await snapshot.catalog()).objects;
  const target = index => ({ profileId: row.id, revision: row.revision, objectIndex: index,
    object: { name: objects[index].name, kind: objects[index].kind }, snapshotSha256: snapshot.source.snapshotSha256 });
  const tableIndex = objects.findIndex(object => object.name === objectName);
  const tableRequest = await sqliteObjectTableRequest({ adapter, sqlite, target: target(tableIndex) });
  assert.equal(tableRequest.sql, `SELECT * FROM main.${quoteIdentifier(objectName)} LIMIT 501`);
  assert.deepEqual((await tableRequest.load()).rows, [['1', 'alpha'], ['2', 'beta']]);
  assert.equal((await tableRequest.load()).affectedRows, 0);
  const selected = [];
  const editable = await sqliteObjectTableRequest({ adapter, sqlite, target: target(tableIndex),
    editCell: async value => { selected.push(value); return { canceled: true }; } });
  await editable.load();
  assert.deepEqual(await editable.editCell({ rowNumber: 1, column: 1, expectedValue: 'alpha' }),
    { canceled: true });
  assert.equal(selected.length, 1);
  assert.deepEqual({ table: selected[0].table, key: selected[0].key, column: selected[0].column },
    { table: objectName, key: '1', column: 'name' });
  assert.equal(typeof selected[0].isCurrent, 'function');
  await assert.rejects(editable.editCell({ rowNumber: 1, column: 1, expectedValue: 'stale' }),
    /selected SQLite cell changed/u);
  await assert.rejects(editable.editCell({ rowNumber: 1, column: 0, expectedValue: '1' }),
    /selected SQLite cell changed/u);
  const viewIndex = objects.findIndex(object => object.name === 'projection');
  const viewRequest = await sqliteObjectTableRequest({ adapter, sqlite, target: target(viewIndex) });
  assert.deepEqual((await viewRequest.load()).rows, [['beta']]);
  const reviewOnly = await sqliteObjectTableRequest({ adapter, sqlite, target: target(viewIndex), editCell: () => ({}) });
  assert.equal(reviewOnly.editCell, undefined);
  assert.notEqual(viewRequest.key, tableRequest.key);
  const manyIndex = objects.findIndex(object => object.name === 'many');
  const manyRequest = await sqliteObjectTableRequest({ adapter, sqlite, target: target(manyIndex) });
  const manyResult = await manyRequest.load();
  assert.equal(manyResult.rows.length, 500);
  assert.equal(manyResult.truncated, true);
  assert.equal(sha256(await fs.readFile(file)), sha256(bytes));
  assert.deepEqual((await snapshot.catalog()).objects.map(object => object.name), objects.map(object => object.name));

  await assert.rejects(sqliteObjectTableRequest({ adapter, sqlite, target: { ...target(tableIndex),
    object: { name: 'safe', kind: 'table' } } }), /SQLite object changed/u);
  rows = [{ ...row, revision: 'rev-2' }];
  await assert.rejects(tableRequest.load(), /SQLite snapshot changed/u);
  await assert.rejects(sqliteObjectTableRequest({ adapter, sqlite, target: target(tableIndex) }), /SQLite data source changed/u);
  rows = [row];
  activeSource = { ...snapshot.source, snapshotSha256: 'replaced' };
  await assert.rejects(tableRequest.load(), /SQLite snapshot changed/u);
  assert.equal(sha256(await fs.readFile(file)), sha256(bytes));
});

test('SQLite object names are quoted as a single identifier', () => {
  assert.equal(quoteIdentifier(objectName), '"odd"";DROP TABLE safe;--"');
  assert.throws(() => quoteIdentifier('bad\0name'), /Choose a current SQLite/u);
});
