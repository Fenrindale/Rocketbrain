'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createStatement, delimitedReader, detectFormat, fileColumns, fits, newType, transferRows } = require('../src/db/data-transfer');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');

// The types the original proposed for a table of each engine (_local/qa-0315/observed.md).
const toSqlite = { tinyint: 'tinyint', 'smallint(6)': 'smallint', 'mediumint unsigned': 'integer', 'int(11)': 'integer', 'bigint unsigned': 'bigint', 'decimal(10,2)': 'decimal(10, 2)', float: 'float', double: 'double', 'bit(1)': 'boolean', 'bit(8)': 'blob',
  date: 'date', 'datetime(6)': 'datetime', timestamp: 'datetime', time: 'text', year: 'smallint', 'char(3)': 'character(3)', 'varchar(50)': 'varchar(50)', 'binary(16)': 'blob', longblob: 'blob', tinytext: 'varchar', text: 'text', longtext: 'longvarchar',
  "enum('a','b')": 'text', "set('x')": 'text', json: 'longvarchar', uuid: 'text', inet6: 'text', point: 'text' };
const toMaria = { integer: 'integer', INT: 'integer', bigint: 'bigint', real: 'real', 'double precision': 'double precision', numeric: 'bigint', 'decimal(10,2)': 'decimal(10, 2)', text: 'text', 'varchar(20)': 'tinytext', blob: 'longblob', boolean: 'bool', date: 'date',
  datetime: 'datetime', timestamp: 'text', '': 'text', 'char(3)': 'char(3)', float: 'real', 'whatever(3)': 'text' };

test('a new table gets the types of its own engine', () => {
  for (const [type, made] of Object.entries(toSqlite)) assert.equal(newType({ type }, 'mariadb', 'sqlite'), made, type);
  for (const [type, made] of Object.entries(toMaria)) assert.equal(newType({ type }, 'sqlite', 'mariadb'), made, type);
  // Where the original would lose something, and where no engine changes.
  assert.equal(newType({ type: 'varchar(200)' }, 'sqlite', 'mariadb'), 'text');
  assert.equal(newType({ type: 'decimal' }, 'sqlite', 'mariadb'), 'double precision');
  assert.equal(newType({ type: "enum('a','b')" }, 'mariadb', 'mysql'), "enum('a','b')");
  assert.equal(newType({ type: 'INTEGER' }, undefined, 'mariadb'), 'integer');
  assert.equal(newType({ type: 'int4', jdbcType: 4 }, 'postgresql', 'sqlite'), 'bigint');
});

test('the statement of a new table is laid out like the preview of the original', () => {
  const columns = [{ name: 'id', type: 'integer' }, { name: 'label', type: 'text' }, { name: 'weight', type: 'double precision' }];
  assert.equal(createStatement({ table: 'boxes', columns, dialect: 'mariadb' }), 'create table boxes\n(\n    id     integer          null,\n    label  text             null,\n    weight double precision null\n);');
  assert.equal(createStatement({ table: 'boxes', columns, dialect: 'sqlite' }), 'create table boxes\n(\n    id     integer,\n    label  text,\n    weight double precision\n);');
  const whole = { columns: [{ name: 'id', type: 'integer', notNull: true }, { name: 'box', type: 'integer' }], keys: [{ name: 'PRIMARY', primary: true, columns: ['id'] }, { name: 'one', columns: ['id', 'box'] }],
    foreignKeys: [{ name: 'to_box', columns: ['box'], table: 'boxes', targets: ['id'], onDelete: 'cascade' }], table: 'item' };
  assert.equal(createStatement({ ...whole, dialect: 'mariadb' }), 'create table item\n(\n    id  integer not null\n        primary key,\n    box integer null,\n    constraint one\n        unique (id, box),\n    constraint to_box\n        foreign key (box) references boxes (id)\n            on delete cascade\n);');
  assert.match(createStatement({ ...whole, dialect: 'sqlite' }), /box integer\n {8}constraint to_box\n {12}references boxes \(id\)\n {16}on delete cascade,/u);
});

