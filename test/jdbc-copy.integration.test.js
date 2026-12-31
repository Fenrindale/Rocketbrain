'use strict';

// Copy Table and Import with the engines themselves, in throwaway databases. An engine is skipped without its files; Firebird needs a server that may be written to
// (ROCKETBRAIN_FIREBIRD_WRITE_URL, a URL with createDatabaseIfNotExist, and its user and password).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createDataTransfer } = require('../src/db/data-transfer-vscode');
const { destination } = require('../src/db/jdbc-transfer');
const { namesOf } = require('../src/db/tree-objects');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { sqliteTableModel } = require('../src/db/table-editor-vscode');
const { readTable } = require('../src/db/sqlite-profile-tree');

const env = process.env, javaHome = env.ROCKETBRAIN_JDBC_JAVA_HOME;
const DRIVERS = { h2: ['ROCKETBRAIN_H2_TEST_JAR', 'org.h2.Driver'], hsqldb: ['ROCKETBRAIN_HSQLDB_TEST_JAR', 'org.hsqldb.jdbc.JDBCDriver'], derby: ['ROCKETBRAIN_DERBY_TEST_JAR', 'org.apache.derby.iapi.jdbc.AutoloadedDriver'],
  firebird: ['ROCKETBRAIN_FIREBIRD_TEST_JAR', 'org.firebirdsql.jdbc.FBDriver'], duckdb: ['ROCKETBRAIN_DUCKDB_TEST_JAR', 'org.duckdb.DuckDBDriver'], postgresql: ['ROCKETBRAIN_POSTGRES_TEST_JAR', 'org.postgresql.Driver'] };
