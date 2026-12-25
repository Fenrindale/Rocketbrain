'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseScript } = require('../src/db/syntax');
const { inspectSql } = require('../src/inspections/sql');
const { applied } = require('../src/inspections/sql/report');
const { sqlInspectionCases, sqlNameCases } = require('./helpers/sql-inspection-cases');

// The expectations were seen in the original DataGrip; where ours differ from it on purpose, or could not be compared, the case says so.

const VALUES = 'SqlInsertValuesInspection', NULLS = 'SqlInsertNullIntoNotNullInspection', GENERATED = 'SqlInsertIntoGeneratedColumnInspection', ADDED = 'SqlAddNotNullColumnInspection', COUNTERS = 'SqlAutoIncrementDuplicateInspection';
const LENGTH = 'SqlStringLengthExceededInspection', PREFIX = 'SqlUnicodeStringLiteralInspection', TYPES = 'SqlTypeInspection';
const BOX = 'create table box(id int, label varchar(9), weight int);\n';

sqlInspectionCases('numbers of values in INSERT', [
  { id: VALUES, dialect: ['sqlite', 'mysql', 'mariadb', 'oracle', 'sqlserver', 'h2'], code: BOX + "insert into box(id, label) values «(1)»;\ninsert into box(id, label) values (1, 'a');\ninsert into box values «(1, 'a')»;" },
  { id: VALUES, dialect: 'all', name: 'one of several rows', code: BOX + 'insert into box(id, weight) values (1, 2), «(3, 4, 5)», (6, 7);' },
  { id: VALUES, dialect: 'postgresql', name: 'in PostgreSQL only more than there are columns', code: BOX + "insert into box(id, label) values (1), «(1, 'a', 2)»;" },
  { id: VALUES, dialect: ['sqlite', 'mysql', 'mariadb', 'oracle', 'sqlserver', 'h2'], name: 'a query gives the values', code: BOX + 'insert into box(id, weight) «select id from box»;\ninsert into box(id, weight) select id, weight from box;' },
  { id: VALUES, dialect: ['mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver', 'h2'], name: 'a column that needs a value is left out', code: 'create table jar(id int, size int not null);\ninsert into jar«(id)» values (1);\ninsert into jar(id, size) values (1, 2);' },
  { id: VALUES, dialect: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'h2'], name: 'the parts of a UNION', code: 'select 1, 2 «union» select 1;\nselect 1, 2 union select 3, 4;' },
  { id: VALUES, dialect: 'postgresql', name: 'INTERSECT comes before UNION', code: 'select 1, 2 «union» select 1 intersect select 2;' },
  { id: VALUES, dialect: 'postgresql', name: 'the columns of the parent table come first', code: 'create table lid(size int);\ncreate table pot(name text) inherits (lid);\ninsert into pot values (1, \'a\');\ninsert into pot values «(1, \'a\', 2)»;' }
]);

sqlInspectionCases('NULL for a column that takes none', [
  { id: NULLS, dialect: 'all', code: 'create table jar(id int, size int not null);\ninsert into jar(id, size) values (null, «null»);\ninsert into jar values (null, «null»);' },
  { id: NULLS, dialect: 'all', name: 'in the query of an INSERT', code: 'create table jar(id int, size int not null);\ninsert into jar(id, size) select 1, «null»;' },
  { id: NULLS, dialect: 'all', name: 'not as a part of a value', code: 'create table jar(id int, size int not null);\ninsert into jar(id, size) values (1, coalesce(null, 2));' }
]);

sqlInspectionCases('values for a column that the database fills', [
  { id: GENERATED, dialect: 'sqlserver', shown: 'error', code: 'create table jar(id int identity(1, 1), size int);\ninsert into jar(«id», size) values (1, 2);\ninsert into jar(size) values (2);',
    fixes: { 'Surround with SET IDENTITY_INSERT': 'create table jar(id int identity(1, 1), size int);\nSET IDENTITY_INSERT jar ON;\ninsert into jar(id, size) values (1, 2);\nSET IDENTITY_INSERT jar OFF;\ninsert into jar(size) values (2);' } },
  { id: GENERATED, dialect: 'sqlserver', name: 'after SET IDENTITY_INSERT it may have one', code: 'create table jar(id int identity(1, 1), size int);\nset identity_insert jar on;\ninsert into jar(id, size) values (1, 2);' }
]);

