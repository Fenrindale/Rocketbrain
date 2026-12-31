'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { supported, destination, schemaNames, columnType, identifier, inspect, tableList } = require('../src/db/jdbc-transfer');
const { createDataTransfer } = require('../src/db/data-transfer-vscode');
const { newType, transferRows } = require('../src/db/data-transfer');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { namesOf } = require('../src/db/tree-objects');
const { placeValue, treePlace } = require('../src/db/tree-place');

const place = { catalog: 'shop', schema: 'sales' };
const table = { ...place, name: 'stock', kind: 'BASE TABLE' };
const columns = [
  { name: 'id', type: 'int4', nullable: false, primaryKey: true },
  { name: 'title', type: 'varchar(30)', nullable: true },
  { name: 'twice', type: 'int4', generated: true },
  { name: 'sequence', type: 'int4', autoIncrement: true }
];
const info = () => ({ ...place, table: table.name, columns: structuredClone(columns), key: ['id'] });
const session = { sessionId: 'writer', expectedConnectionId: 9 };
function fixture() {
  const snapshot = { connectionId: 'first', connection: { ...place }, objects: [{ ...table }] };
  const item = { id: 'books', name: 'Books', engine: 'postgresql', dialect: 'postgresql', importAllowed: true, revision: '1', server: 'local', active: () => true };
  let login = 3;
  const live = { find: () => item, jdbcCatalog: () => snapshot, loginId: () => login };
  return { live, item, snapshot, reconnect() { login++; } };
}

test('Import requires a writable dedicated profile, a current row and a user schema', () => {
  for (const engine of ['h2', 'hsqldb', 'derby']) {
    assert.ok(supported({ engine, dialect: engine }));
    const parent = { kind: `${engine}-profile` }, row = { kind: 'source-schema', parent };
    assert.equal(placeValue(treePlace(row)), `rocketbrain.tree.jdbc.schema${engine === 'h2' ? '.h2' : ''}.importData`);
    assert.equal(treePlace({ ...row, lastKnown: true }), undefined);
  }
  const { item } = fixture();
  assert.ok(supported(item));
  assert.equal(supported({ ...item, importAllowed: false }), false);
  assert.equal(supported({ ...item, engine: 'custom-jdbc' }), false);
  const profile = { kind: 'jdbc-profile', contextValue: 'rocketbrain.jdbcProfileActive' };
  const allowed = parent => treePlace({ kind: 'source-schema', parent }).importData === true;
  assert.equal(allowed(profile), false);
  assert.equal(allowed({ ...profile, importAllowed: true }), true);
  assert.equal(allowed({ ...profile, importAllowed: true, sourceId: 'custom' }), false);
  const objects = ['sales', 'SYS', 'pg_catalog', 'pg_toast', 'INFORMATION_SCHEMA', 'SYSCS_DIAG', 'SYSTEM_LOBS', 'archive'].map(schema => ({ ...table, schema }));
  assert.deepEqual(schemaNames({ objects }), ['archive', 'sales']);
  assert.deepEqual(schemaNames({ objects: [...objects, { ...table, catalog: 'elsewhere' }] }), ['archive']);
});

test('catalog refresh keeps the dialog usable; login, trust, schema or destination changes invalidate it', () => {
  for (const change of [
    ({ item }) => { item.active = () => false; }, ({ item }) => { item.readOnly = true; },
    ({ item }) => { item.revision = '2'; }, ({ item }) => { item.server = 'other'; },
    ({ item }) => { item.importAllowed = false; }, ({ live }) => { live.find = () => undefined; },
    ({ reconnect }) => reconnect(), ({ snapshot }) => { snapshot.objects[0].catalog = 'other'; },
    ({ snapshot }) => { snapshot.connection.schema = 'other'; snapshot.objects = []; },
    ({ snapshot }) => { snapshot.connection.catalog = 'other'; snapshot.objects[0].catalog = 'other'; }
  ]) {
    const env = fixture(), resolve = destination(env.live, env.item);
    assert.deepEqual(resolve('sales'), place);
    env.snapshot.connectionId = 'refreshed';
    assert.deepEqual(resolve('sales'), place);
    change(env);
    assert.throws(() => resolve('sales'), /changed|choose/i);
  }
  const { live, item, snapshot } = fixture();
  delete live.loginId;
  const resolve = destination(live, item);
  snapshot.connectionId = 'other';
  assert.throws(() => resolve('sales'), /changed/);
});