test('delimited text is read in any parts', () => {
  const text = 'id,label,note\r\n1,"a ""b"", c", padded \n2,,""\n\n3,"two\nlines",x';
  const read = (size, options) => { const reader = delimitedReader(options), rows = []; for (let at = 0; at < text.length; at += size) rows.push(...reader.push(text.slice(at, at + size))); return [...rows, ...reader.end()]; };
  const expected = [['id', 'label', 'note'], ['1', 'a "b", c', 'padded'], ['2', null, ''], ['3', 'two\nlines', 'x']];
  for (const size of [1, 2, 7, 1000]) assert.deepEqual(read(size, { format: 'csv', trim: true }), expected);
  assert.equal(read(1000, { format: 'csv', trim: false })[1][2], ' padded ');
});

test('the beginning of a file tells its format, its header and the types of its columns', () => {
  assert.deepEqual(detectFormat('id,label,weight,made_on\n1,"Box, small",1.5,2026-01-02\n2, padded ,,2026-01-03\n'), { format: 'csv', header: true, trim: false });
  assert.deepEqual(detectFormat('1;a\n2;b\n'), { format: 'semicolon', header: false, trim: true });
  assert.deepEqual(detectFormat('a\tb\n1\t2\n'), { format: 'tsv', header: true, trim: true });
  assert.deepEqual(detectFormat(''), { format: 'csv', header: false, trim: true });
  const rows = [['id', 'code', 'weight', 'made', 'id'], ['1', '007', '1.5', '2026-01-02', null], ['2', '010', null, 'x', null]];
  assert.deepEqual(fileColumns(rows, { header: true }).map(({ name, type }) => `${name} ${type}`), ['id INTEGER', 'code TEXT', 'weight DOUBLE PRECISION', 'made TEXT', 'id_2 TEXT']);
  assert.deepEqual(fileColumns(rows.slice(1), { rowHeader: true }).map(({ name }) => name), ['c2', 'c3', 'c4', 'c5']);
});

test('MySQL columns refuse what they cannot hold, SQLite ones take everything', () => {
  const kinds = [['integer', '12', true], ['integer', '12.0', true], ['integer', '12.5', false], ['integer', 'x', false], ['decimal', '1e3', true], ['float', '', false], ['boolean', 'true', true], ['boolean', 'yes', false], ['datetime', '2026-01-02 03:04:05.1', true], ['datetime', 'soon', false], ['text', 'x', true]];
  for (const [kind, value, fit] of kinds) { assert.equal(fits(value, { kind }, 'mariadb'), fit, `${kind} ${value}`); assert.equal(fits(value, { kind }, 'sqlite'), true); }
});

async function target(t, sql) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-transfer-')), name = path.join(folder, 'to.sqlite'), db = new DatabaseSync(name);
  db.exec(sql); db.close();
  const service = new LiveConsoleService(createSqliteSource({ file: name }));
  t.after(async () => { await service.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });
  await service.openSession('writer', { readOnly: false });
  await service.setAutocommit(false, { sessionId: 'writer' });
  const read = statement => { const now = new DatabaseSync(name, { readOnly: true }); try { return now.prepare(statement).all().map(row => Object.values(row)); } finally { now.close(); } };
  return { service, session: 'writer', dialect: 'sqlite', table: 'item', read };
}
const columns = [{ name: 'id', type: 'integer', at: 0 }, { name: 'note', type: 'text', at: 2 }, { name: 'data', type: 'blob', at: 1 }];

test('rows are written in one transaction, in parts', async t => {
  const to = await target(t, 'create table item (id integer primary key, note text, data blob)'), seen = [];
  const rows = Array.from({ length: 1203 }, (_none, at) => [String(at + 1), { hex: '0aff' }, at % 2 ? null : `it's ${at}`]);
  const read = async each => { await each(rows.slice(0, 700)); assert.deepEqual(to.read('select count(*) from item'), [[0]]); await each(rows.slice(700)); };
  assert.deepEqual(await transferRows({ read, target: to, columns, progress: count => seen.push(count) }), { rows: 1203, failed: 0 });
  await to.service.commit({ sessionId: 'writer' });
  assert.deepEqual(seen, [700, 1203]);
  assert.deepEqual(to.read('select count(*), count(note), sum(id), max(hex(data)), min(note) from item'), [[1203, 602, 724206, '0AFF', "it's 0"]]);
});

