'use strict';

// Rename of a table and of a column of PostgreSQL with the routines that name them (docs/desktop-05800-rename-usages.md), with a throwaway server and its driver. Skipped without the files of both.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { runStatements } = require('../src/db/run-statements');
const { namesOf } = require('../src/db/tree-objects');
const { postgresqlEditing, readPostgresql } = require('../src/db/definition-editing');
const { postgresqlDefinitions } = require('../src/db/stored-definitions');
const { renameLive } = require('./helpers/rename-live');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar } = process.env, skip = !bin || !jar || !javaHome;
const SCHEMA = [`create table shelf (id integer primary key, label text)`, `create table book (id integer primary key, shelf_id integer references shelf (id), title text)`, `insert into shelf values (1, 'low'), (2, 'high')`, `insert into book values (1, 1, 'one')`,
  `create view shelf_labels as select s.id, s.label from shelf s`, `create materialized view shelf_count as select count(*) as n from shelf`,
  `create function shelf_name(wanted integer) returns text language sql stable as $$ select label from shelf where id = wanted /* the shelf */ $$`,
  `create function shelf_rows() returns setof shelf language sql stable as $$ select * from shelf order by id $$`,
  `create function count_shelves() returns bigint language plpgsql as $body$ declare n bigint; begin select count(*) into n from shelf where shelf.label is not null; return n; end $body$`,
  `create function twice(n integer) returns integer language sql return n * 2`,
  `create function note() returns trigger language plpgsql as $$ begin return new; end $$`, `create trigger added before insert on shelf for each row when (new.label is not null) execute function note()`,
  `create procedure rename_all(prefix text) language sql as $$ update shelf set label = prefix || shelf.label $$`];

test('PostgreSQL: what the server does not follow waits as a draft that it takes', { skip: skip && 'needs PostgreSQL and its driver', timeout: 240_000 }, async t => {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close());
  await fixture.ownerQuery('create schema shop authorization rb_fixture'); const { route, auth } = fixture;
  const credential = { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=shop`, user: auth.user, password: auth.password };
  const jdbc = createJdbcSource({ engine: 'postgresql', dialect: 'postgresql', profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'org.postgresql.Driver', libraries: [] }, credential, getJavaHome: () => javaHome });
  const service = new LiveConsoleService(jdbc); t.after(async () => { await service.dispose(); await jdbc.close(); }); await service.openSession('a', { readOnly: false });
  const query = sql => service.query(sql, { ...service.consoleQueryLimits, sessionId: 'a', maxRows: 5000, allowUnboundedDml: true }), value = async sql => (await query(sql)).rows[0][0]; for (const sql of SCHEMA) await query(sql);
  const names = namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'shop' }), options = { label: names.label, prefix: names.prefix({ schema: 'shop' }), editing: true };
  const source = { id: 'live', names, ask: work => work(query), assertCurrent() {}, run: (list, how) => runStatements(service, list, how) };
  const live = renameLive({ dialect: 'postgresql', schema: 'shop', run: query, storedOf: target => postgresqlDefinitions(query, { target, home: 'shop' }),
    async catalog() {
      const { rows } = await query(`select c.relname, c.relkind::text, a.attname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace join pg_catalog.pg_attribute a on a.attrelid = c.oid where n.nspname = 'shop' and c.relkind in ('r', 'v', 'm') and a.attnum > 0 order by 1, a.attnum`), all = new Map();
      for (const [name, kind, column] of rows) { if (!all.has(name)) all.set(name, { name, kind, columns: [] }); all.get(name).columns.push(column); }
      return { dialect: 'postgresql', database: 'shop', tables: [...all.values()].filter(({ kind }) => kind === 'r'), views: [...all.values()].filter(({ kind }) => kind !== 'r') };
    },
    tabOf: ({ name, oid }) => { assert.ok(oid, name); const what = { name, specific: `${name}_${oid}` }; return { read: () => readPostgresql(query, 'routines', 'shop', what, options), migration: postgresqlEditing({ source, kind: 'routines', schema: 'shop', options, moved() {} }) }; } });

  await t.test('a table', async () => {
    const { calls, kept, places, notes } = await live.refactor({ kind: 'table', name: 'shelf' }, 'rack'); assert.deepEqual(calls.map(sql => sql.replace(/\s+/gu, ' ')), ['alter table shelf rename to rack;']); assert.deepEqual([notes, live.warnings], [[], []]);
    assert.deepEqual(kept.sort(), ['count_shelves', 'rename_all', 'shelf_name', 'shelf_rows']);
    for (const text of ['Usage in Views: shelf_labels (The server)', 'Usage in Views: shelf_count (The server)', 'Usage in Triggers: added (The server)', 'Usage in Routines: shelf_name', 'Usage in comments: shelf_name (Text occurrence.)']) assert.ok(places.includes(text), `${text} in ${places.join(' | ')}`);
    assert.equal(places.some(text => text.includes('twice')), false);
    // The view follows, and a routine fails until its draft is submitted.
    assert.equal(Number(await value('select count(*) from shelf_labels')), 2); await assert.rejects(query('select shelf_name(1)'), /shelf/u);
    const type = live.drafts.get('shelf_rows'); assert.match(type.draft, /returns setof rack/iu); assert.match(type.base.text, /returns setof rack/iu, 'the server has written the type itself'); assert.match(type.base.text, /from shelf order/u); assert.match(type.draft, /from rack order/u);
    assert.match(live.drafts.get('shelf_name').draft, /from rack where id = wanted \/\* the shelf \*\//u, 'a comment stays');
    for (const name of kept) await live.submit(name);
    assert.equal(await value('select shelf_name(2)'), 'high'); assert.equal(Number(await value('select count(*) from shelf_rows()')), 2); assert.equal(Number(await value('select count_shelves()')), 2); await query("call rename_all('a ')"); assert.equal(await value('select label from rack where id = 1'), 'a low');
  });

  await t.test('a column', async () => {
    const { calls, kept, places } = await live.refactor({ kind: 'column', table: 'rack', name: 'label' }, 'title'); assert.deepEqual(calls.map(sql => sql.replace(/\s+/gu, ' ')), ['alter table rack rename column label to title;']); assert.deepEqual(live.warnings, []);
    assert.deepEqual(kept.sort(), ['count_shelves', 'rename_all', 'shelf_name']); assert.ok(places.includes('Usage in Triggers: added (The server)'), places.join(' | ')); assert.ok(places.includes('Usage in Views: shelf_labels (The server)'));
    for (const name of kept) await live.submit(name);
    assert.equal(await value('select shelf_name(2)'), 'a high'); assert.equal(Number(await value('select count_shelves()')), 2); await query("call rename_all('b ')"); assert.equal(await value('select title from rack where id = 1'), 'b a low');
    // The view keeps the name of its own column.
    assert.equal(await value('select label from shelf_labels where id = 1'), 'b a low');
  });

  await t.test('a name that needs quotes, and a view', async () => {
    await query('create function from_view() returns bigint language sql as $$ select count(*) from shelf_labels $$');
    const { kept } = await live.refactor({ kind: 'view', name: 'shelf_labels' }, 'Rack Labels'); assert.deepEqual(kept, ['from_view']); assert.match(live.drafts.get('from_view').draft, /from "Rack Labels"/u); await live.submit('from_view'); assert.equal(Number(await value('select from_view()')), 2);
  });
});