sqlInspectionCases('a new column that takes no NULL', [
  { id: ADDED, dialect: ['sqlite', 'postgresql', 'sqlserver', 'h2'], message: 'height', code: BOX + 'alter table box add «height int not null»;\nalter table box add depth int;\nalter table box add width int default 1 not null;' },
  { id: ADDED, dialect: ['mysql', 'mariadb'], name: 'MySQL fills the rows by itself, but not a key', code: BOX + 'alter table box add height int not null;\nalter table box add «code int primary key»;' },
  { id: ADDED, dialect: 'all', name: 'a key', code: BOX + 'alter table box add «code int primary key»;' },
  { id: ADDED, dialect: 'postgresql', name: 'serial and identity count by themselves', code: BOX + 'alter table box add code serial primary key;\nalter table box add more int not null generated always as identity;' },
  { id: ADDED, dialect: 'postgresql', name: 'behind another change nothing is said', code: BOX + 'alter table box drop column weight, add height int not null;\nalter table box add depth int, add «width int not null»;' },
  { id: ADDED, dialect: 'oracle', name: 'a list in parentheses', code: BOX + 'alter table box add («height int not null», depth int);' }
]);

test('the default value for a new column fits its type and is handed on as the place to select', () => {
  // The original writes "default foo" there, which no database takes.
  const after = (dialect, code) => { const [problem] = inspectSql(code, { dialect, tools: { [ADDED]: { on: true } } }), [fix] = problem.fixes, text = applied(code, fix.edits); assert.equal(fix.name, 'Add default value'); return [text, text.slice(...fix.select)]; };
  assert.deepEqual(after('postgresql', 'alter table box add height int not null;'), ['alter table box add height int not null default 0;', '0']);
  assert.deepEqual(after('postgresql', 'ALTER TABLE box ADD made DATE NOT NULL;'), ['ALTER TABLE box ADD made DATE NOT NULL DEFAULT CURRENT_DATE;', 'CURRENT_DATE']);
  assert.deepEqual(after('sqlite', 'alter table box add made date not null;'), ["alter table box add made date not null default '1970-01-01';", "'1970-01-01'"], 'SQLite takes only a constant there');
  // Oracle wants the value before NOT NULL, and a text without letters is NULL.
  assert.deepEqual(after('oracle', 'alter table box add note varchar2(5) not null;'), ["alter table box add note varchar2(5) default ' ' not null;", "' '"]);
  assert.deepEqual(after('sqlserver', 'alter table box add code uniqueidentifier not null;'), ['alter table box add code uniqueidentifier not null default newid();', 'newid()']);
});

sqlInspectionCases('two columns that count by themselves', [
  { id: COUNTERS, dialect: ['mysql', 'mariadb'], code: 'create table box(id int auto_increment primary key, n int «auto_increment», m int);' },
  { id: COUNTERS, dialect: 'sqlserver', code: 'create table box(id int identity, n int «identity(5, 2)»);\ncreate table jar(id int identity);' },
  { id: COUNTERS, dialect: 'mysql', name: 'SERIAL is another word for it', code: 'create table box(id int auto_increment primary key, «n serial»);' },
  { id: COUNTERS, dialect: ['sqlite', 'postgresql'], name: 'not elsewhere', code: 'create table box(id integer primary key, n integer);' }
]);

