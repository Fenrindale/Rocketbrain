'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { createDuckDbProfileTree } = require('../src/db/duckdb-profile-tree');
const { duckDbObjectTableRequest } = require('../src/db/duckdb-object-data');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { openDuckDb } = require('../src/db/duckdb-cli');
const { fixture } = require('./duckdb-fixture');
const { rowsBelow } = require('./helpers/tree-rows');

const noOp = () => ({ dispose() {} });
const vscode = () => ({
  workspace: { isTrusted: true },
  EventEmitter: class { event = noOp; fire() {} dispose() {} },
  TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } },
  ThemeIcon: class { constructor(id) { this.id = id; } },
  TreeItemCollapsibleState: { Expanded: 2, Collapsed: 1, None: 0 }
});
const saved = (file, client = 'duckdb.exe') => ({ id: randomUUID(), revision: randomUUID(),
  profile: { name: 'Fixture', file, client } });
const session = row => ({ profileId: row.id, revision: row.revision, sessionToken: 3,
  profileFile: row.profile.file, profileClient: row.profile.client, name: row.profile.name });
const objects = [
  { schema: 'fixtures', name: 'events table', kind: 'table' },
  { schema: 'fixtures', name: 'preview', kind: 'view' },
  { schema: 'other', name: 'other table', kind: 'table' }
];

test('saved DuckDB expands through schema, kind, object and columns in Database Explorer', async () => {
  const host = vscode(), row = saved(path.resolve('owned.duckdb'));
  let active = null, listed = [row];
  const adapter = { list: () => listed };
  const duckdb = { savedSession: () => active, async catalog() { return { objects, truncated: false }; },
    async describe() { return { columns: [{ name: 'id', type: 'BIGINT', nullable: false }], truncated: false }; } };
  const source = createDuckDbProfileTree(host, { adapter, duckdb });
  const explorer = new SchemaTree({ desktop: true, mysql: null, sampleData: null, profile: null }, host);
  explorer.attachConnectionTree({ onDidChangeTreeData: noOp, getChildren: parent => source.getChildren(parent) });
  explorer.attachDuckDbSource(source);
  try {
    const closed = explorer.getChildren().find(item => item.kind === 'duckdb-profile');
    assert.equal(closed.collapsibleState, 0);
    assert.deepEqual(closed.command.arguments, [{ profileId: row.id, revision: row.revision }]);
    active = session(row);
    const root = explorer.getChildren().find(item => item.kind === 'duckdb-profile');
    assert.equal(root.collapsibleState, 1);
    const children = await explorer.getChildren(root);
    assert.deepEqual(children.map(item => item.label), ['fixtures', 'other']);
    const fixtures = children.find(item => item.label === 'fixtures');
    const kinds = await explorer.getChildren(fixtures);
    assert.deepEqual(kinds.map(item => [item.label, item.description]), [['tables', '1'], ['views', '1']]);
    const [table] = await explorer.getChildren(kinds[0]);
    assert.equal(table.label, 'events table');
    assert.deepEqual(table.command.arguments[0].object,
      { schema: 'fixtures', name: 'events table', kind: 'table' });
    const [columns] = await explorer.getChildren(table);
    assert.deepEqual((await explorer.getChildren(columns)).map(item => [item.label, item.description]), [['id', 'BIGINT']]);
    active = { ...active, sessionToken: 4 };
    assert.deepEqual(await explorer.getChildren(root), []);
    listed = [{ ...row, revision: randomUUID() }];
    await assert.rejects(explorer.getChildren(table), /changed/);
    host.workspace.isTrusted = false;
    assert.deepEqual(explorer.getChildren().filter(item => item.kind === 'duckdb-profile'), []);
  } finally { explorer.dispose(); }
});

