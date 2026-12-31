'use strict';

// The statements of the Create and Modify window for PostgreSQL (docs/desktop-05680-postgresql-tables.md), run by a throwaway server through its driver: a table or
// a view that was changed through its model is what the model says. Skipped without the files of the server and of the driver.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { runStatements } = require('../src/db/run-statements');
const { namesOf } = require('../src/db/tree-objects');
const { readPostgresqlTable, readPostgresqlView, postgresqlChanges, postgresqlViewChanges } = require('../src/db/postgresql-table-model');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar } = process.env, skip = !bin || !jar || !javaHome;
const KINDS = ['keys', 'foreignKeys', 'indexes', 'checks'];

async function serverOf(t, schema = 'stock') {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin);
  t.after(() => fixture.close());
  await fixture.ownerQuery(`CREATE SCHEMA ${schema} AUTHORIZATION rb_fixture; CREATE ROLE reader;`);
  const { route, auth } = fixture, credential = { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=${schema}`, user: auth.user, password: auth.password };
  const source = createJdbcSource({ engine: 'postgresql', dialect: 'postgresql', profile: { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'org.postgresql.Driver', libraries: [] }, credential, getJavaHome: () => javaHome });
  const service = new LiveConsoleService(source);
  t.after(async () => { await service.dispose(); await source.close(); });
  await service.openSession('a', { readOnly: false });
  const query = sql => service.query(sql, { ...service.consoleQueryLimits, sessionId: 'a', maxRows: 5000, allowUnboundedDml: true }), names = namesOf({ family: 'jdbc', dialect: 'postgresql', current: schema });
  const apply = async list => { const { completed, failure } = await runStatements(service, list); if (failure) throw Object.assign(failure, { statement: list[completed] }); };
  return { query, apply, names, rows: async sql => (await query(sql)).rows.map(row => row.map(String).join(' ')), run: async list => { for (const sql of list) await query(sql); },
    table: name => readPostgresqlTable(query, { schema, name }), view: name => readPostgresqlView(query, { schema, name }),
    /** Applies as OK does, and tells the statements of the preview. */
    async change(before, after, options = {}) { await apply(postgresqlChanges(before, after, { label: names.label, schema, run: true, ...options })); return postgresqlChanges(before, after, { label: names.label, schema, ...options }); },
    async changeView(before, after) { await apply(postgresqlViewChanges(before, after, { label: names.label, run: true })); return postgresqlViewChanges(before, after, { label: names.label }); } };
}
/** A model without what belongs to the reading of it: ids, the names of made indexes and sequences. */
function meaning(model) {
  const named = new Map(model.columns.map(({ id, name }) => [id, name])), of = list => list?.map(({ column, ...rest }) => ({ ...rest, ...(column !== undefined && { column: named.get(column) }) }));
  return { table: model.table, columns: model.columns.map(({ id: _id, sequence: _sequence, ...column }) => ({ ...column, expression: column.expression.replace(/nextval\('.*'::regclass\)/u, 'nextval') })),
    ...Object.fromEntries(KINDS.map(kind => [kind, model[kind].map(({ id: _id, index: _index, uses: _uses, columns, include, setColumns, ...part }) => ({ ...part, ...(columns && { columns: of(columns) }), ...(include && { include: of(include) }), ...(setColumns && { setColumns: setColumns.map(id => named.get(id)) }) })).sort((one, other) => one.name < other.name ? -1 : 1)])) };
}
const flat = list => list.map(sql => sql.replace(/\s*\n\s*/gu, ' '));

const COLUMN = { comment: '', type: 'integer', notNull: false, expression: '', generated: '', storage: '', collation: '', counted: false, start: '', min: '', max: '', step: '', cache: '', cycled: false };
const PART = { comment: '', deferrable: false, deferred: false, notEnforced: false, notValidated: false }, KEY = { ...PART, primary: false, columns: [], include: [], period: false, nullsNotDistinct: false, options: '', tablespace: '' };
const LINK = { ...PART, schema: '', table: '', columns: [], onDelete: 'no action', onUpdate: 'no action', match: 'simple', period: false, setColumns: [] };
const INDEX = { comment: '', unique: false, nullsNotDistinct: false, columns: [], include: [], where: '', method: 'btree', tablespace: '', options: '' };

test('PostgreSQL makes and changes the table the window shows', { skip, timeout: 240000 }, async t => {
  const server = await serverOf(t);
  await server.run(["create type size_kind as enum ('small', 'large')", 'create domain positive_int as integer check (value > 0)', 'create table shelf(id integer constraint shelf_pk primary key, label varchar(30) constraint shelf_uq unique, floor integer)']);
  const { model: none, tables, lists } = await server.table(undefined);
  assert.equal(none, undefined); assert.deepEqual(tables, [{ name: 'shelf', columns: ['id', 'label', 'floor'], key: ['id'] }]);
  assert.deepEqual(['size_kind', 'positive_int'].map(type => lists.type.includes(type)), [true, true]); assert.ok(lists.method.includes('gin') && lists.access.includes('heap') && lists.space.includes('pg_default') && lists.role.includes('reader'));

  // A new table with one of everything.
  const made = { family: 'postgresql', dialect: 'postgresql', table: { name: 'Book Case', comment: "it's", persistence: 'permanent', partitionExpression: '', partitionKey: '', options: 'fillfactor=70, autovacuum_enabled=false', access: 'heap', tablespace: '', owner: '' }, triggers: [],
    columns: [{ ...COLUMN, id: 'a', name: 'id', type: 'bigint', notNull: true, counted: true, generated: 'always', step: '5' }, { ...COLUMN, id: 'b', name: 'shelf_id', comment: 'where' }, { ...COLUMN, id: 'c', name: 'title', type: 'varchar(40)', notNull: true, expression: "'none'", collation: '"C"' },
      { ...COLUMN, id: 'd', name: 'size', type: 'size_kind' }, { ...COLUMN, id: 'h', name: 'blurb', type: 'text', storage: 'external' }, { ...COLUMN, id: 'e', name: 'price', type: 'numeric(10,2)', expression: '0' }, { ...COLUMN, id: 'f', name: 'twice', type: 'numeric', generated: 'stored', expression: 'price * 2' }, { ...COLUMN, id: 'g', name: 'number', counted: true, notNull: true }],
    keys: [{ ...KEY, id: 'k', name: 'case_pk', primary: true, columns: [{ column: 'a' }] }, { ...KEY, id: 'l', name: 'case_uq', columns: [{ column: 'c' }, { column: 'b' }], include: [{ column: 'e' }], deferrable: true, deferred: true, comment: 'both' }],
    foreignKeys: [{ ...LINK, id: 'm', name: 'case_shelf', table: 'shelf', columns: [{ column: 'b', target: 'id' }], onDelete: 'cascade', onUpdate: 'set null', deferrable: true }],
    indexes: [{ ...INDEX, id: 'n', name: 'by_title', unique: true, columns: [{ column: 'c', order: 'desc', opclass: 'varchar_pattern_ops', collate: '"C"' }, { text: 'lower(title)', order: '' }], include: [{ column: 'b' }], where: "title <> ''", comment: 'quick', options: 'fillfactor=80' }],
    checks: [{ ...PART, id: 'o', name: 'case_ck', predicate: 'price >= 0 and shelf_id > 0', noInherit: true, comment: 'sound' }] };
  const statements = await server.change(undefined, made);
  assert.match(statements[0], /^create table "Book Case"\n\(\n {4}id +bigint +generated always as identity \(increment by 5\)\n {8}constraint case_pk\n {12}primary key,\n/u);
  assert.match(statements[0], /\n {4}"number" +serial,/u); assert.match(statements[0], /\n\)\n {4}with \(fillfactor = 70, autovacuum_enabled = false\);$/u);

  let { model } = await server.table('Book Case'); const by = (list, name) => list.find(part => part.name === name);
  assert.deepEqual(model.table, { ...made.table, owner: 'rb_fixture' });
  assert.deepEqual(model.columns.map(({ name, type, notNull, counted, generated, expression, collation, step, comment }) => [name, type, notNull, counted, generated, expression.replace(/nextval.*/u, 'nextval'), collation, step, comment]), [['id', 'bigint', true, true, 'always', '', '', '5', ''],
    ['shelf_id', 'integer', false, false, '', '', '', '', 'where'], ['title', 'varchar(40)', true, false, '', "'none'::character varying", '"C"', '', ''], ['size', 'size_kind', false, false, '', '', '', '', ''], ['blurb', 'text', false, false, '', '', '', '', ''], ['price', 'numeric(10,2)', false, false, '', '0', '', '', ''],
    ['twice', 'numeric', false, false, 'stored', "(price * (2)::numeric)", '', '', ''], ['number', 'integer', true, true, '', 'nextval', '', '1', '']]);
  assert.deepEqual(by(model.keys, 'case_uq'), { ...KEY, id: 'k1', name: 'case_uq', comment: 'both', columns: [{ column: 'c3', order: '' }, { column: 'c2', order: '' }], include: [{ column: 'c6' }], deferrable: true, deferred: true, index: 'case_uq' });
  assert.deepEqual(model.foreignKeys, [{ ...LINK, id: 'f0', name: 'case_shelf', schema: 'stock', table: 'shelf', columns: [{ column: 'c2', target: 'id' }], onDelete: 'cascade', onUpdate: 'set null', deferrable: true }]);
  const [index] = model.indexes; assert.deepEqual({ ...index, where: '' }, { ...INDEX, id: 'i0', name: 'by_title', comment: 'quick', unique: true, columns: [{ column: 'c3', order: 'desc', opclass: 'varchar_pattern_ops' }, { text: 'lower(title::text)', order: '', collate: '"C"' }], include: [{ column: 'c2' }], options: 'fillfactor=80' });
  assert.match(index.where, /^title::text <> ''/u); assert.equal(by(model.checks, 'case_ck').noInherit, true); assert.match(by(model.checks, 'case_ck').predicate, /price >= /u);
  assert.equal(by(model.columns, 'blurb').storage, 'external'); assert.deepEqual(postgresqlChanges(model, structuredClone(model), { label: server.names.label, schema: 'stock' }), []);

  // A table made from its own model is the same table.
  const copy = structuredClone(model); copy.table.name = 'copy'; for (const kind of KINDS) for (const part of copy[kind]) part.name = `copy_${part.name}`;
  await server.change(undefined, copy);
  const copied = (await server.table('copy')).model; assert.deepEqual(meaning(copied), meaning(copy));

  // Everything at once: names that move on, other types, a key that is made anew, a computed column that keeps its values, and new parts.
  const before = structuredClone(model), after = structuredClone(model), column = name => by(before.columns, name).id, now = name => after.columns.find(item => item.id === column(name));
  Object.assign(after.table, { name: 'cases', comment: '', persistence: 'unlogged', options: 'fillfactor=90' });
  Object.assign(now('title'), { name: 'heading', type: 'text', comment: 'name', expression: '' }); now('size').name = 'title'; now('blurb').storage = ''; Object.assign(now('id'), { generated: 'by default', step: '10' }); Object.assign(now('twice'), { generated: '', expression: '' }); Object.assign(now('number'), { step: '3' }); Object.assign(now('shelf_id'), { counted: true, notNull: true });
  after.columns = after.columns.filter(item => item.id !== column('price')); after.columns.push({ ...COLUMN, id: 'n1', name: 'price', type: 'integer', comment: 'whole', notNull: true, expression: '1' });
  after.foreignKeys[0].name = 'to_shelf'; after.foreignKeys[0].onUpdate = 'no action'; after.foreignKeys.push({ ...LINK, id: 'n2', name: 'inside', table: 'cases', columns: [{ column: column('id'), target: 'id' }] });
  const unique = by(after.keys, 'case_uq'); Object.assign(unique, { include: [], deferrable: false, deferred: false }); by(after.keys, 'case_pk').name = 'cases_pk'; by(after.keys, 'case_pk') ?? assert.equal(by(after.keys, 'cases_pk').primary, true);
  after.checks = [{ ...PART, id: 'n3', name: 'case_ck', predicate: 'price > 0', noInherit: false }]; after.indexes[0].name = 'by_heading'; after.indexes.push({ ...INDEX, id: 'n4', name: 'by_shelf', method: 'hash', columns: [{ column: column('shelf_id'), order: '' }] });
  const list = flat(await server.change(before, after));
  assert.deepEqual(list.slice(0, 5), ['alter table "Book Case" rename to cases;', 'comment on table cases is null;', 'alter table cases set unlogged;', 'alter table cases reset (autovacuum_enabled);', 'alter table cases rename column title to heading;'].flatMap(sql => sql === 'alter table cases reset (autovacuum_enabled);' ? ['alter table cases set (fillfactor = 90);', sql] : [sql]).slice(0, 5));
  ({ model } = await server.table('cases'));
  assert.deepEqual([model.table.comment, model.table.persistence, model.table.options], ['', 'unlogged', 'fillfactor=90']);
  assert.deepEqual(model.columns.map(({ name, type, notNull, counted, generated, step, comment }) => [name, type, notNull, counted, generated, step, comment]), [['id', 'bigint', true, true, 'by default', '10', ''], ['shelf_id', 'integer', true, true, '', '1', 'where'], ['heading', 'text', true, false, '', '', 'name'],
    ['title', 'size_kind', false, false, '', '', ''], ['blurb', 'text', false, false, '', '', ''], ['twice', 'numeric', false, false, '', '', ''], ['number', 'integer', true, true, '', '3', ''], ['price', 'integer', true, false, '', '', 'whole']]);
  assert.deepEqual(model.keys.map(({ name, include, comment }) => [name, include, comment]), [['cases_pk', [], ''], ['case_uq', [], 'both']]); assert.deepEqual(model.foreignKeys.map(({ name, table, onDelete, onUpdate }) => [name, table, onDelete, onUpdate]), [['inside', 'cases', 'no action', 'no action'], ['to_shelf', 'shelf', 'cascade', 'no action']]);
  assert.deepEqual(model.indexes.map(({ name, method, comment }) => [name, method, comment]), [['by_heading', 'btree', 'quick'], ['by_shelf', 'hash', '']]); assert.deepEqual(model.checks.map(({ name, predicate, comment }) => [name, predicate, comment]), [['case_ck', 'price > 0', '']]);

  // Nothing is left of what was refused.
  const wrong = structuredClone(model); wrong.table.comment = 'lost'; wrong.columns[0].type = 'no_such_type';
  await assert.rejects(server.change(model, wrong), /no_such_type/u); assert.equal((await server.table('cases')).model.table.comment, '');

  // What the window has no field for stays as it is: an exclusion, a partition and a constraint that isn't checked yet.
  await server.run(['create table span(id integer, during int4range, constraint span_ex exclude using gist (during with &&))', 'create table part(id integer, day date) partition by range (day)', "create table part_one partition of part for values from ('2026-01-01') to ('2027-01-01')",
    'create table late(id integer, other integer)', 'alter table late add constraint late_ck check (id > 0) not valid']);
  const span = (await server.table('span')).model, renamed = structuredClone(span); assert.match(span.keys[0].exclusion, /^EXCLUDE USING gist/u);
  Object.assign(renamed.keys[0], { name: 'span_only', comment: 'apart' }); assert.deepEqual(flat(await server.change(span, renamed)), ['alter table span rename constraint span_ex to span_only;', "comment on constraint span_only on span is 'apart';"]);
  assert.equal((await server.table('part')).model.table.partitionKey, 'RANGE (day)'); assert.match((await server.table('part_one')).model.table.partitionExpression, /^FOR VALUES FROM/u);
  const late = (await server.table('late')).model, sound = structuredClone(late); assert.equal(late.checks[0].notValidated, true); sound.checks[0].notValidated = false;
  assert.deepEqual(flat(await server.change(late, sound)), ['alter table late validate constraint late_ck;']); assert.equal((await server.table('late')).model.checks[0].notValidated, false);
  await assert.rejects(server.table('nowhere'), /is no longer there/u);
});

test('PostgreSQL makes and changes the views the window shows', { skip, timeout: 240000 }, async t => {
  const server = await serverOf(t);
  await server.run(['create table book(id integer, title text, price numeric)', "insert into book values (1, 'one', 5), (2, 'two', 50)"]);
  const base = { materialized: false, comment: '', owner: '', checkOption: '', options: '' };
  await server.changeView(undefined, { ...base, name: 'cheap', comment: 'low', source: 'select id, title from book where price < 10', checkOption: 'local', options: 'security_barrier=true' });
  const { model } = await server.view('cheap');
  assert.deepEqual([model.name, model.materialized, model.comment, model.owner, model.checkOption, model.options, model.columns.map(({ name }) => name)], ['cheap', false, 'low', 'rb_fixture', 'local', 'security_barrier=true', ['id', 'title']]);
  assert.deepEqual(flat(await server.changeView(model, { ...model, name: 'low_books', comment: 'cheap' })), ['alter table cheap rename to low_books;', "comment on view low_books is 'cheap';"]);
  const low = (await server.view('low_books')).model;
  assert.deepEqual(flat(await server.changeView(low, { ...low, checkOption: 'cascaded', options: '' })), ['alter view low_books reset (security_barrier);', 'alter view low_books set (check_option = cascaded);']);
  const now = (await server.view('low_books')).model;
  assert.deepEqual(flat(await server.changeView(now, { ...now, source: 'select id, title from book where price < 20' })), ['create or replace view low_books(id, title) as select id, title from book where price < 20 with cascaded check option;']);
  const again = (await server.view('low_books')).model; assert.deepEqual([again.checkOption, again.comment], ['cascaded', 'cheap']); assert.match(again.source, /price < 20/u);

  // A materialized view is made again for another query. Its indexes, its comment and the rights of others come back.
  await server.changeView(undefined, { ...base, materialized: true, name: 'counts', source: 'select title, count(*) as books from book group by title', options: 'fillfactor=60' });
  await server.run(['create unique index counts_title on counts (title) include (books)', "comment on index counts_title is 'by title'", 'grant select on counts to reader with grant option']);
  const counts = (await server.view('counts')).model; assert.deepEqual([counts.materialized, counts.filled, counts.options, counts.indexes.map(({ name }) => name), counts.rights], [true, true, 'fillfactor=60', ['counts_title'], [['SELECT', 'reader', true]]]);
  assert.deepEqual(flat(await server.changeView(counts, { ...counts, comment: 'numbers' })), ["comment on materialized view counts is 'numbers';"]);
  const seen = (await server.view('counts')).model, list = flat(await server.changeView(seen, { ...seen, name: 'tally', source: 'select title, count(*) as books from book where price > 1 group by title' }));
  assert.equal(list[0], 'drop materialized view counts;'); assert.match(list[1], /^create materialized view tally with \(fillfactor = 60\) as select title/u); assert.equal(list.at(-1), 'grant select on tally to reader with grant option;');
  const tally = (await server.view('tally')).model; assert.deepEqual([tally.comment, tally.indexes.map(({ name, unique, comment, include }) => [name, unique, comment, include.length]), tally.rights, tally.filled], ['numbers', [['counts_title', true, 'by title', 1]], [['SELECT', 'reader', true]], true]);
  await assert.rejects(server.changeView(tally, { ...tally, source: 'select nothing from book' }), /nothing/u); assert.deepEqual(await server.rows('select count(*) from tally'), ['2']);
  await assert.rejects(server.view('book'), /is no longer there/u);
});
