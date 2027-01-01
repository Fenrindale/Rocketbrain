'use strict';

// The definitions of routines, sequences, types and triggers of PostgreSQL (docs/desktop-05690-stored-definitions.md) with a throwaway server and its driver: what was written makes the same objects
// again. Skipped without the files of the server and of the driver.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { definitionOf, readObjects, readSchemaParts } = require('../src/db/postgresql-definitions');
const { jdbcScriptText } = require('../src/db/jdbc-ddl');
const { driverDetail } = require('../src/db/engine-tree');
const { postgresqlDefinitions } = require('../src/db/stored-definitions');
const { catalogLookup, usageTarget, usagesIn } = require('../src/db/sql-usages');
const { objectLookup } = require('../src/db/sql-object-usages');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar } = process.env, skip = !bin || !jar || !javaHome;

const SCHEMA = `create sequence tickets as smallint increment by -2 minvalue -90 maxvalue 90 start with 88 cache 4 cycle;
comment on sequence tickets is 'It''s down';
create type size_kind as enum ('small', 'it''s large');
create domain room_count as integer not null default 1 constraint above check (value > 0) constraint below check (value < 90);
create type box_shape as (width integer, "Height" numeric(6, 2), label varchar(20) collate "C");
comment on type box_shape is 'A box'; comment on column box_shape.width is 'In steps';
create type "Span" as range (subtype = integer);
create table shelf (id integer default nextval('tickets') primary key, count serial, label varchar(30) not null, kind size_kind, room room_count);
alter sequence tickets owned by shelf.id;
create table book (id bigint generated always as identity primary key, shelf_id integer references shelf, title text, price numeric(10, 2));
create view cheap as select id, title from book where price < 10;
create function add_up(state integer, next integer) returns integer language sql as 'select state + next';
create function shelf_name(wanted integer) returns text language sql stable as 'select label from shelf where id = wanted';
create function shelf_name(wanted text, fallback text default 'none', out found text) language plpgsql stable strict security definer parallel safe cost 5 set search_path = '' set work_mem = '3MB' as $body$ begin found := '$$' || fallback; end $body$;
comment on function shelf_name(text, text) is 'Two of one name';
create function books_of(wanted integer) returns table (number bigint, "Title" text) language plpgsql rows 50 as $$ begin return query select b.id, b.title from book b where b.shelf_id = wanted; end $$;
create function total(variadic numbers numeric[]) returns numeric immutable language sql return (select sum(n) from unnest(numbers) n);
create procedure clear_shelf(wanted integer, inout left_over integer default 0) language plpgsql as $$ begin delete from book where shelf_id = wanted; left_over := 0; end $$;
create function book_check() returns trigger language plpgsql as $$ begin return coalesce(new, old); end $$;
create aggregate sum_up(integer) (sfunc = add_up, stype = integer, initcond = '0', parallel = safe);
create function pick(kept numeric[], place numeric) returns numeric language sql as 'select kept[place::integer]';
create aggregate nth(numeric order by numeric) (sfunc = array_append, stype = numeric[], finalfunc = pick);
create trigger book_guard before insert or update of title, price on book for each row when (new.price is not null) execute function book_check();
comment on trigger book_guard on book is 'Watches';
create constraint trigger book_late after insert on book deferrable initially deferred for each row execute function book_check();
create trigger book_after after delete on book referencing old table as gone for each statement execute function book_check('one', '2''');
create trigger book_off after truncate on book execute function book_check(); alter table book disable trigger book_off;
create trigger cheap_guard instead of insert on cheap for each row execute function book_check()`;
const KINDS = ['routines', 'sequences', 'types', 'triggers'];

