'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { applied } = require('../src/inspections/sql/report');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations of the cases were seen in the original DataGrip. What ours does in another way stands in the plain tests at the end.

const SPARE = 'SqlRedundantCodeInCoalesceInspection', WITH_CASE = 'SqlCaseVsCoalesceInspection', IF = 'SqlCaseVsIfInspection';
const TABLES = 'create table shelf (id int primary key, a int, b int, title varchar(20) not null);\ncreate table book (id int primary key, shelf_id int, a int, pages int not null);\n';
const COUNTING = ['mysql', 'mariadb', 'postgresql', 'sqlserver'], OTHERS = ['sqlite', 'oracle', 'h2'];
const spare = (dialect, code, props) => ({ id: SPARE, dialect, shown: 'unused', code: TABLES + code, ...props });

sqlInspectionCases('arguments of COALESCE that do nothing', [
  spare('all', 'select «coalesce»(a) from shelf;', { fixes: { 'Replace with first argument': `${TABLES}select a from shelf;` } }),
  spare('all', 'select coalesce(a, «null», b) from shelf;', { fixes: { 'Delete argument': `${TABLES}select coalesce(a, b) from shelf;` } }),
  spare('all', 'select coalesce(a, b, «null») from shelf;', { fixes: { 'Delete argument': `${TABLES}select coalesce(a, b) from shelf;` } }),
  spare('all', "select coalesce(a, 0«, b, 1») from shelf;", { fixes: { 'Delete element': `${TABLES}select coalesce(a, 0) from shelf;` } }),
  spare('all', 'select «coalesce»(title«, a») from shelf;', { fixes: { 'Replace with first argument': `${TABLES}select title from shelf;` } }),
  spare('all', 'select «main.coalesce»(id«, a»), coalesce(a, id), coalesce(a, b), coalesce(a, (null), b) from shelf;', { name: 'with a schema before it' }),
  spare('all', 'select ifnull(a, null), nvl(title, a) from shelf;', { name: 'only COALESCE' }),
  spare('all', "select coalesce(a, x.id«, 0») from (select id from shelf) x;", { name: 'a column of a subquery keeps what it was' }),
  spare('all', 'select coalesce(a, x.id«, 0») from shelf cross join (select book.id from book union select shelf.id from shelf) x;', { name: 'and of a UNION, where both are never NULL' }),
  spare('all', 'select coalesce(x.a, 0), coalesce(x.k, 0) from (select a, id as k from shelf union all select id, a from book) x;'),
  spare('all', 'with q as (select id from shelf) select coalesce(a, q.id«, 0») from q, shelf;', { name: 'and of a WITH query' }),
  spare('all', 'select «coalesce»(shelf.id«, 0»), coalesce(book.pages, 0) from shelf left join book on book.shelf_id = shelf.id;', { name: 'the filled side of an outer join may be NULL' }),
  spare(['mysql', 'postgresql', 'sqlite'], 'select coalesce(shelf.id, 0), «coalesce»(book.pages«, 0») from shelf right join book on book.shelf_id = shelf.id;'),
  spare('all', 'select coalesce(a, not true«, b») from shelf;', { dialect: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'oracle', 'h2'] }),
  spare('all', "select coalesce(a, 1 in (1, 2)«, b»), coalesce(a, id between 1 and 2«, b»), coalesce(a, title like 'x%'«, b»), coalesce(a, b in (1), b) from shelf;", { name: 'conditions of values that are never NULL' }),
  spare(COUNTING, 'select coalesce(a, id + 1«, b»), coalesce(a, id * pages«, b»), coalesce(a, a + 1, b) from shelf, (select pages from book) p;', { name: 'what is counted out of them' }),
  spare(OTHERS, 'select coalesce(a, id + 1, b), coalesce(a, 1 + 1, b) from shelf;', { name: 'which the original leaves out here' }),
  spare(['mysql', 'mariadb'], 'select coalesce(a, a or 1«, b»), coalesce(a, a and 0«, b»), coalesce(a, 1 and a, b) from shelf;', { name: 'one side may decide alone' }),
  spare('all', 'select coalesce(a, upper(title), b), coalesce(a, (id), b), coalesce(a, (select 1), b), coalesce(a, case when a = 1 then 1 else 2 end, b) from shelf;', { name: 'calls, queries and parentheses may be anything' })
]);

