'use strict';

// What File Structure (Ctrl+F12) and the Structure window show of an SQL text. The first example is a package like the one that was opened
// in DataGrip 2026.3 (docs/desktop-04970-sql-structure.md).

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { adjacentRoutine, entryAt, ofGroups, shortened, sqlStructure } = require('../src/db/sql-structure');

const PACKAGE = `create or replace package shop_tools as
  max_rows constant number := 10;
  type name_list is table of varchar2(100);
  function price_of(item_id number) return number;
  procedure raise_price(item_id number, by_percent number);
end shop_tools;
/
create or replace package body shop_tools as
  last_item number;
  function price_of(item_id number) return number is
    result number;
  begin
    select 1 into result from dual;
    return result;
  end price_of;
  procedure raise_price(item_id number, by_percent number) is
  begin
    null;
  end raise_price;
end shop_tools;
/
create table shelf (id number primary key, name varchar2(50));
`;
const LONG = Array.from({ length: 250 }, (_, at) => `  function price_${at}(item_id number, by_percent in number default 1) return number is
    result number; -- the price
    cursor c is select id, name from shelf where id = item_id;
  begin
    for r in c loop
      if r.id > ${at} then
        result := r.id * by_percent;
      elsif r.id = 3 then
        update shelf set name = 'x' where id = r.id;
      else
        result := nvl(result, 0) + 1;
      end if;
    end loop;
    return result;
  exception
    when others then
      raise;
  end price_${at};
`);
const packageOf = routines => `create or replace package body shop_tools as\n  last_item number;\n${routines.join('\n')}end shop_tools;\n/\n`;

const lines = (entries, depth = 0) => entries.flatMap(entry => [`${'  '.repeat(depth)}${entry.icon} ${entry.name}${entry.type && ` | ${entry.type}`}`, ...lines(entry.children, depth + 1)]);
const rowsOf = (text, dialect, options) => lines(sqlStructure(text, { dialect, ...options }));
const groupsOf = (text, dialect) => sqlStructure(text, { dialect }).map(entry => `${entry.group}: ${entry.name}`);

