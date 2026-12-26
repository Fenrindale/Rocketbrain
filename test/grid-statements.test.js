'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gridStatements, kindOf, literal, previewText, quoteName, writable } = require('../src/db/grid-statements');

const crate = { dialect: 'sqlite', name: 'crate', keySize: 1, rowIds: ['a', 'b', 'c'], rows: [['1', 'keep'], ['2', 'fresh'], ['3', null]],
  columns: [{ name: 'id', type: 'INTEGER', kind: 'integer', primaryKey: true }, { name: 'label', type: 'TEXT', kind: 'text' }] };

test('deleted, changed and new rows become one statement each, in that order', () => {
  const statements = gridStatements(crate, { updates: [{ rowId: 'a', values: { label: "it's" } }], inserts: [{ values: { label: 'new' } }], deletes: ['b'] });
  assert.equal(previewText(statements), "DELETE\nFROM crate\nWHERE id = 2;\n\nUPDATE crate\nSET label = 'it''s'\nWHERE id = 1;\n\nINSERT INTO crate (id, label)\nVALUES (null, 'new');\n\n");
  assert.deepEqual(statements.map(({ kind, rowId, insert, line }) => ({ kind, rowId, insert, line })), [
    { kind: 'delete', rowId: 'b', insert: undefined, line: 'DELETE FROM crate WHERE id = 2' },
    { kind: 'update', rowId: 'a', insert: undefined, line: "UPDATE crate SET label = 'it''s' WHERE id = 1" },
    { kind: 'insert', rowId: undefined, insert: 0, line: "INSERT INTO crate (id, label) VALUES (null, 'new')" }]);
});

test('several changed columns stand under each other with their signs in one line', () => {
  const [{ sql, line }] = gridStatements(crate, { updates: [{ rowId: 'a', values: { id: '7', label: { kind: 'null' } } }] });
  assert.equal(sql, 'UPDATE crate\nSET id    = 7,\n    label = null\nWHERE id = 1');
  assert.equal(line, 'UPDATE crate SET id = 7, label = null WHERE id = 1');
});

test('a row without its whole key is found by every column of the result', () => {
  const loose = { ...crate, columns: crate.columns.map(column => ({ ...column, primaryKey: false })) };
  assert.equal(gridStatements(loose, { deletes: ['c'] })[0].sql, 'DELETE\nFROM crate\nWHERE id = 3\n  AND label IS NULL');
  assert.equal(gridStatements({ ...crate, keySize: 2 }, { deletes: ['a'] })[0].line, "DELETE FROM crate WHERE id = 1 AND label = 'keep'");
});

test('a new row leaves generated and default columns to the server', () => {
  const columns = [{ name: 'id', kind: 'integer', autoIncrement: true, primaryKey: true }, { name: 'a', kind: 'integer', defaultValue: '5' }, { name: 'b', kind: 'text' }];
  const target = { dialect: 'mysql', name: 'defs', columns, rowIds: [], rows: [] };
  assert.equal(gridStatements(target, { inserts: [{ values: {} }] })[0].line, 'INSERT INTO defs (b) VALUES (null)');
  assert.equal(gridStatements(target, { inserts: [{ values: { a: '6', b: { kind: 'expression', text: ' upper(\'x\') ' } } }] })[0].line, "INSERT INTO defs (a, b) VALUES (6, upper('x'))");
  assert.equal(gridStatements({ ...target, columns: columns.slice(0, 2) }, { inserts: [{}] })[0].line, 'INSERT INTO defs () VALUES ()');
  assert.equal(gridStatements({ ...target, dialect: 'postgresql', columns: columns.slice(0, 2) }, { inserts: [{}] })[0].line, 'INSERT INTO defs DEFAULT VALUES');
});

test('a number typed into a SQLite column without a type is a number, and a copied text stays the text it is', () => {
  const target = { dialect: 'sqlite', name: 'loose', keySize: 1, rowIds: ['a', 'b'], rows: [['1', '7'], ['2', '1.10']], columns: [{ name: 'id', type: 'INTEGER', kind: 'integer', primaryKey: true }, { name: 'free', type: '', kind: 'decimal' }] };
  const set = text => /free = (.*) WHERE/u.exec(gridStatements(target, { updates: [{ rowId: 'a', values: { free: { kind: 'value', text } } }] })[0].line)[1];
  assert.deepEqual(['2.50', '3.00', '0.0', '-0.50', '12', '7'].map(set), ['2.50', '3.00', '0.0', '-0.50', '12', '7']);
  assert.deepEqual(['007', '+5', '1.', '-0', '12345678901234567890', '0.12345678901234567', 'v2.50'].map(set), ["'007'", "'+5'", "'1.'", "'-0'", "'12345678901234567890'", "'0.12345678901234567'", "'v2.50'"]);
  const long = `0.${'0'.repeat(200000)}x`; assert.equal(set(long), `'${long}'`);
  // Clone Row writes the text of the other row.
  assert.equal(set('1.10'), "'1.10'");
  assert.equal(gridStatements(target, { inserts: [{ values: { id: { kind: 'default' }, free: { kind: 'value', text: '1.10' } } }] })[0].line, "INSERT INTO loose (free) VALUES ('1.10')");
});

