'use strict';

// SEARCH and CYCLE behind a query of a WITH: they go with the query when it is deleted, or what is left could not be read.

const { sqlInspectionCases, sqlNameCases } = require('./helpers/sql-inspection-cases');

const CTE = 'SqlUnusedCteInspection', DELETE = 'Delete query definition', PLANTS = 'create table plant (id int primary key, parent int);\n';
/** An unused query with these clauses, alone, before another one and behind another one. */
const around = (dialect, clauses, { recursive = '', from = '' } = {}) => {
  const query = `(id) as (select id from plant union all select 2${from}) ${clauses}`, base = { id: CTE, dialect, shown: 'unused' };
  return [{ ...base, code: `${PLANTS}with ${recursive}«t» ${query} select 1${from};`, fixes: { [DELETE]: `${PLANTS}select 1${from};` } },
    { ...base, code: `${PLANTS}with ${recursive}«t» ${query}, u as (select 2 as b${from}) select b from u;`, fixes: { [DELETE]: `${PLANTS}with ${recursive}u as (select 2 as b${from}) select b from u;` } },
    { ...base, code: `${PLANTS}with ${recursive}u as (select 2 as b${from}), «t» ${query} select b from u;`, fixes: { [DELETE]: `${PLANTS}with ${recursive}u as (select 2 as b${from}) select b from u;` } }];
};

sqlInspectionCases('an unused query of a WITH goes with its SEARCH and CYCLE', [
  ...['search depth first by id set ordercol', 'search breadth first by id, id set ordercol', 'cycle id set is_cycle using path', "cycle id set is_cycle to 'Y' default 'N' using path", 'search depth first by id set ordercol cycle id set is_cycle using path'].flatMap(clauses => around('postgresql', clauses, { recursive: 'recursive ' })),
  ...['search depth first by id desc nulls last set ordercol', "cycle id set is_cycle to 'Y' default 'N'", 'search depth first by id set ordercol cycle id set is_cycle to 1 default 0'].flatMap(clauses => around('oracle', clauses, { from: ' from dual' })),
  ...around('mariadb', 'cycle id restrict', { recursive: 'recursive ' }),
  { id: CTE, dialect: 'postgresql', name: 'on lines of their own, with comments', shown: 'unused', code: `${PLANTS}with recursive u as (select 2 as b), «t» (id) as (\n  select id from plant\n) search depth first by id\n  set ordercol\n  -- the ways\n  cycle id set is_cycle using path\nselect b from u;`,
    fixes: { [DELETE]: `${PLANTS}with recursive u as (select 2 as b)\nselect b from u;` } },
  { id: CTE, dialect: 'postgresql', name: 'one that is read stays', code: `${PLANTS}with recursive t (id) as (select id from plant) search depth first by id set ordercol select id, ordercol from t;` }
]);

sqlNameCases('CYCLE of MariaDB makes no column, and the query is read all the same', [
  { dialect: 'mariadb', code: `${PLANTS}with recursive t as (select id, parent from plant union select p.id, p.parent from plant p join t on p.parent = t.id) cycle id, parent restrict select id, «nix» from t;` },
  // Elsewhere the word can be the name of a column.
  { dialect: 'postgresql', code: `${PLANTS}with recursive t (id, restrict) as (select id, parent from plant) cycle id, restrict set again using way select id, again, way, «nix» from t;` }
]);