const isReady = engine => Boolean(javaHome && env[DRIVERS[engine][0]] && (engine !== 'firebird' || env.ROCKETBRAIN_FIREBIRD_WRITE_URL) && (engine !== 'postgresql' || env.ROCKETBRAIN_POSTGRES_TEST_BIN));
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/** A database of this engine that nobody else has: { source (as Database Explorer lends it), run, rows, describe }. */
async function databaseOf(t, engine) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-copy-')), file = path.join(folder, 'one').replaceAll('\\', '/'), [variable, driverClass] = DRIVERS[engine], jar = env[variable];
  let credential = { h2: { url: `jdbc:h2:${file}`, user: 'sa', password: '' }, hsqldb: { url: `jdbc:hsqldb:file:${file}`, user: 'SA', password: '' }, derby: { url: `jdbc:derby:${file};create=true`, user: 'APP', password: 'app' }, duckdb: { url: `jdbc:duckdb:${file}.duckdb`, user: '', password: '' },
    firebird: { url: String(env.ROCKETBRAIN_FIREBIRD_WRITE_URL).replace('%', randomUUID().slice(0, 8)), user: env.ROCKETBRAIN_FIREBIRD_WRITE_USER, password: env.ROCKETBRAIN_FIREBIRD_WRITE_PASSWORD } }[engine], fixture;
  if (engine === 'postgresql') {
    fixture = await require('./helpers/postgresql-fixture').startPostgreSqlFixture(env.ROCKETBRAIN_POSTGRES_TEST_BIN);
    await fixture.ownerQuery('GRANT CREATE ON SCHEMA pilot TO rb_fixture; GRANT CREATE ON DATABASE ' + fixture.route.database + ' TO rb_fixture');
    credential = { url: `jdbc:postgresql://${fixture.route.host}:${fixture.route.port}/${fixture.route.database}?currentSchema=pilot`, user: fixture.auth.user, password: fixture.auth.password };
  }
  const libraries = engine === 'derby' ? fs.readdirSync(path.dirname(jar)).filter(name => /^derby.*\.jar$/u.test(name) && name !== path.basename(jar)).map(name => ({ jar: path.join(path.dirname(jar), name), path: path.join(path.dirname(jar), name), sha256: sha(path.join(path.dirname(jar), name)) })) : [];
  const jdbc = createJdbcSource({ engine, dialect: engine, profile: { jar, sha256: sha(jar), driverClass, libraries }, credential, getJavaHome: () => javaHome });
  // Everybody shares the process, as in Database Explorer, so none of them ends it.
  const shared = { ...jdbc, close: async () => {} }, own = new LiveConsoleService(shared); await own.openSession('own', { readOnly: false });
  // Each of them ends, whatever became of the one before it.
  t.after(async () => { for (const end of [() => own.dispose(), () => jdbc.close(), () => fixture?.close(), () => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 })]) try { await end(); } catch (error) { t.diagnostic(`ended with: ${error.message}`); } });
  const run = sql => own.query(sql, { ...own.consoleQueryLimits, sessionId: 'own', maxRows: 1000, allowUnboundedDml: true, direct: true });
  const state = own._session('own').connection.state(), schema = state.schema ?? '', item = { id: randomUUID(), name: engine, engine: engine === 'duckdb' ? 'custom-jdbc' : engine, dialect: engine, importAllowed: true, revision: '1', server: 'here', active: () => true };
  const live = { find: () => item, loginId: () => 1, jdbcCatalog: () => ({ connectionId: 'one', connection: { catalog: state.catalog, schema: state.schema }, objects: [] }) };
  const source = { family: 'jdbc', id: item.id, name: engine, item, names: namesOf({ family: 'jdbc', dialect: engine, current: schema }), destination: destination(live, item), assertCurrent() {},
    async lend(work) { const service = new LiveConsoleService(shared); try { return await work(service); } finally { await service.dispose(); } } };
  return { source, engine, run, schema, catalog: state.catalog ?? undefined, rows: async sql => (await run(sql)).rows,
    describe: async name => { const service = new LiveConsoleService(shared); try { return await service.describe({ name, schema: schema || undefined, catalog: state.catalog ?? undefined, kind: 'TABLE' }); } finally { await service.dispose(); } } };
}
/** A SQLite file with the same members. */
function sqliteOf(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-copy-lite-')), file = path.join(folder, 'one.sqlite'), { DatabaseSync } = require('node:sqlite'); t.after(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));
  const use = work => { const db = new DatabaseSync(file); try { return work(db); } finally { db.close(); } }; use(db => db.exec('create table other(id integer primary key)'));
  const source = { family: 'sqlite', id: randomUUID(), name: 'one.sqlite', names: namesOf({ family: 'sqlite', dialect: 'sqlite', current: 'main' }), assertCurrent() {}, item: { route: () => ({ file }) }, tableModel: async ({ name }) => sqliteTableModel(await readTable(file, name)),
    async lend(work) { const own = new LiveConsoleService(createSqliteSource({ file })); try { return await work(own); } finally { await own.dispose(); } } };
  return { source, engine: 'sqlite', schema: 'main', run: async sql => use(db => db.exec(sql)), rows: async sql => use(db => db.prepare(sql).all().map(row => Object.values(row).map(value => value === null ? null : String(value)))) };
}
/** A schema of a throwaway MySQL server with the same members. */
async function mysqlOf(t) {
  const { MysqlService } = require('../src/db/mysql'), { contextOf, loadSource } = require('../src/db/object-source'), { readMysqlTable } = require('../src/db/mysql-table-model');
  const fixture = await require('../scripts/integration-mysql').startMysqlFixture(), connection = await require('mysql2/promise').createConnection({ ...fixture.config, rowsAsArray: true, dateStrings: true, supportBigNumbers: true, bigNumberStrings: true }), service = new MysqlService(fixture.config);
  t.after(async () => { for (const end of [() => connection.end(), () => service.dispose(), () => (fixture.stop ?? fixture.close)()]) try { await end(); } catch (error) { t.diagnostic(`ended with: ${error.message}`); } });
  const query = async (text, values) => { const [rows, fields] = await connection.query(text, values); return { rows, columns: fields?.map(field => field.name) }; }, context = await contextOf(query), { dialect, database: schema } = context, load = object => loadSource(query, context, object);
  const source = { family: 'mysql', id: randomUUID(), name: 'server', names: namesOf({ family: 'mysql', dialect, current: schema }), lend: work => work(service),
    tableModel: async ({ name }) => ({ tables: (await query("select TABLE_NAME from information_schema.TABLES where TABLE_SCHEMA = database() and TABLE_TYPE = 'BASE TABLE'")).rows.map(([table]) => ({ name: table })), model: name && (await readMysqlTable(query, load, { schema, name, dialect })).model }) };
  return { source, engine: 'mysql', schema, run: query, rows: async sql => (await query(sql)).rows.map(row => row.map(value => value === null ? null : String(value))) };
}
/** Runs the window Copy Table on tables of these databases the way a user does who changes nothing but what `choose` changes. Gives { state, statement, left, told }. */
async function copy(databases, from, to, { choose = () => {}, dataOnly = false, file, meanwhile } = {}) {
  const told = [], sources = new Map(databases.map(({ source }) => [source.id, source])); let seen = {}, transfer;
  const say = kind => async (text, ...rest) => { told.push(`${kind}: ${text}`); return rest.at(-1) === 'Import' ? 'Import' : undefined; };
  const vscode = { window: { showInformationMessage: say('said'), showWarningMessage: say('warned'), showErrorMessage: say('failed') }, workspace: { getConfiguration: () => ({ get: () => undefined }) }, env: {} };
  const execute = async (command, { id, from: list }) => {
    assert.equal(command, 'rocketbrain.desktop.importData');
    const ask = async (action, request) => { const answer = await transfer.answer({ id, action, ...request }); if (answer.error) throw Error(answer.error); return answer; }, [first] = list;
    const spec = { ...first, ...(first.kind === 'table' && { dataOnly }) }, read = await ask('read', { from: spec }), found = await ask('target', { from: spec, to, name: to.table ?? 'copy' });
    const pair = { from: spec, to: { ...to, table: found.table, existing: found.existing, asNull: false, columns: found.columns.map(column => ({ name: column.name, type: column.type, from: column.generated && found.existing ? null : column.from ?? column.name })), ...(file && { errors: file }) } };
    choose(pair.to, read);
    const answer = found.existing ? {} : await ask('statement', pair); seen = { statement: answer.text, left: answer.left ?? [] }; await meanwhile?.();
    return { list: [pair] };
  };
  transfer = createDataTransfer(vscode, { execute, sources: { ofId: id => sources.get(id), list: () => [] }, withProgress: (_title, work) => work(new AbortController().signal, () => {}) });
  const { state } = await transfer.importData({ from: [from], to });
  return { state, told, ...seen };
}
const of = (database, name, more) => ({ kind: 'table', source: database.source.id, schema: database.schema, name, ...more }), into = (database, table, more) => ({ source: database.source.id, schema: database.schema, table, ...more });