test('JDBC table selection preserves case, checks the catalog and never maps a generated or identity column', async () => {
  const rows = [table, { ...table, name: 'Stock' }, { ...table, name: 'stock_view', kind: 'VIEW' }, { ...table, name: 'alias', kind: 'SYNONYM' }];
  const service = { transferTables: async () => rows, gridTable: async () => info() };
  const model = await inspect(service, session, place, { table: 'stock' });
  assert.deepEqual(model.tables, [{ name: 'stock' }, { name: 'Stock' }]);
  assert.deepEqual(model.columns.map(c => !!c.generated), [false, false, true, true]);
  for (const name of ['stock_view', 'alias']) await assert.rejects(inspect(service, session, place, { table: name }), /base table/);
  for (const other of [table, { ...table, schema: 'other' }, { ...table, catalog: 'wrong' }]) assert.throws(() => tableList([...rows, other], place), /changed/);
  for (const to of [{ table: 'stock', existing: false }, { table: 'gone', existing: true },
    { table: 'stock', existing: true, columns: [] }, ...[2, 3].map(at => ({ table: 'stock', existing: true, columns: model.columns.map((c, i) => i === at ? { ...c, from: 'id' } : c) }))])
    await assert.rejects(inspect(service, session, place, to), /changed/);
  for (const change of [{ catalog: 'other' }, { schema: 'archive' }, { table: 'Stock' }, { columns: [columns[0], columns[0]] }])
    await assert.rejects(inspect({ ...service, gridTable: async () => ({ ...info(), ...change }) }, session, place, { table: 'stock' }), /changed/);
});

test('new JDBC tables keep type sizes, normalize PostgreSQL aliases and refuse free-form DDL', () => {
  for (const [type, expected] of Object.entries({ int4: 'integer', bpchar: 'char', 'bpchar(8)': 'char(8)', serial: 'integer', bool: 'boolean', 'numeric(14, 4)': 'numeric(14, 4)', 'varchar(30)': 'varchar(30)' }))
    assert.equal(columnType(newType({ type }, 'postgresql', 'postgresql')), expected);
  for (const [dialect, text] of Object.entries({ postgresql: 'text', h2: 'character varying', hsqldb: 'varchar(1000000)', derby: 'clob' })) {
    assert.equal(columnType(newType({ type: 'TEXT' }, undefined, dialect)), text);
    assert.equal(columnType(newType({ type: 'DOUBLE PRECISION' }, undefined, dialect)), 'double precision');
  }
  for (const type of ['decimal(19, -1)', 'timestamp(3) with time zone', 'varchar(12) for bit data']) assert.equal(columnType(type), type);
  for (const type of ['text, extra integer', 'integer not null', 'text /* note */', 'numeric(2) default 0', 'user_types.id', '']) assert.throws(() => columnType(type), /built-in/);
  assert.equal(identifier('가'.repeat(21), 'postgresql').length, 21);
  assert.throws(() => identifier('가'.repeat(22), 'postgresql'), /63 bytes/);
  assert.throws(() => identifier('a\nb', 'h2'), /valid/);
});

for (const dialect of ['postgresql', 'h2', 'hsqldb', 'derby']) test(`${dialect}: restore a failed batch before retrying its rows in order`, async () => {
  const stored = [], refused = [];
  let mark, aborted = false;
  const service = { getSessionState: () => ({ connected: true, inTransaction: true }), async query(sql, options) {
    assert.equal(options.expectedConnectionId, 9);
    if (sql.startsWith('rollback to')) { stored.length = mark; aborted = false; return; }
    assert.equal(aborted, false);
    if (sql.startsWith('savepoint')) {
      assert.equal(mark, undefined);
      assert.equal(sql.endsWith('on rollback retain cursors'), dialect === 'derby');
      mark = stored.length; return;
    }
    if (sql.startsWith('release')) { assert.notEqual(mark, undefined); mark = undefined; return; }
    for (const [, id] of sql.matchAll(/\((\d+)\)/gu)) {
      if (stored.includes(id)) { aborted = true; throw Object.assign(Error('duplicate'), { sqlState: '23505' }); }
      stored.push(id);
    }
  } };
  const target = { dialect, service, session: 'writer', expectedConnectionId: 9, table: 'stock' };
  const options = { target, read: each => each([['1'], ['2'], ['2'], ['3']]), columns: [{ name: 'n', type: 'integer', at: 0 }], errors: { write: text => refused.push(text) } };
  assert.deepEqual(await transferRows(options), { rows: 3, failed: 1 });
  assert.deepEqual(stored, ['1', '2', '3']);
  assert.equal(mark, undefined);
  assert.equal(refused.length, 1);
  assert.match(refused[0], /values \(2\)/u);
  service.query = async sql => { if (sql.startsWith('insert')) throw Object.assign(Error('denied'), { sqlState: '42501' }); };
  await assert.rejects(transferRows(options), /denied/);
  assert.equal(refused.length, 1);
});

