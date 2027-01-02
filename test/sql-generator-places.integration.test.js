'use strict';

// The script of the SQL Generator, with the constraints in each place and without the names of the server, makes the same tables again. Each engine is skipped without its files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { jdbcScriptText } = require('../src/db/jdbc-ddl');
const { isGeneratedName } = require('../src/db/generated-names');
const { driverDetail } = require('../src/db/engine-tree');
const { missing, openDatabase } = require('./helpers/engine-database');
const splitSql = text => text.split(/;\s*\n\n/u).map(part => part.trim()).filter(Boolean);

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_H2_TEST_JAR: h2, ROCKETBRAIN_HSQLDB_TEST_JAR: hsqldb, ROCKETBRAIN_DERBY_TEST_JAR: derby, ROCKETBRAIN_DUCKDB_TEST_JAR: duckdb, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: postgres } = process.env;
const folderOf = t => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-places-')); t.after(() => setTimeout(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }), 500)); return folder; };
const TABLES = ['CREATE TABLE shelf(id INT NOT NULL PRIMARY KEY, label VARCHAR(20) NOT NULL UNIQUE)', "CREATE TABLE book(id INT NOT NULL, part INT NOT NULL, shelf_id INT REFERENCES shelf(id), title VARCHAR(40) NOT NULL, days INT CHECK (days > 0), CONSTRAINT book_pk PRIMARY KEY (id, part), UNIQUE (title, part))",
  'CREATE TABLE loan(nr INT NOT NULL PRIMARY KEY, book_id INT, book_part INT, CONSTRAINT loan_book FOREIGN KEY (book_id, book_part) REFERENCES book(id, part))', 'CREATE INDEX by_days ON book(days)'], NAMES = ['shelf', 'book', 'loan'];

async function check(t, dialect, jar, driverClass, credential, schema, { places = ['column', 'table', 'after'], fold = name => name, libraries = [] } = {}) {
  const source = createJdbcSource({ engine: dialect, dialect, profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass, libraries }, credential, getJavaHome: () => javaHome }), service = new LiveConsoleService(source);
  t.after(async () => { await service.dispose(); await source.close(); }); await service.openSession('a', { readOnly: false }); const run = async list => { for (const sql of list) { try { await service.query(sql, { sessionId: 'a', allowUnboundedDml: true }); } catch (error) { throw Error(`${dialect}: ${error.message}\n${sql}`); } } };
  const describe = async () => { const list = [], { catalog } = service._session('a').connection.state(); for (const name of NAMES) { const detail = await service.describe({ name: fold(name), schema, catalog: catalog ?? undefined, kind: 'TABLE' }); assert.ok(detail.columns.length, JSON.stringify(detail).slice(0, 300)); list.push(driverDetail(detail, dialect)); } return list; };
  await compare(dialect, { run, read: describe, naming: source.naming?.() ?? service.naming }, schema, { places, fold });
}
/** Makes the tables, writes them with the constraints in each place, drops them and runs what was written: the same tables come back. */
async function compare(dialect, database, schema, { places, fold }) {
  const { run, read } = database;
  /** What a table is, without the names of the server. */
  const plain = details => details.map(({ columns, keys = [], foreignKeys = [], checks = [], indexes = [] }, at) => { const own = (kind, name, list) => isGeneratedName(dialect, fold(NAMES[at]), kind, name, list) ? '(server)' : name, names = columns.map(column => column.name);
    return { columns: columns.map(({ name, type, nullable }) => [name, type, nullable]), keys: keys.map(key => [own(key.primary ? 'primary' : 'unique', key.name, key.columns), key.columns.join()]).sort(), foreign: foreignKeys.map(key => [own('foreignKey', key.name, key.columns), key.columns.join(), key.table, key.referenced.join()]).sort(), checks: checks.map(item => [own('check', item.name, names), item.text]).sort(), indexes: indexes.filter(index => index.name === fold('by_days')).map(index => index.columns.join()) }; });
  await run(TABLES); const before = await read(), expected = JSON.stringify(plain(before)); assert.match(expected, /\(server\)/u, dialect);
  for (const place of places) {
    const script = jdbcScriptText(NAMES.map(name => ({ kind: 'table', name: fold(name), schema })), before, { dialect, naming: database.naming, qualified: false, place, surrogate: false });
    if (place === 'after') assert.match(script, /alter table \S+\n {4}add primary key/u); else assert.doesNotMatch(script, /alter table/u);
    await run([...NAMES].reverse().map(name => `DROP TABLE ${name}`)); await run(splitSql(script)); assert.equal(JSON.stringify(plain(await read())), expected, `${dialect} ${place}\n${script}`);
  }
}
const upper = { fold: name => name.toUpperCase() };
test('H2', { skip: !h2 || !javaHome, timeout: 90000 }, t => check(t, 'h2', h2, 'org.h2.Driver', { url: 'jdbc:h2:mem:places', user: 'sa', password: '' }, 'PUBLIC', upper));
test('HSQLDB', { skip: !hsqldb || !javaHome, timeout: 90000 }, t => check(t, 'hsqldb', hsqldb, 'org.hsqldb.jdbc.JDBCDriver', { url: 'jdbc:hsqldb:mem:places', user: 'SA', password: '' }, 'PUBLIC', upper));
test('Derby', { skip: !derby || !javaHome, timeout: 90000 }, t => check(t, 'derby', derby, 'org.apache.derby.iapi.jdbc.AutoloadedDriver', { url: 'jdbc:derby:memory:places;create=true', user: '', password: '' }, 'APP', { ...upper, libraries: [derby.replace('derby-10', 'derbyshared-10')].map(own => ({ jar: own, sha256: createHash('sha256').update(fs.readFileSync(own)).digest('hex') })) }));
test('Firebird', { skip: missing('firebird'), timeout: 120000 }, async t => {
  const database = await openDatabase(t, 'firebird'), fold = name => name.toUpperCase(); let naming;
  const read = async () => { const { objects, connection } = await database.catalog(); naming = connection.names; const list = []; for (const name of NAMES) list.push(driverDetail(await database.describe(objects.find(object => object.name === fold(name))), 'firebird')); return list; };
  await compare('firebird', { read, get naming() { return naming; }, run: async list => { for (const sql of list) await database.run(sql); } }, undefined, { places: ['column', 'table', 'after'], fold });
});
test('PostgreSQL', { skip: !bin || !postgres || !javaHome, timeout: 180000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close()); const { route, auth } = fixture; await fixture.ownerQuery('CREATE SCHEMA places AUTHORIZATION rb_fixture;');
  await check(t, 'postgresql', postgres, 'org.postgresql.Driver', { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=places`, user: auth.user, password: auth.password }, 'places');
});
