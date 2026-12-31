'use strict';

// Rename, Drop and Refresh Materialized View of the rows below PostgreSQL and H2 (docs/desktop-05670-engine-row-menus.md), as src/db/tree-objects.js writes them, asked of
// the engines. Each engine is skipped without its files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { dropSql, namesOf, refreshSql, renamer, withConstraints } = require('../src/db/tree-objects');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_H2_TEST_JAR: h2, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: postgres } = process.env;

/** A console over the driver of an engine, and the source of a row as withConstraints takes it. */
async function engineOf(t, dialect, jar, driverClass, credential, current) {
  const source = createJdbcSource({ engine: dialect, dialect, profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass, libraries: [] }, credential, getJavaHome: () => javaHome });
  const service = new LiveConsoleService(source);
  t.after(async () => { await service.dispose(); await source.close(); });
  await service.openSession('a', { readOnly: false });
  const run = sql => service.query(sql.replace(/;\s*$/u, ''), { sessionId: 'a', allowUnboundedDml: true });
  return { run, names: namesOf({ family: 'jdbc', dialect, current }), lend: action => action(service), rows: async sql => (await run(sql)).rows.map(row => row.map(String).join(' ')) };
}
/** Renames an object as Rename… does and tells the statement. */
async function rename(engine, target, name) {
  const [found] = await withConstraints([target], engine), [sql, ...more] = (await renamer(found, engine.names))(name);
  assert.deepEqual(more, []); await engine.run(sql);
  return sql.replace(/\s*\n\s*/gu, ' ');
}
const drop = async (engine, target) => { const [found] = await withConstraints([target], engine); await engine.run(dropSql(found, engine.names)); };

test('H2 takes the new names of views, indexes, keys, foreign keys and checks, and drops them by these', { skip: !h2 || !javaHome, timeout: 90000 }, async t => {
  const engine = await engineOf(t, 'h2', h2, 'org.h2.Driver', { url: 'jdbc:h2:mem:names', user: 'sa', password: '' }, 'PUBLIC');
  for (const sql of ['CREATE TABLE SHELF(ID INT CONSTRAINT SHELF_PK PRIMARY KEY, CODE INT CONSTRAINT SHELF_UQ UNIQUE)',
    'CREATE TABLE BOOK(ID INT, SHELF_ID INT CONSTRAINT BOOK_FK REFERENCES SHELF(ID), PAGES INT CONSTRAINT BOOK_CK CHECK (PAGES > 0))', 'CREATE INDEX BY_PAGES ON BOOK(PAGES)', 'CREATE VIEW THICK AS SELECT * FROM BOOK WHERE PAGES > 500']) await engine.run(sql);
  const at = { schema: 'PUBLIC' }, constraints = () => engine.rows("SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = 'PUBLIC' ORDER BY 1");
  // The driver tells of a unique key by its index.
  const [index] = await engine.rows("SELECT INDEX_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_NAME = 'SHELF_UQ'"); assert.notEqual(index, 'SHELF_UQ');
  assert.equal(await rename(engine, { ...at, kind: 'key', name: index, table: 'SHELF' }, 'SHELF_CODE'), 'alter table SHELF rename constraint SHELF_UQ to SHELF_CODE;');
  assert.equal(await rename(engine, { ...at, kind: 'key', primary: true, name: 'SHELF_PK', table: 'SHELF' }, 'SHELF_ID'), 'alter table SHELF rename constraint SHELF_PK to SHELF_ID;');
  await rename(engine, { ...at, kind: 'foreignKey', name: 'BOOK_FK', table: 'BOOK' }, 'BOOK_SHELF'); await rename(engine, { ...at, kind: 'check', name: 'BOOK_CK', table: 'BOOK' }, 'Has Pages');
  assert.deepEqual((await constraints()).sort(), ['BOOK_SHELF', 'Has Pages', 'SHELF_CODE', 'SHELF_ID']);
  assert.equal(await rename(engine, { ...at, kind: 'index', name: 'BY_PAGES', table: 'BOOK' }, 'PAGES_IX'), 'alter index BY_PAGES rename to PAGES_IX;');
  assert.equal(await rename(engine, { ...at, kind: 'view', name: 'THICK' }, 'HEAVY'), 'alter view THICK rename to HEAVY;');
  assert.deepEqual(await engine.rows("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.VIEWS WHERE TABLE_SCHEMA = 'PUBLIC'"), ['HEAVY']);
  assert.equal((await engine.rows("SELECT INDEX_NAME FROM INFORMATION_SCHEMA.INDEXES WHERE TABLE_NAME = 'BOOK'")).includes('PAGES_IX'), true);
  await drop(engine, { ...at, kind: 'view', name: 'HEAVY' }); await drop(engine, { ...at, kind: 'index', name: 'PAGES_IX', table: 'BOOK' });
  await drop(engine, { ...at, kind: 'foreignKey', name: 'BOOK_SHELF', table: 'BOOK' }); await drop(engine, { ...at, kind: 'check', name: 'Has Pages', table: 'BOOK' });
  await drop(engine, { ...at, kind: 'key', primary: true, name: 'SHELF_ID', table: 'SHELF' });
  const [renamed] = await engine.rows("SELECT INDEX_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_NAME = 'SHELF_CODE'"); await drop(engine, { ...at, kind: 'key', name: renamed, table: 'SHELF' });
  assert.deepEqual(await constraints(), []);
});

