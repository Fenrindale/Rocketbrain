'use strict';

// Definitions of PostgreSQL that are changed in their tab and submitted (docs/desktop-05700-edit-definitions.md), with a throwaway server and its driver. Skipped without the files of both.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { runStatements } = require('../src/db/run-statements');
const { namesOf } = require('../src/db/tree-objects');
const { postgresqlEditing, readPostgresql } = require('../src/db/definition-editing');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar } = process.env, skip = !bin || !jar || !javaHome;
const SCHEMA = `create table book (id integer primary key, title text, price numeric(10, 2));
insert into book values (1, 'one', 5), (2, 'two', 50);
create function add_up(state integer, next integer) returns integer language sql as 'select state + next';
comment on function add_up(integer, integer) is 'Adds; both';
create function add_up(state text, next text default 'x;y', out seen text) language plpgsql as $$ begin seen := state || next; end $$;
create function twice(n integer) returns integer language sql return n * 2;
create procedure clear(wanted integer, inout left_over integer default 0) language plpgsql as $$ begin delete from book where id = wanted; left_over := 1; end $$;
create function book_check() returns trigger language plpgsql as $$ begin return null; end $$;
create view cheap as select id, title, price from book where price < 10;
create view "Top" with (security_barrier = true) as select id, 'a;b' as "Kind" from book with local check option;
alter view cheap alter column title set default 'untitled'; comment on column cheap.price is 'Net'; comment on column cheap.title is 'Name';
create trigger cheap_guard instead of insert on cheap for each row execute function book_check(); comment on trigger cheap_guard on cheap is 'Watches';
create trigger cheap_off instead of delete on cheap for each row execute function book_check();
create rule cheap_kept as on update to cheap do instead nothing;`;

