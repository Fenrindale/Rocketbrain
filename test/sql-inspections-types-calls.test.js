'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { takes } = require('../src/inspections/sql/types-arguments');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations were seen in the original DataGrip; where ours differ from it on purpose, the case says so.

const CALL = 'SqlSignatureInspection', NAMED = 'SqlNamedArgumentsInspection', MIXED = 'SqlCallNotationInspection', ISNULL = 'MsBuiltinInspection';
// Each case has names of its own: the original looks for a routine in all the files that it is asked about.
const made = name => `create function ${name}(x int, y int default 1) returns int as $$ select 1 $$ language sql;\n`;

sqlInspectionCases('functions of the database with too few or too many arguments', [
  { id: CALL, dialect: 'all', shown: 'unknown', message: '2 arguments', code: 'select «abs»(1, 2), abs(1), «upper»(), upper(\'a\'), lower(\'a\');' },
  { id: CALL, dialect: 'all', shown: 'unknown', name: 'inside another call and in a condition', code: 'select 1 from box where abs(«abs»(1, 2)) = 1 order by «sqrt»(1, 2);' },
  { id: CALL, dialect: 'all', name: 'one that nobody knows', code: 'select unheard_of(1, 2, 3), unheard_of();' },
  { id: CALL, dialect: ['mysql', 'mariadb', 'postgresql', 'sqlserver'], name: 'what a schema has is not the function of the database', code: 'select app.abs(1, 2);' },
  { id: CALL, dialect: 'postgresql', shown: 'unknown', name: 'but pg_catalog is where these are', code: 'select pg_catalog.«abs»(1, 2), "abs"(1);' },
  { id: CALL, dialect: ['mysql', 'mariadb', 'postgresql'], name: 'words of its own between the arguments', code: "select trim(both 'x' from 'xax'), substring('abc' from 1 for 2), extract(day from now()), position('a' in 'abc'), cast(1 as char);" },
  { id: CALL, dialect: ['mysql', 'mariadb'], shown: 'unknown', name: 'units and columns of MySQL', code: "select date_add(now(), interval 1 day), «date_add»(now(), 1), timestampdiff(day, now(), now()), «timestampdiff»(foo, now(), now()), «extract»(foo from now()), «default»(1);" },
  { id: CALL, dialect: ['mysql', 'mariadb'], shown: 'unknown', name: 'arguments in pairs', code: "select json_object('a', 1, 'b', 2), «json_object»('a', 1, 'b'), count(distinct n, m), «sum»(distinct n, m) from box;" },
  { id: CALL, dialect: 'sqlserver', shown: 'unknown', name: 'parts of a date', code: "select dateadd(day, 1, getdate()), «dateadd»('day', 1, getdate()), «datepart»(foo, getdate()), datediff(iso_week, 1, 2), «datediff»(day, 1);", message: "'day'" },
  { id: CALL, dialect: 'sqlserver', shown: 'unknown', name: 'types of CONVERT', code: "select convert(int, '1'), convert(varchar(9), getdate(), 112), «convert»(int), try_cast('1' as int), «try_cast»('1');" },
  { id: CALL, dialect: 'postgresql', shown: 'unknown', name: 'an aggregate with an order', code: "select string_agg(n, ',' order by n), «string_agg»(n order by n), array_agg(n order by n), percentile_cont(0.5) within group (order by n) from box;" }
]);

// The original refuses these calls. The databases take them.
sqlInspectionCases('calls that only the original refuses', [
  { id: CALL, dialect: 'sqlserver', code: "select round(1.5, 0, 1), log(8, 2), isjson('{}', value), json_query('{}');" },
  { id: CALL, dialect: 'sqlite', code: "select date(), json_array(), json_object(), strftime('%Y');" },
  { id: CALL, dialect: 'postgresql', code: "select greatest(1), least(1), trim('xax', 'x');" },
  { id: CALL, dialect: 'h2', code: "select regexp_substr('abc', 'b', 1), decode(1, 2, 3, 4);" }
]);

test('the table of the numbers of arguments', () => {
  assert.equal(takes('postgresql', 'UNHEARD_OF', 12), true); assert.equal(takes('oracle', 'PI', 5), true, 'Oracle has no PI'); assert.equal(takes('mysql', 'PI', 5), false);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].filter(count => takes('mysql', 'JSON_SET', count)), [3, 5, 7]); assert.deepEqual([5, 6, 7, 8, 9].filter(count => takes('sqlserver', 'DATETIMEFROMPARTS', count)), [7]);
  assert.deepEqual([0, 1, 2, 3, 4].filter(count => takes('postgresql', 'ROUND', count)), [1, 2]); assert.equal(takes('postgresql', 'CONCAT', 50), true); assert.equal(takes('postgresql', 'CAST', 1), false);
});