test('PostgreSQL takes the new names of views, indexes, triggers and constraints, and reads a materialized view again', { skip: !bin || !postgres || !javaHome, timeout: 180000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin);
  t.after(() => fixture.close());
  await fixture.ownerQuery('CREATE SCHEMA stock AUTHORIZATION rb_fixture;');
  const { route, auth } = fixture;
  const engine = await engineOf(t, 'postgresql', postgres, 'org.postgresql.Driver', { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=stock`, user: auth.user, password: auth.password }, 'stock');
  for (const sql of ['create table shelf(id int constraint shelf_pk primary key, code int constraint shelf_uq unique)', 'create table book(id int, shelf_id int constraint book_fk references shelf(id), pages int constraint book_ck check (pages > 0))',
    'create index by_pages on book(pages)', 'create view thick as select * from book where pages > 500', 'create materialized view shelf_counts as select shelf_id, count(*) as books from book group by shelf_id',
    'create function stamp() returns trigger language plpgsql as $$ begin return new; end $$', 'create trigger book_guard before insert on book for each row execute function stamp()']) await engine.run(sql);
  const at = { schema: 'stock' }, counts = () => engine.rows('select * from shelf_counts');
  await engine.run('insert into shelf values (1, 10)'); await engine.run('insert into book values (1, 1, 700)');
  const view = { ...at, kind: 'view', type: 'materialized view', name: 'shelf_counts' };
  assert.deepEqual(await counts(), []);
  await engine.run(refreshSql(view, engine.names)); assert.deepEqual(await counts(), ['1 1']);
  await engine.run(refreshSql(view, engine.names, { qualify: 'always', noData: true })); await assert.rejects(counts(), /has not been populated/u);
  await engine.run(refreshSql(view, engine.names)); assert.deepEqual(await counts(), ['1 1']);

  const said = [];
  for (const [target, name] of [[view, 'Shelf Counts'], [{ kind: 'view', name: 'thick' }, 'heavy'], [{ kind: 'index', name: 'by_pages', table: 'book' }, 'pages_ix'], [{ kind: 'trigger', name: 'book_guard', table: 'book' }, 'guard'],
    [{ kind: 'key', name: 'shelf_uq', table: 'shelf' }, 'shelf_code'], [{ kind: 'key', primary: true, name: 'shelf_pk', table: 'shelf' }, 'shelf_id'], [{ kind: 'foreignKey', name: 'book_fk', table: 'book' }, 'book_shelf'], [{ kind: 'check', name: 'book_ck', table: 'book' }, 'has_pages']]) said.push(await rename(engine, { ...at, ...target }, name));
  assert.deepEqual(said, ['alter table shelf_counts rename to "Shelf Counts";', 'alter table thick rename to heavy;', 'alter index by_pages rename to pages_ix;', 'alter trigger book_guard on book rename to guard;',
    'alter table shelf rename constraint shelf_uq to shelf_code;', 'alter table shelf rename constraint shelf_pk to shelf_id;', 'alter table book rename constraint book_fk to book_shelf;', 'alter table book rename constraint book_ck to has_pages;']);
  const names = () => engine.rows("select conname from pg_constraint where connamespace = 'stock'::regnamespace and contype in ('p', 'u', 'f', 'c') order by 1");
  assert.deepEqual(await names(), ['book_shelf', 'has_pages', 'shelf_code', 'shelf_id']);
  assert.deepEqual(await engine.rows("select relname from pg_class where relnamespace = 'stock'::regnamespace and relkind in ('v', 'm') order by relkind"), ['Shelf Counts', 'heavy']);
  assert.deepEqual(await engine.rows("select tgname from pg_trigger where not tgisinternal"), ['guard']);

  for (const target of [{ ...view, name: 'Shelf Counts' }, { kind: 'view', name: 'heavy' }, { kind: 'index', name: 'pages_ix', table: 'book' }, { kind: 'trigger', name: 'guard', table: 'book' }, { kind: 'foreignKey', name: 'book_shelf', table: 'book' },
    { kind: 'check', name: 'has_pages', table: 'book' }, { kind: 'key', name: 'shelf_code', table: 'shelf' }, { kind: 'key', primary: true, name: 'shelf_id', table: 'shelf' }]) await drop(engine, { ...at, ...target });
  assert.deepEqual(await names(), []);
  assert.deepEqual(await engine.rows("select relname from pg_class where relnamespace = 'stock'::regnamespace and relkind in ('v', 'm', 'i')"), []);
});
