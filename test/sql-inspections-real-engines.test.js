'use strict';

// SQL that PostgreSQL, H2, HSQLDB and MariaDB run, and that must not be marked in a console: what their catalogs do not tell is not held against a statement. Each of the statements
// ran on the engine itself.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createDialectChecks } = require('../src/db/sql-dialect-checks');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { inspectSql } = require('../src/inspections/sql');
const { catalogFor } = require('../src/inspections/sql-live');
const { marked, sqlInspectionCases, unmarked } = require('./helpers/sql-inspection-cases');
const { shop, sqlDesk } = require('./helpers/sql-desk');

const RESOLVE = 'SqlResolveInspection', GROUP = 'SqlShouldBeInGroupByInspection', AGGREGATES = 'SqlAggregatesInspection', VALUES = 'SqlInsertValuesInspection', NULLS = 'SqlInsertNullIntoNotNullInspection';
/** The text with « » around what the inspections of names and groups mark. */
function seen(sql, dialect, catalog, ...ids) {
  const { text } = unmarked(sql), found = inspectSql(text, { dialect, catalog: catalog && catalogFor(catalog, dialect), tools: Object.fromEntries((ids.length ? ids : [RESOLVE, GROUP, AGGREGATES]).map(id => [id, { on: true, options: {} }])), log: line => assert.fail(line) });
  return marked(text, found.map(({ start, end }) => [start, end]));
}
const same = (dialect, catalog, ...statements) => { for (const sql of statements) assert.equal(seen(sql, dialect, catalog), sql); };
const column = (name, type, more) => ({ name, type, nullable: true, defaultValue: null, autoIncrement: false, generated: false, primaryKey: false, extra: '', ...more });
/** A garden as a console of an engine reads it: routines are not told, and keys: false leaves out which columns are the key. */
function garden(dialect, { keys = true, ...more } = {}) {
  const database = { postgresql: 'public', h2: 'PUBLIC', mariadb: 'garden' }[dialect], inCapitals = name => dialect === 'h2' ? name.toUpperCase() : name, table = (name, columns) => ({ name: inCapitals(name), kind: 'table', columns: columns.map(({ primaryKey, ...own }) => ({ ...own, name: inCapitals(own.name), ...(keys && { primaryKey }) })) });
  return { database, dialect, complete: true, views: [], routines: [], coverage: { tables: 'loaded', columns: 'loaded' }, tables: [
    table('bed', [column('id', 'int', { primaryKey: true, nullable: false }), column('label', 'varchar(20)', { nullable: false }), column('size', 'int')]),
    table('plant', [column('id', 'int', { primaryKey: true, nullable: false }), column('bed_id', 'int', { nullable: false }), column('height', 'int'), column('notes', 'jsonb')])], ...more };
}

test('RETURNING of PostgreSQL has the rows before and behind the change', () => {
  same('postgresql', garden('postgresql'), 'update bed set size = size + 1 returning old.size, new.size, label', "insert into bed (id, label) values (1, 'a') on conflict (id) do update set label = 'b' returning old.label as was, new.*",
    'delete from bed where id = 1 returning old.id, bed.label', 'with moved as (update plant set bed_id = 2 returning old.bed_id as gone, id) select gone from moved',
    'merge into bed b using plant p on b.id = p.bed_id when matched then update set size = p.height returning merge_action(), old.size, new.size');
  // Outside of it they are names like any other.
  assert.equal(seen('update bed set size = «old».size', 'postgresql', garden('postgresql')), 'update bed set size = «old».size'); assert.equal(seen('update bed set size = 1 returning «older».size', 'postgresql', garden('postgresql')), 'update bed set size = 1 returning «older».size');
});

test('an alias of the columns that a join has in common, and the column of a list in JSON', () => {
  same('postgresql', garden('postgresql'), 'select j.id, b.label from bed b join plant p using (id) as j where j.id > 1', 'select value from jsonb_array_elements(\'[1]\')', "select e.value, e.ordinality from json_array_elements_text('[1]') with ordinality e",
    'select p.id, note.value from plant p, jsonb_array_elements(p.notes) note', 'select x from jsonb_array_elements(\'[1]\') as e(x)');
  assert.equal(seen('select b.id from bed b join plant p using (id) as j where «k».id > 1', 'postgresql', garden('postgresql')), 'select b.id from bed b join plant p using (id) as j where «k».id > 1');
  assert.equal(seen("select e.«valeu» from jsonb_array_elements('[1]') e", 'postgresql', garden('postgresql')), "select e.«valeu» from jsonb_array_elements('[1]') e");
});

