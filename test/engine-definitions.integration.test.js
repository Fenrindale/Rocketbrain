'use strict';

// The definitions of what a schema has beside its tables (docs/desktop-05830-engine-definitions.md) with the real engines: what was written for a schema makes the same objects in an empty database.
// Each engine is left out where its driver, or for Firebird its server, is not there.
const test = require('node:test');
const assert = require('node:assert/strict');
const { missing, openDatabase } = require('./helpers/engine-database');
const { definitionOf, dropTarget, kindsOf, readObjects, readSchemaParts, renameStatements } = require('../src/db/engine-definitions');
const { dropSql, namesOf } = require('../src/db/tree-objects');

/** What each engine is asked to keep. `tables` stand apart, as the script of a schema has them from src/db/jdbc-ddl.js. */
const SCHEMAS = {
  h2: { tables: `create table shelf (id int primary key, label varchar(30) not null, room int);`,
    objects: `create sequence plain_numbers; create sequence down_plain increment by -1; create sequence "Down numbers" as integer start with 90 increment by -5 minvalue 5 maxvalue 95 cycle cache 4; create sequence tight as smallint start with 3 minvalue 3 maxvalue 9 no cache;
comment on sequence plain_numbers is 'Numbers, it''s all';
create domain short_label as varchar(12) default 'none' on update 'changed' constraint label_long check (char_length(value) > 2) check (value <> 'x'); comment on domain short_label is 'Short'; comment on constraint label_long is 'Long';
create domain mood as enum('sad', 'o''k'); create domain grid as integer array[5]; create domain pairs as row(a int, "b c" varchar(4) array); create domain another as short_label;
create domain spot as geometry(point, 4326); create domain anywhere as geometry; create domain moment as timestamp(3) with time zone; create domain span as interval day(3) to second(2); create domain years as interval year; create domain part as interval second(3, 1);
create domain amount as decimal(10,2); create domain noted as decfloat(12); create domain clock as time(2); create domain day_only as date; create domain long_text as clob; create domain letters as char(5); create domain raw_bytes as binary varying(20); create domain some_float as float(20); create domain twice as double precision;
create domain wide as numeric(12); create domain plain_text as varchar; create domain key_of as uuid; create domain json_of as json; create domain grids as integer array[3] array[2]; create domain moods as enum('a') array; create domain later as bigint default next value for plain_numbers;
create constant most_rooms value 500; comment on constant most_rooms is 'Most'; create constant today value date '2026-01-02'; create constant many value array[1, 2];
create alias doubled as $$ int doubled(int value) { return value * 2; } $$; comment on alias doubled is 'Twice'; create alias money as 'String money() { return "$$"; }'; create alias hexed deterministic for "java.lang.Integer.toHexString";
create force aggregate middle for "some.Median"; create force trigger book_guard before insert, update on shelf for each row as $$ org.h2.api.Trigger create() { return null; } $$; comment on trigger book_guard is 'Guards'; create force trigger book_call after delete on shelf queue 5 nowait call "some.Watcher";
create synonym volumes for shelf;`,
    counts: { sequences: 4, types: 27, constants: 3, routines: 4, triggers: 2, synonyms: 1 }, works: [['select doubled(4)', '8'], ['select money()', '$$'], ['select most_rooms', '500'], ['select next value for "Down numbers"', '90']] },
  hsqldb: { tables: `create table shelf (id int primary key, label varchar(30) not null, room int); create table gone_shelf (id int);`,
    objects: `create sequence plain_numbers; create sequence shelf_numbers start with 10; comment on sequence shelf_numbers is 'Numbers, it''s all'; create sequence "Down numbers" as integer start with 90 increment by -5 minvalue 5 maxvalue 95 cycle; create sequence big_numbers as bigint start with 5 increment by 2 maxvalue 1000;
create domain positive_int as integer default 1 check (value > 0); create domain short_label as varchar(12) default 'none' constraint label_long check (char_length(value) > 2); create type money_type as decimal(10,2);
create function doubled(num int) returns int return num * 2; create function doubled(txt varchar(10)) returns varchar(20) return txt || txt; create function higher(num int) returns int language java deterministic no sql external name 'CLASSPATH:java.lang.Math.abs';
create procedure tidy(in wanted int, out gone int) modifies sql data begin atomic delete from shelf where id = wanted; set gone = 1; end; comment on routine tidy is 'Tidies';
create aggregate function summed(in val int, in flag boolean, inout total int, inout counter int) returns int contains sql begin atomic if flag then return total; else set total = coalesce(total, 0) + val; return null; end if; end;
create trigger t_one after delete on shelf referencing old table as gone for each statement insert into gone_shelf values (1);
create trigger t_two before update of label, room on shelf referencing old row as o new row as n for each row when (n.id > 3) begin atomic set n.label = o.label; end; comment on trigger t_two is 'Second';
create trigger t_three before insert on shelf referencing new row as n for each row set n.label = upper(n.label); create synonym volumes for shelf;`,
    counts: { sequences: 4, types: 3, routines: 5, triggers: 3, synonyms: 1 }, works: [['call doubled(4)', '8'], ["call doubled('ab')", 'abab'], ['call higher(-5)', '5'], ['call next value for "Down numbers"', '90']] },
  derby: { tables: `create table shelf (id int primary key, label varchar(30) not null, room int);`,
    objects: `create sequence plain_numbers; create sequence shelf_numbers start with 10; create sequence "Down numbers" as smallint start with 90 increment by -5 minvalue 5 maxvalue 95 cycle; create sequence big_numbers as bigint;
create type price external name 'some.Price' language java; create type "Own price" external name 'some.Price$Inner' language java;
create function hexed(num int) returns varchar(20) parameter style java no sql language java deterministic external name 'java.lang.Integer.toHexString'; create function twice(num int, other decimal(10,2), p price, "Odd ""name" char(3) for bit data) returns price parameter style java no sql language java returns null on null input external name 'java.lang.Math.abs(int)';
create function rows_of(num int) returns table (id int, label varchar(20)) language java parameter style derby_jdbc_result_set reads sql data external name 'some.Rows.read'; create function many(num int ...) returns int language java parameter style derby no sql external name 'some.Rows.many';
create procedure tidy(in wanted int, out gone int, inout such varchar(10)) parameter style java modifies sql data dynamic result sets 2 language java external name 'some.Thing.tidy'; create procedure safe() language java parameter style java external name 'some.Thing.safe';
create derby aggregate summed for int returns bigint external name 'some.Thing'; create synonym volumes for shelf;
create trigger shelf_guard no cascade before insert on shelf referencing new as n for each row when (n.id > 3) values 1; create trigger shelf_rows after insert on shelf referencing new table as added for each statement insert into shelf select id + 1000, label, room from added where id < 0;
create trigger shelf_look after update of label, room on shelf referencing old as o new as n for each row delete from shelf where id < 0 and id = o.id; create trigger shelf_any after update on shelf values 2;`,
    counts: { sequences: 4, types: 2, routines: 7, triggers: 4, synonyms: 1 }, works: [['values hexed(255)', 'ff'], ['values next value for "Down numbers"', '90']] },
  duckdb: { tables: `create table shelf (id int primary key, label varchar(30) not null, room int);`,
    objects: `create sequence plain_numbers; create sequence shelf_numbers start with 10; comment on sequence shelf_numbers is 'Numbers, it''s all'; create sequence "Down numbers" start with 90 increment by -5 minvalue 5 maxvalue 95 cycle;
create type mood as enum ('sad', 'o''k'); comment on type mood is 'Mood'; create type money_type as decimal(10,2); create type pair as struct(a integer, "b c" varchar[], m mood); create type either as union(num integer, txt varchar); create type many as integer[3];
create macro doubled(num) as num * 2; comment on macro doubled is 'Twice'; create macro added(a, b := 5) as a + b; create macro named(a, "Odd name" := 'x''y', c := NULL) as concat(a, "Odd name", c); create macro "Over it"(a) as a, (a, b := 7) as a + b; create macro nothing() as 5;
create macro typed(a integer, b varchar := 'q') as a || b; create macro rows_of(wanted, top := 3) as table select * from range(wanted) t(id) limit top; comment on macro table rows_of is 'Rows';`,
    counts: { sequences: 3, types: 5, routines: 7 }, works: [['select added(1)', '6'], ["select named('a')", "ax'y"], ['select "Over it"(1, 2)', '3'], ['select typed(1)', '1q'], ['select count(*) from rows_of(9)', '3'], ["select nextval('\"Down numbers\"')", '90']] },
  firebird: { tables: `create table shelf (id integer not null primary key, label varchar(30) character set utf8 not null, room integer, price numeric(8,2));`,
    objects: `create sequence plain_numbers; create sequence shelf_numbers start with 10; comment on sequence shelf_numbers is 'Numbers, it''s all'; create sequence "Down numbers" start with 90 increment by -5;
create domain positive_int as integer default 1 not null check (value > 0); comment on domain positive_int is 'More'; create domain short_label as varchar(12) character set utf8 default 'none' check (char_length(value) > 2) collate unicode_ci; create domain money_type as numeric(10,2);
create domain note_type as blob sub_type text segment size 100; create domain grid_type as integer[1:3, 0:4]; create domain raw_type as varchar(8) character set octets; create domain total_type as decfloat(16); create domain moment_type as timestamp with time zone; create domain fixed_type as char(5); create domain wide_type as decimal(38,4);
create exception too_many 'Too many, it''s so'; comment on exception too_many is 'Stop';
create function doubled(num integer) returns integer as begin return num * 2; end; comment on function doubled is 'Twice'; comment on function parameter doubled.num is 'What';
create function named(num type of positive_int not null, c type of column shelf.label, d positive_int, txt varchar(10) character set utf8 collate unicode_ci = 'x') returns varchar(20) character set utf8 deterministic as declare x integer; begin x = 1; return txt || x; end;
create function gives(a integer) returns type of column shelf.label as begin return 'a'; end; create function invoked(a integer) returns integer sql security invoker as begin return a; end;
create function kinds(a integer, b timestamp with time zone, c blob sub_type text, d decfloat, e int128, f time, g boolean, h double precision, i float, j bigint, k smallint, l binary(4), m varbinary(5), n numeric(18,3), o decimal(9,2), p char(3) character set octets) returns boolean not null as begin return true; end;
create procedure tidy(other timestamp, wanted integer = 3) returns (gone integer, such varchar(10) character set utf8) as declare variable x integer; begin gone = 1; if (wanted > 5) then exception too_many; suspend; end; comment on procedure tidy is 'Tidies'; comment on procedure parameter tidy.gone is 'Gone';
create procedure bare as begin end; create package shelves as begin function one(a integer) returns integer; procedure two; end; create package body shelves as begin function one(a integer) returns integer as begin return doubled(a); end procedure two as begin end end; comment on package shelves is 'Pack';
create function of_package(a integer) returns integer as begin return shelves.one(a); end;
create trigger shelf_guard for shelf active before insert or update position 3 as begin new.label = upper(new.label); end; comment on trigger shelf_guard is 'Guards'; create trigger shelf_watch for shelf inactive after delete as begin end; create trigger started active on connect position 1 as begin end;
create trigger committed on transaction commit as begin end; create trigger multi for shelf before insert or update or delete as begin end; create trigger ddl_one before create table or alter table or drop table as begin end; create trigger made after any ddl statement as begin end;`,
    counts: { sequences: 3, types: 10, exceptions: 1, routines: 8, packages: 1, triggers: 7 }, works: [['select doubled(4) from rdb$database', '8'], ['select of_package(5) from rdb$database', '10'], ["select named(1, 'a', 2) from rdb$database", 'x1'], ['select gone from tidy(null)', '1'], ['select next value for "Down numbers" from rdb$database', '90']] }
};

