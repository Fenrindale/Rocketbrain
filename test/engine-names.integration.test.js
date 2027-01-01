'use strict';

// What the rows of Database Explorer say of the routines, sequences, types, synonyms, constants and packages of a schema, and of the checks, triggers and rules of a table, as the real engines tell it.
// Each engine is left out where its driver, or for Firebird its server, is not there.
const test = require('node:test');
const assert = require('node:assert/strict');
const { missing, openDatabase } = require('./helpers/engine-database');
const { schemasOf } = require('../src/db/engine-tree');
const { createTreeRows } = require('../src/db/source-tree');

const TREE = { TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } }, ThemeIcon: class { constructor(id) { this.id = id; } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 } };
/** { folder: ['name  what stands behind it'] } of the names of a schema. */
function foldersOf(catalog) {
  const schemas = schemasOf(catalog.objects, catalog.connection, () => ({}), catalog), found = {};
  const [schema] = createTreeRows(TREE).outlineRows({ id: 'one', kind: 'jdbc-profile' }, { schemas });
  for (const folder of schema.children()) if (!folder.objectKind) found[folder.label] = folder.children().map(row => [row.label, row.description].filter(Boolean).join('  '));
  return found;
}

const CASES = {
  postgresql: { sql: `create table shelf (id integer primary key, label text); create sequence plain_numbers start with 10; create sequence down_numbers as integer start with 90 increment by -5 minvalue 5 maxvalue 95; create domain amount as numeric(10,2); create type mood as enum ('sad');
create function shelf_name(wanted integer) returns text language sql as $$ select label from shelf where id = wanted $$; create function shelf_name(wanted text, again integer default 1) returns text language sql as $$ select wanted $$; create function today() returns date language sql as $$ select current_date $$;
create function halves(whole integer, out half integer, out rest integer) language sql as $$ select whole / 2, whole % 2 $$; create function rows_of(integer) returns setof shelf language sql as $$ select * from shelf where id > $1 $$; create aggregate sum_up(integer) (sfunc = int4pl, stype = integer);
create procedure tidy(wanted integer, inout gone integer) language plpgsql as $$ begin gone := 1; end $$;`,
    // The original has the type behind a sequence of PostgreSQL. The driver does not list aggregates.
    names: { routines: ['halves  (whole: integer): record', 'rows_of  (integer): SETOF shelf', 'shelf_name  (wanted: integer): text', 'shelf_name  (wanted: text, again: integer): text', 'tidy  (wanted: integer, inout gone: integer)', 'today  : date'],
      sequences: ['down_numbers  integer', 'plain_numbers  bigint'], 'object types': ['amount', 'mood'] } },
  h2: { sql: `create table shelf (id int primary key, room int, constraint shelf_room check (room < 500)); create sequence plain_numbers start with 10; create sequence down_numbers as integer start with 90 increment by -5 minvalue 5 maxvalue 95;
create domain amount as decimal(10,2); create alias doubled as $$ int doubled(int value) { return value * 2; } $$; create alias tidy as $$ void tidy(int one, String two) { } $$; create alias today as $$ String today() { return "x"; } $$; create constant most_rooms value 500; create synonym volumes for shelf;
create schema spare; create table spare.box (id int); create synonym boxes for spare.box;`,
    names: { routines: ['DOUBLED  (P1: INTEGER): INTEGER', 'TIDY  (P1: INTEGER, P2: CHARACTER VARYING)', 'TODAY  : CHARACTER VARYING'], sequences: ['DOWN_NUMBERS  95-5..5', 'PLAIN_NUMBERS  10'], 'object types': ['AMOUNT'], synonyms: ['BOXES  → SPARE.BOX', 'VOLUMES  → SHELF'], constants: ['MOST_ROOMS  INTEGER'] } },
  hsqldb: { sql: `create table shelf (id int primary key, room int); create sequence plain_numbers start with 10; create domain amount as decimal(10,2); create function doubled(num int) returns int return num * 2; create function doubled(txt varchar(10)) returns varchar(20) return txt || txt;
create procedure tidy(in wanted int, out gone int) begin atomic set gone = 1; end; create synonym volumes for shelf;`,
    names: { routines: ['DOUBLED  (NUM: INTEGER): INTEGER', 'DOUBLED  (TXT: CHARACTER VARYING): VARCHAR', 'TIDY  (WANTED: INTEGER, out GONE: INTEGER)'], sequences: ['PLAIN_NUMBERS  10'], 'object types': ['AMOUNT'], synonyms: ['VOLUMES  → SHELF'] } },
  derby: { sql: `create table shelf (id int primary key, room int); create sequence plain_numbers as int start with 10 increment by 2; create type price external name 'some.Price' language java; create function hexed(num int) returns varchar(20) parameter style java no sql language java external name 'java.lang.Integer.toHexString';
create procedure tidy(in wanted int, out gone int) parameter style java modifies sql data language java external name 'some.Thing.tidy'; create synonym volumes for shelf;`,
    names: { routines: ['HEXED  (NUM: INTEGER): VARCHAR', 'TIDY  (WANTED: INTEGER, out GONE: INTEGER)'], sequences: ['PLAIN_NUMBERS  10+2'], 'object types': ['PRICE'], synonyms: ['VOLUMES  → SHELF'] } },
  duckdb: { sql: `create table shelf (id int primary key, room int); create sequence plain_numbers start with 10; create sequence steps increment by 5 maxvalue 90; create type mood as enum ('sad'); create macro doubled(num) as num * 2; create macro over(a) as a, (a, b) as a + b; create macro rows_of(wanted) as table select * from range(wanted) t(id);`,
    names: { routines: ['doubled  (num)', 'over  (a), (a, b)', 'rows_of  (wanted)'], sequences: ['plain_numbers  10', 'steps  1+5..90'], 'object types': ['mood'] } },
  firebird: { sql: `create table shelf (id integer not null primary key, room integer); create sequence plain_numbers start with 10; create sequence down_numbers start with 90 increment by -5; create domain amount as numeric(10,2); create function doubled(num integer) returns integer as begin return num * 2; end;
create procedure tidy(wanted integer) returns (gone integer) as begin gone = 1; suspend; end; create procedure bare as begin end; create package shelves as begin function one(a integer) returns integer; end; create package body shelves as begin function one(a integer) returns integer as begin return a; end end;`,
    names: { routines: ['BARE  procedure', 'DOUBLED  (NUM: INTEGER): INTEGER', 'TIDY  (WANTED: INTEGER, out GONE: INTEGER)'], packages: ['SHELVES'], sequences: ['DOWN_NUMBERS  90-5', 'PLAIN_NUMBERS  10'], 'object types': ['AMOUNT'] } }
};
for (const [engine, { sql, names }] of Object.entries(CASES)) test(`${engine}: the names of a schema`, { skip: missing(engine), timeout: 120_000 }, async t => {
  const database = await openDatabase(t, engine); await database.run(sql); assert.deepEqual(foldersOf(await database.catalog()), names);
});
