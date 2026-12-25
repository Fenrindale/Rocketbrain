'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel, inspectSql } = require('../src/inspections/sql');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Queries with GROUP BY and with aggregates. The expectations of the cases were seen in the original DataGrip.

const GROUPS = 'SqlShouldBeInGroupByInspection', AGGREGATES = 'SqlAggregatesInspection', ADD = 'Add to GROUP BY clause', HAVING = '«having»';
const TABLES = 'create table lap (id int, runner varchar(20), secs int);\ncreate table team (id int, label varchar(20));\n', KEYED = 'create table race (id int primary key, place varchar(20));\n';
const cases = (id, dialect, code, props) => ({ id, dialect, code: TABLES + code, ...props }), groups = (dialect, code, props) => cases(GROUPS, dialect, code, { shown: 'error', ...props });
const STRICT = ['postgresql', 'oracle', 'sqlserver'], MYSQL = ['mysql', 'mariadb'], WITH_H2 = [...STRICT, 'h2'];

sqlInspectionCases('columns that have more than one value in a group', [
  groups(STRICT, 'select runner, «secs» from lap group by runner;', { message: 'secs has more than one value', fixes: { [ADD]: `${TABLES}select runner, secs from lap group by runner, secs;` } }),
  groups(WITH_H2, 'select «runner», max(secs) from lap;', { name: 'without GROUP BY', fixes: { [ADD]: `${TABLES}select runner, max(secs) from lap group by runner;` } }),
  groups(WITH_H2, 'select «runner», max(secs) from lap where id > 1;', { fixes: { [ADD]: `${TABLES}select runner, max(secs) from lap where id > 1 group by runner;` } }),
  // The original writes its words small here.
  groups(WITH_H2, 'SELECT «runner», MAX(secs)\nFROM lap\nORDER BY 1;', { name: 'a clause of its own', fixes: { [ADD]: `${TABLES}SELECT runner, MAX(secs)\nFROM lap\nGROUP BY runner\nORDER BY 1;` } }),
  groups(STRICT, 'select upper(«runner»), «secs» + 1 from lap group by id;', { name: 'inside a calculation' }), groups(STRICT, 'select «*» from lap group by id, secs;', { fixes: { [ADD]: `${TABLES}select * from lap group by id, secs, runner;` } }),
  groups(STRICT, 'select l.runner, «t.label» from lap l, team t group by l.runner;', { fixes: { [ADD]: `${TABLES}select l.runner, t.label from lap l, team t group by l.runner, t.label;` } }),
  groups(WITH_H2, "select runner, upper(runner), 'a', max(secs), count(*) from lap group by runner;\nselect runner, secs from lap;\nselect max(secs), 1 from lap;", { name: 'near misses' }),
  groups(['sqlite', ...MYSQL], 'select runner, max(secs) from lap;', { name: 'the others take any row' }), groups(STRICT, 'select lap.id from lap, team group by id;', { name: 'a name that two tables have' }),
  groups('postgresql', 'select runner as who, max(secs) from lap group by who;\nselect runner, max(secs) from lap group by 1;'), groups('postgresql', `${KEYED}select id, place from race group by id;`, { name: 'a primary key' }), groups('oracle', `${KEYED}select id, «place» from race group by id;`),
  groups(STRICT, 'select runner, «secs» from lap group by rollup (runner);'), groups('postgresql', 'select sum(secs) over (partition by runner), id from lap;')
]);

const aggregates = (dialect, code, props) => cases(AGGREGATES, dialect, code, { shown: 'error', ...props });
sqlInspectionCases('aggregates where only one row is known', [
  aggregates('all', 'select id from lap where «max»(secs) > 1;', { message: 'cannot stand here', fixes: {} }), aggregates('all', 'select 1 from lap join team on lap.id = «count»(team.id);'), aggregates('all', 'select 1 from lap group by «sum»(secs);'),
  aggregates('all', 'select id from lap where secs = (select max(secs) from lap);\nselect max(secs) from lap order by max(secs);', { name: 'near misses' })
]);
sqlInspectionCases('aggregates of aggregates', [
  aggregates(['sqlite', 'postgresql', 'sqlserver', 'h2', ...MYSQL], 'select max(«min»(secs)) from lap;', { message: 'groups of groups' }), aggregates('oracle', 'select max(min(secs)) from lap group by runner;'),
  aggregates(['postgresql', 'sqlserver', 'oracle', 'mysql'], 'select sum(max(secs)) over (order by runner) from lap group by runner;')
]);
sqlInspectionCases('HAVING', [
  aggregates([...STRICT, ...MYSQL, 'h2'], `select runner from lap group by runner ${HAVING} runner = 'x';`, { shown: undefined, message: 'WHERE' }), aggregates('all', 'select runner from lap group by runner having max(secs) > 1;'),
  aggregates([...STRICT, ...MYSQL], 'select runner from lap group by runner having max(secs) > 1 and «id» = 1;', { message: 'more than one value' }), aggregates([...STRICT, ...MYSQL], 'select runner from lap group by runner order by runner, «secs»;'),
  aggregates(['sqlite', 'h2'], 'select runner from lap group by runner having max(secs) > 1 and «id» = 1;', { name: 'less serious there', shown: undefined }), aggregates('sqlite', "select runner from lap having runner = 'x';", { name: 'no GROUP BY' }),
  aggregates(MYSQL, `${KEYED}select id from race group by id having max(id) > 1 and place = 'x';`, { name: 'the whole key' })
]);

test('calls that make one value of many rows', () => {
  const said = (dialect, text, withOver) => { const model = new SqlModel(text, { dialect }); return model.all('call').map(node => [model.textOf(node.parts.at(-1)), model.isAggregate(node, withOver)]); };
  const text = 'select max(a), max(a) over (), upper(b), max(a, b) from t;'; assert.deepEqual(said('sqlite', text), [['max', true], ['max', false], ['upper', false], ['max', false]]); assert.deepEqual(said('sqlite', text, true), [['max', true], ['max', true], ['upper', false], ['max', false]]);
});
test('a function of somebody else may be an aggregate', () => {
  const text = `${TABLES}select runner from lap group by runner having my_top(secs) > 1;`, told = catalog => inspectSql(text, { dialect: 'postgresql', catalog, tools: { [AGGREGATES]: { on: true } }, log: assert.fail }).map(({ start, end }) => text.slice(start, end));
  assert.deepEqual(told(undefined), ['having', 'secs']); assert.deepEqual(told({ dialect: 'postgresql', defaultSchema: 'public', tables: [], routines: [{ schema: 'public', name: 'my_top', kind: 'function' }] }), []);
});