const LONG = '가나다'.repeat(8000);
const TABLES = {
  h2: { name: 'SAMPLE', sql: ['create table OWNER_T(ID integer primary key, NAME varchar(40))', "insert into OWNER_T values (1, 'one'), (2, 'two')",
    `create table SAMPLE(ID integer generated always as identity(start with 10 increment by 5) primary key, "Mixed name" varchar(20) default 'x' not null, AMOUNT numeric(10,2) default 0, TOTAL numeric(12,2) generated always as (AMOUNT * 2), SEEN timestamp default current_timestamp, OWNER_ID integer, PARENT integer, BYTES blob, constraint CK_AMOUNT check (AMOUNT >= 0 and "Mixed name" <> 'it''s AMOUNT'), constraint UQ_NAME unique("Mixed name", AMOUNT), constraint FK_OWNER foreign key (OWNER_ID) references OWNER_T(ID) on delete cascade, constraint FK_SELF foreign key (PARENT) references SAMPLE(ID))`,
    'create index IX_NAME on SAMPLE("Mixed name" desc, AMOUNT)', "comment on table SAMPLE is 'About it'", "comment on column SAMPLE.AMOUNT is 'How much'",
    `insert into SAMPLE("Mixed name", AMOUNT, OWNER_ID, PARENT, BYTES) values ('a', 1.5, 1, null, X'0102'), ('b', 2.5, 2, 10, null)`] }
};
TABLES.hsqldb = { name: 'SAMPLE', sql: TABLES.h2.sql.map(sql => sql.replace('start with 10 increment', 'start with 10, increment').replace('"Mixed name" desc', '"Mixed name"')) };
TABLES.derby = { name: 'SAMPLE', sql: TABLES.hsqldb.sql.filter(sql => !sql.startsWith('comment')).map(sql => sql.replace('ID integer primary key', 'ID integer not null primary key').replace(' on delete cascade', '').replace('"Mixed name", AMOUNT)', '"Mixed name" desc, AMOUNT)').replace('unique("Mixed name" desc, AMOUNT)', 'unique("Mixed name", OWNER_ID)').replace(/X'0102'/u, "cast(X'0102' as blob)")) };
TABLES.firebird = { name: 'SAMPLE', sql: ['create table OWNER_T(ID integer not null primary key, NAME varchar(40))', "insert into OWNER_T values (1, 'one')", "insert into OWNER_T values (2, 'two')",
  `create table SAMPLE(ID integer generated always as identity (start with 10 increment by 5) primary key, "Mixed name" varchar(20) default 'x' not null, AMOUNT numeric(10,2) default 0, TOTAL computed by (AMOUNT * 2), SEEN timestamp default current_timestamp, OWNER_ID integer, PARENT integer, BYTES blob, NOTE blob sub_type text, constraint CK_AMOUNT check (AMOUNT >= 0 and "Mixed name" <> 'it''s AMOUNT'), constraint UQ_NAME unique("Mixed name", AMOUNT), constraint FK_OWNER foreign key (OWNER_ID) references OWNER_T(ID) on delete cascade, constraint FK_SELF foreign key (PARENT) references SAMPLE(ID))`,
  'create descending index IX_NAME on SAMPLE("Mixed name")', 'create index IX_UP on SAMPLE computed by (upper("Mixed name"))', "comment on table SAMPLE is 'About it'", "comment on column SAMPLE.AMOUNT is 'How much'",
  `insert into SAMPLE("Mixed name", AMOUNT, OWNER_ID, BYTES) values ('a', 1.5, 1, X'0102')`, `insert into SAMPLE("Mixed name", AMOUNT, OWNER_ID, PARENT) values ('b', 2.5, 2, 10)`] };
