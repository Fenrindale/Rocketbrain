'use strict';

// The definition of a table out of what was read of its schema (src/db/kept-table-ddl.js), beside the one that is written from the server's own text.
// The fixture has tables of a MariaDB and a MySQL server as information_schema tells them, each with its SHOW CREATE TABLE.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { keptTableDdl } = require('../src/db/kept-table-ddl');
const { renderDefinition } = require('../src/db/managed-table-definition');
const recorded = require('./fixtures/kept-table-definitions.json');

const catalogOf = server => { const { catalog, tables } = structuredClone(recorded[server]); return { ...catalog, tables: tables.map(({ table }) => table), views: [] }; };
const maria = () => catalogOf('MariaDB 11.4.8'), mysql = () => catalogOf('MySQL 8.4.13'), textOf = (catalog, name, given) => keptTableDdl(catalog, name, { heading: false, ...given })?.text;
/** A schema of one table on MariaDB, changed by the test. */
function oneTable(change = () => {}) {
  const catalog = { ...maria(), collation: 'utf8mb4_general_ci', tables: [{ name: 't', kind: 'table', engine: 'InnoDB', collation: 'utf8mb4_general_ci', comment: '', indexes: [], foreignKeys: [], checks: [], columns: [{ name: 'a', type: 'int(11)', nullable: true, defaultValue: 'NULL', extra: '', comment: '' }] }] };
  change(catalog.tables[0], catalog); return catalog;
}

test('a table that was read is written as it is from the text of the server', async () => {
  // Nobody asked the server for a division or the options of a table and its indexes. The text of a generated column and of an index over an expression is known to be missing.
  const left = { 'MariaDB 11.4.8': { other: ['compact', 'parts', 'ver'], none: ['gen', 'seq'] }, 'MySQL 8.4.13': { other: ['compact', 'hid', 'parts'], none: ['bin', 'fx', 'gen', 'geo'] } };
  for (const [server, { other, none }] of Object.entries(left)) {
    const catalog = catalogOf(server), found = { other: [], none: [] };
    for (const { table, source } of recorded[server].tables) {
      const kept = keptTableDdl(catalog, table.name); if (!kept) { found.none.push(table.name); continue; }
      // The same names for character sets on both sides: which collation is the default of one is a question to the server.
      const statement = source.replace(/DEFAULT CHARSET=latin1$/u, '$& COLLATE=latin1_swedish_ci'), collations = Object.fromEntries([table, ...table.columns].map(({ collation }) => [collation?.split('_')[0], '']));
      const facts = { engine: catalog.engine, collation: catalog.collation, mode: catalog.sqlMode.join(','), collations, options: '' };
      const own = await renderDefinition({ object: { kind: 'table', schema: 'app', name: table.name }, source: statement, dialect: catalog.dialect }, undefined, { facts });
      if (kept.text !== own) found.other.push(table.name);
      assert.ok(kept.text.startsWith('-- auto-generated definition\ncreate table '), table.name);
    }
    assert.deepEqual(found, { other, none }, server);
  }
});

test('keys, references, defaults and comments of a table', () => {
  assert.equal(textOf(maria(), 'children'), [
    'create table children', '(', '    id     int         not null', '        primary key,', '    parent int         null,', '    code   varchar(20) null,',
    '    constraint children_ibfk_1', '        foreign key (code) references parents (code),', '    constraint fk_parent', '        foreign key (parent) references parents (id)', '            on update set null on delete cascade',
    ');', '', 'create index own', '    on children (code, parent);', '', ''].join('\n'));
  const text = textOf(mysql(), 'plain');
  for (const line of [/^ {4}id +int +auto_increment$/mu, /a +varchar\(40\) +default 'it''s \\\\ \\n x' +null/u, /on update CURRENT_TIMESTAMP\(3\)/u, /f +bit\(3\) +default b'101'/u, /comment 'a ''comment'''/u, /^ {4}comment 'tab''le'/mu, /unique \(i desc, a asc\)/u, /on plain \(a\(10\), b\)/u])
    assert.match(text, line);
});

test('one part of a table, and the schema in front of the names', () => {
  assert.equal(textOf(maria(), 'children', { only: { kind: 'column', name: 'code' } }), 'alter table children\n    add code varchar(20) null;\n\n');
  assert.equal(textOf(maria(), 'children', { prefix: 'app.' }).split('\n')[0], 'create table app.children');
  assert.equal(textOf(maria(), 'children', { only: { kind: 'column', name: 'gone' } }), undefined); assert.equal(textOf(maria(), 'gone'), undefined); assert.equal(keptTableDdl(undefined, 'orders'), undefined);
});