test('a changed definition reaches PostgreSQL as one transaction', { skip: skip && 'needs PostgreSQL and its driver', timeout: 240_000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close());
  await fixture.ownerQuery('create schema shop authorization rb_fixture; create schema store authorization rb_fixture; create role reader; create role "Big Clerk"; grant reader to rb_fixture with admin option;');
  const { route, auth } = fixture, services = [];
  const connect = async schema => {
    const credential = { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=${schema}`, user: auth.user, password: auth.password };
    const source = createJdbcSource({ engine: 'postgresql', dialect: 'postgresql', profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'org.postgresql.Driver', libraries: [] }, credential, getJavaHome: () => javaHome });
    const service = new LiveConsoleService(source); services.push([service, source]); await service.openSession('a', { readOnly: false }); return service;
  };
  t.after(async () => { for (const [service, source] of services) { await service.dispose(); await source.close(); } });
  const service = await connect('shop'), query = sql => service.query(sql, { ...service.consoleQueryLimits, sessionId: 'a', maxRows: 5000, allowUnboundedDml: true }), value = async sql => (await query(sql)).rows[0][0];
  for (const [statement] of SCHEMA.matchAll(/(?:\$\$[^]*?\$\$|'(?:[^']|'')*'|[^;])+/gu)) if (statement.trim()) await query(statement);
  await query('grant all on schema shop to reader');

  const cancelled = new AbortController().signal;
  /** A tab of an object: read() reads it, change(from, to, …) submits a draft and answers the statements that were run. */
  function tab(kind, name, { schema = 'shop', current = 'shop', pick = () => true, isReadOnly = false } = {}) {
    const names = namesOf({ family: 'jdbc', dialect: 'postgresql', current }), options = { label: names.label, prefix: names.prefix({ schema }), editing: !isReadOnly }; let ran, now = { name };
    const source = { id: 'p', names, ask: work => work(query), assertCurrent() {}, run: async (list, how) => { ran = list; return runStatements(service, list, how); } };
    const migration = postgresqlEditing({ source, kind, schema, options, moved: ({ name, oid }) => { now = { name, specific: `${name}_${oid}` }; } });
    const read = async () => {
      if (kind === 'routines' && !now.specific) { const { readObjects } = require('../src/db/postgresql-definitions'), item = (await readObjects(query, kind, schema, { name })).find(pick); now = { name, specific: `${name}_${item.oid}` }; }
      return readPostgresql(query, kind, schema, now, options);
    };
    return { read, now: () => now, async change(...changes) {
      const { base } = await read(); let draft = base.text; for (const [from, to] of changes) { assert.ok(draft.includes(from), `${from} in ${draft}`); draft = draft.replace(from, () => to); }
      const { preview } = migration.plan(base, draft); ran = undefined; const saved = await migration.submit(base, draft, preview, () => {}, cancelled); assert.deepEqual(saved.text, (await read()).text); return { ran: ran.slice(1, -1), saved, base };
    }, migration };
  }
  const first = ({ types }) => types[0][1] === 'integer';

  await t.test('a body is replaced, and the routine stays the same one', async () => {
    const add = tab('routines', 'add_up', { pick: first }), { ran, saved, base } = await add.change(['state + next', 'state + next + 1']);
    assert.equal(ran.length, 1); assert.match(ran[0], /^create or replace function add_up\(state integer, next integer\) returns integer\n/u); assert.equal(await value('select add_up(1, 2)'), '4'); assert.equal(saved.oid, base.oid); assert.match(saved.text, /is 'Adds; both';/u);
    const twice = tab('routines', 'twice'); await twice.change(['n * 2', 'n * 3']); assert.equal(await value('select twice(4)'), '12');
    const clear = tab('routines', 'clear'); assert.match((await clear.change(['left_over := 1', 'left_over := 7'])).ran[0], /^create or replace procedure clear\(IN wanted integer, INOUT left_over integer DEFAULT 0\)\n/u); assert.equal(await value('call clear(99)'), '7');
  });

  await t.test('another result makes it again with its comment, its owner and the rights of others', async () => {
    await query('revoke all on function add_up(integer, integer) from public'); await query('grant execute on function add_up(integer, integer) to reader with grant option'); await query('grant execute on function add_up(integer, integer) to "Big Clerk"');
    const rights = () => value("select proacl::text from pg_proc where proname = 'add_up' and proargtypes[0] = 'integer'::regtype"), before = await rights(), add = tab('routines', 'add_up', { pick: first });
    const { ran, saved, base } = await add.change(['returns integer', 'returns bigint'], ['next integer)', 'next integer, third integer default 0)'], ['+ 1', '+ third']);
    assert.equal(ran[0], 'drop function add_up(integer, integer);'); assert.equal(ran.at(-1), 'alter function add_up(integer, integer, integer) owner to rb_fixture;'); assert.notEqual(saved.oid, base.oid); assert.deepEqual(add.now(), { name: 'add_up', specific: `add_up_${saved.oid}` });
    assert.equal(await value('select add_up(1, 2)'), '3'); assert.equal(await rights(), before); assert.match(saved.text, /comment on function add_up\(integer, integer, integer\) is 'Adds; both';/u);
    const other = tab('routines', 'add_up', { pick: item => !first(item) }); assert.match((await other.read()).text, /seen text/u, 'the other of this name stays');
    const { ran: wide } = await other.change(['OUT seen text)', 'OUT seen text, OUT size integer)'], ['returns text', 'returns record'], ['seen := state || next', 'seen := state || next; size := 1']);
    assert.equal(wide[0], 'drop function add_up(text, text, out text);'); assert.equal(await value("select (add_up('a')).seen"), 'ax;y');
  });

  await t.test('a rename keeps the routine', async () => {
    const twice = tab('routines', 'twice'), { ran, saved, base } = await twice.change(['twice(n', '"Three Times"(n']); assert.deepEqual(ran, ['alter function twice(integer) rename to "Three Times";']);
    assert.deepEqual([saved.name, saved.oid], ['Three Times', base.oid]); assert.equal(await value('select "Three Times"(1)'), '3');
    assert.deepEqual((await tab('routines', 'Three Times').change(['"Three Times"(n', 'thrice(n'], ['n * 3', 'n * 3 + 0'])).ran.length, 2); assert.equal(await value('select thrice(1)'), '3');
  });

  await t.test('a view takes another query and more columns, and is made again for fewer', async () => {
    const cheap = tab('views', 'cheap'), { text } = await cheap.read();
    assert.match(text, /^create view cheap\(id, title, price\) as\nSELECT id,\n {7}title,\n {7}price\nFROM book\nWHERE price < 10::numeric;\n/u); assert.match(text, /\nalter table cheap\n {4}alter column title set default 'untitled'::text;\n/u);
    assert.match((await cheap.change(['< 10', '< 100'])).ran[0], /^create or replace view cheap\(id, title, price\) as\n/u); assert.equal(await value('select count(*) from cheap'), '2');
    assert.equal((await cheap.change(['price) as', 'price, twofold) as'], ['price\nFROM', 'price, price * 2\nFROM'])).ran.length, 1);
    await query('grant select, insert on cheap to reader'); await query('grant update (id) on cheap to "Big Clerk"'); await query('grant select (price) on cheap to "Big Clerk"');
    const { ran, saved } = await cheap.change(['(id, title, price, twofold)', '(id, title)'], [/,\n {7}price,\n {7}price \* 2::numeric[^\n]*/u.exec((await cheap.read()).text)[0], '']);
    assert.equal(ran[0], 'drop view cheap;'); assert.doesNotMatch(saved.text, /price is|column cheap\.price/u); assert.deepEqual([saved.triggers.map(({ name, comment }) => [name, comment]), saved.rules.length], [[['cheap_guard', 'Watches'], ['cheap_off', null]], 1]);
    assert.deepEqual([saved.rights, saved.columnRights], [[['INSERT', 'reader', false], ['SELECT', 'reader', false]], [['UPDATE', 'Big Clerk', false, 'id']]]); assert.match(saved.text, /comment on column cheap\.title is 'Name';/u); assert.match(saved.text, /set default 'untitled'::text;/u);
    const top = tab('views', 'Top'); assert.match((await top.read()).text, /^create view "Top"\(id, "Kind"\) with \(security_barrier=true\) as\n[^]*\nwith local check option;\n/u); assert.equal((await top.change(["'a;b'::text", "'c;d'::text"])).ran.length, 1); assert.equal(await value('select "Kind" from "Top" limit 1'), 'c;d');
    assert.deepEqual((await top.change(['"Top"(id', 'top(id'])).ran, ['alter table "Top"\n    rename to top;']);
  });

  await t.test('comments and the owner are changed alone', async () => {
    const clear = tab('routines', 'clear'); assert.deepEqual((await clear.change(['\n\nalter procedure', "\n\ncomment on procedure clear(integer, integer) is 'Clears';\n\nalter procedure"])).ran, ["comment on procedure clear(integer, integer) is 'Clears';"]);
    assert.deepEqual((await clear.change([/comment on procedure[^\n]*\n\n/u.exec((await clear.read()).text)[0], ''], ['owner to rb_fixture', 'owner to reader'])).ran, ['alter procedure clear(integer, inout integer) owner to reader;', 'comment on procedure clear(integer, integer) is null;'].toSorted((one, other) => /^comment/u.test(one) - /^comment/u.test(other)));
    assert.equal(await value("select pg_get_userbyid(proowner) || ':' || coalesce(obj_description(oid), '-') from pg_proc where proname = 'clear'"), 'reader:-');
  });

  await t.test('what fails, and what was changed meanwhile, leaves everything as it was', async () => {
    const thrice = tab('routines', 'thrice'), { base, text } = await thrice.read(), draft = text.replace('returns integer', 'returns nowhere');
    await assert.rejects(thrice.migration.submit(base, draft, thrice.migration.plan(base, draft).preview, () => {}, cancelled), /nowhere/u); assert.equal((await thrice.read()).text, text); assert.equal(await value('select thrice(2)'), '6');
    await assert.rejects(thrice.migration.submit(base, text, 'drop function thrice(integer);\n\nselect 1 / 0;', () => {}, cancelled), /zero/u); assert.equal(await value('select thrice(2)'), '6');
    await query('comment on function thrice(integer) is \'Later\''); await assert.rejects(thrice.migration.submit(base, text, 'drop function thrice(integer);', () => {}, cancelled), /changed on the server/u);
    const again = await thrice.read(); await assert.rejects(thrice.migration.submit(again.base, again.text, 'drop function thrice(integer);', () => {}, cancelled), error => error.committed === true && /no longer there/u.test(error.message));
  });

  await t.test('an object of another schema than that of the session is named with its schema', async () => {
    await query('create view store.cheap as select id from shop.book'); const cheap = tab('views', 'cheap', { schema: 'store' }), { text } = await cheap.read(); assert.match(text, /^create view cheap\(id\) as\n/u);
    const { ran } = await cheap.change(['cheap(id)', 'cheap(no)']); assert.deepEqual(ran.map(sql => sql.split('\n')[0]), ['drop view store.cheap;', 'create view store.cheap(no) as', 'alter table store.cheap']); assert.equal(await value('select count(no) from store.cheap'), '2'); assert.match((await tab('views', 'cheap').read()).text, /cheap\(id, title\)/u);
  });

  await t.test('without the right to write, and for what has no text of its own, there is nothing to submit', async () => {
    assert.equal((await tab('views', 'cheap', { isReadOnly: true }).read()).base, undefined); await query("create type steps as range (subtype = integer)"); const made = await readPostgresql(query, 'routines', 'shop', { name: 'steps' }, { label: name => name }); assert.equal(made.base, undefined); assert.match(made.text, /internal/u);
  });
});