TABLES.duckdb = { name: 'sample', sql: ['create table owner_t(id integer primary key, name varchar)', "insert into owner_t values (1, 'one'), (2, 'two')",
  `create table sample(id integer primary key, "Mixed name" varchar default 'x' not null, amount decimal(10,2) default 0 check (amount >= 0 and "Mixed name" <> 'it''s amount'), total decimal(12,2) generated always as (amount * 2), seen timestamp default current_timestamp, owner_id integer references owner_t(id), kind enum('Sad', 'a b'), tags integer[], bytes blob, unique("Mixed name", amount))`,
  'create index ix_name on sample("Mixed name")', 'create index ix_up on sample((upper("Mixed name")))', "comment on table sample is 'About it'", "comment on column sample.amount is 'How much'",
  `insert into sample(id, "Mixed name", amount, owner_id, kind, tags, bytes) values (10, 'a', 1.5, 1, 'Sad', [1, 2], '\\x01\\x02'::blob), (15, 'b', 2.5, 2, 'a b', null, null)`] };
TABLES.postgresql = { name: 'sample', sql: ['create table owner_t(id integer primary key, name varchar(40))', "insert into owner_t values (1, 'one'), (2, 'two')", "create type mood as enum ('sad', 'a b')",
  `create table sample(id integer generated always as identity (start with 10 increment by 5) primary key, "Mixed name" varchar(20) default 'x' not null, amount numeric(10,2) default 0, total numeric(12,2) generated always as (amount * 2) stored, seen timestamptz default now(), owner_id integer references owner_t(id) on delete cascade deferrable, parent integer constraint fk_self references sample(id), kind mood default 'sad', tags text[], bytes bytea, number serial, constraint ck_amount check (amount >= 0 and "Mixed name" <> 'it''s amount'), constraint uq_name unique ("Mixed name", amount))`,
  'create index ix_name on sample("Mixed name" desc, amount) include (owner_id) where amount > 0', 'create index ix_up on sample(upper("Mixed name"))', 'create index ix_tags on sample using gin (tags)', "comment on table sample is 'About it'", "comment on column sample.amount is 'How much'", "comment on index ix_up is 'For searching'",
  `insert into sample("Mixed name", amount, owner_id, tags, bytes) values ('a', 1.5, 1, '{x,"y z"}', '\\x0102')`, `insert into sample("Mixed name", amount, owner_id, parent, kind) values ('b', 2.5, 2, 10, 'a b')`] };

