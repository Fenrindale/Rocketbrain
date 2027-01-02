'use strict';

// The keys of a whole schema and the names of the arguments of its routines, read with the real drivers. Each engine is skipped without its files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { LiveConsoleService } = require('../src/db/live/console-service');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_H2_TEST_JAR: h2, ROCKETBRAIN_HSQLDB_TEST_JAR: hsqldb, ROCKETBRAIN_DUCKDB_TEST_JAR: duckdb, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: postgres } = process.env;
/** What is made later is closed first. */
function folderOf(t) { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-links-')); t.after(() => setTimeout(() => fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }), 500)); return folder; }
async function consoleOf(t, dialect, jar, driverClass, credential) {
  const source = createJdbcSource({ engine: dialect, dialect, profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass, libraries: [] }, credential, getJavaHome: () => javaHome }), service = new LiveConsoleService(source);
  t.after(async () => { await service.dispose(); await source.close(); }); await service.openSession('a', { readOnly: false });
  return { service, run: async (...all) => { for (const sql of all) await service.query(sql, { sessionId: 'a', allowUnboundedDml: true }); } };
}
/** table: [its foreign keys, as from > table.to] | [what is unique], in small letters, for the engines differ in that. */
const told = catalog => Object.fromEntries(catalog.tables.map(table => [table.name, [table.foreignKeys.map(key => `${key.columns.map(column => column.name ?? column)} > ${key.referencedTable}.${key.columns.map((column, at) => column.referencedColumn ?? key.referencedColumns[at])}`).sort(), (table.uniqueKeys ?? ['?']).map(String).sort().filter((key, at, all) => key !== all[at - 1])]])
  .sort(([a], [b]) => a < b ? -1 : 1).map(item => JSON.parse(JSON.stringify(item).toLowerCase())));
const TABLES = ['CREATE TABLE shelf(id INT PRIMARY KEY, label VARCHAR(20) UNIQUE)', 'CREATE TABLE book(id INT PRIMARY KEY, shelf_id INT REFERENCES shelf(id), title VARCHAR(40), code INT, UNIQUE(title, code))',
  'CREATE TABLE page(book_title VARCHAR(40), book_code INT, nr INT, FOREIGN KEY (book_title, book_code) REFERENCES book(title, code))', 'CREATE TABLE cover(book_id INT UNIQUE REFERENCES book(id), again INT REFERENCES cover(book_id))'];
const KEYS = { book: [['shelf_id > shelf.id'], ['id', 'title,code']], cover: [['again > cover.book_id', 'book_id > book.id'], ['book_id']], page: [['book_title,book_code > book.title,code'], []], shelf: [[], ['id', 'label']] };

test('H2 tells the keys of a schema at once, unique indexes among them', { skip: !h2 || !javaHome, timeout: 90000 }, async t => {
  const { service, run } = await consoleOf(t, 'h2', h2, 'org.h2.Driver', { url: 'jdbc:h2:mem:links', user: 'sa', password: '' }); await run(...TABLES, 'CREATE UNIQUE INDEX one_page ON page(nr)', 'CREATE INDEX many ON page(book_code)');
  const catalog = await service.metadata(); assert.deepEqual(told(catalog), { ...KEYS, page: [KEYS.page[0], ['nr']] }); assert.equal(catalog.coverage.foreignKeys, 'loaded');
});
test('HSQLDB tells the keys of a schema and the arguments of its routines', { skip: !hsqldb || !javaHome, timeout: 90000 }, async t => {
  const { service, run } = await consoleOf(t, 'hsqldb', hsqldb, 'org.hsqldb.jdbc.JDBCDriver', { url: 'jdbc:hsqldb:mem:links', user: 'SA', password: '' });
  await run(...TABLES, 'CREATE FUNCTION price_of(book_id INT, rate INT) RETURNS INT RETURN book_id * rate'); const catalog = await service.metadata();
  assert.deepEqual(told(catalog), KEYS); assert.deepEqual(catalog.routines.map(({ name, parameters }) => [name, parameters]), [['PRICE_OF', ['BOOK_ID', 'RATE']]]);
});
test('DuckDB tells the keys of a schema', { skip: !duckdb || !javaHome, timeout: 90000 }, async t => {
  // In the memory each connection would have a database of its own.
  const folder = folderOf(t), { service, run } = await consoleOf(t, 'duckdb', duckdb, 'org.duckdb.DuckDBDriver', { url: `jdbc:duckdb:${path.join(folder, 'a.duckdb').replaceAll('\\', '/')}`, user: '', password: '' });
  await run(...TABLES); assert.deepEqual(told(await service.metadata()), KEYS);
});
test('PostgreSQL tells the keys of a schema, no partial index, and the arguments of its routines', { skip: !bin || !postgres || !javaHome, timeout: 180000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close()); const { route, auth } = fixture;
  await fixture.ownerQuery(`SET search_path = pilot; ${TABLES.join('; ')}; CREATE UNIQUE INDEX some_pages ON page(nr) WHERE nr > 5; CREATE UNIQUE INDEX wide ON page(nr) INCLUDE (book_code); CREATE UNIQUE INDEX low ON shelf(lower(label));
    CREATE TABLE part(id int PRIMARY KEY, near int REFERENCES part(id)) PARTITION BY RANGE (id); CREATE TABLE part_a PARTITION OF part FOR VALUES FROM (1) TO (9); CREATE TABLE of_part(part_id int REFERENCES part(id));
    CREATE FUNCTION price_of(book_id int, rate numeric DEFAULT 1, OUT total numeric) LANGUAGE sql AS 'SELECT book_id * rate'; CREATE FUNCTION price_of(title text) RETURNS int LANGUAGE sql AS 'SELECT 1'; CREATE FUNCTION bare(int, text) RETURNS int LANGUAGE sql AS 'SELECT 1';
    CREATE PROCEDURE put(book_id int, INOUT done int) LANGUAGE sql AS 'SELECT 1'; GRANT SELECT ON ALL TABLES IN SCHEMA pilot TO rb_fixture;`);
  const { service } = await consoleOf(t, 'postgresql', postgres, 'org.postgresql.Driver', { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=pilot`, user: auth.user, password: auth.password }), catalog = await service.metadata(), keys = told(catalog);
  assert.deepEqual({ book: keys.book, cover: keys.cover, page: keys.page, shelf: keys.shelf }, { ...KEYS, page: [KEYS.page[0], ['nr']] }); assert.deepEqual([keys.of_part[0], keys.part_a[0]], [['part_id > part.id'], ['near > part.id']]);
  assert.deepEqual(catalog.routines.filter(({ name }) => ['price_of', 'bare', 'put'].includes(name)).map(({ name, parameters }) => `${name}(${parameters ?? '?'})`).sort(), ['bare(?)', 'price_of(book_id,rate)', 'price_of(title)', 'put(book_id,done)']);
});
test('SQLite tells what is unique', async t => {
  const folder = folderOf(t), file = path.join(folder, 'a.sqlite'), db = new DatabaseSync(file); for (const sql of TABLES) db.exec(sql); db.exec('CREATE UNIQUE INDEX some ON page(nr) WHERE nr > 5'); db.close();
  const service = new LiveConsoleService(createSqliteSource({ file })); t.after(() => service.dispose());
  assert.deepEqual(told(await service.metadata()), KEYS);
});