sqlInspectionCases('texts that are longer than their variable', [
  { id: LENGTH, dialect: 'sqlserver', shown: 'warning', message: '6 characters', code: "declare @mark varchar(4) = «'abcdef'», @note varchar(9) = 'abcdef';", fixes: { 'Increase type length': "declare @mark varchar(6) = 'abcdef', @note varchar(9) = 'abcdef';" } },
  { id: LENGTH, dialect: 'sqlserver', shown: 'warning', name: 'when it is set later', code: "declare @mark nvarchar(3);\nset @mark = «N'abcdef'»;\nset @mark = 'abc';\nset @mark = 'abc' + 'def';", fixes: { 'Increase type length': "declare @mark nvarchar(6);\nset @mark = N'abcdef';\nset @mark = 'abc';\nset @mark = 'abc' + 'def';" } },
  { id: LENGTH, dialect: 'oracle', shown: 'warning', code: "declare\n  mark varchar2(4 char) := «'abcdef'»;\nbegin\n  mark := «'fedcba'»;\n  mark := 'ab';\nend;\n/", fixes: { 'Increase type length': "declare\n  mark varchar2(6 char) := 'abcdef';\nbegin\n  mark := 'fedcba';\n  mark := 'ab';\nend;\n/" } },
  { id: LENGTH, dialect: ['mysql', 'mariadb'], shown: 'warning', code: "create procedure p() begin declare mark varchar(3) default «'abcd'»; set mark = «'dcba'»; end;" },
  // The original counts both signs of an escape.
  { id: LENGTH, dialect: ['mysql', 'mariadb'], name: 'an escape is one character', code: "create procedure p() begin declare mark varchar(3) default 'a\\nb'; end;" },
  { id: LENGTH, dialect: 'all', name: 'columns of tables are left alone', code: "create table box(label varchar(2) default 'abc');\ninsert into box(label) values ('abc');" }
]);

sqlInspectionCases('texts that need an N', [
  { id: PREFIX, dialect: 'sqlserver', shown: 'warning', code: "select «'한글'», N'한글', 'abc';", fixes: { 'Add N prefix': "select N'한글', N'한글', 'abc';" } },
  { id: PREFIX, dialect: 'sqlserver', name: 'a name in quotes is no text', code: "select 1 as '값', 2 '값', '값' = 3;" },
  { id: PREFIX, dialect: ['mysql', 'postgresql', 'oracle'], name: 'only SQL Server knows two kinds', code: "select '한글' from dual;" }
]);

sqlInspectionCases('values where a condition has to stand', [
  { id: TYPES, dialect: ['postgresql', 'oracle'], shown: 'error', code: BOX + 'select id from box where «weight»;\nselect id from box where weight > 1;' },
  { id: TYPES, dialect: ['sqlite', 'h2'], shown: 'warning', code: BOX + 'select id from box where «weight»;' },
  { id: TYPES, dialect: ['mysql', 'mariadb'], shown: 'warning', name: 'MySQL takes a whole number, but no text', code: BOX + 'select id from box where weight;\nselect id from box where «label»;\nselect id from box where «weight + 1»;' },
  { id: TYPES, dialect: 'sqlserver', shown: 'error', name: 'SQL Server: only calculations', code: BOX + 'select id from box where «weight + 1»;\nselect id from box where weight;' },
  { id: TYPES, dialect: 'postgresql', shown: 'error', name: 'HAVING, UPDATE and DELETE too', code: BOX + "select weight from box group by weight having «count(*)»;\nupdate box set weight = 1 where «id»;\ndelete from box where «upper(label)»;" },
  { id: TYPES, dialect: 'all', name: 'what may be a condition', code: BOX + 'select id from box where unheard_of(weight);\nselect id from box where not (weight = 1) and label is null;\nselect id from box where exists (select 1 from box);' },
  { id: TYPES, dialect: 'oracle', name: 'a function that gives a boolean', code: "create table box(label varchar2(9));\nselect 1 from box where regexp_like(label, 'a');" },
  { id: TYPES, dialect: 'all', name: 'other types in a comparison are no matter', code: BOX + "select id from box where weight = '1' and label in (1, 2);" }
]);

sqlInspectionCases('conditions where SQL Server wants a value', [
  { id: TYPES, dialect: 'sqlserver', shown: 'error', code: BOX + 'select id from box order by «weight = 1», label;\nselect count(*) from box group by «weight is null»;' },
  { id: TYPES, dialect: ['postgresql', 'mysql', 'sqlite'], name: 'the others sort by them', code: BOX + 'select id from box order by weight = 1;' }
]);