for (const engine of Object.keys(DRIVERS)) test(`${engine}: a copy has the parts of its table and goes on counting`, { skip: !isReady(engine), timeout: 240000 }, async t => {
  const database = await databaseOf(t, engine), { name, sql } = TABLES[engine], upper = name === 'SAMPLE', word = text => upper ? text.toUpperCase() : text;
  for (const text of sql) await database.run(text);
  const second = word('second_one'), done = await copy([database], of(database, name), into(database, second));
  t.diagnostic(done.statement); assert.deepEqual([done.state, done.told.filter(text => !text.startsWith('warned: Import data'))], ['applied', [`said: 2 rows were copied to ${second}.`]]); assert.deepEqual(done.left, []);
  const before = await database.describe(name), after = await database.describe(second);
  const bare = ({ columns, keys = [], foreignKeys = [], indexes = [], checks = [], comment }, own) => ({ comment, columns: columns.map(({ defaultValue, identity, ...column }) => ({ ...column, identity: identity && { mode: identity.mode, increment: identity.increment }, initial: defaultValue?.replaceAll(own, '#').replace(/_\w+_seq/u, '').replace(/^AUTOINCREMENT.*/u, '') })),
    keys: keys.map(({ primary, columns: list }) => [primary, list]).sort(), links: foreignKeys.map(link => [link.table === own ? '#' : link.table, link.columns, link.referenced, link.onDelete]).sort(), indexes: indexes.map(index => [index.unique, index.columns, index.where]).map(item => JSON.stringify(item)).sort(), checks: checks.map(check => check.text.replaceAll(own, '#')).filter(text => !/^\(\S+ IS NOT NULL\)$/u.test(text)).sort() });
  assert.deepEqual(bare(after, second), bare(before, name));
  // The values, also those of the columns that count by themselves; the computed ones follow.
  const all = table => database.rows(`select * from ${table} order by 1`); assert.deepEqual(await all(second), await all(name)); assert.equal((await all(second)).length, 2);
  if (engine !== 'duckdb') { await database.run(`insert into ${second}("Mixed name", ${word('amount')}) values ('c', 9)`); assert.equal((await database.rows(`select ${word('id')} from ${second} where ${word('amount')} = 9`))[0][0], '20'); }
  await assert.rejects(database.run(`insert into ${second}("Mixed name", ${word('amount')}${engine === 'duckdb' ? ', id' : ''}) values ('d', -1${engine === 'duckdb' ? ', 99' : ''})`), /check|constraint|CK_AMOUNT/iu);
  if (engine === 'duckdb') { assert.deepEqual((await database.rows("select count(*) from duckdb_indexes() where table_name = 'second_one'"))[0], ['2']); assert.deepEqual((await database.rows("select count(*) from duckdb_constraints() where table_name = 'second_one' and constraint_type = 'UNIQUE'"))[0], ['1']); }

  // Fewer columns, and other names: what needs a missing column stays behind, the rest follows the new names.
  const third = word('third_one'), other = await copy([database], of(database, name), into(database, third), { choose: to => { to.columns = to.columns.filter(column => column.from.toLowerCase() !== 'owner_id'); to.columns.find(column => column.from.toLowerCase() === 'amount').name = 'New "price"'; } });
  t.diagnostic(`${other.statement}\n${other.left.join('\n')}`); assert.equal(other.state, 'applied', other.told.join('\n')); assert.ok(other.left.some(text => /^Foreign key .*owner_id is not copied$/iu.test(text)), other.left.join('\n'));
  assert.deepEqual((await database.rows(`select "New ""price""", ${word('total')} from ${third} order by 1`)).map(row => row.map(Number)), [[1.5, 3], [2.5, 5]]);
  await assert.rejects(database.run(`insert into ${third}("Mixed name", "New ""price"""${engine === 'duckdb' ? ', id' : ''}) values ('d', -1${engine === 'duckdb' ? ', 99' : ''})`), /check|constraint|CK_AMOUNT/iu);
});