test('a schema that was not read and stands first in the search path may have a table of the same name', () => {
  const catalog = garden('postgresql'); same('postgresql', catalog, 'set search_path = attic, public; select moss from bed;', 'set local search_path to attic; select moss from bed;', 'set search_path = public, attic; select label from bed;');
  assert.equal(seen('set search_path = public, attic; select «moss» from bed;', 'postgresql', catalog), 'set search_path = public, attic; select «moss» from bed;');
});

// What CREATE AGGREGATE makes counts like SUM, in PostgreSQL alone.
const OWN = "create table bed (id int, label varchar(9) not null, size int); create aggregate total_of(int) (sfunc = int4pl, stype = int, initcond = '0'); ";
sqlInspectionCases('aggregates that the text makes', [
  { id: GROUP, dialect: 'postgresql', shown: 'error', message: 'label', code: `${OWN}select total_of(id), «label» from bed; select size, total_of(id) from bed group by size having total_of(id) > 1;` },
  { id: AGGREGATES, dialect: 'postgresql', shown: 'error', message: 'total_of', code: `${OWN}select size from bed where «total_of»(id) > 1; select size from bed group by size having total_of(id) > 1 order by total_of(id);` },
  { id: GROUP, dialect: 'postgresql', shown: 'error', code: "create table bed (id int, size int); create aggregate attic.total_of(int) (sfunc = int4pl, stype = int); select size, attic.total_of(id), total_of(«id») from bed group by size;" }
]);

test('a function that the catalog does not tell may be an aggregate, one of the server or of the text is not', () => {
  for (const dialect of ['postgresql', 'h2']) same(dialect, garden(dialect), 'select sum(size), total_of(id) from bed', 'select size from bed group by size having total_of(id) > 1');
  const catalog = garden('postgresql'); same('postgresql', catalog, 'select size, attic.total_of(id) from bed group by size');
  for (const sql of ['select size, upper(«label») from bed group by size', 'create function twice(a int) returns int language sql as $$ select a $$; select size, twice(«id») from bed group by size']) assert.equal(seen(sql, 'postgresql', catalog, GROUP), sql);
  // The catalog of MariaDB has all functions of its database.
  const told = garden('mariadb', { coverage: { tables: 'loaded', columns: 'loaded', routines: 'loaded' }, routines: [{ name: 'twice', type: 'FUNCTION' }] }), sql = 'select size, sum(id) from bed group by size having sum(id) > «id»';
  assert.equal(seen(sql, 'mariadb', told, AGGREGATES), sql); assert.equal(seen('select sum(id) from bed having twice(size) > 1', 'mariadb', told, AGGREGATES), 'select sum(id) from bed having twice(size) > 1');
});

test('newer aggregates of a server, which are not counted, say nothing of their columns', () => {
  same('h2', garden('h2'), 'select median(size), any_value(label) from bed', 'select max(id), listagg(label, \',\') within group (order by label), array_agg(label) from bed'); same('postgresql', garden('postgresql'), 'select json_arrayagg(id), json_objectagg(label: size), count(*) from bed');
  assert.equal(seen('select max(id), lower(«label») from bed', 'h2', garden('h2')), 'select max(id), lower(«label») from bed');
});

