'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const projections = require('../src/db/clickhouse-projection-catalog');
const { createClickHouseDialogAdapter } = require('../src/db/clickhouse-dialog-adapter');
const { createClickHouseProfileTree } = require('../src/db/engine-trees');
const { rowsBelow } = require('./helpers/tree-rows');

const names = columns => columns.map(name => ({ name }));
const listReport = rows => ({ columns: names(['database', 'table', 'name', 'type']), rows });
const definitionReport = rows => ({ columns: names(['database', 'table', 'name', 'query']), rows });

test('projection catalog queries are bounded to one observed database and table', () => {
  assert.equal(projections.listingSql('fixture', 'events'),
    'SELECT database, table, name, type FROM system.projections' +
    " WHERE database = 'fixture' AND table = 'events' ORDER BY name LIMIT 65");
  assert.match(projections.definitionSql('fixture', 'events'), /name, query FROM system\.projections/);
  for (const [database, table] of [
    ['fixture', ''], ['', 'events'], ['fixture', 'two\nlines'], ['fixture', undefined], ['fixture', 'x'.repeat(129)]
  ]) assert.throws(() => projections.listingSql(database, table), /observed database/);
  assert.match(projections.listingSql('my shop', '한글-표'), / WHERE database = 'my shop' AND table = '한글-표' ORDER/);
  assert.match(projections.listingSql('it\'s', 'a\\\' OR 1=1 --'), / WHERE database = 'it''s' AND table = 'a\\\\'' OR 1=1 --' ORDER/);
  assert.deepEqual(projections.list(listReport([['fixture', 'events', 'by_day', 'Normal']]),
    'fixture', 'events'), [{ name: 'by_day', type: 'Normal' }]);
  assert.throws(() => projections.list(listReport([['other', 'events', 'by_day', 'Normal']]),
    'fixture', 'events'), /outside/);
  assert.throws(() => projections.list(listReport(Array.from({ length: 65 }, (_, index) =>
    ['fixture', 'events', 'p' + index, 'Normal'])), 'fixture', 'events'), /64-projection/);
});

test('definition requires the server query column and never reconstructs it from type or sorting key', () => {
  const ddl = projections.definition(definitionReport([
    ['fixture', 'events', 'by_day', 'SELECT id ORDER BY day']
  ]), 'fixture', 'events', 'by_day');
  assert.match(ddl, /PROJECTION "by_day" \(\nSELECT id ORDER BY day\n\)/);
  assert.match(projections.definition(definitionReport([['my "shop"', 'a\\b', 'by day', 'SELECT 1']]), 'my "shop"', 'a\\b', 'by day'),
    /^-- Table: "my ""shop"""\."a\\\\b"$/mu);
  assert.match(ddl, /Read-only projection definition from system\.projections\.query/);
  assert.throws(() => projections.definition({ columns: names(['database', 'table', 'name', 'sorting_key']),
    rows: [['fixture', 'events', 'by_day', 'day']] }, 'fixture', 'events', 'by_day'),
  /metadata is missing/);
  assert.throws(() => projections.definition(definitionReport([
    ['fixture', 'events', 'by_day', 'SELECT 1'], ['fixture', 'events', 'by_day', 'SELECT 2']
  ]), 'fixture', 'events', 'by_day'), /projection changed/);
});

function fixture({ projectionFailure = false } = {}) {
  const values = new Map(), calls = [];
  const state = { get: key => values.get(key),
    async update(key, value) { values.set(key, structuredClone(value)); } };
  const profile = { id: randomUUID(), name: 'ClickHouse fixture', host: 'mock', port: 8123,
    database: 'fixture', user: '', authMode: 'no-auth',
    jar: path.join(os.tmpdir(), 'clickhouse-fixture.jar'), connectionType: 'default' };
  const run = async request => {
    calls.push(request);
    if (request.operation === 'catalog') return {
      connection: { product: 'ClickHouse', catalog: 'fixture', version: '25.1' },
      objects: [{ catalog: 'fixture', schema: '', name: 'events', kind: 'TABLE' }], truncated: false
    };
    if (request.operation === 'describe') return { columns: [{ name: 'id', typeName: 'UInt64' }] };
    if (request.sql === 'SELECT currentDatabase()') return { rows: [['fixture']] };
    if (request.sql === projections.listingSql('fixture', 'events')) {
      if (projectionFailure) throw Error('system.projections permission denied');
      return listReport([['fixture', 'events', 'by_day', 'Normal']]);
    }
    if (request.sql === projections.definitionSql('fixture', 'events'))
      return definitionReport([['fixture', 'events', 'by_day', 'SELECT id ORDER BY day']]);
    throw Error('Unexpected query: ' + request.sql);
  };
  const adapter = createClickHouseDialogAdapter({ state, getJavaHome: () => os.tmpdir(),
    inspect: async jar => ({ jar, driverClass: 'com.clickhouse.jdbc.ClickHouseDriver',
      sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 123, libraries: [] }),
    run, approve: async () => true, approveSource: async () => true });
  return { adapter, profile, calls };
}

test('saved table projection group opens its bounded read-only definition and rejects stale targets', async () => {
  const { adapter, profile, calls } = fixture();
  const saved = await adapter.save({ profile });
  await adapter.openSaved({ id: saved.id, revision: saved.revision });
  const vscode = { workspace: { isTrusted: true }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    TreeItem: class { constructor(label, collapsibleState) {
      this.label = label; this.collapsibleState = collapsibleState;
    } }, ThemeIcon: class { constructor(id) { this.id = id; } } };
  const tree = createClickHouseProfileTree(vscode, { adapter });
  const table = (await rowsBelow(tree, tree.getChildren()[0])).find(node => node.kind === 'clickhouse-object');
  const children = await tree.getChildren(table);
  assert.deepEqual(children.map(node => [node.label, node.description]), [['columns', '1'], ['projections', '1']]);
  assert.equal((await tree.getChildren(children[0]))[0].label, 'id');
  const projection = (await tree.getChildren(children[1]))[0];
  assert.equal(projection.label, 'by_day');
  assert.equal(projection.command.command, 'rocketbrain.clickhouse.openProjection');
  assert.match(await adapter.projectionDefinition(projection.projectionTarget), /PROJECTION "by_day"/);
  assert.ok(calls.filter(call => call.sql?.includes('system.projections')).every(call =>
    call.credential.user === '' && call.credential.password === '' && call.maxRows === 65));
  adapter.closeSaved();
  await assert.rejects(adapter.projectionDefinition(projection.projectionTarget), /connection changed/);
  adapter.dispose();
});

test('a server that denies its projections still shows the columns of a table', async () => {
  const { adapter, profile } = fixture({ projectionFailure: true });
  const saved = await adapter.save({ profile });
  await adapter.openSaved({ id: saved.id, revision: saved.revision });
  const vscode = { workspace: { isTrusted: true }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    TreeItem: class { constructor(label, collapsibleState) {
      this.label = label; this.collapsibleState = collapsibleState;
    } }, ThemeIcon: class { constructor(id) { this.id = id; } } };
  const tree = createClickHouseProfileTree(vscode, { adapter });
  const table = (await rowsBelow(tree, tree.getChildren()[0])).find(node => node.kind === 'clickhouse-object');
  const children = await tree.getChildren(table);
  assert.deepEqual(children.map(node => node.label), ['columns']);
  adapter.dispose();
});
