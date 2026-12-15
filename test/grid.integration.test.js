'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
const { MysqlService } = require('../src/db/mysql');
const configFile = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG || process.env.ROCKETBRAIN_MYSQL_TEST_CONFIG;
let config;
if (configFile) {
  const marker = JSON.parse(fs.readFileSync(path.join(path.dirname(configFile), 'owner.json'), 'utf8'));
  if (!['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(marker.kind)) throw new Error('Grid mutation tests require a marked disposable Rocketbrain fixture.');
  config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  if (config.host !== '127.0.0.1' || config.database !== 'rocketbrain_fixture') throw new Error('Grid tests refuse a non-fixture database.');
}
const live = (name, fn) => test(name, { skip: !config && 'Use integration-db.js or integration-mysql.js run --test test/grid.integration.test.js.' }, fn);
const q = value => String.fromCharCode(96) + value + String.fromCharCode(96);
async function withGrid(fn) {
  const name = 'rb_grid_' + randomUUID().replaceAll('-', '').slice(0, 16);
  const observer = await mysql.createConnection({ ...config, supportBigNumbers: true, bigNumberStrings: true, dateStrings: true });
  const service = new MysqlService(config);
  await observer.query('CREATE TABLE ' + q(name) + ' (id BIGINT UNSIGNED PRIMARY KEY,label VARCHAR(80) NOT NULL,nullable_text TEXT NULL,payload BLOB NULL,json_value JSON NULL,exact_value DECIMAL(24,8) NOT NULL DEFAULT 0,version INT NOT NULL DEFAULT 0,computed INT GENERATED ALWAYS AS (CHAR_LENGTH(label)) STORED) ENGINE=InnoDB');
  await observer.execute('INSERT INTO ' + q(name) + ' (id,label,nullable_text,payload,json_value,exact_value) VALUES (?,?,?,?,?,?),(?,?,?,?,?,?)',
    ['1', 'Alpha', null, Buffer.from([0, 202, 254]), '{"a":1}', '1234567890123456.12345678', '9007199254740993', 'Beta', 'text', Buffer.alloc(0), null, '0.00000000']);
  try { await fn({ service, observer, name }); }
  finally { await service.dispose(); await observer.query('DROP TABLE IF EXISTS ' + q(name)); await observer.end(); }
}
const change = (preview, values, index = 0) => ({ modelId: preview.edit.modelId, updates: [{ rowId: preview.edit.rowIds[index], values }] });

live('LIVE GRID: temporal formatting preserves clean edits and detects microsecond, text and NULL conflicts', () => withGrid(async ({ service, observer, name }) => {
  const table = q(name), stamp = '2026-11-12 00:00:00';
  await observer.query('ALTER TABLE ' + table + ' ADD COLUMN created_at DATETIME(6)');
  await observer.execute('UPDATE ' + table + ' SET created_at=?, nullable_text=? WHERE id=1', [stamp, stamp + '.000000']);
  await service.setReadOnly(false);
  async function review() {
    return service.reviewChangeSet(change(await service.previewTable(name), { label: 'Edited' }));
  }
  assert.equal((await service.applyChangeSet({ reviewId: (await review()).reviewId })).committed, true);
  assert.equal((await observer.query('SELECT label FROM ' + table + ' WHERE id=1'))[0][0].label, 'Edited');
  for (const [column, value] of [['created_at', stamp + '.000001'], ['nullable_text', stamp], ['created_at', null]]) {
    const pending = await review();
    await observer.execute('UPDATE ' + table + ' SET ' + q(column) + '=? WHERE id=1', [value]);
    await assert.rejects(service.applyChangeSet({ reviewId: pending.reviewId }), { code: 'ROCKETBRAIN_GRID_CONFLICT' });
  }
}));

live('LIVE GRID: explicit previews expose edit metadata; arbitrary SQL and readonly mode cannot apply', () => withGrid(async ({ service, name }) => {
  const preview = await service.previewTable(name, { maxRows: 1 });
  assert.equal(preview.edit.canEdit, true, preview.edit.reason);
  assert.equal(preview.rows.length, 1); assert.equal(preview.edit.hasMorePossible, true);
  assert.equal(preview.state.connected, true); assert.equal(preview.state.readOnly, true);
  assert.equal(preview.edit.columns.find(column => column.name === 'id').editable, false);
  assert.equal(preview.edit.columns.find(column => column.name === 'id').insertable, true);
  assert.equal(preview.edit.columns.find(column => column.name === 'computed').insertable, false);
  assert.equal(preview.edit.columns.find(column => column.name === 'json_value').kind, 'json');
  assert.throws(() => service.reviewChangeSet(change(preview, { label: 'no' })), { code: 'ROCKETBRAIN_READ_ONLY' });
  assert.equal((await service.query('SELECT * FROM ' + q(name))).edit, undefined);
}));

live('LIVE GRID: manual apply remains uncommitted, refreshes generated values, rollback/commit invalidate old snapshots', () => withGrid(async ({ service, observer, name }) => {
  await service.setReadOnly(false); await service.setAutocommit(false);
  let preview = await service.previewTable(name);
  let review = service.reviewChangeSet(change(preview, { label: 'Pending value' }));
  let result = await service.applyChangeSet({ reviewId: review.reviewId });
  assert.equal(result.pendingTransaction, true); assert.equal(result.committed, false);
  assert.equal(result.result.rows[0][1], 'Pending value'); assert.equal(result.result.rows[0][7], 13);
  assert.equal((await observer.query('SELECT label FROM ' + q(name) + ' WHERE id=1'))[0][0].label, 'Alpha');
  await service.rollback();
  assert.throws(() => service.reviewChangeSet(change(result.result, { label: 'stale' })), { code: 'ROCKETBRAIN_GRID_STALE' });
  preview = await service.previewTable(name);
  review = service.reviewChangeSet(change(preview, { label: 'Committed' }));
  result = await service.applyChangeSet({ reviewId: review.reviewId });
  await service.commit();
  assert.equal((await observer.query('SELECT label FROM ' + q(name) + ' WHERE id=1'))[0][0].label, 'Committed');
  assert.throws(() => service.reviewChangeSet(change(result.result, { label: 'stale' })), { code: 'ROCKETBRAIN_GRID_STALE' });
}));

live('LIVE GRID: submit and commit persists the reviewed draft and earlier work in the same manual transaction', () => withGrid(async ({ service, observer, name }) => {
  const select = 'SELECT label FROM ' + q(name) + ' ORDER BY id';
  await service.setReadOnly(false);
  let preview = await service.previewTable(name);
  let review = service.reviewChangeSet(change(preview, { label: 'Auto mode refused' }));
  await assert.rejects(service.applyChangeSet({ reviewId: review.reviewId, submitAndCommit: true }), { code: 'ROCKETBRAIN_GRID_TRANSACTION' });

  await service.setAutocommit(false);
  await service.query('UPDATE ' + q(name) + ' SET label=? WHERE id=1', { values: ['Already pending'] });
  preview = await service.previewTable(name);
  review = service.reviewChangeSet(change(preview, { label: 'Ready to commit' }, 1));
  assert.deepEqual((await observer.query(select))[0].map(row => row.label), ['Alpha', 'Beta']);
  const submitted = await service.applyChangeSet({ reviewId: review.reviewId, submitAndCommit: true });
  assert.equal(submitted.committed, true);
  assert.equal(submitted.pendingTransaction, false);
  assert.equal(submitted.state.autocommit, false);
  assert.deepEqual((await observer.query(select))[0].map(row => row.label), ['Already pending', 'Ready to commit']);
  await assert.rejects(service.applyChangeSet({ reviewId: review.reviewId, submitAndCommit: true }), { code: 'ROCKETBRAIN_GRID_STALE' });
}));

live('LIVE GRID: typed NULL/JSON/blob/bigint/decimal updates and inserts survive actual MySQL/MariaDB conversion', () => withGrid(async ({ service, observer, name }) => {
  await service.setReadOnly(false);
  const preview = await service.previewTable(name);
  const review = service.reviewChangeSet({ ...change(preview, {
    nullable_text: { kind: 'null' }, payload: { kind: 'value', text: '0x0000ff' },
    json_value: { kind: 'value', text: 'null' }, exact_value: '9876543210123456.87654321',
  }), inserts: [{ values: { id: '18446744073709551614', label: 'Inserted', nullable_text: 'NULL', payload: '0x', json_value: '{"ko":"한글"}', exact_value: '0.00000001' } }] });
  const result = await service.applyChangeSet({ reviewId: review.reviewId });
  assert.equal(result.committed, true); assert.equal(result.pendingTransaction, false);
  const rows = result.result.rows;
  assert.equal(rows[0][2], null); assert.equal(rows[0][3], '0x0000ff'); assert.equal(rows[0][4], 'null');
  assert.equal(rows[0][5], '9876543210123456.87654321');
  assert.equal(rows.at(-1)[0], '18446744073709551614'); assert.equal(rows.at(-1)[2], 'NULL'); assert.equal(rows.at(-1)[3], '0x');
  assert.deepEqual(JSON.parse(rows.at(-1)[4]), { ko: '한글' });
  assert.equal(String((await observer.query('SELECT COUNT(*) AS n FROM ' + q(name)))[0][0].n), '3');
  await assert.rejects(service.applyChangeSet({ reviewId: review.reviewId }), { code: 'ROCKETBRAIN_GRID_STALE' });
}));

live('LIVE GRID: reviewed SQL expressions evaluate on MySQL/MariaDB and survive recovery rebinding', () => withGrid(async ({ service, observer, name }) => {
  await service.setReadOnly(false);
  const preview = await service.previewTable(name);
  const requested = { modelId: preview.edit.modelId,
    updates: [{ rowId: preview.edit.rowIds[0], values: {
      label: { kind: 'expression', text: "CONCAT(label, '_expr')" },
      exact_value: { kind: 'expression', text: 'DEFAULT' },
      json_value: { kind: 'expression', text: "JSON_OBJECT('a', 2)" }
    } }],
    inserts: [{ values: { id: '3', label: { kind: 'expression', text: "CONCAT('Ins', 'ert')" },
      exact_value: { kind: 'expression', text: '2 * 3' } } }] };
  const first = service.reviewChangeSet(requested);
  assert.match(first.statements[0].sql, /`label`=\(CONCAT\(label, '_expr'\)\)/);
  assert.match(first.statements[0].sql, /`exact_value`=DEFAULT/);
  assert.deepEqual(first.statements[0].parameters, ['1']);
  const saved = await service.captureChangeSetReview({ sessionId: 'default', reviewId: first.reviewId });
  const rebound = await service.rebindChangeSetReview({ sessionId: 'default', modelId: preview.edit.modelId, saved });
  assert.deepEqual(rebound.updates[0].values.label, { kind: 'expression', text: "CONCAT(label, '_expr')" });
  const second = service.reviewChangeSet({ modelId: preview.edit.modelId, ...rebound });
  assert.deepEqual(second.statements, first.statements);
  const applied = await service.applyChangeSet({ reviewId: second.reviewId });
  assert.equal(applied.committed, true);
  const rows = (await observer.query('SELECT id,label,exact_value,json_value FROM ' + q(name) + ' WHERE id IN (1,3) ORDER BY id'))[0];
  assert.equal(rows[0].label, 'Alpha_expr');
  assert.equal(String(rows[0].exact_value), '0.00000000');
  assert.deepEqual(typeof rows[0].json_value === 'string' ? JSON.parse(rows[0].json_value) : rows[0].json_value, { a: 2 });
  assert.equal(rows[1].label, 'Insert');
  assert.equal(String(rows[1].exact_value), '6.00000000');
}));

live('LIVE GRID: independent server update conflicts with the snapshot and savepoint preserves earlier user work', () => withGrid(async ({ service, observer, name }) => {
  await service.setReadOnly(false); await service.setAutocommit(false);
  await service.query('UPDATE transaction_probe SET value_text=? WHERE id=1', { values: ['earlier user work'] });
  const preview = await service.previewTable(name);
  const review = service.reviewChangeSet({ modelId: preview.edit.modelId, updates: [
    { rowId: preview.edit.rowIds[0], values: { label: 'Should rollback' } },
    { rowId: preview.edit.rowIds[1], values: { label: 'Conflict edit' } },
  ] });
  await observer.execute('UPDATE ' + q(name) + ' SET label=? WHERE id=?', ['Other connection', '9007199254740993']);
  await assert.rejects(service.applyChangeSet({ reviewId: review.reviewId }), { code: 'ROCKETBRAIN_GRID_CONFLICT' });
  assert.equal(service.getSessionState().inTransaction, true);
  assert.deepEqual((await service.query('SELECT value_text FROM transaction_probe WHERE id=1')).rows, [['earlier user work']]);
  assert.equal((await observer.query('SELECT label FROM ' + q(name) + ' WHERE id=1'))[0][0].label, 'Alpha');
  assert.equal((await observer.query('SELECT label FROM ' + q(name) + ' WHERE id=9007199254740993'))[0][0].label, 'Other connection');
  await service.rollback();
}));

live('LIVE GRID: later insert failure rolls back all updates from the apply and preserves earlier transaction data', () => withGrid(async ({ service, observer, name }) => {
  await service.setReadOnly(false); await service.setAutocommit(false);
  await service.query('UPDATE transaction_probe SET value_text=? WHERE id=1', { values: ['preserved'] });
  const preview = await service.previewTable(name);
  const review = service.reviewChangeSet({ ...change(preview, { label: 'Must rollback' }), inserts: [{ values: { id: '1', label: 'Duplicate' } }] });
  await assert.rejects(service.applyChangeSet({ reviewId: review.reviewId, submitAndCommit: true }), { code: 'ER_DUP_ENTRY' });
  assert.deepEqual((await service.query('SELECT label FROM ' + q(name) + ' WHERE id=1')).rows, [['Alpha']]);
  assert.deepEqual((await service.query('SELECT value_text FROM transaction_probe WHERE id=1')).rows, [['preserved']]);
  assert.notEqual((await observer.query('SELECT value_text FROM transaction_probe WHERE id=1'))[0][0].value_text, 'preserved');
  assert.equal((await observer.query('SELECT label FROM ' + q(name) + ' WHERE id=1'))[0][0].label, 'Alpha');
  await service.rollback();
}));

live('LIVE GRID: delete uses the private PK snapshot and a deleted server row is a conflict', () => withGrid(async ({ service, observer, name }) => {
  await service.setReadOnly(false);
  let preview = await service.previewTable(name);
  let review = service.reviewChangeSet({ modelId: preview.edit.modelId, deletes: [preview.edit.rowIds[1]] });
  let applied = await service.applyChangeSet({ reviewId: review.reviewId });
  assert.equal(applied.committed, true); assert.equal(applied.result.rows.length, 1);
  preview = applied.result;
  review = service.reviewChangeSet({ modelId: preview.edit.modelId, deletes: [preview.edit.rowIds[0]] });
  await observer.query('DELETE FROM ' + q(name) + ' WHERE id=1');
  await assert.rejects(service.applyChangeSet({ reviewId: review.reviewId }), { code: 'ROCKETBRAIN_GRID_CONFLICT' });
}));

live('LIVE GRID: schema changes racing before metadata-lock acquisition are detected before any DML', () => withGrid(async ({ service, observer, name }) => {
  await service.setReadOnly(false);
  const preview = await service.previewTable(name), review = service.reviewChangeSet(change(preview, { label: 'No write' }));
  const definition = service._editor.definition.bind(service._editor);
  let injected = false;
  service._editor.definition = async table => {
    const result = await definition(table);
    if (!injected) { injected = true; await observer.query('ALTER TABLE ' + q(name) + ' ADD extra_column int NULL'); }
    return result;
  };
  await assert.rejects(service.applyChangeSet({ reviewId: review.reviewId }), { code: 'ROCKETBRAIN_GRID_SCHEMA_CHANGED' });
  assert.equal((await observer.query('SELECT label FROM ' + q(name) + ' WHERE id=1'))[0][0].label, 'Alpha');
  assert.equal(service.getSessionState().inTransaction, false);
}));

live('LIVE GRID: trigger-bearing tables and views remain structurally readonly', () => withGrid(async ({ service, observer, name }) => {
  const trigger = name + '_trigger';
  await observer.query('CREATE TRIGGER ' + q(trigger) + ' BEFORE UPDATE ON ' + q(name) + ' FOR EACH ROW SET NEW.version=OLD.version+1');
  const preview = await service.previewTable(name);
  assert.equal(preview.edit.canEdit, false); assert.match(preview.edit.reason, /triggers/i);
  const view = await service.previewTable('active_people');
  assert.equal(view.edit.canEdit, false); assert.match(view.edit.reason, /Views/);
}));

live('LIVE GRID: refresh failure after mutation rolls back before commit and keeps the session usable', () => withGrid(async ({ service, observer, name }) => {
  await service.setReadOnly(false);
  const preview = await service.previewTable(name), review = service.reviewChangeSet(change(preview, { label: 'Must not commit' }));
  const originalPreview = service._editor._preview;
  service._editor._preview = async () => { throw Object.assign(new Error('Injected refresh failure'), { code: 'ROCKETBRAIN_TEST_REFRESH' }); };
  try { await assert.rejects(service.applyChangeSet({ reviewId: review.reviewId }), { code: 'ROCKETBRAIN_TEST_REFRESH' }); }
  finally { service._editor._preview = originalPreview; }
  assert.equal(service.getSessionState().connected, true); assert.equal(service.getSessionState().inTransaction, false);
  assert.equal((await observer.query('SELECT label FROM ' + q(name) + ' WHERE id=1'))[0][0].label, 'Alpha');
  assert.equal((await service.previewTable(name)).rows[0][1], 'Alpha');
}));

live('LIVE GRID: a console result is changed as one unit, in automatic and in manual mode', () => withGrid(async ({ service, observer, name }) => {
  const { LiveGrid } = require('../src/live-grid');
  const { ResultsView } = require('../src/results');
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts) }, commands: { executeCommand: async () => {} }, window: {}, workspace: { isTrusted: true } };
  let grid;
  const results = new ResultsView(vscode, { extensionUri: '/virtual', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, { editAction: (id, message) => grid.handle(id, message), resultPaged: id => grid.rebind(id) });
  grid = new LiveGrid({ results, withSession: (id, action) => action(id, service), ask: async () => true });
  await service.openSession('grid', { readOnly: false });
  const open = async (sql, sessionId = 'grid') => {
    const console = { service, sessionId, dialect: 'mariadb', sql, current() {} };
    const id = results.begin(sql, 'fixture', { readOnly: false, fetchPage: async (skipRows, maxRows) => { const page = await service.query(sql, { sessionId, skipRows, maxRows }); await grid.describe(console, page); return page; } });
    const result = await service.query(sql, { sessionId, maxRows: 500 });
    await grid.describe(console, result);
    results.finish(id, result);
    grid.bind(id, console);
    return results.history.find(record => record.id === id);
  };
  const submit = (record, changes) => grid.handle(record.id, { type: 'submitChanges', requestId: 'r', draftRevision: 1, changes: { updates: [], inserts: [], deletes: [], ...changes } });
  const labels = async () => (await observer.query('SELECT id, label FROM ' + q(name) + ' ORDER BY id'))[0].map(row => row.id + ' ' + row.label);
  const text = value => ({ kind: 'value', text: value });

  const record = await open('select id, label, nullable_text, exact_value from ' + q(name) + ' order by id'), [one, two] = record.result.edit.rowIds;
  assert.equal(record.result.edit.canEdit, true);
  assert.deepEqual(record.result.edit.columns.map(column => [column.name, column.primaryKey, column.nullable]), [['id', true, false], ['label', false, false], ['nullable_text', false, true], ['exact_value', false, false]]);
  await submit(record, { updates: [{ rowId: one, values: { label: text("O'Neil \\ x"), nullable_text: text('') } }], deletes: [two], inserts: [{ values: { id: text('7'), label: text('Seven'), exact_value: text('7.5') } }] });
  assert.equal(record.gridError, undefined);
  assert.deepEqual(await labels(), ["1 O'Neil \\ x", '7 Seven']);
  assert.equal(record.result.rows.length, 2);

  // The value a row already has counts as one changed row, as it does in DataGrip.
  await submit(record, { updates: [{ rowId: record.result.edit.rowIds[1], values: { label: text('Seven') } }] });
  assert.equal(record.gridError, undefined);

  // The second statement fails, so the first one is taken back.
  await submit(record, { updates: [{ rowId: record.result.edit.rowIds[0], values: { label: text('Changed') } }], inserts: [{ values: { id: text('7'), label: text('Again'), exact_value: text('1') } }] });
  assert.match(record.gridError.message, /Duplicate entry/u);
  assert.equal(record.gridError.rows[0].kind, 'insert');
  assert.deepEqual(await labels(), ["1 O'Neil \\ x", '7 Seven']);
  assert.equal(service.getSessionState('grid').inTransaction, false);

  await service.setAutocommit(false, { sessionId: 'grid' });
  const manual = await open('select * from ' + q(name) + ' order by id');
  await submit(manual, { updates: [{ rowId: manual.result.edit.rowIds[0], values: { label: text('Waiting') } }] });
  assert.equal(manual.gridError, undefined);
  assert.equal(service.getSessionState('grid').inTransaction, true);
  assert.deepEqual(await labels(), ["1 O'Neil \\ x", '7 Seven']);
  await submit(manual, { inserts: [{ values: { id: text('7'), label: text('Again'), exact_value: text('1') } }] });
  assert.match(manual.gridError.message, /Duplicate entry/u);
  assert.equal(manual.result.rows[0][1], 'Waiting');
  await service.commit({ sessionId: 'grid' });
  assert.deepEqual(await labels(), ['1 Waiting', '7 Seven']);
}));