test('what is written for a schema makes the same objects in an empty one', { skip: skip && 'needs PostgreSQL and its driver', timeout: 240_000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close());
  await fixture.ownerQuery('create schema one authorization rb_fixture; create schema two authorization rb_fixture;');
  const { route, auth } = fixture, connect = async schema => {
    const credential = { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=${schema}`, user: auth.user, password: auth.password };
    const source = createJdbcSource({ engine: 'postgresql', dialect: 'postgresql', profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'org.postgresql.Driver', libraries: [] }, credential, getJavaHome: () => javaHome });
    const service = new LiveConsoleService(source); t.after(async () => { await service.dispose(); await source.close(); }); await service.openSession('a', { readOnly: false });
    const query = sql => service.query(sql, { ...service.consoleQueryLimits, sessionId: 'a', maxRows: 5000, allowUnboundedDml: true });
    /** The statements of a script. A routine has semicolons of its own between dollar signs. */
    const run = async script => { for (const [statement] of script.matchAll(/(?:(\$\w*\$)[^]*?\1|'(?:[^']|'')*'|[^;])+/gu)) if (statement.trim()) try { await query(statement); } catch (error) { throw Error(`${error.message}\n${statement}`); } };
    const everything = async () => { const found = {}; for (const kind of KINDS) found[kind] = (await readObjects(query, kind, schema)).map(item => definitionOf(kind, item, { heading: true }).text).sort(); return found; };
    return { schema, service, query, run, everything };
  };
  const one = await connect('one'), two = await connect('two'); await one.run(SCHEMA);
  const tables = [['shelf', 'table'], ['book', 'table'], ['cheap', 'view']].map(([name, kind]) => ({ kind, name, schema: 'one' })), details = [];
  for (const { name, kind } of tables) details.push(driverDetail(await one.service.describe({ catalog: route.database, schema: 'one', name, kind: kind.toUpperCase() }), 'postgresql'));
  const parts = await readSchemaParts(one.query, 'one'), script = parts.before + jdbcScriptText(tables, details, { dialect: 'postgresql', behind: parts.behind, among: parts.among }) + parts.after;
  assert.match(script, /id +integer +default nextval\('(?:one\.)?tickets'::regclass\)/u, 'a sequence that somebody made'); assert.match(script, /count +serial/u); assert.doesNotMatch(script, /shelf_count_seq|book_id_seq|_multirange/u, 'what a column or a type makes');
  // The names of the first schema stand in what the server keeps as text.
  await two.run(script.replaceAll('one.', 'two.')); const triggers = await readObjects(one.query, 'triggers', 'one'); assert.equal(triggers.length, 5); for (const item of triggers) await two.run(definitionOf('triggers', item).text);
  const [first, second] = [await one.everything(), await two.everything()], plain = text => text.replaceAll('one.', '').replaceAll('two.', '');
  for (const kind of KINDS) assert.deepEqual(second[kind].map(plain), first[kind].map(plain), kind);
  // One of two routines with one name is found by the number that the driver gives with its name.
  const twice = await readObjects(one.query, 'routines', 'one', { name: 'shelf_name' }); assert.equal(twice.length, 2); assert.deepEqual((await readObjects(one.query, 'routines', 'one', { name: 'shelf_name', specific: `shelf_name_${twice[1].oid}` })).map(item => item.oid), [twice[1].oid]);
  assert.deepEqual((await readObjects(one.query, 'types', 'one', { name: 'Span_multirange' })).map(item => item.name), ['Span'], 'its range type makes it'); assert.deepEqual(await readObjects(one.query, 'types', 'one', { name: 'shelf' }), [], 'the row of a table is no type of its own');

  // Find Usages reads the same definitions. The second schema has the same names, which a session of the first one has to write with it.
  const catalog = { dialect: 'postgresql', database: 'one', tables: [{ name: 'shelf', columns: ['id', 'count', 'label', 'kind', 'room'] }, { name: 'book', columns: ['id', 'shelf_id', 'title', 'price'] }, { name: 'cheap', kind: 'view', columns: ['id', 'title'] }], routines: ['add_up', 'book_check', 'shelf_name'].map(name => ({ name, type: 'function' })), triggers: [{ name: 'book_guard', table: 'book' }] };
  const options = { dialect: 'postgresql', lookup: catalogLookup(catalog), objects: objectLookup([catalog], 'one') };
  const uses = async (asking, needle) => { const target = usageTarget(asking, asking.indexOf(needle) + 1, options); assert.ok(target, needle); const { found, notes } = await postgresqlDefinitions(one.query, { target, home: 'one' }); for (const item of found) if (item.schema === 'two' && ['function', 'procedure'].includes(item.kind)) assert.equal(item.home, 'two', 'both schemas have the same names'); assert.deepEqual(notes, []); return [target.kind, ...found.map(item => [item, usagesIn(item.text, target, item.home === 'one' ? options : { dialect: 'postgresql', lookup: parts => parts.length > 1 ? options.lookup(parts) : undefined, objects: objectLookup([catalog], item.home) }).length]).filter(([, count]) => count).map(([item, count]) => `${item.kind} ${item.schema}.${item.name} ${count}`)]; };
  await one.run('create table lent (book_id bigint constraint lent_book references book (id), constraint lent_shelf foreign key (book_id) references shelf (id)); alter table lent drop constraint lent_shelf; create materialized view dear as select title from book where price > 90');
  assert.deepEqual(await uses('select * from book', 'book'), ['table', 'view one.cheap 1', 'view one.dear 1', 'function one.books_of 1', 'procedure one.clear_shelf 1', 'trigger one.book_after 1', 'trigger one.book_guard 1', 'trigger one.book_late 1', 'trigger one.book_off 1', 'table one.lent 1']);
  assert.deepEqual(await uses('select label from shelf', 'label'), ['column', 'function one.shelf_name 1']);
  assert.deepEqual(await uses('select id from book', 'id'), ['column', 'view one.cheap 1', 'function one.books_of 1', 'table one.lent 1']);
  assert.deepEqual(await uses('select book_check()', 'book_check'), ['function', 'trigger one.book_after 1', 'trigger one.book_guard 1', 'trigger one.book_late 1', 'trigger one.book_off 1', 'trigger one.cheap_guard 1']);
  assert.deepEqual(await uses('select title from cheap', 'cheap'), ['view', 'trigger one.cheap_guard 1']);
});
