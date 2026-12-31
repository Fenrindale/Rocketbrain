'use strict';

// Copy Table with more than the data where a JDBC driver is on one of its sides: the statements, what stays behind, and the rows. What the engines answer to
// these statements is in jdbc-copy.integration.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const { advanceCounters, detailOf, isOverriding, openCounters, plainCopy, takenNames, tableCopy } = require('../src/db/jdbc-copy');
const { newType, transferRows } = require('../src/db/data-transfer');
const { NAMELESS, destination, schemaNames } = require('../src/db/jdbc-transfer');
const { placeValue, treePlace } = require('../src/db/tree-place');

const column = (name, type, more) => ({ name, type, nullable: true, ...more });
const detail = () => ({ comment: 'About it', columns: [column('ID', 'INTEGER', { nullable: false, autoIncrement: true, identity: { mode: 'ALWAYS', start: 10, increment: 5 } }), column('Mixed name', 'CHARACTER VARYING(20)', { nullable: false, defaultValue: "'x'" }), column('AMOUNT', 'NUMERIC(10, 2)', { defaultValue: '0', comment: 'How much' }),
  column('TOTAL', 'NUMERIC(12, 2)', { generated: true, defaultValue: '"AMOUNT" * 2' }), column('OWNER_ID', 'INTEGER'), column('PARENT', 'INTEGER')],
keys: [{ name: 'CONSTRAINT_9', primary: true, columns: ['ID'], number: 1 }, { name: 'UQ_NAME', primary: false, columns: ['Mixed name', 'AMOUNT'], number: 2 }],
foreignKeys: [{ name: 'FK_OWNER', schema: 'PUBLIC', table: 'OWNER_T', columns: ['OWNER_ID'], referenced: ['ID'], onDelete: 'cascade' }, { name: 'SAMPLE_PARENT', schema: 'PUBLIC', table: 'SAMPLE', columns: ['PARENT'], referenced: ['ID'] }],
indexes: [{ name: 'IX_NAME', unique: false, columns: ['Mixed name', 'AMOUNT'] }], checks: [{ name: 'CK_AMOUNT', text: `("AMOUNT" >= 0 AND "Mixed name" <> 'it''s AMOUNT')` }] });
const all = (list = detail().columns) => list.map(({ name, type }) => ({ name, type: type.toLowerCase(), from: name }));
const from = { schema: 'PUBLIC', name: 'SAMPLE' }, here = { taken: ['CONSTRAINT_9', 'uq_name', 'FK_OWNER', 'SAMPLE_PARENT', 'IX_NAME', 'CK_AMOUNT', 'OTHERS_IX_NAME'], tables: ['SAMPLE', 'OWNER_T'], isSameSource: true };
const within = (to, at = here, source = detail()) => tableCopy({ detail: source }, from, { schema: 'PUBLIC', table: 'OTHERS', ...to }, at, { dialect: 'h2' });

test('a copy within one engine has the parts of its table under names that are free', () => {
  const made = within({ columns: all() });
  assert.deepEqual(made.left, []);
  assert.match(made.text, /^create table PUBLIC\.OTHERS\n/u);
  assert.match(made.text, /ID +integer generated always as identity/u); assert.match(made.text, /"Mixed name" +character varying\(20\) +default 'x' +not null/u); assert.match(made.text, /TOTAL +numeric\(12, 2\) generated always as \("AMOUNT" \* 2\)/u);
  // The engine made the name of the primary key, so the new table gets one of its own. The others have the name of the new table, and a number where that is taken too.
  assert.doesNotMatch(made.text, /CONSTRAINT_9/u);
  for (const name of ['OTHERS_UQ_NAME', 'OTHERS_FK_OWNER', 'OTHERS_CK_AMOUNT', 'OTHERS_IX_NAME_2']) assert.ok(made.text.includes(name), name);
  assert.match(made.text, /comment on table PUBLIC\.OTHERS is 'About it';/u); assert.match(made.text, /comment on column PUBLIC\.OTHERS\.AMOUNT is 'How much';/u);
  // A row may come before its parent, so the reference to the table itself comes after the rows, and goes to the new table.
  assert.equal(made.later.length, 1); assert.match(made.later[0], /^alter table PUBLIC\.OTHERS\n\s+add constraint OTHERS_PARENT\n\s+foreign key \(PARENT\) references PUBLIC\.OTHERS \(ID\);?$/u);
  assert.ok(!made.statements.some(text => text.includes('OTHERS_PARENT'))); assert.ok(made.text.endsWith(made.later[0]));
  assert.deepEqual([...made.generated], ['TOTAL']); assert.deepEqual(made.counters, [{ name: 'ID', isDown: false, step: '5', isAlways: true }]);
});

