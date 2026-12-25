'use strict';

// What the workers in a real JVM ask a driver about its tables, and what is written from the answers: the statements of Generate DDL and the columns an
// INSERT names. The driver is a stand-in that reads its catalog from a file; its answers are those the real engines gave.

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { examineJdbcDriver, runJdbc } = require('../src/db/jdbc');
const { jdbcTable } = require('../src/db/jdbc-ddl');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { driverDetail, schemasOf } = require('../src/db/engine-tree');

// The workers need JDK 25.
const javaHome = process.env.ROCKETBRAIN_TEST_JAVA_HOME || process.env.ROCKETBRAIN_JDBC_JAVA_HOME, needs = { skip: !javaHome, timeout: 120000 };
let folder, profile, files = 0;
async function driver() {
  if (profile) return profile;
  folder = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rb-catalog-driver-'));
  const tool = name => path.join(javaHome, 'bin', process.platform === 'win32' ? name + '.exe' : name), classes = path.join(folder, 'classes'), jar = path.join(folder, 'driver.jar');
  execFileSync(tool('javac'), ['-encoding', 'UTF-8', '-d', classes, path.join(__dirname, 'fixtures', 'catalog-driver', 'CatalogDriver.java')], { windowsHide: true });
  execFileSync(tool('jar'), ['--create', '--file', jar, '-C', classes, '.'], { windowsHide: true });
  return profile = await examineJdbcDriver(jar, 'fixture.CatalogDriver');
}
test.after(() => { if (folder) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

/** A database: `says` is what the driver tells of itself, `rows` are [question, { FIELD: value }] and `asked` [words of a statement, ...values]. */
async function database(product, { says = {}, rows = [], asked = [], schema = 'SHOP' }) {
  await driver();
  const file = path.join(folder, `catalog-${++files}.txt`), told = { getDatabaseProductName: product, getDatabaseProductVersion: '1', getDriverName: 'Fixture', getDriverVersion: '1', getSchema: schema, getIdentifierQuoteString: '"', ...says };
  fs.writeFileSync(file, [...Object.entries(told).map(pair => ['says', ...pair]), ...rows.map(([question, row]) => [question, ...Object.entries({ TABLE_SCHEM: schema, ...row }).map(pair => pair.join('='))]), ...asked.map(row => ['asked', ...row])].map(line => line.join('\t')).join('\n'));
  const credential = { url: 'jdbc:catalog:' + file, user: 'reader', password: 'none' }, ask = more => runJdbc({ javaHome, profile, credential, ...more });
  const dialect = { H2: 'h2', PostgreSQL: 'postgresql', 'Apache Derby': 'derby', 'Firebird 5.0': 'firebird', 'HSQL Database Engine': 'hsqldb', DuckDB: 'duckdb' }[product];
  const describe = name => ask({ operation: 'describe', object: { schema, name } });
  return { catalog: () => ask({ operation: 'catalog' }), describe, ddl: async (name, more) => jdbcTable({ name, detail: driverDetail(await describe(name), dialect), dialect, schema, heading: false, ...more }),
    live: t => { const source = createJdbcSource({ engine: dialect, dialect, profile, credential, getJavaHome: () => javaHome }); t.after(() => source.close()); return source.connect({ autocommit: true }); } };
}
const table = (name, more) => ['getTables', { TABLE_NAME: name, TABLE_TYPE: 'TABLE', ...more }];
const column = (name, more) => ['getColumns', { TABLE_NAME: 'ITEM', COLUMN_NAME: name, DATA_TYPE: '4', TYPE_NAME: 'INTEGER', COLUMN_SIZE: '10', DECIMAL_DIGITS: '0', IS_NULLABLE: 'YES', IS_AUTOINCREMENT: 'NO', IS_GENERATEDCOLUMN: 'NO', ...more }];
const key = (name, ...columns) => columns.map((text, at) => ['getPrimaryKeys', { TABLE_NAME: 'ITEM', PK_NAME: name, COLUMN_NAME: text, KEY_SEQ: String(at + 1) }]);
const index = (name, text, more) => ['getIndexInfo', { TABLE_NAME: 'ITEM', INDEX_NAME: name, COLUMN_NAME: text, NON_UNIQUE: 'true', ...more }];

test('only the tables of the schema are listed, and not those of a schema whose name is alike but for the underscore', needs, async t => {
  const alike = await database('H2', { schema: 'MY_S', rows: [table('A'), table('B', { TABLE_SCHEM: 'MYXS' }), ['getColumns', { TABLE_NAME: 'A', COLUMN_NAME: 'ID', DATA_TYPE: '4', TYPE_NAME: 'INTEGER' }]] });
  const { connection, objects, truncated } = await alike.catalog();
  assert.deepEqual([objects.map(item => [item.schema, item.name]), truncated], [[['MY_S', 'A']], false]);
  const live = await alike.live(t);
  assert.deepEqual((await live.tables({ catalog: '', schema: 'MY_S' })).tables.map(item => item.name), ['A']);
  assert.deepEqual(connection.names, live.server.names, 'both workers tell the same of names');
});

test('how an engine keeps names without quotes is what its driver says', needs, async t => {
  const names = async (...yes) => (await (await database('H2', { says: { getIdentifierQuoteString: yes.includes('tick') ? '`' : '"', ...Object.fromEntries(yes.map(name => [name, 'yes'])) } })).catalog()).connection.names;
  assert.deepEqual([await names('storesUpperCaseIdentifiers'), await names('storesLowerCaseIdentifiers', 'tick'), await names('storesMixedCaseIdentifiers', 'supportsMixedCaseQuotedIdentifiers'), await names('supportsMixedCaseIdentifiers')],
    [{ fold: 'upper', mark: '"' }, { fold: 'lower', mark: '`' }, { fold: 'none', mark: '"' }, { fold: 'any', mark: '"' }]);
});

test('a data source with more than 500 tables shows them all, and one with more than 5,000 says that it is cut', needs, async t => {
  const many = count => database('H2', { rows: Array.from({ length: count }, (_, at) => table('T' + String(at + 1).padStart(4, '0'))) });
  const all = await (await many(501)).catalog(), cut = await (await many(5001)).catalog();
  assert.deepEqual([all.objects.length, all.truncated, cut.objects.length, cut.truncated], [501, false, 5000, true]);
  assert.equal(schemasOf(all.objects, all.connection, () => ({})).flatMap(schema => schema.tables ?? schema.objects ?? []).length, 501);
});

test('a wide table is written whole, with its key behind the 250th column, a long default and a long condition', needs, async t => {
  const long = `'${'ab'.repeat(700)}'`, condition = `(${Array.from({ length: 120 }, (_, at) => `C${at + 1} > ${at}`).join(' AND ')})`, wide = Array.from({ length: 300 }, (_, at) => column('C' + (at + 1), { ORDINAL_POSITION: String(at + 1), ...(at === 298 && { IS_NULLABLE: 'NO' }), ...(at === 1 && { COLUMN_DEF: long }) }));
  const text = await (await database('Firebird 5.0', { rows: [table('ITEM'), ...wide, ...key('ITEM_PK', 'C299'), index('BY_C3', 'C3', { FILTER_CONDITION: `WHERE ${condition}` })] })).ddl('ITEM');
  assert.equal((text.match(/^ {4}"?C\d+/gmu) ?? []).length, 300);
  assert.match(text, /\n {4}C299 INTEGER not null\n {8}constraint ITEM_PK\n {12}primary key,/u);
  assert.ok(text.includes(`default ${long},`));
  // Firebird gives the word WHERE with the condition.
  assert.equal(text.slice(text.indexOf('create index')).replace(condition, '…'), 'create index BY_C3\n    on ITEM (C3)\n    where …;\n\n');
  const past = await database('H2', { rows: [table('ITEM'), ...Array.from({ length: 5001 }, (_, at) => column('C' + at))] });
  await assert.rejects(past.ddl('ITEM'), { message: 'The table ITEM has more columns than Database Explorer reads, so its definition would not be whole.' });
});

test('a foreign key keeps what happens to its rows, and the index beside a key is written', needs, async t => {
  const link = (name, text, onUpdate, onDelete) => ['getImportedKeys', { TABLE_NAME: 'ITEM', FK_NAME: name, KEY_SEQ: '1', PKTABLE_SCHEM: 'SHOP', PKTABLE_NAME: 'BOX', FKCOLUMN_NAME: text, PKCOLUMN_NAME: 'ID', UPDATE_RULE: onUpdate, DELETE_RULE: onDelete }];
  const made = await database('H2', { rows: [table('ITEM'), column('ID', { IS_NULLABLE: 'NO' }), column('A'), column('B'), column('C'), ...key('ITEM_PK', 'ID'), link('TO_A', 'A', '2', '0'), link('TO_B', 'B', '1', '3'), link('TO_C', 'C', '3', '4'),
    index('PRIMARY_KEY_2', 'ID', { NON_UNIQUE: 'false' }), index('BY_ID', 'ID'), index('TO_A_INDEX_2', 'A'), index('TO_B', 'B')] });
  assert.equal(await made.ddl('ITEM'), `create table ITEM
(
    ID INTEGER not null
        constraint ITEM_PK
            primary key,
    A  INTEGER
        constraint TO_A
            references BOX (ID)
                on update set null on delete cascade,
    B  INTEGER
        constraint TO_B
            references BOX (ID),
    C  INTEGER
        constraint TO_C
            references BOX (ID)
                on delete set default
);

create index BY_ID
    on ITEM (ID);

create index TO_B
    on ITEM (B);

`);
});

test('PostgreSQL: an index is written in the words of its server where a list of columns would be another one', needs, async t => {
  const text = await (await database('PostgreSQL', { schema: 'public', rows: [table('ITEM'), column('id', { TYPE_NAME: 'int4' }), column('n', { TYPE_NAME: 'int4' }), column('kind', { TYPE_NAME: '"char"', DATA_TYPE: '1', COLUMN_SIZE: '1' }), column('sum', { TYPE_NAME: 'number_of_numerics', DATA_TYPE: '2001', COLUMN_SIZE: '12' }),
    index('by_hash', 'id'), index('covers', 'id'), index('covers', 'n'), index('plain', 'n')],
  asked: [['pg_get_indexdef', 'by_hash', 'CREATE INDEX by_hash ON public."ITEM" USING hash (id)'], ['pg_get_indexdef', 'covers', 'CREATE INDEX covers ON public."ITEM" USING btree (id) INCLUDE (n)'], ['pg_get_indexdef', 'plain', 'CREATE INDEX plain ON public."ITEM" USING btree (n)']] })).ddl('ITEM');
  assert.match(text, /create index by_hash\s+on "ITEM" using hash \(id\);/u);
  assert.match(text, /create index covers\s+on "ITEM" \(id\)\s+include \(n\);/iu);
  assert.match(text, /create index plain\s+on "ITEM" \(n\);/u);
  // The name of a domain is no type with a size, and "char" in quotes is another type than char.
  assert.match(text, /\n {4}kind +"char",\n {4}sum +number_of_numerics\n/u);
});

test('Derby: a unique constraint over a column that may be empty stays one, by its name', needs, async t => {
  const text = await (await database('Apache Derby', { rows: [table('ITEM'), column('U'), column('V'), index('SQL0000000001-x', 'U'), index('BY_V', 'V')], asked: [['SYS.SYSCONSTRAINTS', 'SQL0000000001-x', 'UQ_U']] })).ddl('ITEM');
  assert.match(text, /\n {4}U INTEGER\n {8}constraint UQ_U\n {12}unique,/u);
  assert.match(text, /create index BY_V\n/u);
  assert.doesNotMatch(text, /SQL0000000001/u);
});

test('a computed column is written with what computes it, and a definition without that is refused', needs, async t => {
  const rows = [table('ITEM'), column('N'), column('TWICE', { IS_GENERATEDCOLUMN: 'YES', COLUMN_DEF: '' })];
  for (const [product, words] of [['H2', 'information_schema.columns'], ['HSQL Database Engine', 'information_schema.columns'], ['DuckDB', 'information_schema.columns'], ['Firebird 5.0', 'RDB$COMPUTED_SOURCE']]) {
    const told = await database(product, { rows, asked: [[words, 'TWICE', '(N * 2)']] });
    assert.match(await told.ddl('ITEM'), /\n {4}"?TWICE"? +INTEGER generated always as \(N \* 2\)\n/u, product);
  }
  // PostgreSQL gives the expression as the default, and Derby with its words.
  assert.match(await (await database('PostgreSQL', { rows: [table('ITEM'), column('N'), column('TWICE', { IS_GENERATEDCOLUMN: 'YES', COLUMN_DEF: '("N" * 2)' })] })).ddl('ITEM'), /generated always as \("N" \* 2\) stored\n/u);
  assert.match(await (await database('Apache Derby', { rows: [table('ITEM'), column('N'), column('TWICE', { IS_GENERATEDCOLUMN: 'YES', COLUMN_DEF: 'GENERATED ALWAYS AS (N * 2)' })] })).ddl('ITEM'), /INTEGER generated always as \(N \* 2\)\n/u);
  await assert.rejects((await database('H2', { rows })).ddl('ITEM'), { message: 'The JDBC driver does not tell how the column TWICE is computed, so this definition cannot be written.' });
});

test('a table that is gone has no definition, and one without columns has an empty one', needs, async t => {
  const shop = await database('PostgreSQL', { schema: 'public', rows: [table('BARE')] });
  assert.deepEqual([(await shop.describe('GONE')).gone, (await shop.describe('BARE')).gone], [true, undefined]);
  await assert.rejects(shop.ddl('GONE'), { message: 'Database Explorer has not read the table GONE. Refresh Database Explorer.' });
  assert.equal(await shop.ddl('BARE'), 'create table "BARE"\n(\n\n);\n\n');
});

test('Firebird: a column that numbers itself is no computed one, although its driver says both', needs, async t => {
  const connection = await (await database('Firebird 5.0', { schema: '', rows: [table('ITEM'), column('ID', { IS_AUTOINCREMENT: 'YES', IS_GENERATEDCOLUMN: 'YES' }), column('TWICE', { IS_GENERATEDCOLUMN: 'YES' })] })).live(t);
  const { columns } = await connection.columns({ catalog: '', schema: '', table: 'ITEM' });
  assert.deepEqual(columns.map(item => [item.name, item.autoIncrement, item.generated]), [['ID', true, false], ['TWICE', false, true]]);
});
