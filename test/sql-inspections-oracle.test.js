'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { SQL_CHECKS } = require('../src/inspections/sql-checks');
const { marked, sqlInspectionCases, unmarked } = require('./helpers/sql-inspection-cases');

// What src/inspections/sql/oracle.js finds. Every place in the lists of cases was seen in the original DataGrip; where ours says less on purpose, the tests below them tell why.

const BODY = 'OraMissingBodyInspection', FORWARD = 'OraUnmatchedForwardDeclarationInspection', OVERLOAD = 'OraOverloadInspection', dialect = 'oracle', NO = 'is begin null; end;';
const ofBody = (name, code, more) => ({ id: BODY, dialect, name, code, ...more }), ofForward = (name, code, more) => ({ id: FORWARD, dialect, name, code, ...more }), ofOverload = (name, code, more) => ({ id: OVERLOAD, dialect, name, code, ...more });

sqlInspectionCases('packages without a body', [
  ofBody('a procedure', 'create package «shop» as\n  procedure open_it;\nend shop;\n/', { message: 'shop', fixes: {} }),
  ofBody('head and body', `create package shop as\n  procedure open_it;\nend;\n/\ncreate or replace package body shop as\n  procedure open_it ${NO}\nend;\n/`),
  ofBody('the body stands first', `create or replace package body Shop as\n  procedure open_it ${NO}\nend;\n/\ncreate or replace editionable package SHOP authid definer is\n  procedure open_it;\nend;\n/`),
  ofBody('nothing that needs one', 'create package shop as\n  most constant number := 3;\n  type pair is record (a number, b number);\n  type pairs is table of pair;\n  type any_rows is ref cursor;\n  closed exception;\n  pragma serially_reusable;\nend;\n/\ncreate package empty_one as\nend;\n/'),
  ofBody('cursors', 'create package «shop» as\n  cursor goods return dual%rowtype;\nend;\n/\ncreate package «store» as\n  cursor goods is select 1 a from dual;\nend;\n/'),
  ofBody('call specifications', "create package «shop» as\n  procedure open_it is language java name 'Shop.open()';\nend;\n/"),
  ofBody('names with a schema', `create package «hr.shop» as\n  procedure open_it;\nend;\n/\ncreate package hr.store as\n  procedure open_it;\nend;\n/\ncreate package body store as\n  procedure open_it ${NO}\nend;\n/`),
  ofBody('names in quotes', `create package «"shop"» as\n  procedure open_it;\nend;\n/\ncreate package body shop as\n  procedure open_it ${NO}\nend;\n/\ncreate package "Store" as\n  procedure open_it;\nend;\n/\ncreate package body "Store" as\n  procedure open_it ${NO}\nend;\n/`),
  ofBody('two heads', 'create package «shop» as\n  procedure open_it;\nend;\n/\ncreate or replace package «shop» accessible by (package store) as\n  function amount return number;\nend;\n/\ncreate package if not exists «kiosk» as\n  procedure open_it;\nend;'),
  ofBody('a body that is only dropped', 'create package «shop» as\n  procedure open_it;\nend;\n/\ndrop package body shop;\nalter package shop compile body;\n-- create package body shop as'),
  ofBody('a body that is half typed', 'create package shop as\n  procedure open_it;\nend;\n/\ncreate package body shop as\n  procedure open_it is begin'),
  ofBody('a body that may be there already', `create package shop as\n  procedure open_it;\nend;\n/\ncreate package body if not exists shop as\n  procedure open_it ${NO}\nend;\n/\ncreate package store as\n  procedure open_it;\nend;\n/\ncreate editionable package body if not exists hr.store as\n  procedure open_it ${NO}\nend;\n/`),
  ofBody('a wrapped body', 'create package shop as\n  procedure open_it;\nend;\n/\ncreate or replace package body shop wrapped\na000000\n1\nabcd\n/'),
  ofBody('a body of a type is none of a package', 'create package «shop» as\n  procedure open_it;\nend;\n/\ncreate type body shop as\n  member function f return number is begin return 1; end;\nend;\n/')
]);
sqlInspectionCases('object types without a body', [
  ofBody('no methods', 'create type spot as object (x number, y number);\n/\ncreate type spots as table of spot;\n/\ncreate type later;\n/\ncreate type corner under spot (z number);\n/'),
  ofBody('all kinds of methods', 'create type «a_t» as object (x number, member function f return number);\n/\ncreate type «hr.b_t» as object (x number, static procedure g);\n/\ncreate type «c_t» force as object (x number, constructor function c_t(x number) return self as result);\n/\ncreate type «d_t» as object (x number, map member function f return number);\n/\ncreate type «e_t» under a_t (y number, overriding member function f return number);\n/', { message: 'a_t', fixes: {} }),
  ofBody('not instantiable', 'create type «shape_t» as object (x number, not instantiable member function area return number) not instantiable not final;\n/'),
  ofBody('with a body', 'create type spot as object (x number, member function f return number);\n/\ncreate or replace type body spot as\n  member function f return number is begin return x; end;\nend;\n/'),
  ofBody('a method of Java alone', "create type spot as object (x number, member function f return number is language java name 'Spot.f() return int');\n/"),
  ofBody('a method that comes later', 'create type spot as object (x number);\n/\nalter type spot add member function f return number cascade;\n/')
]);