for (const engine of ['h2', 'postgresql', 'firebird']) test(`${engine}: a definition that changes behind DDL Preview stops the copy, and Data Only takes the rows alone`, { skip: !isReady(engine), timeout: 180000 }, async t => {
  const database = await databaseOf(t, engine), { name, sql } = TABLES[engine], word = text => name === 'SAMPLE' ? text.toUpperCase() : text; for (const text of sql) await database.run(text);
  const stopped = await copy([database], of(database, name), into(database, word('late_one')), { meanwhile: () => database.run(`create index ${word('ix_late')} on ${name}(${word('owner_id')})`) });
  assert.equal(stopped.state, 'failed'); assert.match(stopped.told.at(-1), /^failed: The rows for late_one were not copied: The definition of the source or the names of the destination changed\. Review DDL Preview again\.$/iu);
  await assert.rejects(database.rows(`select * from ${word('late_one')}`), /late_one/iu, 'and there is no table');
  await assert.rejects(copy([database], of(database, name), into(database, word('late_one')), { dataOnly: true, choose: to => { to.columns[1].type = 'mood(1) x'; } }), /built-in column type/u);
  const plain = await copy([database], of(database, name), into(database, word('late_one')), { dataOnly: true }); assert.equal(plain.state, 'applied', plain.told.join('\n')); assert.doesNotMatch(plain.statement, /key|constraint|identity|index/iu); assert.equal((await database.rows(`select * from ${word('late_one')}`)).length, 2);
});

for (const engine of ['firebird', 'duckdb']) test(`${engine}: a file goes into a new table and into one that is there, and long texts stay whole`, { skip: !isReady(engine), timeout: 180000 }, async t => {
  const database = await databaseOf(t, engine), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-copy-file-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const csv = path.join(folder, 'towns.csv'); fs.writeFileSync(csv, `n,name,share\n${Array.from({ length: 1234 }, (_none, at) => `${at + 1},"Town ${at}; 'x'",${at}.5`).join('\n')}\n5000,"${LONG}",\n`);
  const file = { kind: 'file', path: csv, charset: 'UTF-8' }, made = await copy([database], file, into(database, 'towns'));
  t.diagnostic(made.statement); assert.deepEqual(made.told.at(-1), 'said: 1,235 rows were copied to towns.', made.told.join('\n'));
  const [[count, sum]] = await database.rows('select count(*), sum("n") from "towns"'); assert.deepEqual([count, Number(sum)], ['1235', 1234 * 1235 / 2 + 5000]);
  assert.deepEqual(await database.rows(`select ${engine === 'firebird' ? 'octet_length' : 'strlen'}("name") from "towns" where "n" = 5000`), [[String(Buffer.byteLength(LONG))]]);
  assert.deepEqual(await database.rows('select "name", "share" from "towns" where "n" = 3'), [["Town 2; 'x'", '2.5']]);

  // Rows that are refused go into a file where the engine lets the others stay.
  await database.run('create table KEPT(N integer not null primary key, T varchar(10))'); const few = path.join(folder, 'few.csv'); fs.writeFileSync(few, 'N,T\n1,a\n2,b\n2,c\nx,d\n3,e\n');
  const errors = path.join(folder, 'errors.sql'), kept = await copy([database], { ...file, path: few }, into(database, 'KEPT'), { file: errors });
  if (engine === 'firebird') { assert.match(kept.told.at(-1), /^warned: 3 rows were copied to KEPT\. 2 rows were refused/u); assert.deepEqual(await database.rows('select N, T from KEPT order by N'), [['1', 'a'], ['2', 'b'], ['3', 'e']]); assert.match(fs.readFileSync(errors, 'utf8'), /values \(2, 'c'\);/u); }
  else { assert.match(kept.told.at(-1), /^failed: .*DuckDB takes back everything when it refuses one row\./u); assert.deepEqual(await database.rows('select count(*) from KEPT'), [['0']]); }
});

// A table of a server or a file goes to an engine that a driver speaks to, and back. The parent of the first row comes after it.
const LITE = ["create table owner_t(id integer primary key, name text)", "insert into owner_t values (1, 'one')", `create table sample(id integer primary key, "Mixed name" varchar(20) default 'x' not null, amount numeric(10,2) default 0 check (amount >= 0), total numeric generated always as (amount * 2) stored, owner_id integer references owner_t(id), parent integer constraint fk_self references sample(id) on delete cascade, constraint uq_name unique ("Mixed name", amount))`,
  'create index ix_name on sample("Mixed name" desc)', 'create index ix_some on sample(amount) where amount > 0', 'pragma foreign_keys = off; insert into sample(id, "Mixed name", amount, owner_id, parent) values (10, \'a\', 1.5, 1, 15), (15, \'b\', 2.5, null, null)'];