test('the parts follow the new names of the columns, and those of a column that is not copied stay behind', () => {
  const columns = all().filter(({ from: name }) => name !== 'OWNER_ID'); columns[2].name = 'The "price"';
  const made = within({ columns });
  assert.deepEqual(made.left, ['Foreign key FK_OWNER: OWNER_ID is not copied']);
  assert.match(made.text, /generated always as \("The ""price""" \* 2\)/u); assert.match(made.text, /check \("The ""price""" >= 0 AND "Mixed name" <> 'it''s AMOUNT'\)/u, 'and the text in it stays as it is');
  const less = within({ columns: all().filter(({ name }) => !['AMOUNT', 'ID'].includes(name)) });
  assert.deepEqual(less.left, ['Expression of TOTAL: AMOUNT is not copied', 'Primary key: ID is not copied', 'Unique key UQ_NAME: AMOUNT is not copied', 'Foreign key SAMPLE_PARENT: ID is not copied', 'Check CK_AMOUNT: AMOUNT is not copied', 'Index IX_NAME: AMOUNT is not copied']);
  assert.deepEqual([less.generated.size, less.counters.length, less.later.length], [0, 0, 0]);
});

test('another data source of the same engine gets the references to its own tables, and no sequence of the first one', () => {
  const source = detail(); source.columns[4].defaultValue = 'NEXT VALUE FOR "PUBLIC"."NUMBERS"';
  const there = within({ schema: 'OTHER', columns: all() }, { taken: [], tables: ['OWNER_T'], isSameSource: false }, source);
  assert.deepEqual(there.left, ['Default of OWNER_ID: its sequence is in the other data source']); assert.match(there.text, /constraint FK_OWNER\s+references OTHER\.OWNER_T \(ID\)\s+on delete cascade/u);
  assert.deepEqual(within({ schema: 'OTHER', columns: all() }, { taken: [], tables: [], isSameSource: false }).left, ['Foreign key FK_OWNER: the destination has no table OWNER_T']);
  assert.match(within({ columns: all() }, here, source).text, /OWNER_ID +integer +default NEXT VALUE FOR "PUBLIC"\."NUMBERS"/u);
});

const between = (dialect, { at = { taken: [], tables: ['OWNER_T'], isSameSource: false }, source = detail(), schema = 'main', ...more } = {}) => plainCopy(source, from, { schema, table: 'taken_over', columns: source.columns.map(({ name, type }) => ({ name, type: newType({ type }, 'h2', dialect), from: name })), ...more }, at, { source: 'h2', dialect, table: `${schema}.taken_over` });
test('another engine gets what every engine writes alike, and the rest is told', () => {
  const made = between('postgresql', { schema: 'public' });
  assert.deepEqual(made.left, ['Counter of ID', 'Expression of TOTAL', 'Check CK_AMOUNT']);
  assert.match(made.text, /"Mixed name" varchar\(20\) +default 'x' +not null/u); assert.match(made.text, /"AMOUNT" +numeric\(10, 2\) +default 0/u); assert.match(made.text, /"TOTAL" +numeric\(12, 2\),/u);
  assert.match(made.text, /references public\."OWNER_T" \("ID"\)\s+on delete cascade/u); assert.equal(made.later.length, 1); assert.match(made.text, /comment on column public\.taken_over\."AMOUNT" is 'How much';/u);
  // Derby has no word for what follows a change of the key, Firebird none for `restrict`, and DuckDB takes no action at all.
  const source = detail(); Object.assign(source.foreignKeys[0], { onDelete: 'restrict', onUpdate: 'cascade' });
  assert.deepEqual(between('derby', { source }).left, ['Counter of ID', 'Expression of TOTAL', 'Foreign key FK_OWNER: on update cascade', 'Check CK_AMOUNT']); assert.match(between('derby', { source }).text, /on delete restrict/u);
  assert.doesNotMatch(between('firebird', { source, schema: '' }).text, /restrict/u); assert.match(between('firebird', { source, schema: '' }).text, /on update cascade/u);
  const duck = between('duckdb'); assert.ok(duck.left.includes('Foreign key FK_OWNER: on delete cascade')); assert.doesNotMatch(duck.text, /cascade/u); assert.deepEqual([duck.later, duck.isOneByOne], [[], true], 'it cannot add a reference to a table that is there');
});