sqlInspectionCases('declarations that nobody writes', [
  ofForward('a block', `declare\n  «procedure tidy»; -- later\n  procedure run ${NO}\nbegin\n  run;\nend;\n/`, { message: 'tidy', fixes: { 'Add definition': `declare\n  procedure tidy;\n\n  procedure tidy IS BEGIN NULL; END; -- later\n  procedure run ${NO}\nbegin\n  run;\nend;\n/` } }),
  ofForward('a function with parameters', 'create package body shop as\n  «function price(id number, day date default sysdate) return number deterministic»;\nend;\n/', { fixes: { 'Add definition': 'create package body shop as\n  function price(id number, day date default sysdate) return number deterministic;\n\n  function price(id number, day date default sysdate) return number deterministic IS BEGIN NULL; END;\nend;\n/' } }),
  ofForward('written later', `declare\n  procedure tidy;\n  procedure run is begin tidy; end;\n  procedure Tidy ${NO}\nbegin\n  run;\nend;\n/`),
  ofForward('written before', `declare\n  procedure tidy ${NO}\n  «procedure tidy»;\nbegin\n  null;\nend;\n/`),
  ofForward('declared twice', `declare\n  procedure tidy;\n  «procedure tidy»;\nbegin\n  null;\nend;\n/`),
  ofForward('written in another block', `declare\n  «procedure tidy»;\n  procedure run is\n    procedure tidy ${NO}\n  begin null; end;\nbegin\n  declare\n    procedure tidy ${NO}\n  begin null; end;\nend;\n/`),
  ofForward('the head of a package declares for its body', `create package shop as\n  procedure open_it;\nend;\n/\ncreate package body shop as\n  «procedure open_it»;\nend;\n/`),
  ofForward('a value that depends on a branch', 'create package body shop as\n  most number := $if $$fast $then 1 $else 2 $end;\n  procedure tidy;\nend;\n/'),
  ofForward('what the head has to repeat', `declare\n  «procedure a(x number)»;\n  procedure a(y number) ${NO}\n  «procedure b(x varchar)»;\n  procedure b(x varchar2) ${NO}\n  «procedure c(x number)»;\n  procedure c(x out number) ${NO}\n  «procedure d(x number)»;\n  procedure d(x number, y number default 1) ${NO}\n  «procedure e(x goods.price%type)»;\n  procedure e(x number) ${NO}\nbegin\n  null;\nend;\n/`),
  ofForward('what it need not repeat', `declare\n  procedure a(x number);\n  procedure a("X" in NUMBER default 1) ${NO}\n  procedure b(x in out clob);\n  procedure b(x in out nocopy clob) ${NO}\n  procedure c(x goods.price%type);\n  procedure c(x /* any */ Goods.Price%TYPE) ${NO}\n  function d(x timestamp with time zone) return number;\n  function d(x timestamp  WITH time zone) return varchar2 is begin return 1; end;\n  function e return number;\n  procedure e ${NO}\nbegin\n  null;\nend;\n/`),
  ofForward('blocks inside of others', 'create or replace procedure run is\n  procedure in_a_routine;\nbegin\n  for i in 1..3 loop\n    declare\n      «procedure in_a_block»;\n    begin\n      null;\n    end;\n  end loop;\nexception\n  when others then\n    declare\n      «procedure in_a_handler»;\n    begin\n      null;\n    end;\nend;\n/'),
  ofForward('triggers', 'create or replace trigger watch before insert on goods for each row\ndeclare\n  «procedure tidy»;\nbegin\n  null;\nend;\n/\ncreate or replace trigger watch_all for insert on goods compound trigger\n  procedure shared;\n  before statement is\n    «procedure tidy»;\n  begin\n    null;\n  end before statement;\nend;\n/')
]);