const HERE = ['create table owner_t(id int primary key, name varchar(40))', "insert into owner_t values (1, 'one')", `create table sample(id int primary key auto_increment, \`Mixed name\` varchar(20) not null default 'x' comment 'Its ''name''', amount decimal(10,2) default 0, total decimal(12,2) generated always as (amount * 2) stored, seen datetime default current_timestamp, note text, owner_id int, parent int, constraint ck_amount check (amount >= 0), constraint uq_name unique (\`Mixed name\`, amount), constraint fk_owner foreign key (owner_id) references owner_t(id), constraint fk_self foreign key (parent) references sample(id) on delete cascade, key ix_note (note(10))) comment 'About it'`,
  'set foreign_key_checks = 0', "insert into sample(id, `Mixed name`, amount, owner_id, parent) values (10, 'a', 1.5, 1, 15), (15, 'b', 2.5, null, null)", 'set foreign_key_checks = 1'];
for (const [kind, sql, engines] of [['sqlite', LITE, ['h2', 'firebird', 'duckdb', 'postgresql']], ['mysql', HERE, ['hsqldb', 'derby', 'firebird', 'postgresql']]]) for (const engine of engines) test(`${kind} to ${engine} and back`, { skip: !isReady(engine) || kind === 'mysql' && env.ROCKETBRAIN_DDL_DISPLAY_LIVE !== '1', timeout: 300000 }, async t => {
  const one = kind === 'sqlite' ? sqliteOf(t) : await mysqlOf(t), other = await databaseOf(t, engine); for (const text of sql) await one.run(engine === 'duckdb' ? text.replace('1.5, 1, 15)', '1.5, 1, null)').replace('2.5, null, null)', '2.5, null, 10)') : text);
  const there = await copy([one, other], of(one, 'sample'), into(other, 'taken_over')); t.diagnostic(`${there.statement}\n${there.left.join('\n')}`); assert.equal(there.state, 'applied', there.told.join('\n'));
  const after = await other.describe('taken_over'), quoted = ['id', 'Mixed name', 'amount', 'total', 'owner_id', 'parent'].map(text => `"${after.columns.find(column => column.name.toLowerCase() === text.toLowerCase()).name}"`), wanted = engine === 'duckdb' ? [['10', 'a', 1.5, 3, 1, 0], ['15', 'b', 2.5, 5, 0, 10]] : [['10', 'a', 1.5, 3, 1, 15], ['15', 'b', 2.5, 5, 0, 0]];
  assert.deepEqual((await other.rows(`select ${quoted.join(', ')} from ${other.source.names.label('taken_over')} order by 1`)).map(([key, text, ...numbers]) => [key, text, ...numbers.map(Number)]), wanted);
  assert.deepEqual([after.keys.filter(key => key.primary).length, after.foreignKeys.length], [1, 1]); assert.ok(there.left.some(text => /^Foreign key .*: the destination has no table owner_t$/u.test(text)), there.left.join('\n')); assert.ok(there.left.includes('Expression of total') && there.left.some(text => text.startsWith('Check')), there.left.join('\n'));
  assert.equal(there.left.some(text => text === 'Foreign key fk_self: on delete cascade'), engine === 'duckdb');
  // And back, beside the first one. MySQL checks each row at once, so the parent has to be the first there.
  if (kind === 'mysql') await other.run(`update ${other.source.names.label('taken_over')} set ${quoted[5]} = null`);
  const back = await copy([one, other], of(other, 'taken_over'), into(one, 'sample_again')); t.diagnostic(`${back.statement}\n${back.left.join('\n')}`); assert.equal(back.state, 'applied', back.told.join('\n'));
  const mark = kind === 'mysql' ? '`' : '"'; assert.deepEqual((await one.rows(`select id, ${mark}Mixed name${mark}, amount, total, owner_id, parent from sample_again order by 1`)).map(([key, text, ...numbers]) => [key, text, ...numbers.map(Number)]), kind === 'mysql' ? wanted.map(row => [...row.slice(0, 5), 0]) : wanted);
  await assert.rejects(one.run(`insert into sample_again(id, ${mark}Mixed name${mark}, amount) values (99, 'a', 1.5)`), /unique|duplicate/iu); await assert.rejects(one.run("insert into sample_again(id) values (10)"), /unique|duplicate/iu);
  if (kind === 'mysql') assert.deepEqual(await one.rows("select COLUMN_NAME, COLUMN_TYPE, COLUMN_COMMENT from information_schema.COLUMNS where TABLE_SCHEMA = database() and TABLE_NAME = 'sample_again' order by ORDINAL_POSITION"), [['id', 'bigint', ''], ['Mixed name', 'varchar(20)', engine === 'derby' ? '' : "Its 'name'"], ['amount', 'decimal(10,2)', ''], ['total', 'decimal(12,2)', ''], ['seen', 'datetime(6)', ''], ['note', 'longtext', ''], ['owner_id', 'bigint', ''], ['parent', 'bigint', '']]);
  if (kind === 'sqlite') assert.match((await one.rows("select sql from sqlite_master where name = 'sample_again'"))[0][0], engine === 'duckdb' ? /references .?sample_again.? \(.?id.?\)/iu : /references .?sample_again.? \(.?id.?\)\s+on delete cascade/iu);
  else assert.deepEqual(await one.rows("select DELETE_RULE, REFERENCED_TABLE_NAME from information_schema.REFERENTIAL_CONSTRAINTS where CONSTRAINT_SCHEMA = database() and TABLE_NAME = 'sample_again'"), [['CASCADE', 'sample_again']]);
});