test('the time of now goes along, a type that no key can have does not', () => {
  const source = detail(); source.columns.push(column('SEEN', 'TIMESTAMP', { defaultValue: 'CURRENT_TIMESTAMP' }), column('NOTE', 'CHARACTER LARGE OBJECT'), column('CODE', 'CHARACTER VARYING(3000)')); source.indexes.push({ name: 'IX_NOTE', unique: false, columns: ['NOTE'] }, { name: 'IX_CODE', unique: false, columns: ['CODE'] });
  assert.match(between('derby', { source }).text, /SEEN +timestamp +default current_timestamp/u);
  assert.ok(between('derby', { source }).left.includes('Index IX_NOTE: the type of NOTE cannot be in a key or an index there')); assert.ok(!between('derby', { source }).left.some(text => /IX_CODE/u.test(text)));
  const server = between('mysql', { source, schema: 'shop' }); assert.match(server.text, /SEEN +datetime\(6\) +default current_timestamp\(6\) null/u); assert.ok(server.left.includes('Index IX_CODE: the type of CODE cannot be in a key or an index there'));
  assert.match(server.text, /AMOUNT +decimal\(10, 2\) +default 0 +null comment 'How much'/u); assert.match(server.text, /create index IX_NAME\s+on shop\.taken_over \(`Mixed name`, AMOUNT\)/u);
});

test('a table of MySQL or SQLite goes to an engine behind a driver', () => {
  const model = { table: { name: 'sample', comment: 'About it' }, columns: [{ id: 'a', name: 'id', type: 'int', notNull: true, counted: true, kind: 'NORMAL' }, { id: 'b', name: 'name', type: 'varchar(20)', kind: 'NORMAL', expression: "'it''s'" }, { id: 'c', name: 'note', type: 'text', kind: 'NORMAL' }, { id: 'd', name: 'both', type: 'int', kind: 'STORED GENERATED', expression: 'id + 1' }],
    keys: [{ primary: true, name: 'PRIMARY', columns: [{ column: 'a' }] }, { primary: false, name: 'sqlite_autoindex_sample_1', columns: [{ column: 'b' }] }], foreignKeys: [{ name: '', schema: '', table: 'sample', columns: [{ column: 'd', target: 'id' }], onDelete: 'set null' }],
    indexes: [{ name: 'ix_note', columns: [{ column: 'c', length: 10 }] }, { name: 'ix_name', unique: true, columns: [{ column: 'b', order: 'desc' }] }, { name: 'ix_words', type: 'FULLTEXT', columns: [{ column: 'b' }] }], checks: [{ name: '', predicate: 'id > 0' }] };
  const source = detailOf(model), made = plainCopy(source, { schema: 'shop', name: 'sample' }, { schema: 'PUBLIC', table: 'taken_over', columns: source.columns.map(({ name, type }) => ({ name, type: newType({ type }, 'mysql', 'h2'), from: name })) }, { taken: [], tables: [], isSameSource: false }, { source: 'mysql', dialect: 'h2' });
  assert.deepEqual(made.left, ['Counter of id', 'Expression of both', 'Index ix_note', 'Index ix_words', 'Check']);
  assert.match(made.text, /"name" varchar\(20\) +default 'it''s'\s+unique,/u); assert.match(made.text, /create unique index "ix_name"\s+on PUBLIC\."taken_over" \("name" desc\);/u); assert.doesNotMatch(made.text, /autoindex/u);
  assert.match(made.later[0], /foreign key \("both"\) references PUBLIC\."taken_over" \("id"\)\s+on delete set null/u);
});