const pair = (first, second, isSame = true) => `  ${isSame ? `«procedure p(${first})»` : `procedure p(${first})`};\n  ${isSame ? `«procedure p(${second})»` : `procedure p(${second})`};\n`, inPackage = (name, body) => `create package shop as\n  subtype amount is number;\n  subtype small is amount range 1..9;\n  subtype place is spot_t;\n  subtype other_place is spot_t;\n  type pair_t is record (a number);\n  type other_t is record (a number);\n  type any_rows is ref cursor;\n  type goods_rows is ref cursor return goods%rowtype;\n  type more_rows is ref cursor return GOODS%rowtype;\n${body}end;\n/`;
sqlInspectionCases('parameters of one kind', [
  ...[['number', 'integer'], ['x_t', 'X_T'], ['pls_integer', 'positive'], ['varchar2', 'char'], ['raw', 'long'], ['national character varying(3)', 'urowid'], ['clob', 'nclob'], ['date', 'timestamp with local time zone'], ['goods.price%type', 'GOODS.price%type'], ['amount', 'dec'], ['small', 'number(5, 2)'], ['place', 'other_place'], ['any_rows', 'sys_refcursor'], ['goods_rows', 'more_rows'], ['shop.pair_t', 'pair_t'], ['sys.standard.varchar2', '"CHAR"'], ['interval day to second', 'interval day to second'], ['sys.anydata', 'anydata']],
  ...[['number', 'pls_integer', false], ['binary_float', 'binary_double', false], ['varchar2', 'clob', false], ['rowid', 'urowid', false], ['date', 'interval day to second', false], ['goods.price%type', 'number', false], ['goods%rowtype', 'hr.goods%rowtype', false], ['pair_t', 'other_t', false], ['place', 'spot_t', false], ['any_rows', 'goods_rows', false], ['blob', 'bfile', false], ['"x_t"', 'x_t', false]]
].map(([first, second, isSame = true]) => ofOverload(`${first} and ${second}`, inPackage('shop', pair(`a ${first}`, `b ${second}`, isSame)))));
sqlInspectionCases('object types of the server', [
  ofOverload('a schema before them does not count', 'create package shop as\n  «procedure a(x sdo_geometry)»;\n  «procedure a(x mdsys.sdo_geometry)»;\n  «procedure b(x xmltype)»;\n  «procedure b(x sys.xmltype)»;\n  «procedure c(x anydata)»;\n  «procedure c(x SYS.AnyData)»;\n  procedure d(x xmltype);\n  procedure d(x anydata);\nend;\n/'),
  ofOverload('other types are different ones with a schema', 'create package shop as\n  procedure a(x spot);\n  procedure a(x sys.spot);\n  procedure b(x utl_file.file_type);\n  procedure b(x sys.utl_file.file_type);\n  procedure c(x xmltype);\n  procedure c(x "XMLTYPE");\nend;\n/')
]);
sqlInspectionCases('routines of one name', [
  ofOverload('only the result, the mode or the name differs', 'create package shop as\n  «function f(a number)» return number;\n  «function f(a in out number)» return varchar2;\n  «procedure g(a varchar2, b date)»;\n  «procedure g(b char, a timestamp)»;\nend;\n/', { message: 'this function from f(a number) return varchar2:', fixes: {} }),
  ofOverload('a value that depends on a branch', 'create package body shop as\n  most number := $if $$fast $then 1 $else 2 $end;\n  procedure f(a number);\n  procedure f(a integer);\nend;\n/'),
  ofOverload('others', 'create package shop as\n  procedure f(a number);\n  function f(a number) return number;\n  procedure f(a number, b number default 1);\n  procedure f;\n  procedure "f"(a number);\nend;\n/'),
  ofOverload('no parameters', 'create package shop as\n  «procedure f»;\n  «procedure f()»;\nend;\n/', { message: 'from f:' }),
  ofOverload('defaults', 'create package shop as\n  «procedure f(a number default 1)»;\n  «procedure f(a number := 2)»;\nend;\n/'),
  ofOverload('declarations and definitions apart', `declare\n  «procedure f(a number)»;\n  «procedure f(b number)»;\n  «procedure f(a number)» ${NO}\n  «procedure f(b number)» ${NO}\n  procedure g(a number);\n  procedure g(a number) ${NO}\n  procedure h(a number);\n  procedure h(b integer) ${NO}\nbegin\n  null;\nend;\n/`),
  ofOverload('the head and the body of a package apart', `create package shop as\n  procedure f(a number);\nend;\n/\ncreate package body shop as\n  procedure f(b integer) ${NO}\n  «procedure g(a number)» ${NO}\n  «procedure g(b integer)» ${NO}\nend;\n/`),
  ofOverload('methods', `create type spot as object (x number, member procedure f(a number), member procedure f(b number));\n/\ncreate type body spot as\n  «member procedure f(a number)» ${NO}\n  «static procedure f(b number)» ${NO}\n  «constructor function spot(a number)» return self as result is begin return; end;\n  «constructor function spot(b number)» return self as result is begin return; end;\nend;\n/`),
  ofOverload('comments in a head', 'create package shop as\n  -- first\n  «procedure /* the */ f (a /* one */ number)» /* and */;\n  «procedure f -- another\n  (\n    b number\n  )»;\nend;\n/', { message: 'from f(b number):' }),
  ofOverload('routines inside of others', `create procedure run is\n  procedure f(a number) ${NO}\n  procedure f(b number) ${NO}\nbegin\n  declare\n    «procedure g(a number)» ${NO}\n    «procedure g(b number)» ${NO}\n  begin null; end;\n  declare\n    procedure g(a number) ${NO}\n  begin null; end;\nend;\n/`),
  ofOverload('created twice', `«create procedure run(a number)» ${NO}\n/\n«-- again\n-- and again\ncreate or replace procedure run(b integer)» ${NO}\n/\n-- apart\n\n«create or replace procedure run(b integer)» ${NO}\n/\ncreate function run(a number) return number is begin return 1; end;\n/\ncreate or replace procedure run(a varchar2) ${NO}\n/`, { message: 'creates the procedure run more than once' })
]);