test('names are quoted only where the engine needs it', () => {
  assert.equal(quoteName('crate', 'sqlite'), 'crate');
  assert.equal(quoteName('order', 'mysql'), '`order`');
  assert.equal(quoteName('a`b', 'mariadb'), '`a``b`');
  // Only there a backslash would take the closing mark into the name.
  assert.deepEqual(['clickhouse', 'postgresql', 'sqlserver'].map(dialect => quoteName('a"\\', dialect)), ['"a""\\\\"', '"a""\\"', '[a"\\]']);
  assert.equal(quoteName('Crate', 'postgresql'), '"Crate"');
  assert.equal(quoteName('CRATE', 'oracle'), 'CRATE');
  assert.equal(quoteName('crate', 'h2'), '"crate"');
  assert.equal(quoteName('two words', 'sqlserver'), '[two words]');
});

test('values are written as their column and engine read them', () => {
  const of = (kind, dialect, text, type = kind) => literal(text, { name: 'x', kind, type }, dialect);
  assert.equal(of('integer', 'mysql', '42'), '42');
  assert.equal(of('integer', 'mysql', 'many'), "'many'");
  assert.equal(of('text', 'mysql', 'a\\b'), "'a\\\\b'");
  assert.equal(of('text', 'postgresql', 'a\\b'), "'a\\b'");
  assert.equal(of('text', 'sqlserver', '값'), "N'값'");
  assert.equal(of('binary', 'mysql', '0x0aFF'), '0x0aFF');
  assert.equal(of('binary', 'sqlite', '0x0aFF'), "X'0aFF'");
  assert.equal(of('binary', 'postgresql', '0x0a'), "'\\x0a'");
  assert.equal(of('boolean', 'h2', 'TRUE'), 'true');
  assert.equal(of('boolean', 'sqlserver', 'true'), '1');
  assert.equal(of('datetime', 'oracle', '2026-12-16 08:00:00'), "TIMESTAMP '2026-12-16 08:00:00'");
  assert.equal(literal('5', { name: 'x', kind: 'text', type: '' }, 'sqlite'), '5');
  // The kind of a column without a type is only what its first value tells.
  for (const kind of ['text', 'decimal', 'integer', 'float']) {
    for (const number of ['0', '-12', '0.5', '5.0', '1e+300', '1e+21', '2.5e-07', '5e-324', '9223372036854775807', '-9223372036854775808']) assert.equal(literal(number, { name: 'x', kind, type: '' }, 'sqlite'), number);
    for (const text of ['007', '+5', '1.', '.5', '-', '1e5', '1.10', '2.500', '-0', '9223372036854775808', '12345678901234567890', '0.12345678901234567', '1e+400']) assert.equal(literal(text, { name: 'x', kind, type: '' }, 'sqlite'), `'${text}'`, `no number of SQLite looks like this: ${text} (${kind})`);
  }
  assert.equal(literal('1.10', { name: 'x', kind: 'decimal', type: 'NUMERIC' }, 'sqlite'), '1.10');
  assert.equal(literal('0x0a', { name: 'x', kind: 'text', type: 'TEXT' }, 'sqlite'), "'0x0a'");
});

test('column types are told apart', () => {
  for (const [type, kind] of Object.entries({ 'int unsigned': 'integer', BIGINT: 'integer', 'decimal(10,2)': 'decimal', NUMBER: 'decimal', 'double precision': 'float', 'varchar(20)': 'text', bytea: 'binary',
    'RAW(16)': 'binary', bool: 'boolean', 'timestamp with time zone': 'datetime', interval: 'text', jsonb: 'json', '': 'text' })) assert.equal(kindOf(type), kind, type);
  assert.equal(kindOf('', 4), 'integer');
});

test('rows that are gone, fixed columns and engines without statements are refused', () => {
  assert.throws(() => gridStatements(crate, { deletes: ['z'] }), { code: 'ROCKETBRAIN_GRID_VALUE', rowId: 'z' });
  assert.throws(() => gridStatements({ ...crate, columns: [crate.columns[0], { ...crate.columns[1], editable: false }] }, { updates: [{ rowId: 'a', values: { label: 'x' } }] }), /label cannot be changed/);
  assert.throws(() => gridStatements({ ...crate, dialect: 'clickhouse' }, { deletes: ['a'] }), /cannot be changed from the grid/);
  assert.equal(writable('clickhouse'), false);
  assert.throws(() => gridStatements(crate, { updates: [{ rowId: 'a', values: { label: { text: 1 } } }] }), /Enter a value for label/);
});