test('a package, its body and a table: what they hold, with parameters by their types and the types in gray', () => {
  assert.deepEqual(rowsOf(PACKAGE, 'oracle'), [
    'package shop_tools', '  variable max_rows | number', '  type name_list | unknown', '  function price_of(number): number', '    return return number | number', '  procedure raise_price(number, number)',
    'package-body shop_tools', '  variable last_item | number', '  function price_of(number): number', '    return return number | number', '  procedure raise_price(number, number)',
    'table shelf', '  key id | number', '  column name | varchar2(50)']);
  // Every row leads to its name, and what it stands for lies in what stands above it.
  const check = (entries, start, end) => { for (const entry of entries) {
    assert.ok(start <= entry.start && entry.start <= entry.at && entry.at < entry.until && entry.until <= entry.end && entry.end <= end, entry.name);
    assert.equal(entry.icon === 'return' ? 'return' : entry.name.replace(/\(.*/u, ''), PACKAGE.slice(entry.at, entry.until)); check(entry.children, entry.start, entry.end); } };
  check(sqlStructure(PACKAGE, { dialect: 'oracle' }), 0, PACKAGE.length);
});

test('a dialect that knows no packages has the table alone among the definitions', () => {
  for (const dialect of [undefined, 'postgresql', 'sqlite']) assert.deepEqual(ofGroups(sqlStructure(PACKAGE, { dialect }), { ddl: true }).map(entry => entry.name), ['shelf'], dialect);
  assert.deepEqual(rowsOf('create table', 'generic'), ['table create table'], 'a table without a name shows its text');
});

test('the row at the caret: the innermost one, and in the parameters of a function the row below it', () => {
  const entries = sqlStructure(PACKAGE, { dialect: 'oracle' }), at = (word, add = 0) => { const entry = entryAt(entries, PACKAGE.indexOf(word) + add); return [entry.icon, entry.name]; };
  assert.deepEqual(at('item_id number) return', 10), ['return', 'return number'], 'as it was seen, with the caret in the type of the parameter');
  assert.deepEqual(at('price_of', 3), ['function', 'price_of(number): number']);
  assert.deepEqual(at('by_percent'), ['procedure', 'raise_price(number, number)']);
  assert.deepEqual(at('package shop_tools'), ['package', 'shop_tools']);
  assert.deepEqual(at('select 1 into'), ['function', 'price_of(number): number'], 'the statements of a body are no rows');
  assert.deepEqual(at('name varchar2(50)', 6), ['column', 'name']);
  assert.deepEqual(at('/\ncreate table'), ['package-body', 'shop_tools'], 'between two statements the one before it');
  assert.equal(entryAt([], 0), undefined);
});

test('a long statement is shortened as it was seen: a line break takes the place of three letters', () => {
  assert.equal(shortened('select box.amount\nfrom (select 3 * 4 as amount) box'), 'select box.amount from (select 3 * 4 as ...box');
  assert.equal(shortened('select a.v, b.w\nfrom (select 1 as v) a\njoin (select 2 as w) b on a.v = b.w'), 'select a.v, b.w from (select 1 as v) a...b.w');
  // The Structure window showed this one from a console up to its 45th letter, where the window ended.
  assert.equal(shortened('SELECT n FROM big WHERE n <= 300 UNION ALL SELECT n FROM big WHERE n > 600 ORDER BY n'), 'SELECT n FROM big WHERE n <= 300 UNION ALL SELE...Y n');
  assert.equal(shortened('select  id\r\n\tfrom lot'), 'select id from lot');
  assert.equal(shortened(''), '');
  assert.ok(shortened(`select '${'재고'.repeat(5000)}'`).length <= 53);
});

test('each statement belongs to one of the four groups', () => {
  assert.deepEqual(groupsOf('select 1; with a as (select 1) select * from a; values (1); table x; (select 1) union (select 2);', 'postgresql').map(line => line.split(':')[0]), Array(5).fill('select'));
  assert.deepEqual(groupsOf("insert into a values (1); update a set b = 1; delete from a; with c as (select 1) insert into b select * from c; replace into a values (1); load data infile 'x' into table a;", 'mysql').map(line => line.split(':')[0]), Array(6).fill('dml'));
  assert.deepEqual(groupsOf("alter table a add b int; drop table a; truncate table a; comment on table a is 'x'; create role r;", 'postgresql'),
    ['ddl: alter table a add b int', 'ddl: drop table a', 'ddl: truncate table a', "ddl: comment on table a is 'x'", 'ddl: create role r']);
  assert.deepEqual(groupsOf('call p(1); set x = 1; begin; commit; grant select on a to b; explain select 1; do $$ begin null; end $$;', 'postgresql').map(line => line.split(':')[0]), Array(7).fill('other'));
  assert.deepEqual(groupsOf('alter session set nls_language = korean;\nbegin p; end;\n/\nalter table a drop column b;', 'oracle').map(line => line.split(':')[0]), ['other', 'other', 'ddl']);
  // A statement that nobody can read yet stands in the group of its first word.
  assert.deepEqual(groupsOf('select from;\nupdate a set b = ;\nwith c as (select 1) delete from where;', 'postgresql').map(line => line.split(':')[0]), ['select', 'dml', 'dml']);
});

test('definitions of the other dialects', () => {
  assert.deepEqual(rowsOf(`delimiter $$
create definer=\`admin\`@\`localhost\` procedure \`worker\`(in worker_id int, out completed varchar(5))
begin select worker_id; set completed = 1; end$$
create event nightly on schedule every 1 day do delete from a$$
delimiter ;
create table \`actual\`.\`orders\` (\`id\` int, price decimal(10,2) not null, primary key (\`ID\`), key k (price));
create view totals(total) as select sum(price) from orders;
create index by_price on orders (price);
create trigger t before insert on orders for each row set new.price = 1;`, 'mysql'), ['procedure worker(int, varchar(5))', 'event nightly', 'table actual.orders', '  key id | int', '  column price | decimal(10,2)',
    'view totals', '  column total', 'index by_price', 'trigger t']);
  assert.deepEqual(rowsOf(`create function price(item int, by_percent numeric = 1) returns numeric(10, 2) language sql as $$ select 1.5; select 2; $$;
create type size as (width int, height int); create type mood as enum ('a', 'b'); create domain positive as int check (value > 0);
create schema shop; create sequence shop.numbers; create materialized view sums as select 1 as a;`, 'postgresql'), ['function price(int, numeric): numeric(10, 2)', '  return returns numeric(10, 2) | numeric(10, 2)',
    'type size', '  column width | int', '  column height | int', 'type mood', 'type positive', 'schema shop', 'sql-object shop.numbers', 'view sums']);
  assert.deepEqual(rowsOf(`create procedure dbo.p @a int, @b varchar(5) = 'x' output as select 1; select 2;
GO
create function dbo.g(@a int) returns @t table (a int) as begin insert into @t values (1); return end
GO
create type ids as table (id int primary key, note nvarchar(max));`, 'sqlserver'), ['procedure dbo.p(int, varchar(5))', 'function dbo.g(int): table', 'type ids', '  key id | int', '  column note | nvarchar(max)']);
  assert.deepEqual(rowsOf(`create type box as object (id number, member function area return number, member procedure grow(by_percent number));
/
create type body box as member function area return number is begin return 1; end; member procedure grow(by_percent number) is begin null; end; end;
/
create package kinds as type row_type is record (id number, name varchar2(20)); subtype short is varchar2(5); cursor c is select 1 from dual; too_many exception; end;`, 'oracle'),
  ['type box', '  column id | number', '  function area(): number', '    return return number | number', '  procedure grow(number)', 'type box', '  function area(): number', '    return return number | number', '  procedure grow(number)',
    'package kinds', '  type row_type', '    column id | number', '    column name | varchar2(20)', '  type short | varchar2(5)', '  cursor c', '  exception too_many']);
  assert.deepEqual(rowsOf('create table z (a struct(b int, c int), "두 번째" text); create macro twice(a) as a * 2; from z select a;', 'duckdb'),
    ['table z', '  column a | struct(b int, c int)', '  column 두 번째 | text', 'function twice(a)', 'statement from z select a']);
  assert.deepEqual(rowsOf('create table t (id integer primary key, name text) without rowid; pragma foreign_keys = on;', 'sqlite'), ['table t', '  key id | integer', '  column name | text', 'statement pragma foreign_keys = on']);
});

test('a function that returns a set says so in both of its rows', () => {
  for (const [dialect, returns, type] of [['postgresql', 'returns setof t', 'setof t'], ['postgresql', 'RETURNS SETOF app.t', 'SETOF app.t'], ['postgresql', 'returns setof /* all */ record', 'setof record'], ['cockroach', 'returns setof t', 'setof t'], ['postgresql', 'returns int', 'int']]) {
    const text = `create function f(a int) ${returns} language plpgsql as $$ begin return query select 1; end $$;`, [made] = sqlStructure(text, { dialect }), below = made.children.at(-1), word = returns.split(' ')[0];
    assert.deepEqual([made.name, below.name, text.slice(below.at, below.until), text.slice(below.start, below.end)], [`f(int): ${type}`, `${word} ${type}`, word, returns], `${dialect}: ${returns}`);
  }
});

test('what CREATE makes is told by the words before the kind, not by a kind that comes later', () => {
  assert.deepEqual(rowsOf(`create extension if not exists pgcrypto with schema public;
create publication changes for table orders; create operator class by_size for type int using btree as storage int; create cast (a as b) without function;
create event trigger guard on ddl_command_start execute function n(); create index on orders (price); create unique index concurrently by_price on orders (price);`, 'postgresql'),
  ['statement create extension if not exists pgcrypto with sc...lic', 'statement create publication changes for table orders', 'statement create operator class by_size for type int usin...int',
    'statement create cast (a as b) without function', 'trigger guard', 'index create index on orders (price)', 'index by_price']);
  assert.deepEqual(groupsOf('create index on orders (price); create extension a schema b;', 'postgresql').map(line => line.split(':')[0]), ['ddl', 'ddl']);
  assert.deepEqual(rowsOf("create public database link far using 'x'; create editionable view v as select 1 a from dual; create user reader identified by x; create materialized view log on orders;", 'oracle'),
    ['sql-object far', 'view v', 'statement create user reader identified by x', 'statement create materialized view log on orders']);
  assert.deepEqual(rowsOf('create schema authorization worker; create schema shop authorization worker;', 'postgresql'), ['schema worker', 'schema shop']);
  assert.deepEqual(rowsOf('create event session waits on server add event a.b; create xml schema collection forms as x; create database scoped credential far with identity = x; create database audit;', 'sqlserver').map(line => line.split(' ')[0]), ['statement', 'statement', 'statement', 'schema']);
  assert.deepEqual(rowsOf('create database shop; create table function (id int);', 'generic'), ['schema shop', 'table function', '  column id | int']);
  assert.deepEqual([...groupsOf("load httpfs; copy a to 'x';", 'duckdb'), ...groupsOf("load data infile 'x' into table a fields;", 'mysql')].map(line => line.split(':')[0]), ['other', 'other', 'dml'], 'LOAD of DuckDB brings no data');
});

test('the rows that a dump of PostgreSQL copies are passed over', () => {
  const text = "copy a (id, note) from stdin;\r\n1\tit's\r\n2\tcreate table no (id int);\r\n\\.\r\ncreate table b (id int);\r\nCOPY c FROM STDIN;\r\n\\.\r\nselect 'x';\r\n";
  for (const dialect of ['postgresql', 'generic']) {
    const entries = sqlStructure(text, { dialect }); assert.deepEqual(lines(entries), ['statement copy a (id, note) from stdin', 'table b', '  column id | int', 'statement COPY c FROM STDIN', "statement select 'x'"], dialect);
    assert.equal(text.slice(entries[1].at, entries[1].until), 'b');
  }
  assert.equal(sqlStructure('copy a from stdin;\n1\tx\n', { dialect: 'postgresql' })[0].name, 'copy a from stdin', 'without its end nothing is passed over');
});

test('scripts of Firebird with SET TERM, and tables of ClickHouse on a cluster', () => {
  const text = "SET TERM ^ ;\ncreate or alter procedure grow (a integer) as begin a = 1; end^\ncreate trigger stamp for lot active before insert as begin new.id = 1; end ^\nSET TERM ; ^\ncreate table lot (id integer);";
  const entries = sqlStructure(text, { dialect: 'firebird' }); assert.deepEqual(lines(entries), ['procedure grow(integer)', 'trigger stamp', 'table lot', '  column id | integer']);
  assert.deepEqual(entries.map(entry => text.slice(entry.at, entry.until)), ['grow', 'stamp', 'lot']);
  assert.deepEqual(rowsOf('create table shop.lot on cluster main (id UInt32, note String) engine = MergeTree order by id;', 'clickhouse'), ['table shop.lot', '  column id | UInt32', '  column note | String']);
});

test('the common table expressions of a statement stand below it', () => {
  const text = "-- create table ignored (bogus int)\nwith totals(amount) as (select 1), others as (select 2) select amount from totals;\nselect 'create table misleading';";
  assert.deepEqual(rowsOf(text, 'mysql'), ['statement with totals(amount) as (select 1), others as (s...als', '  view totals', '    column amount', '  view others', "statement select 'create table misleading'"]);
});

test('while something is missing in a text its rows stay', () => {
  const broken = PACKAGE.replace('last_item number;', 'last_item number').replace('by_percent number);', 'by_percent number;');
  assert.deepEqual(rowsOf(broken, 'oracle'), ['package shop_tools', '  variable max_rows | number', '  type name_list | unknown', '  function price_of(number): number', '    return return number | number', '  procedure raise_price(number, number)',
    'package-body shop_tools', '  variable last_item | number', '  function price_of(number): number', '    return return number | number', '  procedure raise_price(number, number)', 'table shelf', '  key id | number', '  column name | varchar2(50)']);
  assert.deepEqual(rowsOf('create package body p as\n  function a(x number) return number is begin return 1; end;\n  function b(\n  procedure c(y date) is begin null; end;\nend;\n/\nselect 1 from dual;', 'oracle'),
    ['package-body p', '  function a(number): number', '    return return number | number', '  function b()', '  procedure c(date)', 'statement select 1 from dual']);
  assert.deepEqual(rowsOf('create table a (id int primary key, name varchar(5) not null, );\ncreate table b (id int, name', 'postgresql'), ['table a', '  key id | int', '  column name | varchar(5)', 'table b', '  column id | int', '  column name']);
  assert.deepEqual(rowsOf('create procedure p(in a int, out b varchar(5)) begin update a set b = ; end;', 'mysql')[0], 'procedure p(int, varchar(5))');
  assert.deepEqual(rowsOf('create package shop', 'oracle'), ['package shop']);
  // Behind a quote that is not closed nothing can be told from the quoted text.
  assert.deepEqual(rowsOf("create table a (id int);\nselect 'abc", 'mysql'), ['table a', '  column id | int', 'statement select']);
  assert.deepEqual(rowsOf('select 1; /* open', 'mysql'), ['statement select 1']);
  for (const text of ['', ' \n', ';;', "'", '/*', '(', ')', 'create', 'create or replace package', 'create function', 'create function f(', 'with', 'create table a(,,)']) for (const dialect of ['oracle', 'mysql', 'postgresql', 'sqlserver', 'generic']) assert.ok(Array.isArray(sqlStructure(text, { dialect })), text);
});

test('the way from routine to routine leads through packages and past calls and quoted definitions', () => {
  const text = "select 'create procedure fake() select 0';\ncreate procedure first() select 1;\ncall first();\ncreate function second() returns int return 2;", entries = sqlStructure(text, { dialect: 'mysql' });
  const first = text.indexOf('first()'), second = text.indexOf('second()'), places = [[0, 1], [first, 1], [second, -1], [second, 1], [first, -1]].map(([from, direction]) => adjacentRoutine(entries, from, direction)?.at);
  assert.deepEqual(places, [first, second, first, undefined, undefined]);
  const own = sqlStructure(PACKAGE, { dialect: 'oracle' }), all = []; for (let at = 0, next; (next = adjacentRoutine(own, at, 1)); at = next.at) all.push(next.name);
  assert.deepEqual(all, ['price_of(number): number', 'raise_price(number, number)', 'price_of(number): number', 'raise_price(number, number)']);
});

test('a package of 5,000 lines is read at once, a broken one as well', () => {
  const text = packageOf(LONG); assert.ok(text.split('\n').length > 4700);
  for (const own of [text, text.replace('last_item number;', 'last_item number')]) {
    let best = Infinity, entries; for (let turn = 0; turn < 4; turn++) { const from = performance.now(); entries = sqlStructure(own, { dialect: 'oracle' }); best = Math.min(best, performance.now() - from); }
    assert.equal(entries.length, 1); assert.equal(entries[0].children.filter(entry => entry.icon === 'function').length, 250); assert.ok(best < 500, `${best} ms`);
  }
});