test('the numbers of a column that counts by itself come along, and it goes on behind them', async () => {
  const counters = [{ name: 'ID', isDown: false, step: '5', isAlways: true }], sent = [], run = last => async sql => { sent.push(sql); return { rows: /^select m/u.test(sql) ? [[last]] : [] }; };
  assert.deepEqual(['h2', 'derby', 'postgresql', 'firebird'].map(dialect => isOverriding(counters, dialect)), [true, false, true, true]);
  assert.deepEqual([openCounters('T', counters, { dialect: 'derby' }), openCounters('T', counters, { dialect: 'h2' })], [['alter table T alter column ID set generated by default'], []]);
  await advanceCounters(run('15'), 'T', counters, { dialect: 'derby' }); assert.deepEqual(sent.splice(0), ['select max(ID) from T', 'alter table T alter column ID set generated always', 'alter table T alter column ID restart with 20']);
  await advanceCounters(run('9223372036854775000'), 'T', [{ name: 'ID', isDown: true, step: '-1' }], { dialect: 'firebird' }); assert.deepEqual(sent.splice(0), ['select min(ID) from T', 'alter table T alter column ID restart with 9223372036854774999']);
  await advanceCounters(run('15'), 'public.t', [{ name: 'id' }], { dialect: 'postgresql' }); assert.deepEqual(sent.splice(0)[1], "select pg_catalog.setval(pg_catalog.pg_get_serial_sequence('public.t', 'id'), 15)");
  await advanceCounters(run(null), 'T', counters, { dialect: 'h2' }); assert.deepEqual(sent, ['select max(ID) from T'], 'an empty table begins where its source began');
  await assert.rejects(takenNames(async () => ({ rows: [], truncated: true }), 'h2', 'PUBLIC'), /too many indexes\. Use Data Only\./u);
});

test('MySQL and SQLite hold what a column of a driver holds', () => {
  const types = { 'NUMERIC(10, 2)': 'decimal(10, 2)', numeric: 'decimal(65, 30)', 'CHARACTER VARYING(20)': 'varchar(20)', 'varchar(5000)': 'longtext', 'timestamp(3)': 'datetime(6)', 'timestamp with time zone': 'varchar(64)', timestamptz: 'varchar(64)', date: 'date', time: 'time(6)', int4: 'bigint', hugeint: 'decimal(39)', float8: 'double precision', bool: 'bool', bytea: 'longblob', clob: 'longtext' };
  for (const [type, wanted] of Object.entries(types)) assert.equal(newType({ type }, 'postgresql', 'mariadb'), wanted, type);
  assert.deepEqual([newType({ type: 'BLOB SUB_TYPE TEXT' }, 'firebird', 'sqlite'), newType({ type: 'BLOB SUB_TYPE BINARY' }, 'firebird', 'sqlite'), newType({ type: 'numeric(10, 2)' }, 'h2', 'sqlite')], ['text', 'blob', 'decimal(10, 2)']);
  // SQLite says little about the values with such a word, and keeps the types that the original proposes for it.
  assert.deepEqual([newType({ type: 'numeric' }, 'sqlite', 'mysql'), newType({ type: 'varchar(20)' }, 'sqlite', 'mysql')], ['bigint', 'tinytext']);
  assert.deepEqual(['h2', 'derby', 'firebird'].map(to => newType({ type: 'timestamptz' }, 'postgresql', to)), ['timestamp with time zone', 'varchar(64)', 'timestamp with time zone']);
});