sqlInspectionCases('routines of the text itself', [
  { id: CALL, dialect: 'postgresql', shown: 'unknown', code: made('plenty') + 'select «plenty»();\nselect plenty(1);\nselect plenty(1, 2);\nselect «plenty»(1, 2, 3);' },
  // In one list the original gives all calls of a routine what it thinks of the first.
  { id: CALL, dialect: 'postgresql', shown: 'unknown', name: 'each call for itself', code: made('alone') + 'select alone(1), «alone»(), alone(1, 2);\nselect «alone»(), alone(1);' },
  { id: CALL, dialect: 'postgresql', shown: 'unknown', name: 'by their names', code: made('called') + 'select called(x => 1);\nselect «called»(y => 1);\nselect «called»(z => 1);\nselect called(y => 1, x => 2);\nselect «called»(1, x => 1);' },
  { id: CALL, dialect: 'postgresql', shown: 'unknown', name: 'one of several with the name', code: 'create function several(x int) returns int as $$ select 1 $$ language sql;\ncreate function several(x int, y int, z int) returns int as $$ select 1 $$ language sql;\nselect several(1);\nselect «several»(1, 2);\nselect several(1, 2, 3);' },
  { id: CALL, dialect: 'postgresql', shown: 'unknown', name: 'any number of them, and one that comes out', code: 'create function endless(variadic x int[]) returns int as $$ select 1 $$ language sql;\ncreate function giver(x int, out y int) returns int as $$ select 1 $$ language sql;\nselect «endless»();\nselect endless(1);\nselect endless(1, 2, 3);\nselect endless(variadic array[1]);\nselect giver(1);\nselect «giver»(1, 2);' },
  { id: CALL, dialect: 'postgresql', name: 'one of a schema that the call does not name', code: 'create function app.hidden(x int) returns int as $$ select 1 $$ language sql;\nselect hidden(), app.hidden(1);' },
  { id: CALL, dialect: ['mysql', 'mariadb'], shown: 'unknown', code: 'create procedure pouring(x int, out y int) begin end;\ncreate function folding(x int) returns int deterministic return 1;\ncall pouring(1, @a);\ncall «pouring»(1);\nselect folding(1);\nselect «folding»(1, 2);' },
  { id: CALL, dialect: 'sqlserver', shown: 'unknown', code: "create procedure packing @x int, @y int = 2 as select 1;\ngo\ncreate function filling(@x int) returns table as return (select 1 a);\ngo\nexec packing 1;\nexec «packing»;\nexec packing @x = 1;\nexec «packing» @z = 1;\nexec «packing» 1, 2, 3;\nselect * from filling(1);\nselect * from «filling»();" },
  { id: CALL, dialect: 'oracle', shown: 'unknown', code: 'create or replace package kit as\n  procedure p(x int);\n  function f(x int, y int := 1) return int;\nend;\n/\nbegin\n  kit.p(1);\n  kit.«p»();\n  kit.p(kit.f(1));\n  kit.p(kit.«f»());\nend;\n/' },
  // The original means the first block in the second one, too.
  { id: CALL, dialect: 'oracle', shown: 'unknown', name: 'those of a block are known in it', code: 'declare\n  procedure innermost(x int) as begin null; end;\nbegin\n  innermost(1);\n  «innermost»(1, 2);\nend;\n/\nbegin\n  innermost(1, 2);\nend;\n/' },
  // Those go into TG_ARGV, and the function takes none. The original counts them.
  { id: CALL, dialect: 'postgresql', name: 'a trigger gives its function no arguments of this kind', code: 'create function triggered(x int) returns trigger as $$ begin return null; end $$ language plpgsql;\ncreate trigger t before insert on box for each row execute function triggered(\'a\', \'b\');' }
]);

test('routines of the catalog take what they are given, for nobody knows their parameters', () => {
  const catalog = { schemas: [], tables: [], routines: [{ schema: 'public', name: 'abs', kind: 'FUNCTION' }] }, find = given => inspectSql('select abs(1, 2);', { dialect: 'postgresql', catalog: given, tools: { [CALL]: { on: true } } }).length;
  assert.equal(find(undefined), 1); assert.equal(find(catalog), 0);
});