for (const [engine, own] of Object.entries(SCHEMAS)) test(`${engine}: what is written for a schema makes the same objects in an empty one`, { skip: missing(engine), timeout: 240_000 }, async t => {
  const everything = async database => {
    const found = {}; for (const kind of kindsOf(engine)) found[kind] = (await readObjects(engine, database.query, kind, database.home)).map(item => definitionOf(engine, kind, item, { heading: true }).text).sort(); return found;
  };
  const one = await openDatabase(t, engine); await one.run(own.tables); await one.run(own.objects);
  const left = new Set(), parts = await readSchemaParts(engine, one.query, one.home, { left }), first = await everything(one);
  assert.deepEqual([...left], []); for (const [kind, count] of Object.entries(own.counts)) assert.equal(first[kind].length, count, `${kind}\n${first[kind].join('')}`);
  const two = await openDatabase(t, engine);
  if (process.env.RB_SHOW) console.log(`${parts.before}\n######## tables\n${parts.among.map(({ text }) => text).join('')}${parts.after}`);
  await two.run(parts.before); await two.run(own.tables); await two.run(parts.among.map(({ text }) => text).join('')); await two.run(parts.after);
  // HSQLDB writes what it read with other spaces.
  const plain = texts => engine === 'hsqldb' ? texts.map(text => text.replace(/ +/gu, '')) : texts;
  const second = await everything(two); for (const kind of Object.keys(first)) assert.deepEqual(plain(second[kind]), plain(first[kind]), kind);
  for (const [sql, value] of own.works) assert.equal(String(await two.value(sql)), value, sql);

  // Each object by its name alone, with the place of the name in its text, then its DROP.
  const order = ['triggers', 'synonyms', 'packages', 'routines', 'exceptions', 'constants', 'types', 'sequences'], known = kindsOf(engine).filter(kind => kind !== 'exceptions');
  for (const kind of known) for (const item of await readObjects(engine, two.query, kind, two.home)) {
    const [same, ...more] = await readObjects(engine, two.query, kind, two.home, { name: item.name, specific: item.specific, table: item.table }); assert.deepEqual([same, more], [item, []], `${kind} ${item.name}`);
    const { text, at } = definitionOf(engine, kind, item, { heading: true }), place = text.slice(at).toLowerCase(); assert.ok(place.startsWith(item.name.toLowerCase()) || place.startsWith(`"${item.name.toLowerCase()}`), `${kind} ${item.name}: ${text.slice(at, at + 30)}`);
  }
  assert.deepEqual(await readObjects(engine, two.query, 'sequences', two.home, { name: 'nothing' }), []);
  // One that others are made of goes when they are gone.
  const all = async () => { const found = []; for (const kind of order.filter(kind => known.includes(kind))) found.push(...(await readObjects(engine, two.query, kind, two.home)).map(item => ({ kind, item }))); return found; };
  let there = await all(), refused;
  for (let turn = 1; there.length && turn < 6; turn++) {
    for (const { kind, item } of there) { const sql = dropSql(dropTarget(engine, kind, item), namesOf({ family: 'jdbc', dialect: engine, current: two.home }), { ifExists: turn > 1, cascade: turn > 3 }); try { await two.run(sql); } catch (error) { refused = error; } }
    there = await all();
  }
  assert.deepEqual(there.map(({ kind, item }) => `${kind} ${item.name}`), [], refused?.message);
});

