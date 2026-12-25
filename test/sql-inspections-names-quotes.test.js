'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel } = require('../src/inspections/sql');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Names that are words of the language, and names that hide others. The expectations of the cases were seen in the original DataGrip.

const QUOTES = 'SqlIdentifierInspection', ALIAS = 'SqlShadowingAliasInspection', MISLEADING = 'SqlMisleadingReferenceInspection', QUOTE = 'Quote identifier';
const ALL = ['sqlite', 'mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver', 'h2'], but = (...others) => ALL.filter(dialect => !others.includes(dialect)), MYSQL = ['mysql', 'mariadb'], PLAIN = ['sqlite', 'postgresql'], UPPER = ['oracle', 'h2'];
const quotes = (dialect, code, props) => ({ id: QUOTES, dialect, code, ...props });
sqlInspectionCases('words of the language as names', [
  quotes(PLAIN, 'create table «order» (id int);', { message: 'order is a word of the language', fixes: { [QUOTE]: 'create table "order" (id int);' } }), quotes(MYSQL, 'create table «order» (id int);', { fixes: { [QUOTE]: 'create table `order` (id int);' } }),
  quotes('sqlserver', 'create table «order» (id int);', { fixes: { [QUOTE]: 'create table [order] (id int);' } }), quotes(UPPER, 'create table «order» (id int);', { fixes: { [QUOTE]: 'create table "ORDER" (id int);' } }),
  quotes(but('h2'), 'create table seat (id int, «group» int);'), quotes('h2', 'create table seat (id int, group int);', { name: 'H2 is not that strict there' }), quotes('all', 'select id from «order»;'), quotes(but('sqlite', 'oracle'), 'with seats («order») as (select 1) select 1 from seats;'),
  quotes('all', 'create table "order" (id int);\ncreate table seat (row_no int);\nselect id as total from "order";', { name: 'near misses', dialect: ['sqlite', 'postgresql', 'oracle', 'sqlserver', 'h2'] }),
  quotes('postgresql', 'select 1 as «user»;'), quotes(but('postgresql'), 'select 1 as "user";', { name: 'an alias' }), quotes('postgresql', 'create table Seat (id int, «Limit» int);', { fixes: { [QUOTE]: 'create table Seat (id int, "limit" int);' } }),
  quotes(MYSQL, 'create table seat (id int, «rank» int);', { dialect: 'mysql' }), quotes(['mariadb', 'postgresql', 'sqlserver', 'sqlite', 'oracle'], 'create table seat (id int, rank int);', { name: 'a word of one server' }),
  quotes('sqlserver', 'alter table seat add «plan» int;\ncreate procedure p1 as begin select 1 from «user»; end;'), quotes('oracle', 'create procedure p1(«index» number) is begin null; end;\n/\ncreate procedure p2(comment number) is begin null; end;', { name: 'PL/SQL has a list of its own' })
]);

const TABLES = 'create table seat (id int, label varchar(20), price int);\n', alias = (dialect, code, props) => ({ id: ALIAS, dialect, code: TABLES + code, ...props });
sqlInspectionCases('an alias with the name of a column', [
  alias('all', 'select id «label» from seat;', { message: 'a comma is missing' }), alias('all', 'select id as label, price cost, price + 1 label from seat;', { name: 'near misses' }), alias('all', 'select 1 from seat where exists (select id label from seat);', { name: 'not in a query inside' }),
  alias('all', 'select id «price» from seat union select price «label» from seat;'), alias('all', 'with a as (select id «price» from seat) select 1 from a;')
]);
// The original offers the same three, but its first one loses the comment, and its second one does nothing.
sqlInspectionCases('what an alias with the name of a column can become', [
  alias('all', 'select id /* the first */ «label» from seat;', { fixes: { 'Insert comma': `${TABLES}select id, /* the first */ label from seat;`, 'Add AS keyword': `${TABLES}select id /* the first */ as label from seat;`, 'Rename element': 'rename' } }),
  alias('all', 'SELECT id «label» FROM seat;', { fixes: { 'Insert comma': `${TABLES}SELECT id, label FROM seat;`, 'Add AS keyword': `${TABLES}SELECT id AS label FROM seat;`, 'Rename element': 'rename' } })
]);

const misleading = (code, props) => ({ id: MISLEADING, dialect: 'oracle', code: `create table seat (id number, label varchar2(20));\n/\n${code}`, ...props });
sqlInspectionCases('a parameter with the name of a column', [
  misleading('create procedure p1(label varchar2, n number) is begin delete from seat where id = n and «label» = «label»; end;', { message: 'the column here', fixes: { 'Rename element': 'rename' } }),
  misleading('create procedure p1(label varchar2) is k number; begin select max(id) into k from seat where «label» is null; end;'),
  misleading('create procedure p1(label varchar2) is begin update seat set id = 1 where label = p1.label; end;\n/\ncreate procedure p2(name varchar2) is begin delete from seat where label = name; end;', { name: 'near misses' }),
  { ...misleading(''), dialect: MYSQL, code: 'create table seat (id int, label varchar(20));\ncreate procedure p1(label varchar(20)) begin delete from seat where label = label; end;', name: 'only in Oracle' }
]);

test('a statement with a reserved word as a name is still read', () => {
  const names = (dialect, text) => { const model = new SqlModel(text, { dialect }); return model.statements.map(({ tree }) => tree?.kind); };
  for (const dialect of ALL) { assert.deepEqual(names(dialect, 'create table order (id int); drop table group; select 1 from order;'), ['create-table', 'drop', 'query'], dialect); assert.deepEqual(names(dialect, 'select from from where;'), [undefined], dialect); }
  assert.deepEqual(names('sqlserver', 'create procedure p1 as begin select 1 from order; end;'), ['create-routine']);
  const tables = new SqlModel('create procedure p1 as begin select 1 from order; end;', { dialect: 'sqlserver' }).all('table'); assert.equal(tables.at(-1).parts[0].value, 'order');
});