live('LIVE TABLE: the tab of a table pages, sorts, edits and follows foreign keys', () => withGrid(async ({ service, observer, name }) => {
  const { LiveGrid } = require('../src/live-grid'), { LiveTables } = require('../src/live-table');
  const { MysqlTables } = require('../src/db/live/mysql-tables'), { ResultsView } = require('../src/results');
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts) }, ViewColumn: { Active: -1 }, commands: { executeCommand: async () => {} }, workspace: { isTrusted: true },
    window: { createWebviewPanel: (_type, title) => ({ title, active: true, visible: true, reveal() {}, dispose() {}, onDidDispose: () => ({ dispose() {} }), onDidChangeViewState: () => ({ dispose() {} }),
      webview: { html: '', cspSource: 'x', asWebviewUri: uri => uri, onDidReceiveMessage: () => ({ dispose() {} }), postMessage: async () => {} } }) } };
  let grid, tables;
  const results = new ResultsView(vscode, { extensionUri: '/virtual', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, { editAction: (id, message) => tables.handle(id, message), resultPaged: id => tables.paged(id) });
  grid = new LiveGrid({ results, withSession: () => { throw Error('A table has its own session.'); }, ask: async () => true });
  tables = new LiveTables({ results, grid, pageSize: () => 2 });
  const sessions = new MysqlTables(), child = name + '_child', { database } = service.getSessionState();
  const show = (object, where) => tables.open({ key: object.name, source: { id: 's1', name: 'fixture' }, table: object.name, schema: object.schema ?? database, kind: 'table', dialect: 'mysql', where, openRelated: show, createService: () => sessions.service(service) });
  const open = async object => { const id = await show(object); return results.history.find(record => record.id === id); };
  const text = value => ({ kind: 'value', text: value });
  await observer.query('CREATE TABLE ' + q(child) + '(id INT PRIMARY KEY, parent_id BIGINT UNSIGNED, note VARCHAR(9), CONSTRAINT ' + q(child + '_fk') + ' FOREIGN KEY(parent_id) REFERENCES ' + q(name) + '(id)) ENGINE=InnoDB');
  try {
    await observer.query('INSERT INTO ' + q(name) + " (id, label) VALUES (2, 'Two')");
    await observer.query('INSERT INTO ' + q(child) + ' (id, parent_id) VALUES (1, 1), (2, 9007199254740993), (3, 1), (4, NULL)');
    const record = await open({ name: child });
    assert.equal(record.state, 'done', record.error);
    assert.deepEqual([record.sql, record.result.rows.length, record.result.truncated], ['SELECT t.*\nFROM ' + child + ' t\nLIMIT 3', 2, true]);
    assert.deepEqual(record.result.edit.columns.map(column => [column.name, column.primaryKey, column.foreignKey]), [['id', true, false], ['parent_id', false, true], ['note', false, false]]);
    await results.fetchResultPage(record, 2, 2);
    assert.deepEqual([record.result.rows.map(row => Number(row[0])), record.result.totalRowCount], [[3, 4], 4]);
    await tables.handle(record.id, { type: 'queryTable', where: 'parent_id = 1', order: 'id DESC' });
    assert.deepEqual(record.result.rows.map(row => Number(row[0])), [3, 1]);

    await tables.handle(record.id, { type: 'setTransactionMode', mode: 'manual' });
    await tables.handle(record.id, { type: 'submitChanges', requestId: 'r', draftRevision: 1, changes: { updates: [{ rowId: record.result.edit.rowIds[0], values: { parent_id: text('2') } }], inserts: [], deletes: [] } });
    assert.equal(record.gridError, undefined);
    assert.equal((await observer.query('SELECT parent_id FROM ' + q(child) + ' WHERE id=3'))[0][0].parent_id, '1', 'nobody else sees it before Commit');
    await tables.handle(record.id, { type: 'commitChanges' });
    assert.equal((await observer.query('SELECT parent_id FROM ' + q(child) + ' WHERE id=3'))[0][0].parent_id, '2');

    await tables.handle(record.id, { type: 'queryTable', where: 'id = 1', order: '' });
    assert.equal(await grid.related(record.id, { modelId: record.result.edit.modelId, column: 1, rowIds: record.result.edit.rowIds }), undefined);
    const parent = results.history.find(item => item.tableKey === name);
    assert.deepEqual([parent.tableQuery.where, parent.result.rows.map(row => Number(row[0]))], ['id = 1', [1]]);
    await grid.related(parent.id, { modelId: parent.result.edit.modelId, column: 0, rowIds: parent.result.edit.rowIds });
    assert.equal(record.tableQuery.where, 'parent_id = 1');
    await tables.handle(record.id, { type: 'queryTable', where: 'id = 2', order: '' });
    await grid.related(record.id, { modelId: record.result.edit.modelId, column: 1, rowIds: record.result.edit.rowIds });
    assert.deepEqual([parent.tableQuery.where, parent.result.rows.map(row => row[1])], ['id = 9007199254740993', ['Beta']], 'a large number keeps all its digits');

    // A cancelled or lost connection comes back with the next read.
    await service.cancel([...service._sessions.keys()].find(id => id.startsWith('live-table-')));
    await tables.handle(record.id, { type: 'queryTable', where: '', order: '' });
    assert.deepEqual([record.gridError, record.result.rows.length], [undefined, 2]);
    await tables.handle(record.id, { type: 'queryTable', where: 'nothing = 1', order: '' });
    assert.match(record.gridError.message, /Unknown column/u);
  } finally {
    await tables.dispose();
    await observer.query('DROP TABLE ' + q(child));
  }
  assert.deepEqual([...service._sessions.keys()].filter(id => id.startsWith('live-table-')), [], 'a closed table leaves no session');
}));
