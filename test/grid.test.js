'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { TableEditor, typedCell, columnKind, columnDefinition, equalRows, normalizedCreate, sqlExpression } = require('../src/db/grid');
const column = (kind, type, extra = {}) => ({ name: 'value', kind, type, nullable: true, ...extra });
test('typed grid edits retain exact decimal/bigint, NULL vs JSON null and bytes without JS numeric conversion', () => {
  assert.equal(typedCell({ kind: 'value', text: '18446744073709551615' }, column('integer', 'bigint unsigned')).parameter, '18446744073709551615');
  assert.equal(typedCell('1234567890123456.12345678', column('decimal', 'decimal(24,8)')).parameter, '1234567890123456.12345678');
  assert.equal(typedCell({ kind: 'null' }, column('json', 'json')).parameter, null);
  assert.equal(typedCell({ kind: 'value', text: 'null' }, column('json', 'json')).parameter, 'null');
  assert.deepEqual(typedCell('0x00CAFEff', column('binary', 'blob')).parameter, Buffer.from([0, 202, 254, 255]));
  assert.deepEqual(typedCell('0x', column('binary', 'blob')).parameter, Buffer.alloc(0));
});

test('SQL expression cells keep a single bounded expression under either MySQL quote mode', () => {
  for (const expression of ['NOW()', 'NULL', 'DEFAULT', "CONCAT('a; b', label)",
    '(SELECT MAX(id) + 1 FROM other_table)', "JSON_OBJECT('name', 'it''s safe')"]) {
    assert.equal(sqlExpression({ kind: 'expression', text: '  ' + expression + '  ' }), expression);
  }
  for (const expression of [' ', '1; DELETE FROM t', '1 /* injected */', '1 # comment',
    '1 -- comment', 'COALESCE(?, 1)', "'unterminated", 'NOW())', '(NOW()',
    "'backslash\\'; DELETE FROM t", 'x'.repeat(8193), '1\u0000+2']) {
    assert.throws(() => sqlExpression({ kind: 'expression', text: expression }),
      { code: 'ROCKETBRAIN_GRID_EXPRESSION' });
  }
  assert.throws(() => sqlExpression({ kind: 'expression', text: 'NOW()', sql: 'DROP TABLE t' }),
    { code: 'ROCKETBRAIN_GRID_EXPRESSION' });
});