const ways = (id, dialect, shown, code, name, result, props) => ({ id, dialect, shown, code, fixes: { [name]: result }, ...props });
sqlInspectionCases('CASE and COALESCE', [
  ways(WITH_CASE, ['mysql', 'mariadb', 'oracle', 'sqlserver', 'h2'], 'weak', 'select «case» when a is not null then a when b is not null then b else 0 end from shelf;', "Replace with 'COALESCE' call", 'select COALESCE(a, b, 0) from shelf;'),
  ways(WITH_CASE, ['sqlite', 'postgresql'], 'weak', 'select «case» when a is not null then a else 0 end from shelf;', "Replace with 'coalesce' call", 'select coalesce(a, 0) from shelf;'),
  { id: WITH_CASE, dialect: 'all', name: 'near misses', code: 'select case when a is not null then b else a end, case when a is null then b else a end, case a when 1 then a end, case when a is not null and b = 1 then a else b end from shelf;' },
  ways(WITH_CASE, 'all', 'offered', "select «coalesce»(a, 1, b + 1) from shelf;", 'Replace with CASE expression', 'select CASE WHEN a IS NOT NULL THEN a WHEN 1 IS NOT NULL THEN 1 ELSE b + 1 END from shelf;'),
  ways(WITH_CASE, ['mysql', 'mariadb'], 'weak', 'select «case» when @x is not null then @x else b end from shelf;', "Replace with 'COALESCE' call", 'select COALESCE(@x, b) from shelf;'),
  { id: WITH_CASE, dialect: ['mysql', 'mariadb'], name: 'the row before a change is another one', code: `${TABLES}create trigger t before update on shelf for each row set new.b = case when new.a is not null then old.a else 1 end;` },
  { id: WITH_CASE, dialect: 'all', name: 'arguments that would be worked out twice', code: 'select coalesce(a + 1, b), coalesce(upper(a), b), coalesce(a) from shelf;' }
]);
sqlInspectionCases('CASE and IF', [
  ways(IF, ['mysql', 'mariadb'], 'weak', "select «case» when a = 1 then 'x' else 'y' end from shelf;", "Replace with 'IF' call", "select IF(a = 1, 'x', 'y') from shelf;"),
  ways(IF, ['mysql', 'mariadb'], 'weak', "select «case» a when 1 then 'x' else 'y' end from shelf;", "Replace with 'IF' call", "select IF(a = 1, 'x', 'y') from shelf;"),
  ways(IF, 'sqlserver', 'weak', "select «case» when a = 1 then 'x' else 'y' end from shelf;", "Replace with 'IIF' call", "select IIF(a = 1, 'x', 'y') from shelf;"),
  ways(IF, 'oracle', 'weak', "select «case» a when 1 then 'x' else 'y' end from shelf;", "Replace with 'DECODE' call", "select DECODE(a, 1, 'x', 'y') from shelf;"),
  { id: IF, dialect: 'oracle', name: 'DECODE compares one value only', code: "select case when a = 1 then 'x' else 'y' end from shelf;" },
  { id: IF, dialect: 'all', name: 'not without ELSE, not with two WHEN', code: 'select case when a = 1 then 2 end, case when a = 1 then 2 when a = 2 then 3 else 4 end from shelf;' },
  { id: IF, dialect: ['sqlite', 'postgresql', 'h2'], name: 'nothing where there is no such function', code: 'select case when a = 1 then 2 else 3 end, if(a = 1, 2, 3), iif(a = 1, 2, 3), decode(a, 1, 2, 3) from shelf;' },
  ways(IF, ['mysql', 'mariadb'], 'offered', 'select «if»(a = 1, 2, 3) from shelf;', 'Replace with CASE expression', 'select CASE WHEN a = 1 THEN 2 ELSE 3 END from shelf;'),
  ways(IF, 'sqlserver', 'offered', 'select «iif»(a = 1, 2, 3) from shelf;', 'Replace with CASE expression', 'select CASE WHEN a = 1 THEN 2 ELSE 3 END from shelf;'),
  ways(IF, 'oracle', 'offered', "select «decode»(a, 1, 'x', 2, 'y', 'z') from shelf;", 'Replace with CASE expression', "select CASE a WHEN 1 THEN 'x' WHEN 2 THEN 'y' ELSE 'z' END from shelf;"),
  { id: IF, dialect: 'oracle', name: 'without a value for the rest', code: "select decode(a, 1, 'x'), decode(a, 1, 'x', 2, 'y') from shelf;" },
  { id: IF, dialect: ['mysql', 'mariadb'], name: 'the CASE of a routine is a statement', code: 'create procedure p(a int) begin case a when 1 then select 1; else select 2; end case; end;' }
]);