const told = (id, code, options) => inspectSql(code, { dialect, tools: { [id]: { on: true } }, log: assert.fail, ...options }), places = (id, code, options) => marked(code, told(id, code, options).map(({ start, end }) => [start, end]));

test('a data source may have the body', () => {
  const code = 'create package shop as\n  procedure open_it;\nend;\n/'; assert.equal(told(BODY, code).length, 1);
  for (const catalog of [{ tables: [] }, { tables: [], views: [], routines: [], complete: false }, { dialect, database: 'HR', tables: [{ name: 'GOODS', columns: [] }] }]) assert.deepEqual(told(BODY, code, { catalog }), []);
  // The others only look at the text.
  assert.equal(told(FORWARD, 'declare procedure a; begin null; end;\n/', { catalog: { tables: [] } }).length, 1); assert.equal(told(OVERLOAD, 'create package shop as procedure a; procedure a; end;\n/', { catalog: { tables: [] } }).length, 2);
});

test('a routine of Java or C needs no statements', () => {
  // The original calls these declarations without a definition, and its fix would put two bodies behind one head.
  const code = "create package body shop as\n  procedure a is language java name 'Shop.a()';\n  function b return number as external library tools name \"b\" language c;\n  function c return number pipelined using rows_t;\n  procedure d;\n  procedure d is language java name 'Shop.d()';\nend;\n/";
  assert.deepEqual(told(FORWARD, code), []); assert.deepEqual(told(OVERLOAD, code), []);
});

sqlInspectionCases('a pragma beside a forward declaration', [
  // Without its semicolon it reaches into the routine behind it.
  ofForward('half typed before a function', 'declare\n  function rate return number;\n  pragma\n  function rate return number is begin return 1; end;\nbegin\n  null;\nend;\n/'),
  ofForward('half typed before a procedure', `declare\n  procedure run;\n  pragma\n  procedure run ${NO}\nbegin\n  null;\nend;\n/`),
  ofForward('about a routine that is never written', "create package body shop as\n  «procedure run»;\n  pragma restrict_references(run, wnds);\n  procedure again is begin pragma inline(run, 'YES'); run; end;\nend;\n/")
]);

