'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel, inspectSql } = require('../src/inspections/sql');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Names that nothing has, and names that more than one table has. The expectations of the cases without options were seen in the original DataGrip.

const UNKNOWN = 'SqlResolveInspection', SHARED = 'SqlAmbiguousColumnInspection', RED = 'unknown', WEAK = 'weak';
const TABLES = 'create table plant (id int, sort varchar(20), height int);\ncreate table bed (id int, meters int);\n', SCHEMA = { 'Choose schema': 'chooseSchema', 'Refresh schema': 'refreshSchema' }, SOURCES = { ...SCHEMA, 'Go to SQL Resolution Scopes': 'openSettings', 'Attach data source': 'attachDataSource' };
const cases = (id, dialect, code, props) => ({ id, dialect, code: TABLES + code, ...props }), unknown = (dialect, code, props) => cases(UNKNOWN, dialect, code, { shown: RED, ...props });
const MYSQL = ['mysql', 'mariadb'], EASY = ['sqlite', 'postgresql', ...MYSQL], STRICT = ['oracle', 'sqlserver', 'h2'];

sqlInspectionCases('names that nothing has', [
  unknown('all', 'select «hight» from plant where «colour» = 1 group by «c1» order by «c2»;', { message: 'no column with the name hight' }),
  unknown('all', 'select p.«colour», «b».id from plant p;'), unknown('all', 'select id from plant p order by «b».id;', { message: 'Nothing here has the name b', fixes: SOURCES }),
  unknown('all', 'insert into «beds» values (1);\nselect 1 from plant, «pots»;\ndrop table «vases»;\ndrop view «views»;', { name: 'tables', message: 'no table or view with the name beds' }),
  unknown('all', 'insert into plant (id, «colour») values (1, 2);\nupdate plant set «colour» = height;\ncreate index i1 on plant («colour»);', { name: 'columns that a statement writes' }),
  unknown('all', 'select name from (select sort as name from plant) q;\nselect «sort» from (select sort as name from plant) q;', { name: 'a derived table has its own names', fixes: SCHEMA }),
  unknown('all', 'with tall as (select id from plant) select id, «height» from tall;'), unknown('all', 'select id from plant where exists (select 1 from bed where meters = height and «width» = 1);', { name: 'a subquery sees the tables around it' }),
  unknown('all', 'select «colour» as c from plant order by c;\nselect «colour» from plant order by colour;', { name: 'ORDER BY of a name that the list has is not told of twice' }),
  unknown([...EASY, 'sqlserver', 'h2'], 'drop table if exists plants;\ncreate table pot (id int);\nselect id from pot;', { name: 'near misses' }),
  unknown(MYSQL, 'delete «x» from plant p join bed where 1 = 2;\ndelete p from plant p join bed where p.«colour» = 1;'),
  unknown('oracle', 'begin\n  delete from plant;\n  if sql%rowcount > 0 then null; end if;\nend;', { name: 'the cursor of the last statement' })
]);
const WINDOWS = ['mysql', 'mariadb', 'postgresql', 'h2'];
sqlInspectionCases('names of windows', [
  unknown([...WINDOWS, 'sqlite'], 'select sum(id) over «tall» from plant;\nselect sum(id) over tall from plant window tall as (order by id);', { message: 'no window with the name tall' }), unknown(WINDOWS, 'select sum(id) over («tall» order by id) from plant;\nselect sum(id) over low from plant window low as («tall»);'),
  unknown('sqlite', 'select sum(id) over (tall order by id) from plant;\nselect sum(id) over low from plant window low as (tall);', { name: 'SQLite: only behind OVER itself' }),
  unknown([...WINDOWS, 'sqlite'], 'select sum(id) over (low rows unbounded preceding) from plant window tall as (order by id), low as (tall);\nselect (select sum(id) over tall from plant) from plant window tall as (order by id);\nselect id from plant window tall as (order by id) order by sum(id) over tall;', { name: 'one of another window, of a query around it, and in ORDER BY' })
]);
// Where the table is marked, the names that may be its columns are marked weakly.
sqlInspectionCases('columns of a table that is not known itself', [
  unknown('all', 'select «sort» from «pots»;', { shown: [WEAK, RED], message: 'table of sort is not known', fixes: SCHEMA }), unknown('all', 'select p.«sort», «pots».id from «pots» p;', { shown: [WEAK, RED, RED] }),
  unknown('all', 'select «sort» from «pots», «vases»;', { name: 'two such tables', shown: [RED, RED, RED] }), unknown('all', 'update «pots» set «id» = 1;\ninsert into «vases» («id») values (1);', { shown: [RED, WEAK, RED, WEAK] }),
  unknown('all', 'select plant.id from plant join «pots» on «depth» = 1;', { shown: [RED, WEAK] }), unknown('all', 'select id from plant where exists (select 1 from «pots» where height = 1 and «depth» = 2);', { name: 'a table around it has the name', shown: [RED, WEAK] }),
  unknown('all', 'select «a» from (select * from «pots») q;\nselect «a» from (select * from «pots», «vases») q;', { name: 'a star of such tables', shown: [WEAK, RED, RED, RED, RED] })
]);
sqlInspectionCases('numbers in ORDER BY and GROUP BY', [
  unknown('all', 'select id, sort from plant order by 2, «3», «0»;\nselect id from plant order by height + 3;', { message: 'no column with the number 3', fixes: {} }), unknown('all', 'select id from plant union select id from bed order by «2»;'),
  unknown('all', 'select * from plant order by 3, «4»;', { name: 'of a star' }), unknown(EASY, 'select sort, max(id) from plant group by 1, «3»;'), unknown(STRICT, 'select sort, max(id) from plant group by 1, 3;')
]);
sqlInspectionCases('stars', [
  unknown('all', 'select count(*) from plant;\nselect plant.* from plant;\nselect max(«*») from plant;', { message: 'star' }), unknown('all', 'select «b».* from plant p;'), unknown('all', 'select 1 from plant where id in (select «*» + 1 from bed);', { name: 'in a calculation' })
]);
sqlInspectionCases('labels', [
  unknown(MYSQL, 'create procedure p1() begin a: loop leave a; leave «b»; end loop a; end;', { message: 'no label with the name b', fixes: SOURCES }), unknown('postgresql', 'do $$ <<a>> begin loop exit a; exit «b»; end loop; end a $$;'),
  unknown('oracle', 'begin\n  <<again>>\n  null;\n  goto again;\n  goto «never»;\nend;'), unknown('sqlserver', 'again:\nselect 1;\ngoto again;\ngoto «never»;')
]);
const BACK = { ...SOURCES, 'Set inspection option': 'setOption' };
sqlInspectionCases('names behind END', [
  unknown(MYSQL, 'create procedure p1() begin a: loop leave a; end loop «b»; end p1;', { message: 'b is not the name of what ends here', fixes: BACK }), unknown('oracle', 'create procedure p1 is begin <<a>> loop exit a; end loop a; end «p2»;', { fixes: BACK }),
  unknown('oracle', 'create package k1 is n number; end k1;\n/\ncreate package k2 is n number; end «k1»;'), unknown('postgresql', 'do $$ <<a>> begin null; end «b» $$;'),
  unknown('postgresql', 'do $$ <<a>> begin null; end b $$;', { options: { suppressForLabelBackReferences: true } }), unknown('oracle', 'create procedure p1 is begin goto «a»; end p2;', { options: { suppressForLabelBackReferences: true } })
]);
sqlInspectionCases('names in quotes', [
  unknown('sqlite', 'select «"rose"» from (select sort from plant) q;', { fixes: { ...SCHEMA, 'Set inspection option': 'setOption' } }), unknown('sqlite', 'select id, «colour» from plant where sort = "rose";', { options: { suppressForPossibleStringLiterals: true } }),
  unknown(MYSQL, 'select «`colour`» from plant;'), unknown(MYSQL, 'select `colour`, «width» from plant;', { options: { suppressForPossibleStringLiterals: true } }), unknown('postgresql', 'select «"colour"» from plant;', { options: { suppressForPossibleStringLiterals: true } }),
  unknown(MYSQL, 'select "colour" from plant;', { name: 'a text', options: { suppressForPossibleStringLiterals: false } })
]);