test('GROUP BY with a primary key, and with a column that may be one', () => {
  const sql = 'select b.id, b.label, count(*) from bed b join plant p on p.bed_id = b.id group by b.id'; same('postgresql', garden('postgresql'), sql); same('postgresql', garden('postgresql', { keys: false }), sql);
  const other = 'select size, «label», count(*) from bed group by size'; for (const keys of [true, false]) assert.equal(seen(other, 'postgresql', garden('postgresql', { keys })), other, 'a column that may be NULL is no key');
  assert.equal(seen('select label, «size» from bed group by label', 'postgresql', garden('postgresql')), 'select label, «size» from bed group by label'); same('postgresql', garden('postgresql', { keys: false }), 'select label, size from bed group by label');
  // 0.495.0 kept of every column that it is no key, and nothing of autoIncrement.
  const old = garden('postgresql'); for (const table of old.tables) table.columns = table.columns.map(({ autoIncrement, generated, ...own }) => ({ ...own, primaryKey: false })); same('postgresql', old, sql);
  for (const keys of [true, false]) same('mariadb', garden('mariadb', { keys }), 'select id, sum(size) from bed group by id having label > \'a\' and sum(size) > 1');
});

/** A console whose driver lists the tables bed and pair. `more`: what else its connection can do. */
async function catalogOf(t, dialect, more) {
  const of = (table, name, nullable) => ({ catalog: null, schema: 'garden', table, name, typeName: 'int', nullable, defaultValue: null, autoIncrement: false, generated: false }), asked = [];
  const connection = { server: { version: '1' }, state: () => ({ open: true, autocommit: true, inTransaction: false, catalog: null, schema: 'garden' }), closed: () => false, onClose() {}, close: async () => {}, ...more?.(asked),
    tables: async () => ({ tables: ['bed', 'pair'].map(name => ({ catalog: null, schema: 'garden', name, kind: 'TABLE' })), truncated: false }), columns: async () => ({ columns: [of('bed', 'id', false), of('bed', 'size', true), of('pair', 'one', false), of('pair', 'two', false)], truncated: false }) };
  const service = new LiveConsoleService({ dialect, engine: dialect, switches: 'schema', connect: async () => connection, close: async () => {} }); t.after(() => service.dispose()); return { catalog: await service.metadata(), asked };
}
const keysOf = ({ tables }) => tables.flatMap(table => table.columns.map(own => own.primaryKey));

test('a console on PostgreSQL asks once for the keys of the schema, and the other drivers leave open what is one', async t => {
  const keys = asked => ({ schemaKeys: async where => { asked.push(where); return new Map([['bed', ['id']], ['pair', ['one', 'two']]]); } }), { catalog, asked } = await catalogOf(t, 'postgresql', keys);
  assert.deepEqual(keysOf(catalog), [true, false, true, true]); assert.deepEqual(asked, [{ catalog: '', schema: 'garden' }]);
  const others = await catalogOf(t, 'h2', keys); assert.deepEqual(keysOf(others.catalog), [undefined, undefined, undefined, undefined]); assert.deepEqual(others.asked, []);
  const failing = await catalogOf(t, 'postgresql', () => ({ schemaKeys: async () => { throw Error('no'); } })); assert.deepEqual(keysOf(failing.catalog), [undefined, undefined, undefined, undefined]); assert.equal(failing.catalog.tables.length, 2);
});

test('a console on HSQLDB asks for the synonyms, which its driver leaves out', async t => {
  const { catalog, asked } = await catalogOf(t, 'hsqldb', own => ({ run: async sql => { own.push(sql); return { results: [{ columns: [{ name: 'SYNONYM_NAME' }], rows: [['patch']] }] }; } }));
  assert.match(asked[0], /SYSTEM_SYNONYMS WHERE SYNONYM_SCHEMA = 'garden'$/u); assert.deepEqual(catalog.tables.map(({ name, synonym }) => [name, synonym]), [['bed', undefined], ['pair', undefined], ['patch', true]]);
  const checks = createDialectChecks(), names = sql => checks.read(sql, 'hsqldb', catalog).diagnostics.map(({ message }) => message); assert.deepEqual(names('SELECT "size" FROM "patch"'), []); assert.equal(names('SELECT "size" FROM "patches"').length, 1);
  const older = await catalogOf(t, 'hsqldb', () => ({ run: async () => { throw Error('no such table'); } })); assert.equal(older.catalog.tables.length, 2);
});