sqlInspectionCases('names that do not go with the columns of a query', [
  { id: TYPES, dialect: 'all', message: '3 names', code: 'with «q»(a, b, c) as (select 1, 2) select 1 from q;' },
  { id: TYPES, dialect: ['sqlite', 'mysql', 'mariadb', 'oracle', 'sqlserver', 'h2'], message: '1 name here', name: 'too few names', code: 'with «q»(a) as (select 1, 2) select 1 from q;' },
  { id: TYPES, dialect: 'postgresql', name: 'which PostgreSQL allows', code: 'with q(a) as (select 1, 2) select 1 from q;\ncreate view v(a) as select 1, 2;' },
  { id: TYPES, dialect: ['mysql', 'mariadb', 'sqlserver', 'h2'], name: 'the names of a derived table', code: BOX + 'select 1 from (select id, weight from box) «x»(a);\nselect 1 from (select id, weight from box) x(a, b);' },
  { id: TYPES, dialect: 'all', name: 'a view', code: BOX + 'create view «v»(a, b, c) as select id, weight from box;' },
  { id: TYPES, dialect: ['mysql', 'mariadb', 'sqlserver', 'h2'], message: 'already', name: 'one name twice', code: BOX + 'select 1 from (select id, «id» from box) x;\nselect 1 from (select id, weight id2 from box) x;' },
  { id: TYPES, dialect: ['mysql', 'mariadb', 'sqlserver', 'h2'], name: 'by a star', code: 'create table box(id int);\ncreate table jar(id int);\nselect 1 from (select * from box, jar) «x»;' },
  { id: TYPES, dialect: ['sqlite', 'postgresql', 'oracle'], name: 'which these allow as long as nobody asks for it', code: BOX + 'select 1 from (select id, id from box) x;' },
  { id: TYPES, dialect: 'all', name: 'a table cannot have a column twice', code: 'create table box(«id» int, size int, «id» int);' },
  // The original reports the word USING of a correct join in H2.
  { id: TYPES, dialect: 'h2', name: 'USING is no list of names', code: BOX + 'create table jar(id int, size int);\nselect 1 from box join jar using (id);' }
]);

sqlInspectionCases('what the reader has to know for them', [
  // The original reports this NULL, too.
  { id: NULLS, dialect: 'oracle', name: 'DEFAULT ON NULL takes the place of NULL', code: 'create table jar(id int, size int default on null 1 not null, more int default 1 not null);\ninsert into jar(id, size, more) values (1, null, «null»);' },
  { id: VALUES, dialect: ['mysql', 'mariadb', 'sqlserver', 'h2'], name: 'a column that comes later in the text', code: 'create table jar(id int);\ninsert into jar values (1);\nalter table jar add size int;\ninsert into jar values (1, 2);' }
]);

// PostgreSQL gives only the first columns new names, the others need one for each column: there is no column behind the last name.
sqlNameCases('the columns of a query with names of its own', [
  { dialect: 'postgresql', code: 'with q(a) as (select 1 as x, 2 as y) select a, y, «x» from q;' },
  { dialect: ['mysql', 'mariadb', 'sqlserver', 'oracle', 'h2'], code: 'with q(a) as (select 1 as x, 2 as y from box) select a, «y», «x» from q;\ncreate table box(id int);' }
]);

test('a text that breaks off is not understood, and nothing is thrown', () => {
  const parts = {
    postgresql: ['create trigger t before insert on box execute function', 'create table a partition of', 'select 1 from box for update of'], oracle: ['begin select 1 bulk', 'alter table box add (id int,', 'alter table box drop (', 'create trigger t before insert on box call'],
    sqlserver: ['create procedure p as if 1 = 1', 'create procedure p as while 1 = 1', 'insert into box output 1 into'], mysql: ['create trigger t before insert on box for each row call'], sqlite: ['create trigger t before insert on box call'], h2: ['create trigger t before insert on box call']
  };
  for (const [dialect, texts] of Object.entries(parts)) for (const text of texts) assert.doesNotThrow(() => parseScript(text, { dialect }), `${dialect}: ${text}`);
});