const sending = refuses => { const sent = []; return { sent, service: { consoleQueryLimits: {}, query: async sql => { sent.push(sql); if (refuses?.test(sql)) throw Object.assign(Error('Duplicate key'), { sqlState: '23000' }); }, getSessionState: () => ({ connected: true, inTransaction: true }) } }; };
const rowsInto = (dialect, rows, { refuses, type = 'integer', ...more } = {}) => { const { sent, service } = sending(refuses), told = []; return transferRows({ read: each => each(rows), target: { service, session: 's', dialect, table: 'T', ...more }, columns: [{ name: 'N', type, at: 0 }], ...(more.errors && { errors: { write: async text => { told.push(text); } } }) }).then(result => ({ sent, told, result }), error => ({ sent, told, error })); };
test('Firebird gets its rows in blocks, and DuckDB says that one refused row takes back all', async () => {
  assert.deepEqual((await rowsInto('firebird', [['1'], ['2']])).sent, ['execute block as\nbegin\ninsert into T (N)\nvalues (1);\ninsert into T (N)\nvalues (2);\nend']);
  assert.equal((await rowsInto('firebird', Array.from({ length: 401 }, (_none, at) => [String(at)]))).sent.length, 3, '255 statements are the most of a block');
  const few = await rowsInto('firebird', [['1'], ['2']], { refuses: /\(2\)/u, errors: true }); assert.deepEqual([few.result, few.told], [{ rows: 1, failed: 1 }, ['-- Duplicate key\ninsert into T (N)\nvalues (2);\n']]);
  const none = await rowsInto('duckdb', [['1'], ['2']], { refuses: /insert/u, errors: true }); assert.equal(none.error.message, 'Duplicate key. DuckDB takes back everything when it refuses one row.'); assert.ok(!none.sent.some(sql => /savepoint/u.test(sql)));
  assert.deepEqual((await rowsInto('duckdb', [['1'], ['2']], { isOneByOne: true })).sent, ['insert into T (N)\nvalues (1)', 'insert into T (N)\nvalues (2)']);
  assert.deepEqual((await rowsInto('h2', [['1'], ['2']], { isOverriding: true })).sent, ['insert into T (N)\noverriding system value\nvalues (1),\n       (2)']);
});

test('a time goes from one engine to the other with its zone', async () => {
  const one = async (dialect, value, type = 'timestamp with time zone') => /'(.*)'/u.exec((await rowsInto(dialect, [[value]], { type })).sent[0])?.[1];
  assert.equal(await one('h2', '2026-12-31 17:36:49.239571+09'), '2026-12-31 17:36:49.239571+09:00'); assert.equal(await one('firebird', '2026-12-31 17:36:49.239571+9:30'), '2026-12-31 17:36:49.2395+09:30');
  assert.equal(await one('duckdb', '2026-12-31 17:36:49.2395 Asia/Seoul'), '2026-12-31 17:36:49.2395 Asia/Seoul'); assert.equal(await one('postgresql', '10:11:12-3', 'time with time zone'), '10:11:12-03:00');
  assert.equal(await one('postgresql', '2026-12-31'), '2026-12-31'); assert.match((await rowsInto('h2', [['tomorrow']], { type: 'timestamp' })).error.message, /"tomorrow" is no value for N/u);
});

test('Firebird and DuckDB take an import; another driver of its own does not', () => {
  const place = row => treePlace(row)?.importData === true, custom = dialect => ({ kind: 'jdbc-profile', contextValue: 'rocketbrain.jdbcProfileActive', sourceId: 'one', dialect });
  assert.deepEqual([place({ kind: 'source-folder', objectKind: 'table', parent: { kind: 'firebird-profile' } }), place({ kind: 'source-schema', parent: custom('duckdb') }), place({ kind: 'source-schema', parent: custom('oracle') }), place({ kind: 'source-schema', parent: { ...custom('duckdb'), sourceId: undefined } })], [true, true, false, false]);
  assert.match(String(placeValue(treePlace({ kind: 'source-folder', objectKind: 'table', parent: { kind: 'firebird-profile' } }))), /importData/u);
  // Firebird has no schemas. The window needs a word for the only place there is.
  const item = { id: 'f', engine: 'firebird', dialect: 'firebird', revision: '1', server: 'here', active: () => true }, snapshot = { connectionId: 'one', connection: { catalog: null, schema: null }, objects: [{ name: 'T', kind: 'TABLE' }] };
  const target = destination({ find: () => item, loginId: () => 1, jdbcCatalog: () => snapshot }, item);
  assert.deepEqual([NAMELESS, target.isNameless, target.schema, schemaNames(snapshot, 'firebird')], ['default', true, 'default', ['default']]);
});
