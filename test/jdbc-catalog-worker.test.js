'use strict';

// What the workers in a real JVM ask a driver about its tables, and what is written from the answers: the statements of Generate DDL and the columns an
// INSERT names. The driver is a stand-in that reads its catalog from a file; its answers are those the real engines gave.

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { examineJdbcDriver, runJdbc, openJdbcSession, readReport } = require('../src/db/jdbc');
const { jdbcTable, jdbcView } = require('../src/db/jdbc-ddl');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { suggestSql } = require('../src/db/sql-suggest');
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
  const describe = (name, kind) => ask({ operation: 'describe', object: { schema, name, kind } });
  return { catalog: () => ask({ operation: 'catalog' }), describe, ddl: async (name, more) => jdbcTable({ name, detail: driverDetail(await describe(name), dialect), dialect, schema, heading: false, ...more }),
    session: () => openJdbcSession({ javaHome, profile, credential }),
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

test('routine names are read for one schema, separately from tables, by both workers', needs, async t => {
  const routine = (name, type, schema = 'MY_S') => ['getProcedures', { PROCEDURE_SCHEM: schema, PROCEDURE_NAME: name, PROCEDURE_TYPE: type, SPECIFIC_NAME: name + '_1' }];
  // H2 lists both kinds as procedures; a value-returning alias is a function.
  const db = await database('H2', { schema: 'MY_S', says: { storesUpperCaseIdentifiers: 'yes' }, rows: [table('A'), routine('SEND', '1'), routine('Total', '2'), routine('NOT_THIS', '2', 'MYXS'), routine('Other', '2', 'OTHER')],
    asked: [['information_schema.sequences', 'INVOICE_NO'], ['information_schema.domains', 'QUANTITY']] });
  const first = await db.catalog(), live = await db.live(t);
  assert.deepEqual(first.objects.map(item => item.name), ['A']);
  assert.deepEqual(first.routines.map(item => [item.type, item.name]), [['PROCEDURE', 'SEND'], ['FUNCTION', 'Total']]);
  assert.deepEqual(await live.report({ operation: 'catalog' }), first);
  const service = new LiveConsoleService({ dialect: 'h2', switches: 'schema', connect: async () => live });
  const catalog = await service.metadata('MY_S'), other = await service.metadata('OTHER');
  assert.deepEqual(catalog.routines, first.routines);
  assert.deepEqual(first.sequences, [{ name: 'INVOICE_NO' }]);
  assert.deepEqual(catalog.sequences, first.sequences);
  assert.deepEqual(first.types, [{ name: 'QUANTITY' }]);
  assert.deepEqual(catalog.types, first.types);
  assert.equal(catalog.coverage.types, 'loaded');
  const complete = sql => suggestSql(sql, sql.length, { catalog, others: [other], dialect: 'h2' }).items.filter(item => item.kind === 'function').map(item => item.insert);
  assert.deepEqual(complete('call '), ['SEND($0)']);
  const values = complete('select To');
  assert.equal(values[0], '"Total"($0)');
  assert.ok(!values.includes('SEND($0)') && !values.includes('"Other"($0)'));
  assert.deepEqual(complete('select OTHER.'), ['"Other"($0)']);
  assert.deepEqual(complete('select * from OTHER.'), []);
});

test('the routine limit leaves table coverage alone, and a function is distinct from a procedure', needs, async t => {
  const rows = [table('ITEM'), ['getFunctions', { FUNCTION_SCHEM: 'SHOP', FUNCTION_NAME: 'ADJUST' }],
    ...Array.from({ length: 5001 }, (_, at) => ['getProcedures', { PROCEDURE_SCHEM: 'SHOP', PROCEDURE_NAME: at ? `P${at}` : 'ADJUST', PROCEDURE_TYPE: '2' }])];
  const db = await database('Apache Derby', { rows }), first = await db.catalog();
  assert.deepEqual([first.truncated, first.routinesTruncated, first.routines.length], [false, true, 5000]);
  assert.deepEqual(first.routines.slice(0, 2).map(item => [item.type, item.name]), [['FUNCTION', 'ADJUST'], ['PROCEDURE', 'ADJUST']]);
  const live = await db.live(t);
  assert.deepEqual(await live.routines({ schema: 'SHOP' }), { routines: first.routines, truncated: true });
});

test('a failed optional lookup does not discard other metadata or claim that nothing exists', needs, async t => {
  const db = await database('PostgreSQL', { says: { getFunctions: 'unsupported', sequences: 'denied' },
    rows: [table('ITEM'), ['getProcedures', { PROCEDURE_SCHEM: 'SHOP', PROCEDURE_NAME: 'send' }]] });
  const catalog = await db.catalog(), live = await db.live(t);
  assert.deepEqual([catalog.truncated, catalog.routinesTruncated, catalog.sequencesTruncated], [false, true, true]);
  assert.deepEqual(catalog.routines, [{ type: 'PROCEDURE', name: 'send' }]);
  assert.deepEqual(catalog.sequences, []);
  assert.deepEqual(await live.report({ operation: 'catalog' }), catalog);
  const service = new LiveConsoleService({ dialect: 'postgresql', switches: 'schema', connect: async () => live });
  const loaded = await service.metadata('SHOP');
  assert.deepEqual(loaded.tables.map(item => item.name), ['ITEM']);
  assert.deepEqual(loaded.routines, catalog.routines);
  assert.deepEqual([loaded.complete, loaded.coverage.tables, loaded.coverage.routineNames, loaded.coverage.routines, loaded.coverage.sequences],
    [false, 'loaded', 'partial', undefined, 'partial']);
});

test('the byte limit of one list leaves the next list and the table list intact', needs, async t => {
  const db = await database('H2', { rows: [table('ITEM'), ...Array.from({ length: 500 }, (_, at) =>
    ['getProcedures', { PROCEDURE_SCHEM: 'SHOP', PROCEDURE_NAME: '가'.repeat(270) + at }])], asked: [['information_schema.sequences', 'ID_SEQ']] });
  const report = await db.catalog(), live = await db.live(t);
  assert.ok(report.routinesTruncated && report.routines.length > 0 && report.routines.length < 500);
  assert.deepEqual([report.truncated, report.sequencesTruncated, report.sequences, report.objects.length], [false, false, [{ name: 'ID_SEQ' }], 1]);
  assert.deepEqual(await live.report({ operation: 'catalog' }), report);
});

test('both JDBC workers return complete check expressions and combine the events of one trigger', needs, async t => {
  const db = await database('H2', { rows: [table('ITEM'), column('N')], asked: [
    ['information_schema.check_constraints', 'POSITIVE', '"N" > 0'],
    ['information_schema.triggers', 'MODIFIED', 'BEFORE', 'INSERT'],
    ['information_schema.triggers', 'MODIFIED', 'BEFORE', 'UPDATE']
  ] });
  const detail = await db.describe('ITEM');
  assert.deepEqual(detail.checks, [{ name: 'POSITIVE', number: 1, text: '("N" > 0)' }]);
  assert.deepEqual(detail.triggers, [{ name: 'MODIFIED', event: 'before insert or update' }]);
  const live = await db.live(t);
  assert.deepEqual(await live.report({ operation: 'describe', object: { schema: 'SHOP', name: 'ITEM' } }), detail);
  assert.match(await db.ddl('ITEM'), /constraint POSITIVE\s+check \("N" > 0\)/u);
});

test('a check from the server keeps its suffix, and Firebird lists a multi-event trigger just once', needs, async () => {
  const rows = [table('ITEM'), column('N')];
  const pg = await database('PostgreSQL', { rows, asked: [['pg_catalog.pg_get_constraintdef', 'valid', 'CHECK ((n > 0)) NO INHERIT']] });
  assert.match(await pg.ddl('ITEM'), /check \(\(n > 0\)\) NO INHERIT/u);
  const fb = await database('Firebird 5.0', { schema: '', rows, asked: [
    ['RDB$CHECK_CONSTRAINTS', 'POSITIVE', 'CHECK(N > 0)'], ['from RDB$TRIGGERS where', 'WATCH', '114']
  ] });
  const detail = await fb.describe('ITEM');
  assert.deepEqual(detail.triggers, [{ name: 'WATCH', event: 'after insert or update or delete' }]);
  assert.equal(detail.checks[0].text, '(N > 0)');
});

test('an incomplete constraint list retains other metadata and cannot generate a misleading definition', needs, async () => {
  const rows = [table('ITEM'), column('N')], trigger = ['information_schema.triggers', 'CHANGED', 'AFTER', 'UPDATE'];
  for (const options of [{ says: { checks: 'denied' } }, { check: 'a'.repeat(65537) }, { check: '한'.repeat(22000) }]) {
    const db = await database('H2', { rows, says: options.says, asked: [trigger, ['information_schema.check_constraints', 'N_OK', options.check ?? 'N >= 0']] });
    const detail = await db.describe('ITEM');
    assert.equal(detail.checksTruncated, true);
    assert.equal(detail.columns[0].name, 'N');
    assert.equal(detail.triggers[0].event, 'after update');
    assert.throws(() => jdbcTable({ name: 'ITEM', detail, dialect: 'h2' }), /check constraints/u);
  }
});

test('one-shot, session and live connections read a selected view and preserve its column aliases', needs, async t => {
  const rows = [table('ITEM', { TABLE_TYPE: 'VIEW' }), column('New name')];
  const db = await database('H2', { rows, asked: [['information_schema.views', 'SELECT N FROM "SHOP"."NUMBERS"']] });
  const object = { schema: 'SHOP', name: 'ITEM', kind: 'VIEW' }, detail = await db.describe(object.name, object.kind);
  assert.equal(detail.viewDefinition, 'SELECT N FROM "SHOP"."NUMBERS"');
  const live = await db.live(t), session = await db.session();
  t.after(() => session.close());
  assert.deepEqual(await live.report({ operation: 'describe', object }), detail);
  assert.deepEqual(await session.run({ operation: 'describe', object }), detail);
  assert.equal((await db.describe(object.name, 'TABLE')).viewDefinition, undefined);
  assert.equal(jdbcView({ ...object, detail, dialect: 'h2', qualified: true, heading: false }), 'create view SHOP.ITEM ("New name") as\nSELECT N FROM "SHOP"."NUMBERS"\n;\n\n');
  const large = await database('H2', { rows, asked: [['information_schema.views', 'SELECT ' + 'a'.repeat(65536)]] });
  const cut = await large.describe('ITEM', 'VIEW');
  assert.equal(cut.columns[0].name, 'New name');
  assert.throws(() => jdbcView({ ...object, detail: cut, dialect: 'h2' }), /no definition/u);
});

test('the numeric nullability of a key overrides an inconsistent text field in both metadata paths', needs, async t => {
  const db = await database('HSQL Database Engine', { rows: [table('ITEM'), column('ID', { NULLABLE: '0', IS_NULLABLE: 'YES' }), column('OTHER', { NULLABLE: '2' })] });
  const connection = await db.live(t);
  assert.deepEqual((await db.describe('ITEM')).columns.map(c => c.nullable), [false, true]);
  assert.deepEqual((await connection.columns({ schema: 'SHOP', table: 'ITEM' })).columns.map(c => c.nullable), [false, true]);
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
  const text = await (await database('Apache Derby', { rows: [table('ITEM'), column('U'), column('V'), index('SQL0000000001-x', 'U'), index('BY_V', 'V')], asked: [['SYS.SYSKEYS', 'SQL0000000001-x', 'UQ_U']] })).ddl('ITEM');
  assert.match(text, /\n {4}U INTEGER\n {8}constraint UQ_U\n {12}unique,/u);
  assert.match(text, /create index BY_V\n/u);
  assert.doesNotMatch(text, /SQL0000000001/u);
});

test('the declared identity and complete remarks survive a table definition in all worker modes', needs, async t => {
  const note = "A customer's " + '열'.repeat(1100), rows = [table('ITEM', { REMARKS: note }),
    column('ID', { IS_AUTOINCREMENT: 'YES', IS_NULLABLE: 'NO' }), column('N', { REMARKS: "N's unit" })];
  const db = await database('H2', { rows, asked: [['identity_generation', 'ID', 'BY DEFAULT', '9007199254740995', '-2', '0', '9223372036854775807', 'YES']] });
  const detail = await db.describe('ITEM');
  assert.equal((await db.catalog()).objects[0].comment, note.slice(0, 1000));
  assert.equal(detail.comment, note);
  const live = await db.live(t), session = await db.session(), request = { operation: 'describe', object: { schema: 'SHOP', name: 'ITEM' } };
  t.after(() => session.close());
  assert.deepEqual(await live.report(request), detail);
  assert.deepEqual(await session.run(request), detail);
  const ddl = await db.ddl('ITEM', { qualified: true });
  assert.match(ddl, /generated by default as identity \(start with 9007199254740995 increment by -2 minvalue 0 maxvalue 9223372036854775807 cycle\) not null/u);
  assert.ok(ddl.includes(`comment on table SHOP.ITEM is '${note.replaceAll("'", "''")}';`));
  assert.ok(ddl.endsWith("comment on column SHOP.ITEM.N is 'N''s unit';\n\n"));
});

test('driver-specific identity modes use the server declaration; missing options never become an ordinary column', needs, async () => {
  const rows = [table('ITEM'), column('ID', { IS_AUTOINCREMENT: 'YES' }), column('N')];
  const derby = await database('Apache Derby', { rows, asked: [['AUTOINCREMENTSTART', 'ID', 'GENERATED_BY_DEFAULT', '9', '2', 'true']] });
  assert.match(await derby.ddl('ITEM'), /generated by default as identity \(start with 9, increment by 2, cycle\)/u);
  const fb = await database('Firebird 5.0', { schema: '', rows, asked: [['RDB$IDENTITY_TYPE', 'ID', '0', '4', '1']] });
  assert.match(await fb.ddl('ITEM'), /generated always as identity \(start with 4 increment by 1\)/u);
  const unknown = await database('H2', { rows });
  await assert.rejects(unknown.ddl('ITEM'), /identity options of ID/u);
  assert.match(await unknown.ddl('ITEM', { only: { kind: 'column', name: 'N' } }), /add N INTEGER;/u);
  const long = await database('H2', { rows: [table('ITEM'), column('N', { REMARKS: '가'.repeat(22000) })] });
  const detail = await long.describe('ITEM');
  assert.equal(detail.commentsTruncated, true);
  assert.equal(detail.columns[0].comment, undefined);
  await assert.rejects(long.ddl('ITEM'), /complete comments/u);
});

test('identity settings contain only integer text, a known mode and a nonzero increment', () => {
  const row = ['IDENTITY', 'ID', 'ALWAYS', '1', '2', null, null, 'NO'];
  const read = identity => readReport([['C', 'ID', '4', 'INTEGER', 'NO', '10', '0'], ['A', null, null, 'YES', 'NO'], identity, ['D', 'false']], 'describe');
  assert.equal(read(row).columns[0].identity.start, '1');
  for (const [position, text] of [[2, 'DEFAULT'], [3, '1)'], [4, '-0'], [4, '1.5'], [5, '1'], [7, 'UNKNOWN']]) {
    assert.throws(() => read(row.with(position, text)), /unsupported response/u);
  }
});

test('a computed column is written with what computes it, and a definition without that is refused', needs, async t => {
  const rows = [table('ITEM'), column('N'), column('TWICE', { IS_GENERATEDCOLUMN: 'YES', COLUMN_DEF: '' })];
  for (const [product, words] of [['H2', 'generation_expression'], ['HSQL Database Engine', 'generation_expression'], ['DuckDB', 'generation_expression'], ['Firebird 5.0', 'RDB$COMPUTED_SOURCE']]) {
    const told = await database(product, { rows, asked: [[words, 'TWICE', '(N * 2)']] });
    assert.match(await told.ddl('ITEM'), /\n {4}"?TWICE"? +INTEGER generated always as \(N \* 2\)\n/u, product);
  }
  // PostgreSQL gives the expression as the default, and Derby with its words.
  assert.match(await (await database('PostgreSQL', { rows: [table('ITEM'), column('N'), column('TWICE', { IS_GENERATEDCOLUMN: 'YES', COLUMN_DEF: '("N" * 2)' })] })).ddl('ITEM'), /generated always as \("N" \* 2\) stored\n/u);
  assert.match(await (await database('Apache Derby', { rows: [table('ITEM'), column('N'), column('TWICE', { IS_GENERATEDCOLUMN: 'YES', COLUMN_DEF: 'GENERATED ALWAYS AS (N * 2)' })] })).ddl('ITEM'), /INTEGER generated always as \(N \* 2\)\n/u);
  await assert.rejects((await database('H2', { rows })).ddl('ITEM'), { message: 'The JDBC driver does not tell how the column TWICE is computed, so this definition cannot be written.' });
});

test('PostgreSQL keeps serial, identity and both kinds of generated column distinct', needs, async () => {
  const rows = [table('ITEM'), column('ID', { TYPE_NAME: 'bigserial', IS_AUTOINCREMENT: 'YES', COLUMN_DEF: "nextval('item_id_seq')" }),
    column('N', { TYPE_NAME: 'int4', IS_AUTOINCREMENT: 'YES' }),
    column('A', { IS_GENERATEDCOLUMN: 'YES', COLUMN_DEF: '("N" + 1)' }),
    column('B', { IS_GENERATEDCOLUMN: 'YES', COLUMN_DEF: '("N" + 2)' })];
  const settings = { rows, says: { getDatabaseMajorVersion: '18' }, asked: [['identity_generation', 'N', 'ALWAYS', '7', '1', '1', '2147483647', 'NO']] };
  const db = await database('PostgreSQL', { ...settings, asked: [...settings.asked, ['a.attgenerated', 'A', 'v'], ['a.attgenerated', 'B', 's']] });
  const ddl = await db.ddl('ITEM');
  assert.match(ddl, /"ID"\s+bigserial,/u);
  assert.match(ddl, /"N"\s+int4\s+generated always as identity \(start with 7 /u);
  assert.match(ddl, /generated always as \("N" \+ 1\) virtual,/u);
  assert.match(ddl, /generated always as \("N" \+ 2\) stored/u);
  const denied = await database('PostgreSQL', settings);
  await assert.rejects(denied.ddl('ITEM'), /how the column A is computed/u);
  const conflict = await database('H2', { rows: [table('ITEM'), column('ID', { IS_AUTOINCREMENT: 'YES' })], asked: [['generation_expression', 'ID', '1']] });
  await assert.rejects(conflict.ddl('ITEM'), /conflicting generation options/u);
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