test('a SQLite column without a type keeps the numbers of a file or another engine as numbers, and what SQLite held as it was', async t => {
  const to = await target(t, 'create table item (id integer primary key, free)'), about = from => [{ name: 'id', type: 'integer', at: 0 }, { name: 'free', type: '', at: 1, from }];
  const put = async (first, from, values) => { await transferRows({ read: each => each(values.map((value, at) => [String(first + at), value])), target: to, columns: about(from) }); await to.service.commit({ sessionId: 'writer' });
    return to.read(`select typeof(free), free from item where id >= ${first} order by id`); };
  const numbers = [['real', 2.55], ['real', 2.5], ['real', 3], ['integer', 4]];
  assert.deepEqual(await put(1, { type: 'DOUBLE PRECISION' }, ['2.55', '2.50', '3.00', '4']), numbers);
  assert.deepEqual(await put(11, { type: 'decimal(5,2)' }, ['2.55', '2.50', '3.00', '4']), numbers);
  assert.deepEqual(await put(21, { type: 'INTEGER' }, ['007', '7']), [['text', '007'], ['integer', 7]]);
  for (const [first, type] of [[31, 'TEXT'], [41, 'varchar(20)'], [51, '']]) assert.deepEqual(await put(first, { type }, ['1.10', '2.5']), [['text', '1.10'], ['real', 2.5]], type);
});

test('a refused row goes to the errors and the others stay; without errors it stops everything', async t => {
  const to = await target(t, 'create table item (id integer primary key, note text not null, data blob)'), lines = [];
  const rows = Array.from({ length: 40 }, (_none, at) => [String(at === 30 ? 5 : at), null, at === 17 ? null : 'x']), read = each => each(rows);
  assert.deepEqual(await transferRows({ read, target: to, columns, errors: { write: async text => { lines.push(text); } } }), { rows: 38, failed: 2 });
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^-- .*NOT NULL.*note.*\ninsert into item \(id, note, data\)\nvalues \(17, null, null\);\n$/iu);
  assert.match(lines[1], /^-- .*UNIQUE.*\n[\s\S]*\(5, 'x', null\);\n$/u);
  await to.service.commit({ sessionId: 'writer' });
  assert.deepEqual(to.read('select count(*) from item'), [[38]]);
  await assert.rejects(transferRows({ read: each => each([['100', null, 'y'], ['1', null, 'y']]), target: to, columns }), /UNIQUE/u);
  await to.service.rollback({ sessionId: 'writer' });
  assert.deepEqual(to.read('select count(*) from item'), [[38]]);
});

test('values without a place in their column are refused or become null', async () => {
  const sent = [], service = { consoleQueryLimits: {}, query: async sql => { sent.push(sql); }, getSessionState: () => ({ inTransaction: true }) }, lines = [];
  const about = [{ name: 'n', type: 'int', at: 0, from: { type: 'text' } }, { name: 'on', type: 'tinyint(1)', at: 1, from: { type: 'bit(1)' } }], to = { service, session: 's', dialect: 'mariadb', table: 'shop.t' };
  const read = each => each([['1', { hex: '01' }], ['one', { hex: '00' }], ['true', 'false']]);
  assert.deepEqual(await transferRows({ read, target: to, columns: about, errors: { write: async text => { lines.push(text); } } }), { rows: 2, failed: 1 });
  assert.deepEqual(sent, ['insert into shop.t (n, `on`)\nvalues (1, 1),\n       (1, 0)']);
  assert.deepEqual(lines, ['-- "one" is no value for n (int).\ninsert into shop.t (n, `on`)\nvalues (\'one\', 0);\n']);
  sent.length = 0;
  assert.deepEqual(await transferRows({ read, target: to, columns: about, asNull: true }), { rows: 3, failed: 0 });
  assert.match(sent[0], /\(null, 0\)/u);
  await assert.rejects(transferRows({ read, target: to, columns: about }), /"one" is no value for n/u);
});