test('the JDBC writer rechecks the actual connection and schema, including the last check before commit', async t => {
  let state = { open: true, catalog: place.catalog, schema: place.schema, autocommit: false }, commits = 0;
  const connection = { closed: () => false, state: () => state, onLost() {}, close: async () => {}, server: { transactions: true },
    schemas: async () => [{ name: 'sales', catalog: 'shop' }], tables: async () => ({ tables: [table] }), commit: async () => { commits++; } };
  const service = new LiveConsoleService({ engine: 'h2', dialect: 'h2', connect: async () => connection });
  t.after(() => service.dispose());
  const { connectionId } = await service.openSession('writer');
  const pinned = { sessionId: 'writer', expectedConnectionId: connectionId };
  assert.deepEqual(await service.transferTables(place, pinned), [table]);
  await assert.rejects(service.transferTables({ ...place, schema: 'archive' }, pinned), /schema/);
  for (const key of ['readOnly', 'autocommit']) {
    state[key] = true;
    await assert.rejects(service.transferTables(place, pinned), /writable/);
    state[key] = false;
  }
  const old = { ...pinned, expectedConnectionId: connectionId + 1 };
  await assert.rejects(service.query('select 1', old), /reconnected/);
  await assert.rejects(service.readRows('select 1', old, () => {}), /reconnected/);
  await assert.rejects(service.transferTables(place, old), /reconnected/);
  await assert.rejects(service.commit({ ...pinned, beforeCommit() { throw Error('cancelled'); } }), /cancelled/);
  assert.equal(commits, 0);
  connection.tables = async () => ({ tables: [table], truncated: true });
  await assert.rejects(service.transferTables(place, pinned), /incomplete/);
});

test('Import asks separately, then compares the reviewed destination again on its writer before inserting', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-jdbc-import-')), file = path.join(folder, 'stock.csv');
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.writeFile(file, "id,title\n4,O'Brien\n");
  const { item, live } = fixture(), target = info(), calls = [], messages = [];
  let approve, change;
  const service = {
    openSession: async (_id, { readOnly }) => { calls.push(readOnly ? 'read' : 'write'); return { connectionId: 9 }; },
    closeSession: async () => {}, transferTables: async () => [table], gridTable: async () => target,
    setAutocommit: async (auto, options) => { assert.equal(auto, false); assert.equal(options.expectedConnectionId, 9); },
    query: async (sql, options) => { assert.equal(options.expectedConnectionId, 9); calls.push(sql); },
    rollback: async () => calls.push('rollback'), commit: async options => { options.beforeCommit(); calls.push('commit'); }
  };
  const source = { family: 'jdbc', id: item.id, item, name: item.name, destination: destination(live, item), names: namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'sales' }), lend: work => work(service) };
  const vscode = { window: {
    showWarningMessage: async (_text, options) => { assert.equal(options.modal, true); assert.match(options.detail, /Books \[shop\].*sales.stock/); change?.(); return approve; },
    showInformationMessage() {}, showErrorMessage: text => messages.push(text)
  } };
  const transfer = createDataTransfer(vscode, { sources: { ofId: () => source }, withProgress: (_, work) => work(undefined, () => {}),
    execute: async (_, { id, from: [from], to }) => {
      const model = await transfer.answer({ id, action: 'target', from, to, name: 'stock' });
      assert.equal(model.existing, true);
      await transfer.answer({ id, action: 'read', from });
      return { list: [{ from, to: { ...to, existing: true, columns: model.columns.map(c => ({ ...c, from: c.generated ? null : c.name })) } }] };
    }
  });
  const run = () => transfer.importData({ from: [{ kind: 'file', path: file }], to: { source: item.id, schema: 'sales', table: 'stock' } });
  assert.deepEqual(await run(), { state: 'cancelled' });
  assert.deepEqual(calls.splice(0), ['read']);
  approve = 'Import';
  change = () => { target.columns[1].nullable = false; };
  assert.deepEqual(await run(), { state: 'failed' });
  assert.match(messages[0], /changed/);
  assert.equal(calls.at(-1), 'rollback');
  assert.ok(!calls.some(sql => sql.startsWith('insert')));
  change = undefined;
  assert.deepEqual(await run(), { state: 'applied', rows: 1, failed: 0 });
  assert.deepEqual(calls.slice(-2), ["insert into sales.stock (id, title)\nvalues (4, 'O''Brien')", 'commit']);
});