test('an active MySQL catalog can coexist with an asynchronous DuckDB profile tree', () => {
  const host = vscode(), row = saved(path.resolve('owned.duckdb'));
  const source = createDuckDbProfileTree(host, { adapter: { list: () => [row] },
    duckdb: { savedSession: () => session(row) } });
  const explorer = new SchemaTree({ desktop: true, mysql: {}, sampleData: null,
    profile: { id: 'unsaved-mysql-profile' }, label: 'MySQL' }, host);
  explorer.attachConnectionTree({ onDidChangeTreeData: noOp,
    getChildren: parent => source.getChildren(parent) });
  explorer.attachDuckDbSource(source);
  try {
    assert.ok(explorer.getChildren().some(item => item.kind === 'duckdb-profile'));
  } finally { explorer.dispose(); }
});

test('DuckDB object tab uses a quoted bounded SELECT and refuses stale targets', async () => {
  const row = saved(path.resolve('owned.duckdb'));
  let active = session(row), observed = objects, queries = [];
  const adapter = { list: () => [row] };
  const duckdb = { savedSession: () => active,
    async catalog() { return { objects: observed, truncated: false }; },
    async query(sql, options) {
      queries.push([sql, options]);
      return { columns: [{ name: 'id', type: 'BIGINT' }], rows: [['9007199254740994']], truncated: false };
    } };
  const target = { ...session(row), objectIndex: 0, object: { ...objects[0] } };
  const request = await duckDbObjectTableRequest({ adapter, duckdb, target });
  assert.equal(request.sql, 'SELECT * FROM "fixtures"."events table" LIMIT 501');
  assert.deepEqual((await request.load()).rows, [['9007199254740994']]);
  assert.deepEqual(queries, [[request.sql, { maxRows: 500 }]]);
  observed = [objects[1], objects[0], objects[2]];
  await assert.rejects(request.load(), /object changed/);
  observed = objects;
  const revision = row.revision;
  row.revision = randomUUID();
  await assert.rejects(request.load(), /data source changed/);
  row.revision = revision;
  active = { ...active, sessionToken: 4 };
  await assert.rejects(request.load(), /data source changed/);
  assert.deepEqual(queries.length, 1);
});

test('real saved DuckDB catalog and shared table request preserve exact data and file bytes',
  { skip: !process.env.ROCKETBRAIN_DUCKDB_TEST_BIN && 'Provide the official DuckDB CLI path.' }, async () => {
    await fixture(process.env.ROCKETBRAIN_DUCKDB_TEST_BIN, async owned => {
      const engine = await openDuckDb(owned.binary, owned.database);
      const row = saved(owned.database, owned.binary), active = session(row);
      const adapter = { list: () => [row] };
      const duckdb = { savedSession: () => active, catalog: () => engine.catalog(),
        describe: object => engine.describe(object), query: (sql, opts) => engine.query(sql, opts) };
      const host = vscode(), source = createDuckDbProfileTree(host, { adapter, duckdb });
      const root = source.getChildren()[0];
      const schemas = await source.getChildren(root);
      assert.deepEqual(schemas.map(item => item.label), ['fixtures']);
      const object = (await rowsBelow(source, root)).find(item => item.kind === 'duckdb-object');
      assert.equal(object.label, 'events table');
      const [columns] = await source.getChildren(object);
      assert.deepEqual((await source.getChildren(columns)).map(item => item.label), ['id', 'cents', 'detail']);
      const request = await duckDbObjectTableRequest({ adapter, duckdb, target: object.objectTarget });
      const result = await request.load();
      assert.deepEqual(result.columns, ['id', 'cents', 'detail']);
      assert.deepEqual(result.rows.map(values => values.slice(0, 2)), [
        ['9007199254740994', '123456.7890'], ['9007199254740995', '987654.3210']]);
      assert.equal(result.truncated, false);
      const now = Date.now();
      await fs.utimes(owned.database, new Date(now - 200000), new Date(now - 200000));
      await assert.rejects(engine.catalog(), /changed after opening/);
    });
  });
