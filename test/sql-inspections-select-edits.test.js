'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel, inspectSql } = require('../src/inspections/sql');
const { applied } = require('../src/inspections/sql/report');
const { apart } = require('../src/inspections/sql/select-edits');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Statements whose words stand side by side without a blank: what a fix writes must not run into them.

const TABLE = 'create table tram (id int not null, line int, stop varchar(9));\n', COALESCE = 'SqlRedundantCodeInCoalesceInspection';
const fix = (id, dialect, code, name, after, props) => ({ id, dialect, code: TABLE + code, fixes: { [name]: TABLE + after }, ...props });
// These were seen in the original DataGrip.
sqlInspectionCases('fixes beside words that stand close', [
  fix('SqlMissingColumnAliasesInspection', 'all', 'select «(line)»from tram;', 'Introduce alias', 'select (line) as l from tram;'),
  fix('SqlMissingColumnAliasesInspection', 'all', "select «'k'»from tram;", 'Introduce alias', "select 'k' as alias from tram;"),
  fix('SqlDerivedTableAliasInspection', ['mysql', 'mariadb', 'postgresql', 'sqlserver'], 'select * from«(select id from tram)»where 1 = 2;', 'Introduce alias', 'select * from(select id from tram) as ti where 1 = 2;'),
  fix(COALESCE, ['mysql', 'mariadb', 'postgresql', 'h2'], 'select «coalesce»(id«,0»)as q from tram;', 'Replace with first argument', 'select id as q from tram;', { shown: 'unused' }),
  fix('SqlCaseVsCoalesceInspection', 'all', 'select id from tram where 1=«coalesce»(line,1)and id>1;', 'Replace with CASE expression', 'select id from tram where 1=CASE WHEN line IS NOT NULL THEN line ELSE 1 END and id>1;', { shown: 'offered' }),
  fix('SqlConstantExpressionInspection', 'all', "select id from tram where(«null=stop»)or «null='k'»and id>1;", 'Use IS NULL operator', "select id from tram where(stop IS NULL)or null='k'and id>1;")
]);
test('every fix of such a statement leaves one that can be read', () => {
  const code = `${TABLE}select 1-coalesce(null,-line)as x,5%coalesce(null,-1)as y,coalesce(null,line)as z,case when line=1 then coalesce(null,id)end as v from tram where line=coalesce(null,1)and null='k'and id>1 order by(id)asc;`;
  const tools = Object.fromEntries(['SqlConstantExpression', 'SqlRedundantCodeInCoalesce', 'SqlCaseVsCoalesce', 'SqlRedundantOrderingDirection', 'SqlMissingColumnAliases'].map(id => [`${id}Inspection`, { on: true, options: {} }])), made = [];
  for (const dialect of ['sqlite', 'mysql', 'oracle', 'sqlserver']) for (const { fixes } of inspectSql(code, { dialect, tools })) for (const { edits } of fixes) { const after = applied(code, edits); assert.ok(new SqlModel(after, { dialect }).statements.every(({ tree }) => tree), after); assert.doesNotMatch(after, /--|END[a-z]|NULLand/u); if (dialect === 'oracle') made.push(after); }
  assert.ok(made.some(after => after.includes('select 1- -line as x,')) && made.some(after => after.includes('then id end as v')) && made.some(after => after.includes("and 'k' IS NULL and id>1")));
});
test('as the key of an index of PostgreSQL a CASE stands in parentheses', () => {
  const after = (id, code) => inspectSql(TABLE + code, { dialect: 'postgresql', tools: { [id]: { on: true, options: {} } } }).map(({ fixes }) => applied(TABLE + code, fixes[0].edits).slice(TABLE.length)), CASE = 'CASE WHEN line IS NOT NULL THEN line ELSE 0 END';
  assert.deepEqual(after('SqlCaseVsCoalesceInspection', 'create index i on tram (coalesce(line, 0) desc);'), [`create index i on tram ((${CASE}) desc);`]); assert.deepEqual(after('SqlCaseVsCoalesceInspection', 'insert into tram (id) values (1) on conflict (coalesce(line, 0)) do nothing;'), [`insert into tram (id) values (1) on conflict ((${CASE})) do nothing;`]);
  assert.deepEqual(after('SqlCaseVsCoalesceInspection', 'create index i on tram (id) where coalesce(line, 0) = 1;'), [`create index i on tram (id) where ${CASE} = 1;`]); assert.deepEqual(after(COALESCE, 'create index i on tram (coalesce(line + 1), coalesce(line));'), ['create index i on tram ((line + 1), coalesce(line));', 'create index i on tram (coalesce(line + 1), line);']);
});
test('a blank comes only where words would run together', () => {
  const after = (text, ...edits) => applied(text, apart(text, edits)); assert.equal(after('a(b)c', [1, 4, 'x']), 'a x c'); assert.equal(after('(a)b', [1, 2, 'x']), '(x)b'); assert.equal(after('a -b', [2, 2, '- ']), 'a - -b'); assert.equal(after('a x b', [2, 4, '']), 'a b');
  assert.equal(after('a,b', [1, 2, '']), 'a b'); assert.equal(after('null=a', [0, 4, ''], [4, 5, ''], [6, 6, ' IS NULL']), 'a IS NULL'); assert.equal(after("(1)'x'", [0, 3, "'y'"]), "'y' 'x'");
});