/** Another name, and what stands there then. */
const RENAMES = { h2: { types: ['SHORT_LABEL', 'Long label'], routines: ['DOUBLED', 'TWOFOLD'], synonyms: ['VOLUMES', 'TOMES'] }, hsqldb: { sequences: ['BIG_NUMBERS', 'Big ones'], types: ['SHORT_LABEL', 'LONG_LABEL'], routines: ['TIDY', 'CLEAN'], synonyms: ['VOLUMES', 'TOMES'] },
  derby: { synonyms: ['VOLUMES', 'TOMES'] }, duckdb: { routines: ['added', 'Added up'] }, firebird: { types: ['MONEY_TYPE', 'Money type'] } };
for (const [engine, own] of Object.entries(RENAMES)) test(`${engine}: a new name`, { skip: missing(engine), timeout: 240_000 }, async t => {
  const database = await openDatabase(t, engine), { tables, objects, counts } = SCHEMAS[engine]; await database.run(tables); await database.run(objects);
  for (const [kind, [from, to]] of Object.entries(own)) {
    const [item] = await readObjects(engine, database.query, kind, database.home, { name: from }), before = definitionOf(engine, kind, item).text;
    for (const sql of renameStatements(engine, kind, item, to, { current: database.home })) await database.run(sql);
    const [renamed] = await readObjects(engine, database.query, kind, database.home, { name: to }); assert.ok(renamed, `${kind} ${to}`); assert.equal((await readObjects(engine, database.query, kind, database.home)).length, counts[kind]);
    const plain = text => text.replaceAll(`"${to}"`, 'x').replaceAll(new RegExp(`\\b(?:${from}|${to})\\b`, 'giu'), 'x'); assert.equal(plain(definitionOf(engine, kind, renamed).text), plain(before));
  }
});