test('review places SQL expressions only at UPDATE and INSERT value positions and retains exact preview', () => {
  const state = { id: 's', readOnly: false, connectionId: 7 };
  const editor = new TableEditor({ _options: { database: 'app' }, _session: () => state });
  editor.models.set('m', { modelId: 'm', sessionId: 's', connectionId: 7, canEdit: true,
    created: Date.now(), definition: { name: 't', columns: [
      { name: 'id', kind: 'integer', type: 'int', primaryKey: true, editable: false,
        insertable: true, nullable: false, required: true },
      { name: 'label', kind: 'text', type: 'varchar(100)', editable: true,
        insertable: true, nullable: true }
    ] }, rows: new Map([['row', ['1', 'old']]]) });
  const review = editor.reviewChangeSet({ sessionId: 's', modelId: 'm',
    updates: [{ rowId: 'row', values: { label: { kind: 'expression', text: "CONCAT(label, '_done')" } } }],
    inserts: [{ values: { id: '2', label: { kind: 'expression', text: "CONCAT('new', '_row')" } } }] });
  assert.match(review.statements[0].sql, /SET `label`=\(CONCAT\(label, '_done'\)\) WHERE/);
  assert.deepEqual(review.statements[0].parameters, ['1']);
  assert.match(review.statements[1].sql, /VALUES \(\?,\(CONCAT\('new', '_row'\)\)\)$/);
  assert.deepEqual(review.statements[1].parameters, ['2']);
  assert.deepEqual(editor.reviews.get(review.reviewId).operations[0].values.label,
    { kind: 'expression', text: "CONCAT(label, '_done')" });
  assert.throws(() => editor.reviewChangeSet({ sessionId: 's', modelId: 'm',
    updates: [{ rowId: 'row', values: { label: { kind: 'expression', text: '1; DELETE FROM t' } } }] }),
  { code: 'ROCKETBRAIN_GRID_EXPRESSION' });
});
test('typed edit validation rejects overflow, precision loss, malformed bytes/JSON, forbidden NULL and ambiguous input', () => {
  for (const [value, definition] of [
    ['18446744073709551616', column('integer', 'bigint unsigned')], ['-1', column('integer', 'bigint unsigned')],
    ['128', column('integer', 'tinyint')], ['0.000000001', column('decimal', 'decimal(24,8)')],
    ['12345678901234567.00000000', column('decimal', 'decimal(24,8)')], ['0xabc', column('binary', 'blob')],
    ['{bad}', column('json', 'json')], [null, column('text', 'varchar(20)', { nullable: false })],
    [123, column('integer', 'int')], ['Infinity', column('float', 'double')], ['x'.repeat(128 * 1024 + 1), column('text', 'longtext')],
  ]) assert.throws(() => typedCell(value, definition), { code: 'ROCKETBRAIN_GRID_VALUE' });
});
test('generated, auto-increment and primary-key columns expose separate update/insert capabilities', () => {
  assert.deepEqual(columnDefinition(['id', 'bigint', 'NO', null, 'PRI', 'auto_increment', '']), {
    name: 'id', type: 'bigint', kind: 'integer', nullable: false, defaultValue: null, primaryKey: true, generated: false, autoIncrement: true, editable: false, insertable: false, required: false,
    extra: 'auto_increment', generationExpression: '', charset: null, collation: null,
  });
  const pk = columnDefinition(['id', 'bigint', 'NO', null, 'PRI', '', '']);
  assert.equal(pk.editable, false); assert.equal(pk.insertable, true); assert.equal(pk.required, true);
  const generated = columnDefinition(['computed', 'int', 'YES', null, '', 'STORED GENERATED', 'length(label)']);
  assert.equal(generated.editable, false); assert.equal(generated.insertable, false);
  assert.equal(columnKind('geometry'), 'unsupported');
});
test('catalog fingerprint ignores only the live AUTO_INCREMENT counter while keeping generated expressions and quoted defaults exact', () => {
  const a = "CREATE TABLE t (id bigint AUTO_INCREMENT, label varchar(30) DEFAULT 'AUTO_INCREMENT=8') ENGINE=InnoDB AUTO_INCREMENT=3";
  const b = "CREATE TABLE t (id bigint AUTO_INCREMENT, label varchar(30) DEFAULT 'AUTO_INCREMENT=8') ENGINE=InnoDB AUTO_INCREMENT=99";
  assert.equal(normalizedCreate(a), normalizedCreate(b));
  assert.notEqual(normalizedCreate(a), normalizedCreate(b.replace("'AUTO_INCREMENT=8'", "'AUTO_INCREMENT=9'")));
  assert.notEqual(normalizedCreate('CREATE TABLE t(x int AS(length(label)))'), normalizedCreate('CREATE TABLE t(x int AS(length(label)+1))'));
});
test('review generates SQL from private metadata/snapshot, rejects forged identities, duplicate rows and read-only columns', () => {
  const state = { id: 's', readOnly: false, connectionId: 7 };
  const editor = new TableEditor({ _options: { database: 'app' }, _session: id => { assert.equal(id, 's'); return state; } });
  const model = { modelId: 'm', sessionId: 's', connectionId: 7, canEdit: true, created: Date.now(), definition: { name: 't', columns: [
    { name: 'id', kind: 'integer', type: 'bigint', primaryKey: true, editable: false, insertable: true, nullable: false, required: true },
    { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, insertable: true, nullable: true },
  ] }, rows: new Map([['row', ['9007199254740993', 'old']]]) };
  editor.models.set('m', model);
  const hostile = "'; DELETE FROM t; --";
  const reviewed = editor.reviewChangeSet({ sessionId: 's', modelId: 'm', updates: [{ rowId: 'row', values: { label: hostile } }], table: 'untrusted_table', sql: 'DROP TABLE app' });
  assert.equal(reviewed.statements.length, 1); assert.ok(!reviewed.statements[0].sql.includes(hostile));
  assert.deepEqual(reviewed.statements[0].parameters, [hostile, '9007199254740993']);
  assert.ok(reviewed.statements[0].sql.includes('UPDATE ' + String.fromCharCode(96) + 'app'));
  const defaults = editor.reviewChangeSet({ sessionId: 's', modelId: 'm',
    updates: [{ rowId: 'row', values: { label: { kind: 'default' } } }],
    inserts: [{ values: { id: '2', label: { kind: 'default' } } }] });
  assert.match(defaults.statements[0].sql, /=DEFAULT WHERE/);
  assert.deepEqual(defaults.statements[0].parameters, ['9007199254740993']);
  assert.match(defaults.statements[1].sql, /VALUES \(\?,DEFAULT\)$/);
  assert.deepEqual(defaults.statements[1].parameters, ['2']);
  assert.throws(() => editor.reviewChangeSet({ sessionId: 's', modelId: 'm', inserts: [{ values: { id: { kind: 'default' } } }] }),
    { code: 'ROCKETBRAIN_GRID_VALUE' });
  assert.throws(() => editor.reviewChangeSet({ sessionId: 's', modelId: 'm', updates: [
    { rowId: 'row', values: { label: { kind: 'default', text: hostile } } }
  ] }), { code: 'ROCKETBRAIN_GRID_VALUE' });
  assert.throws(() => editor.reviewChangeSet({ sessionId: 's', modelId: 'm', updates: [{ rowId: 'forged', values: { label: 'x' } }] }), { code: 'ROCKETBRAIN_GRID_ROW' });
  assert.throws(() => editor.reviewChangeSet({ sessionId: 's', modelId: 'm', updates: [{ rowId: 'row', values: { id: '3' } }] }), { code: 'ROCKETBRAIN_GRID_COLUMN' });
  assert.throws(() => editor.reviewChangeSet({ sessionId: 's', modelId: 'm', deletes: ['row', 'row'] }), { code: 'ROCKETBRAIN_GRID_ROW' });
  state.readOnly = true;
  assert.throws(() => editor.reviewChangeSet({ sessionId: 's', modelId: 'm', deletes: ['row'] }), { code: 'ROCKETBRAIN_READ_ONLY' });
  assert.equal(equalRows([null, '0x00', '1'], [null, '0x00', 1]), false);
});
test('row conflicts compare temporal precision across the text and prepared protocols', () => {
  const stamp = '2026-11-12 00:00:00';
  for (const type of ['datetime(6)', 'timestamp(3)']) {
    assert.equal(equalRows([stamp + '.000'], [stamp], [{ type }]), true);
    assert.equal(equalRows([stamp + '.123000'], [stamp + '.123'], [{ type }]), true);
    assert.equal(equalRows([stamp + '.123001'], [stamp + '.123'], [{ type }]), false);
    assert.equal(equalRows([null], [stamp], [{ type }]), false);
  }
  assert.equal(equalRows(['-120:03:02.010000'], ['-120:03:02.01'], [{ type: 'time(6)' }]), true);
  assert.equal(equalRows([stamp], [stamp + '.000000'], [{ type: 'varchar(80)' }]), false);
  assert.equal(equalRows([stamp], [stamp + '.000000']), false);
});
test('host-retained snapshot survives hours while released and ordinary snapshots expire; reviews can be renewed', t => {
  const now = 1700000000000;
  t.mock.method(Date, 'now', () => now);
  const state = { id: 's', readOnly: false, connectionId: 7, connected: true, needsReconnect: false };
  const editor = new TableEditor({ _options: { database: 'app' }, _session: () => state });
  const model = id => ({ modelId: id, sessionId: 's', connectionId: 7, canEdit: true, created: now, definition: { name: 't', columns: [
    { name: 'id', kind: 'integer', type: 'int', primaryKey: true, editable: false, insertable: true, nullable: false, required: true },
    { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, insertable: true, nullable: true },
  ] }, rows: new Map([['row', [1, 'original']]]) });
  editor.models.set('kept', model('kept')); editor.models.set('ordinary', model('ordinary'));
  assert.deepEqual(editor.retainTableSnapshot({ sessionId: 's', modelId: 'kept' }), { sessionId: 's', modelId: 'kept', retained: true });
  const changes = { sessionId: 's', modelId: 'kept', updates: [{ rowId: 'row', values: { label: 'draft' } }] };
  const first = editor.reviewChangeSet(changes);
  Date.now.mock.mockImplementation(() => now + 3 * 60 * 60 * 1000);
  editor._prune();
  assert.equal(editor.models.has('kept'), true); assert.equal(editor.models.has('ordinary'), false);
  assert.equal(editor.reviews.has(first.reviewId), false);
  const second = editor.reviewChangeSet(changes);
  assert.ok(second.reviewId); assert.notEqual(second.reviewId, first.reviewId);
  assert.equal(editor.releaseTableSnapshot({ sessionId: 'other', modelId: 'kept' }), false);
  assert.equal(editor.models.has('kept'), true);
  assert.equal(editor.releaseTableSnapshot({ sessionId: 's', modelId: 'kept' }), true);
  assert.equal(editor.models.has('kept'), false);
});
test('retention is connection-bound, bounded and cannot prevent invalidation or capacity eviction of ordinary models', t => {
  const now = 1700000000000;
  t.mock.method(Date, 'now', () => now);
  const state = { id: 's', connectionId: 7, connected: true, needsReconnect: false };
  const editor = new TableEditor({ _session: () => state });
  for (let i = 0; i < 17; i++) editor.models.set(String(i), { modelId: String(i), sessionId: 's', connectionId: 7, created: now });
  for (let i = 0; i < 16; i++) editor.retainTableSnapshot({ sessionId: 's', modelId: String(i) });
  assert.doesNotThrow(() => editor.retainTableSnapshot({ sessionId: 's', modelId: '0' }));
  assert.throws(() => editor.retainTableSnapshot({ sessionId: 's', modelId: '16' }), { code: 'ROCKETBRAIN_GRID_RETENTION_LIMIT' });
  for (let i = 17; i < 60; i++) editor.models.set(String(i), { modelId: String(i), sessionId: 's', connectionId: 7, created: now });
  editor._prune(); assert.equal(editor.models.size, 40);
  for (let i = 0; i < 16; i++) assert.equal(editor.models.has(String(i)), true);
  state.connectionId = 8;
  assert.throws(() => editor.retainTableSnapshot({ sessionId: 's', modelId: '0' }), { code: 'ROCKETBRAIN_GRID_STALE' });
  assert.equal(editor.releaseTableSnapshot({ sessionId: 's', modelId: '0' }), false);
  editor.invalidate('s'); assert.equal(editor.models.size, 0);
  editor.db._session = () => { throw new Error('closed'); };
  assert.equal(editor.releaseTableSnapshot({ sessionId: 's', modelId: '0' }), false);
});