test('text that H2 reads as JSON', () => {
  const checks = createDialectChecks(), wrong = sql => checks.read(sql, 'h2', garden('h2')).diagnostics.filter(({ code }) => code === 'sql.syntax').length;
  for (const sql of ['select notes format json from plant', 'select label format, id from bed', 'select label format from bed']) assert.equal(wrong(sql), 0, sql); assert.equal(wrong('select label format notes from bed'), 1);
  same('h2', garden('h2'), 'select notes format json, id from plant where notes format json is not null'); assert.equal(seen('select «nots» format json from plant', 'h2', garden('h2')), 'select «nots» format json from plant');
});

// Where the server gives a value for the name alone, and columns that no list of a table tells.
sqlInspectionCases('names that MariaDB has beside MySQL', [
  { id: RESOLVE, dialect: 'mariadb', code: 'create table log (id int) with system versioning; select current_role, l.row_start, row_end from log l; select id from log where row_end > now();' },
  { id: RESOLVE, dialect: 'mysql', shown: 'unknown', code: 'create table log (id int); select id from log where «row_end» > now();' },
  { id: RESOLVE, dialect: 'mysql', shown: 'unknown', code: 'select «current_role»;' },
  { id: RESOLVE, dialect: ['mysql', 'mariadb'], shown: 'unknown', code: 'select «session_user»; select session_user(), current_user;' }
]);

// The original knows only the older form of the two; the servers take both.
test('CRC32 with a value to start from, and TRIM with the letters to take away', () => {
  const SIGNATURE = 'SqlSignatureInspection', kept = (sql, dialect) => assert.equal(seen(sql, dialect, undefined, SIGNATURE), sql, dialect);
  kept("select crc32('a'), crc32(1, 'a')", 'mariadb'); kept("select «crc32»(1, 'a')", 'mysql'); kept("select trim('xax'), trim('xax', 'x')", 'h2'); kept("select «trim»('xax', 'x')", 'sqlserver');
});

// A column with an alias is a new one: the original does not follow its NOT NULL into a view or a table that is made of a query.
const MADE = 'create table bed (id int not null, label varchar(9) not null, size int); ';
sqlInspectionCases('NOT NULL of what a query makes', [
  { id: VALUES, dialect: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'oracle', 'h2'], message: 'label', code: `${MADE}create table one as select id, label tag from bed; insert into one(id) values (1); create table two as select id, label from bed; insert into two«(id)» values (1);` },
  { id: NULLS, dialect: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'oracle', 'h2'], message: 'label', code: `${MADE}create table one as select id, label as label from bed; insert into one values (1, null); create table two as select * from bed; insert into two(id, label) values (1, «null»);` },
  { id: VALUES, dialect: 'sqlserver', message: 'label', code: `${MADE}select id, label tag into one from bed; insert into one(id) values (1); select * into two from bed; insert into two«(id)» values (1);` },
  { id: NULLS, dialect: ['mariadb', 'postgresql', 'oracle', 'sqlserver', 'h2'], message: 'tag', code: `${MADE}create view one as select id, label tag from bed; insert into one(id, tag) values (1, null); create view two (id, tag) as select id, label from bed; insert into two(id, tag) values (1, «null»);` }
]);

test('a console of a data source with MariaDB is read as one also before its catalog comes', async t => {
  const providers = { 'maria.sql': 'mariadb', 'my.sql': 'mysql' }, text = 'select nextval(numbers), current_role;', desk = await sqlDesk(t, { consoles: { 'maria.sql': {}, 'my.sql': {}, 'old.sql': {} }, providerOf: document => providers[document.uri.path.split('/').at(-1)] });
  const red = async name => { const document = desk.open(`/project/${name}`, text); return (await desk.settled(document)).filter(mark => mark.includes(RESOLVE)).length; };
  assert.equal(await red('maria.sql'), 0); assert.equal(await red('my.sql'), 2); assert.equal(await red('old.sql'), 2);
  const known = await sqlDesk(t, { consoles: { 'a.sql': { catalog: { ...shop('mysql'), dialect: 'mysql' } } }, providerOf: () => 'mariadb' }); assert.equal((await known.settled(known.open('/project/a.sql', 'select current_role;'))).filter(mark => mark.includes(RESOLVE)).length, 1, 'what the server says of itself counts more');
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8'), /providerOf: document => savedProfileOf\(database\.consoleSourceId\(document\)\)\?\.provider,/u);
});