const PAIRS = [['h2', 'duckdb'], ['duckdb', 'firebird'], ['firebird', 'postgresql'], ['postgresql', 'h2'], ['hsqldb', 'derby'], ['derby', 'duckdb']];
for (const [one, other] of PAIRS) test(`${one} to ${other}: the parts every engine writes alike go along`, { skip: !isReady(one) || !isReady(other), timeout: 240000 }, async t => {
  const from = await databaseOf(t, one), to = await databaseOf(t, other), { name, sql } = TABLES[one]; for (const text of sql) await from.run(text);
  const done = await copy([from, to], of(from, name), into(to, 'taken_over'), { choose: made => { made.columns = made.columns.filter(column => !/^(?:kind|tags)$/iu.test(column.from)); } });
  t.diagnostic(`${done.statement}\n${done.left.join('\n')}`); assert.equal(done.state, 'applied', done.told.join('\n')); assert.ok(done.left.some(text => /^Check/u.test(text)) && done.left.some(text => /^Expression of/u.test(text)), done.left.join('\n'));
  assert.ok(done.left.some(text => /^Foreign key .*: the destination has no table owner_t$/iu.test(text)), done.left.join('\n'));
  const after = await to.describe('taken_over'), id = after.columns.find(column => /^id$/iu.test(column.name)); assert.equal(id.nullable, false); assert.deepEqual(after.keys.filter(key => key.primary).map(key => key.columns), [[id.name]]);
  if (!['firebird', 'derby'].includes(other) || one !== 'duckdb') assert.equal(after.foreignKeys.length, one === 'duckdb' ? 0 : 1, 'a reference to the table itself goes to the new one');
  if (other !== 'derby' && one !== 'derby') { assert.equal(after.comment, 'About it'); assert.equal(after.columns.find(column => /^amount$/iu.test(column.name)).comment, 'How much'); }
  assert.match(after.columns.find(column => /^mixed name$/iu.test(column.name)).defaultValue, /'x'/u);
  const quoted = text => `"${after.columns.find(column => column.name.toLowerCase() === text).name}"`, rows = await to.rows(`select ${['id', 'mixed name', 'amount', 'total', 'owner_id'].map(quoted).join(', ')} from ${to.source.names.label('taken_over')} order by 1`);
  assert.deepEqual(rows.map(([key, text, ...numbers]) => [key, text, ...numbers.map(Number)]), [['10', 'a', 1.5, 3, 1], ['15', 'b', 2.5, 5, 2]]);
});