const look = (id, code, dialect, options = {}) => inspectSql(code, { dialect, tools: { [id]: { on: true, options } }, log: line => assert.fail(line) }), first = (id, code, dialect, options) => { const [problem] = look(id, code, dialect, options), [fix] = problem.fixes; return applied(code, fix.edits); };
test('the way that is preferred is offered, the other one is told', () => {
  const code = 'select case when a is not null then a else b end, coalesce(a, b) from shelf;', shown = options => look(WITH_CASE, code, 'mysql', options).map(problem => problem.shown); assert.deepEqual(shown({}), ['weak', 'offered']); assert.deepEqual(shown({ preferCase: true }), ['offered', 'weak']);
  const other = 'select case when a = 1 then 2 else 3 end, if(a = 1, 2, 3) from shelf;'; assert.deepEqual(look(IF, other, 'mysql', { preferCase: true }).map(problem => problem.shown), ['offered', 'weak']);
});
// The original puts the argument there without parentheses, and another value comes out.
test('an argument that takes the place of its call stays together', () => {
  for (const [code, wanted] of [['select coalesce(a + b) * 2 from t;', 'select (a + b) * 2 from t;'], ['select a - coalesce(b - c) from t;', 'select a - (b - c) from t;'], ['select coalesce(a * b) + 2 from t;', 'select a * b + 2 from t;'], ['select coalesce(a or b) and c from t;', 'select (a or b) and c from t;'], ['select coalesce(a = 1) is null from t;', 'select (a = 1) is null from t;'], ['select - coalesce(a - b) from t;', 'select - (a - b) from t;'], ['select upper(coalesce(a || b)) from t;', 'select upper(a || b) from t;']]) assert.equal(first(SPARE, code, 'mysql'), wanted);
});
// The original leaves coalesce(a) and even coalesce() there.
test('no COALESCE with fewer arguments than the database wants is left', () => {
  for (const dialect of ['sqlite', 'oracle', 'sqlserver']) { assert.equal(first(SPARE, 'select coalesce(null, a) from t;', dialect), 'select a from t;', dialect); assert.equal(first(WITH_CASE, 'select case when a is not null then a end from t;', dialect).toLowerCase(), 'select coalesce(a, null) from t;', dialect); }
  assert.equal(first(SPARE, 'select coalesce(null, a) from t;', 'postgresql'), 'select coalesce(a) from t;'); const [, second] = look(SPARE, 'select coalesce(null) from t;', 'mysql'); assert.equal(applied('select coalesce(null) from t;', second.fixes[0].edits), 'select null from t;');
});
test('both sides of a full join and what is joined inside the filled side may be NULL', () => {
  const from = `${TABLES}select coalesce(shelf.id, 0), coalesce(book.id, 0) from `; assert.equal(look(SPARE, `${from}shelf full join book on book.shelf_id = shelf.id;`, 'postgresql').length, 0);
  assert.deepEqual(look(SPARE, `${TABLES}create table page (id int primary key);\nselect coalesce(book.id, 0) from shelf left join (book join page on page.id = book.id) on book.shelf_id = shelf.id;`, 'postgresql'), []); assert.equal(look(SPARE, `${from}shelf natural left join book;`, 'mysql').filter(problem => problem.message.includes('book')).length, 0);
  for (const group of ['rollup (id)', 'grouping sets ((id), ())', 'cube (id)']) assert.deepEqual(look(SPARE, `${TABLES}select coalesce(id, 0), count(*) from shelf group by ${group};`, 'postgresql'), [], group); assert.deepEqual(look(SPARE, `${TABLES}select coalesce(id, 0), count(*) from shelf group by id with rollup;`, 'mysql'), []);
});
test('IF keeps the parts of a comparison together, and DECODE its NULL', () => {
  assert.equal(first(IF, "select case a or b when 1 then 'x' else 'y' end from t;", 'mysql'), "select IF((a or b) = 1, 'x', 'y') from t;"); assert.equal(first(IF, "select decode(a, null, 'x', 1, 'y', 'z') from t;", 'oracle'), "select CASE WHEN a IS NULL THEN 'x' WHEN a = 1 THEN 'y' ELSE 'z' END from t;");
  // CASE a WHEN NULL is never true, DECODE (a, NULL, …) may be; and PL/SQL alone has no DECODE.
  assert.deepEqual(look(IF, "select case a when null then 'x' else 'y' end from t;", 'oracle'), []); assert.deepEqual(look(IF, 'declare x number := 1; begin x := case x when 1 then 2 else 3 end; end;', 'oracle'), []);
});