const shared = (dialect, code, props) => cases(SHARED, dialect, code, { shown: 'error', ...props }), MOST = ['mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver', 'h2'];
sqlInspectionCases('names that two tables have', [
  shared(MOST, 'select «id», sort from plant, bed where «id» = 1;', { message: 'column of plant and of bed', fixes: {} }), shared('sqlite', 'select «id», sort from plant, bed where «id» = 1;', { shown: undefined }),
  shared(MOST, 'select plant.id from plant join bed on «id» = 1;'), shared(MOST, 'select p.id from plant p, bed b where p.id = b.id and exists (select 1 from bed where id = 1);', { name: 'near misses' }),
  shared(MOST, 'select 1 from plant where exists (select id from bed);\nselect plant.id, bed.id from plant, bed order by «id»;'), shared(['postgresql', 'oracle', 'mysql', 'mariadb'], 'select id from plant join bed using (id);', { name: 'USING makes one of them' }),
  shared(['postgresql', 'oracle', 'sqlserver', 'h2'], 'select max(meters) from plant, bed group by «id»;'), shared(MYSQL, 'select max(meters) from plant, bed group by id;', { name: 'MySQL in GROUP BY' })
]);

const found = (dialect, text, catalog) => inspectSql(text, { dialect, catalog, tools: { [UNKNOWN]: { on: true } }, log: assert.fail }).map(({ start, end, shown }) => [text.slice(start, end), shown]);
test('names of a data source', () => {
  const catalog = { dialect: 'postgresql', defaultSchema: 'public', tables: [{ schema: 'public', name: 'plant', kind: 'table', columns: [{ name: 'id', type: 'integer' }] }, { schema: 'public', name: 'later', kind: 'table' }] };
  assert.deepEqual(found('postgresql', 'select id, colour from plant; select colour from later; select 1 from beds;', catalog), [['colour', RED], ['beds', RED]]);
});
// The original marks these. The statements are right, or nobody here can tell.
test('what is not told of', () => {
  assert.deepEqual(found('postgresql', `${TABLES}select upper(sort), max(id) over (order by 5) from plant;`), []); assert.deepEqual(found('mysql', `${TABLES}select id from plant where sort = "rose";`), []); assert.deepEqual(found('sqlserver', `${TABLES}select id from dbo.plant;`), []);
});
test('statements that cannot be read say nothing', () => { for (const dialect of ['sqlite', 'mysql', 'postgresql', 'oracle', 'sqlserver', 'h2']) assert.deepEqual(found(dialect, 'select nope from from nope where (;'), []); });
test('the model tells where two tables with the same name for a column stand', () => {
  const said = text => { const model = new SqlModel(TABLES + text, { dialect: 'postgresql' }); return model.all('name').filter(node => model.textOf(node) === 'id').map(node => model.resolve(node)).filter(({ is }) => is === 'ambiguous').map(({ found: all, clause, isOuter }) => [all.length, clause, isOuter]); };
  assert.deepEqual(said('select id from plant, bed where id = 1;'), [[2, 'items', false], [2, 'where', false]]); assert.deepEqual(said('select 1 from plant, bed where exists (select id from (select 1 as a) q);'), [[2, 'where', true]]);
});
