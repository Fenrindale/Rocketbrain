'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel, inspectSql } = require('../src/inspections/sql');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Joins, indexes and functions behind FROM. The expectations of the cases without a catalog were seen in the original DataGrip.

const USING = 'SqlCheckUsingColumnsInspection', JOIN = 'SqlJoinWithoutOnInspection', INDEXED = 'SqlDropIndexedColumnInspection', RECORDS = 'PgSelectFromProcedureInspection';
const TABLES = 'create table boat (id int, port_id int, title varchar(20));\ncreate table port (port_id int, town varchar(20));\n', MYSQL = ['mysql', 'mariadb'], HAS_USING = ['sqlite', 'postgresql', 'oracle', ...MYSQL];
const cases = (id, dialect, code, props) => ({ id, dialect, code: TABLES + code, ...props });

const using = (dialect, code, props) => cases(USING, dialect, code, props);
sqlInspectionCases('columns behind USING', [
  using(HAS_USING, 'select 1 from boat join port using («town»);', { message: 'the left side', fixes: {} }), using(HAS_USING, 'select 1 from boat join port using (port_id, «title»);', { message: 'the right side' }),
  using(HAS_USING, 'select 1 from boat join port using (port_id);\nselect 1 from boat b join (select port_id from port) p using (port_id);', { name: 'near misses' }), using(HAS_USING, 'select 1 from boat join (select town from port) p using («port_id»);'),
  using(['postgresql', 'oracle'], 'select 1 from boat cross join port using (town);', { name: 'not a condition of CROSS JOIN' })
]);

const joined = (code, props) => cases(JOIN, MYSQL, code, props);
sqlInspectionCases('DELETE with a JOIN and no condition', [
  joined('delete boat from boat «join» port;', { message: 'which rows of boat', fixes: {} }), joined("delete b from boat b inner «join» port p where town = 'x';"), joined("delete b from boat b left «join» port p where p.port_id = 1;"),
  joined('delete b from boat b join port p on b.port_id = p.port_id;\ndelete b from boat b join port p where b.port_id = 1;\ndelete b from boat b, port;\ndelete b from boat b cross join port;\ndelete from boat;\nselect 1 from boat join port;', { name: 'near misses' }),
  { ...joined(''), dialect: 'sqlserver', code: `${TABLES}delete b from boat b cross join port;`, name: 'only in MySQL' }
]);

const indexed = (code, props) => cases(INDEXED, 'sqlserver', code, props);
sqlInspectionCases('columns that an index needs', [
  indexed('create index i1 on boat (title, port_id);\nalter table boat drop column «title»;', { message: 'The index i1 needs title', fixes: {} }), indexed('create index i1 on boat (title);\nalter table boat drop column id;', { name: 'another column' }),
  indexed('create index i1 on boat (title);\nalter table boat drop title;', { name: 'DROP alone takes a constraint' }), indexed('alter table boat drop column title;', { name: 'no index' }),
  indexed('create table quay (id int, place int, index i2 (place));\nalter table quay drop column «place»;', { message: 'The index i2' }),
  { ...indexed('create index i1 on boat (title);\nalter table boat drop column title;', { name: 'only in SQL Server' }), dialect: ['postgresql', ...MYSQL] }
]);
test('indexes of the data source', () => {
  const text = 'alter table boat drop column title; alter table boat drop column id;', found = indexes => inspectSql(text, { dialect: 'sqlserver', catalog: { dialect: 'sqlserver', defaultSchema: 'dbo', tables: [{ schema: 'dbo', name: 'boat', kind: 'table', columns: [{ name: 'id', type: 'int' }, { name: 'title', type: 'varchar(20)' }], indexes }] }, tools: { [INDEXED]: { on: true } }, log: assert.fail });
  assert.deepEqual(found([{ name: 'by_title', columns: ['title'] }]).map(({ start, end, message }) => [text.slice(start, end), message]), [['title', 'The index by_title needs title and has to go before the column can.']]); assert.deepEqual(found([{ name: 'by_title', columns: [{ name: 'TITLE' }] }]).length, 1); assert.deepEqual(found(undefined), []);
});

const FUNCTIONS = 'create function crew(n int) returns record language sql as $$ select 1, 2 $$;\ncreate function total() returns int language sql as $$ select 1 $$;\n', records = (code, props) => ({ id: RECORDS, dialect: 'postgresql', code: FUNCTIONS + code, ...props });
sqlInspectionCases('functions behind FROM', [
  records('select * from «crew(1)»;', { message: 'returns a record', fixes: {} }), records('select * from «crew(1)» c;'), records('select * from crew(1) as c(a int, b int);\nselect * from total();\nselect * from total() t(a);\nselect * from lower(\'A\');', { name: 'near misses' }),
  records('select * from crew(1) as c(«a», «b»);', { message: 'a needs its type', fixes: { 'Add type element': `${FUNCTIONS}select * from crew(1) as c(a int, b);` } }), records('select * from total() as t(«a int»);', { message: 'cannot get one', fixes: { 'Remove type element': `${FUNCTIONS}select * from total() as t(a);` } }),
  records("select * from «json_to_record('{}')»;"), records("select * from json_to_record('{}') as r(a int);\nselect * from my_function(1);", { name: 'a function that nobody here knows' })
]);

test('statements of SQL Server with indexes', () => {
  const kinds = text => new SqlModel(text, { dialect: 'sqlserver' }).statements.map(({ tree }) => tree?.kind);
  assert.deepEqual(kinds('create table a (id int, note text, index i1 (id), index i2 nonclustered (note)) select 1 as one'), ['create-table', 'query']);
  assert.deepEqual(kinds('create fulltext index on a (note language 1033) key index i1; create primary xml index i3 on a (note); create xml index i4 on a (note) using xml index i3 for path; select 1'), ['create-index', 'create-index', 'create-index', 'query']);
  const [dropped, column] = new SqlModel('alter table a drop i1; alter table a drop column id;', { dialect: 'sqlserver' }).all('alter-action'); assert.deepEqual([dropped.what, column.what], ['CONSTRAINT', 'COLUMN']);
});