sqlInspectionCases('arguments without a name', [
  { id: NAMED, dialect: 'postgresql', message: 'nameless', code: made('nameless') + 'select nameless(«1», «2»), nameless(«1», y => 2), nameless(x => 1);' },
  { id: NAMED, dialect: 'postgresql', name: 'functions of the database and what stands inside them', code: made('enclosed') + 'select abs(1), abs(enclosed(1)), unheard_of(enclosed(1)), enclosed(«1») + 1;' },
  { id: NAMED, dialect: 'postgresql', name: 'parameters that have no name', code: 'create function anonymous(int, int) returns int as $$ select 1 $$ language sql;\nselect anonymous(1, 2);' },
  { id: NAMED, dialect: 'sqlserver', code: 'create procedure naming @x int, @y int = 2 as select 1;\ngo\nexec naming «1», @y = 2;\nexec naming @x = 1;' },
  { id: NAMED, dialect: 'sqlserver', name: 'OUTPUT belongs to it', code: 'create procedure sending @x int, @y int output as select 1;\ngo\ndeclare @o int;\nexec sending «1», «@o output»;' },
  { id: NAMED, dialect: 'oracle', code: 'create or replace procedure spelling(x int) as begin null; end;\n/\nbegin\n  spelling(«1»);\n  spelling(x => 1);\nend;\n/' },
  { id: NAMED, dialect: ['mysql', 'mariadb'], name: 'MySQL has no names there', code: 'create procedure silent(x int) begin end;\ncall silent(1);' }
]);

sqlInspectionCases('arguments without a name behind one with a name', [
  { id: MIXED, dialect: 'postgresql', code: "select unheard_of(x => 1, «2»), unheard_of(1, x => 2), unheard_of(x := 1, «2», y => 3, «'a'»);" },
  { id: MIXED, dialect: 'oracle', code: 'begin\n  unheard_of(x => 1, «2»);\n  unheard_of(1, x => 2);\nend;\n/' },
  { id: MIXED, dialect: 'sqlserver', name: 'not in SQL Server', code: 'exec unheard_of @x = 1, 2;' }
]);

const TABLE = 'create table box(a varchar(5), b varchar(10), c varchar(max), n int, g varchar);\ngo\n';
sqlInspectionCases('ISNULL that cuts its second argument', [
  { id: ISNULL, dialect: 'sqlserver', message: '5 characters', code: TABLE + 'select «isnull(a, b)», isnull(b, a), isnull(a, a), «isnull(a, c)», isnull(c, a) from box;' },
  { id: ISNULL, dialect: 'sqlserver', name: 'variables and casts', code: 'declare @p varchar(5), @q varchar(10);\nselect «isnull(@p, @q)», isnull(@q, @p), «isnull(@p, cast(1 as varchar(20)))», isnull(cast(@q as varchar(30)), @q);' },
  { id: ISNULL, dialect: 'sqlserver', name: 'functions that keep the length', code: TABLE + "select «isnull(upper(a), b)», «isnull(max(a), b)», «isnull(left(b, 3), a)», «isnull(nullif(a, ''), b)», «isnull(a + 'x', b)», «isnull(case when n = 1 then a end, b)» from box;" },
  { id: ISNULL, dialect: 'sqlserver', name: 'without a number a varchar has one character', message: '1 character.', code: TABLE + 'select «isnull(g, a)» from box;' },
  { id: ISNULL, dialect: 'sqlserver', name: 'texts, numbers and calculations behind it', code: TABLE + "select isnull(a, 'abcdefghi'), isnull(a, b + 'x'), isnull(a, upper(b)), isnull(n, 1) from box;" },
  // The original takes the length of these for one and reports them.
  { id: ISNULL, dialect: 'sqlserver', name: 'where nothing is cut or nobody knows', code: TABLE + "select isnull('abcdefghijkl', b), isnull(null, b), isnull(replace(a, 'x', 'yy'), b) from box;" },
  { id: ISNULL, dialect: 'sqlserver', name: 'a query that names itself', code: 'with q as (select z from q) select isnull(z, z) from q;' },
  { id: ISNULL, dialect: ['mysql', 'sqlite', 'h2'], name: 'other databases have another ISNULL, or none', code: 'create table box(a varchar(5), b varchar(10));\nselect isnull(a, b) from box;' }
]);