test('nothing is written of a table where a part is known to be missing', () => {
  assert.equal(textOf(oneTable(), 't'), 'create table t\n(\n    a int null\n);\n\n');
  const without = {
    'an index of an expression': table => table.indexes.push({ name: 'i', unique: false, type: 'BTREE', columns: [{ name: null, ordinal: 1 }] }), 'a generated column': table => { table.columns[0].extra = 'STORED GENERATED'; },
    'a word nobody knows': table => { table.columns[0].extra = 'WITHOUT SYSTEM VERSIONING'; }, 'the rules of a key': table => table.foreignKeys.push({ name: 'f', referencedSchema: 'app', referencedTable: 'u', onUpdate: null, onDelete: null, columns: [{ name: 'a', referencedColumn: 'id' }] }),
    'the keys': (_, catalog) => { catalog.coverage.foreignKeys = 'unavailable'; }, 'the checks': (_, catalog) => { catalog.coverage.checks = 'unavailable'; }, 'the columns': table => { table.columns = []; }, 'a table with its names only': table => { table.unread = true; },
    'the parts of a divided table': table => { table.options = 'partitioned'; }, 'the version': (_, catalog) => { delete catalog.serverVersion; }, 'names in other quotes': (_, catalog) => { catalog.sqlMode.push('ANSI_QUOTES'); } };
  for (const [part, change] of Object.entries(without)) assert.equal(textOf(oneTable(change), 't'), undefined, part);
  // A server that has no checks at all has none to miss.
  assert.ok(textOf(oneTable((_, catalog) => { catalog.coverage.checks = 'unavailable'; Object.assign(catalog, { dialect: 'mysql', serverVersion: '5.7.44' }); }), 't'));
});

test('what the catalog may tell of a table beside that is written too', () => {
  assert.match(textOf(oneTable(table => { table.options = 'row_format=COMPRESSED key_block_size=8'; }), 't'), /^\)\n {4}key_block_size = 8\n {4}row_format = COMPRESSED;$/mu);
  assert.match(textOf(oneTable(table => { Object.assign(table.columns[0], { extra: 'VIRTUAL GENERATED', generationExpression: '`b` + 1' }); }), 't'), /a int as \(`b` \+ 1\)/u);
  assert.match(textOf(oneTable((_, catalog) => { delete catalog.collation; }), 't'), /collate = utf8mb4_general_ci/u, 'the collation of the schema is not known');
  assert.match(textOf(oneTable((table, catalog) => { table.foreignKeys.push({ name: 'f', referencedSchema: 'other', referencedTable: 'u', onUpdate: 'RESTRICT', onDelete: 'NO ACTION', columns: [{ name: 'a', referencedColumn: 'id' }] }); catalog.database = 'app'; }), 't'), /references other\.u \(id\)\n\)/u);
});

test('a bare default is quoted, and that of an expression is not', () => {
  const initial = (defaultValue, more, change = {}) => /default (.*) null/u.exec(textOf(oneTable((table, catalog) => { Object.assign(catalog, { dialect: 'mysql', serverVersion: '8.0.40', ...change }); Object.assign(table.columns[0], { type: 'varchar(9)', defaultValue, ...more }); }), 't') ?? '')?.[1];
  assert.deepEqual([initial('5'), initial('uuid()', { extra: 'DEFAULT_GENERATED' }), initial("concat(\\'a\\')", { extra: 'DEFAULT_GENERATED' }), initial('CURRENT_TIMESTAMP', { type: 'datetime' }), initial('CURRENT_TIMESTAMP')], ["'5'", '(uuid())', "(concat('a'))", 'CURRENT_TIMESTAMP', "'CURRENT_TIMESTAMP'"]);
  assert.deepEqual([initial('5', {}, { dialect: 'mariadb', serverVersion: '10.1.48-MariaDB' }), initial('5', {}, { dialect: 'mariadb', serverVersion: '10.11.6-MariaDB' }), initial('ab', { type: 'binary(4)' })], ["'5'", '5', undefined]);
  assert.equal(initial('a\\b', {}, { sqlMode: ['NO_BACKSLASH_ESCAPES'] }), undefined);
});

test('an omitted table option or unsupported expression requires a server definition after restart', () => {
  const { keepCatalog } = require('../src/db/source-contents');
  const saved = (options, expression) => keepCatalog(oneTable(table => {
    table.options = options;
    table.columns.push({ name: 'cost', type: 'int', nullable: true, defaultValue: null, extra: 'STORED GENERATED', generationExpression: expression });
  }));
  const safe = '`a` * (12 - 3)';
  assert.match(textOf(saved('row_format=COMPACT', safe), 't'), /cost +int as \(`a` \* \(12 - 3\)\) stored/u);
  for (const options of ['partitioned', 'ROW_FORMAT=COMPACT partitioned', 'ROW_FORMAT=COMPACT row_format=DYNAMIC', 'tablespace=marker', 'KEY_BLOCK_SIZE=8;']) {
    const catalog = saved(options, safe);
    assert.equal(textOf(catalog, 't'), undefined, options);
    assert.equal(catalog.tables[0].options, undefined);
  }
  for (const expression of ['`other` * 2', 'abs(`a`)', 'a -- 1', '`a` /* marker */', '1 + 1', 'a; select 1', '`cost` * 2', "length('marker')"]) {
    const catalog = saved('', expression);
    assert.equal(textOf(catalog, 't'), undefined, expression);
    assert.equal(catalog.tables[0].columns[1].generationExpression, undefined);
  }
});