test('routines of two schemas have nothing to do with each other', () => {
  const code = `«create procedure hr.run» ${NO}\n/\ncreate procedure sales.run ${NO}\n/\n«create or replace procedure "HR".run» ${NO}\n/`; assert.equal(places(OVERLOAD, unmarked(code).text), code);
});

test('a long list of routines of one name is cut in the message', () => {
  const [{ message }] = told(OVERLOAD, `create package shop as\n${'  procedure f;\n'.repeat(5)}end;\n/`); assert.equal(message, 'A call cannot tell this procedure from f, f, f and 1 more: their parameters have the same types.');
});

test('texts with branches and half typed ones are left alone', () => {
  const branches = `create package body shop as\n  procedure a(x number);\n  $if $$fast $then\n  procedure b ${NO}\n  procedure a(x number) is begin null; $else procedure b ${NO} procedure a(x number) is begin foo; $end end;\n  procedure c ${NO}\n  procedure c ${NO}\nend;\n/`;
  assert.deepEqual([...told(FORWARD, branches), ...told(OVERLOAD, branches)], []);
  for (const rest of [`procedure again is begin run end\n  procedure run ${NO}`, 'procedure again is begin run end;\n  end\n  procedure run is begin null; end;', `procedure (x number) ${NO}`]) assert.deepEqual(told(FORWARD, `create package body shop as\n  procedure run;\n  ${rest}\nend;\n/`), [], rest);
  assert.deepEqual(told(FORWARD, 'declare\n  procedure run;\n  procedure ;\nbegin\n  null;\nend;\n/'), []);
  // Without BODY, or without a name.
  for (const head of ['package shop as', 'package as', 'package']) assert.deepEqual([...told(BODY, `create ${head}\n  type t is record (a number);\n  procedure a;\n  procedure a ${NO}\n  procedure a;\nend;\n/`), ...told(OVERLOAD, `create ${head}\n  type t is record (a number);\n  procedure a;\n  procedure a ${NO}\n  procedure a;\nend;\n/`)], [], head);
});

test('a fix keeps the line ends of the text, and what a line begins with', () => {
  const code = 'begin\r\n\tdeclare\r\n\t\tprocedure a(\r\n\t\t\tx number\r\n\t\t);\r\n\tbegin\r\n\t\tnull;\r\n\tend;\r\nend;\r\n/', [{ fixes: [{ edits: [[from, to, words]] }] }] = told(FORWARD, code);
  assert.equal(from, to); assert.equal(code.slice(0, from).endsWith('\t\t);'), true); assert.equal(words, '\r\n\r\n\t\tprocedure a(\r\n\t\t\tx number\r\n\t\t) IS BEGIN NULL; END;');
});

test('the page of the inspections tells about them', () => { for (const id of [BODY, FORWARD, OVERLOAD]) assert.match(SQL_CHECKS[id].help, /^Reports .*\.$/u); });

test('big and broken texts take no long time and break nothing', () => {
  const many = (count, make) => Array.from({ length: count }, (_, at) => make(at)).join(''), tools = Object.fromEntries([BODY, FORWARD, OVERLOAD].map(id => [id, { on: true }]));
  const look = text => { const from = performance.now(), found = inspectSql(text, { dialect, tools, log: assert.fail }); assert.ok(performance.now() - from < 5000, `${Math.round(performance.now() - from)} ms`); return found.length; };
  assert.equal(look(`create package body shop as\n${many(2000, at => `  procedure p${at % 500}(a number, b goods.c${at}%type);\n`)}end;\n/\n`), 2000); assert.equal(look(many(1500, () => `create or replace procedure run ${NO}\n/\n`)), 1500);
  look(`begin\n${many(1000, () => `declare procedure a; begin null; end;\n`)}end;\n/\n`); look(many(1000, at => `create package p${at} as procedure a; end;\n/\ncreate package body p${at} as procedure a ${NO} end;\n/\n`));
  const text = `create package shop as subtype a is a; subtype b is c; subtype c is b; procedure f(x a, y b); procedure f(x a, y c); end;\n/\ncreate type body spot as member procedure f(a ref spot) is language java name 'x'; end;\n/\ncreate package body if not exists hr.shop as procedure f; end;\n/`;
  for (let end = 0; end <= text.length; end++) look(text.slice(0, end));
});
