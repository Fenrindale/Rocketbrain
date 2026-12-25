'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel, inspectSql } = require('../src/inspections/sql');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Routines as they look in daily work: odd but valid forms, dumps, and texts that are half typed. Every place in the lists was seen in the original DataGrip.

const UNUSED = 'SqlUnusedVariableInspection', DEAD = 'SqlUnreachableCodeInspection', RETURN = 'SqlMissingReturnInspection', CURSOR = 'SqlIllegalCursorStateInspection', ROWS = 'SqlTriggerTransitionInspection', PATH = 'MysqlLoadDataPathInspection', NESTED = 'MysqlParsingInspection', RESOLVE = 'SqlResolveInspection';

sqlInspectionCases('uses that stand where no expression does', [
  { id: UNUSED, dialect: 'sqlserver', name: 'settings and transactions', shown: 'unused', code: 'create proc trim_log @most int, @wait int, «@spare» int, @tongue varchar(20) as begin set rowcount @most; set lock_timeout @wait; set language @tongue; print 1; end\ngo\ndeclare @few int, @name varchar(9); set rowcount @few; begin tran @name;\ngo' },
  { id: UNUSED, dialect: 'mariadb', name: 'loops and types', shown: 'unused', code: 'create procedure tidy() begin declare a type of shelf.id; declare «b» row type of shelf; for i in 1..9 do set a = i; end for; for «k» in 1..9 do select a; end for; end;' },
  { id: UNUSED, dialect: 'postgresql', name: 'a parameter with the name of its function', shown: 'unused', code: 'create function depth (depth int, most int, «few» int) returns int as $$ begin return depth.most; end $$ language plpgsql;\ncreate function depth (depth int, most int) returns int as $$ select depth.most $$ language sql;' },
  { id: UNUSED, dialect: 'oracle', name: 'the errors of FORALL', shown: 'unused', code: 'create or replace procedure keep_all is type t_ids is table of number; l_ids t_ids := t_ids(1, 2); l_bad number; l_at number; «l_no» number; begin forall i in 1 .. l_ids.count save exceptions insert into shelf values (l_ids(i)); exception when others then for k in 1 .. sql%bulk_exceptions.count loop l_at := k; l_bad := sql%bulk_exceptions(l_at).error_index; dbms_output.put_line(l_bad); end loop; end;\n/' },
  { id: UNUSED, dialect: 'oracle', name: 'the text of EXECUTE IMMEDIATE in a script', shown: 'unused', code: "declare l_shelf number := 1; «l_board» number; begin execute immediate 'begin tidy(l_shelf); end;'; end;\n/" }
]);

sqlInspectionCases('batches of SQL Server', [
  { id: UNUSED, dialect: 'sqlserver', name: 'a batch with more than the declaration', shown: 'unused', code: 'declare «@lost» int = 1; select 1 as a\ngo\nselect @lost as b\ngo' },
  { id: UNUSED, dialect: 'sqlserver', name: 'a function that has lost its BEGIN', code: 'create function twice(@a int) returns int as declare @x int; set @x = @a * 2; return @x\ngo' },
  { id: UNUSED, dialect: 'sqlserver', name: 'a procedure without a body', shown: 'unused', code: 'create proc p @a int as\ngo\ncreate proc q «@a» int as begin end\ngo' },
  { id: DEAD, dialect: 'sqlserver', name: 'a CREATE without GO before it', shown: 'unused', code: "create procedure p as print 'a'; return 1; «print 'b'»;\n«create table few (n int)»; «print 'c'»;\n«create function f() returns int as begin return 1; end»" },
  { id: UNUSED, dialect: 'sqlserver', name: 'a declaration alone', code: 'declare @kept int\ngo\nselect @kept as b\ngo' }
]);

sqlInspectionCases('dead code and missing results in odd forms', [
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'behind LEAVE', shown: 'unused', code: 'create procedure hop(n int) begin again: loop if n = 1 then leave again; «set @a = 1»; end if; set n = n + 1; end loop again; select n; end;' },
  { id: DEAD, dialect: 'postgresql', name: 'RETURN QUERY', shown: 'unused', code: 'create function few(n int, most text) returns setof int language plpgsql as $$ begin return; return query «select 1»; return query («select 1»); return next «n + 1»; return query «insert into shelf values (n) returning id»; return query execute «most» using n; «execute most using n»; «<<rows>> loop return next 1; end loop»; «return»; end $$;' },
  { id: DEAD, dialect: 'oracle', name: 'a condition that is half typed', shown: 'unused', code: 'create or replace procedure p (a number) is begin if a = then goto fin; end if; return; «tidy(a)»; <<fin>> null; end;\n/' },
  { id: DEAD, dialect: 'oracle', name: 'a jump behind a lost THEN', code: 'create or replace procedure p (a number) is begin if a = 1 goto fin; end if; return; tidy(a); <<fin>> null; end;\n/' },
  { id: RETURN, dialect: 'oracle', name: 'a handler', code: 'create or replace function price_of (n number) return number is begin return n; exception when no_data_found then «dbms_output.put_line(n)»; when others then raise; end;\n/' }
]);

sqlInspectionCases('cursors', [
  { id: CURSOR, dialect: ['mysql', 'mariadb'], name: 'no OPEN', shown: 'warning', code: 'create procedure p() begin declare x int; declare c cursor for select id from shelf; start transaction; fetch «c» into x; close c; commit; select x; end;' },
  { id: CURSOR, dialect: ['mysql', 'mariadb'], name: 'a semicolon is missing before OPEN', code: 'create procedure p() begin declare x int; declare c cursor for select id from shelf; start transaction\nopen c; fetch c into x; close c; commit; select x; end;' }
]);

sqlInspectionCases('triggers', [
  { id: ROWS, dialect: ['sqlite', 'mysql', 'mariadb'], name: 'rows', shown: 'warning', code: 'create trigger on_shelf after insert on shelf for each row begin insert into board values (new.id); insert into board values («old».id); end;' },
  { id: ROWS, dialect: 'oracle', name: 'a nested table has rows of its own', code: 'create or replace trigger on_boxes instead of insert on nested table boxes of shelf_view for each row begin insert into box values (:new.id, :old.id); end;\n/' }
]);

sqlInspectionCases('small things of MySQL', [
  { id: PATH, dialect: 'mysql', name: 'a text with N', shown: 'weak', code: "load data infile «N'~/shelf.csv'» into table shelf;" },
  { id: NESTED, dialect: ['mysql', 'mariadb'], name: 'a cursor over a nested union', shown: 'weak', code: 'create procedure fill() begin declare c cursor for (select id from shelf «union» select id from board); open c; close c; end;' },
  { id: RESOLVE, dialect: ['mysql', 'mariadb'], name: 'the settings of a dump', code: "/*!40101 SET @old_set = @@character_set_client */;\n/*!50503 SET character_set_client = utf8mb4 */;\nset sql_mode = ansi;" },
  { id: ROWS, dialect: ['mysql', 'mariadb'], name: 'a trigger of a dump', shown: 'warning', code: '/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER on_shelf BEFORE INSERT ON shelf FOR EACH ROW set new.id = «old».id */;' }
]);

const told = (id, dialect, text) => { const broken = [], found = inspectSql(text, { dialect, tools: { [id]: { on: true } }, log: line => broken.push(line) }); assert.deepEqual(broken, []); return found.map(({ start, end }) => text.slice(start, end)); };

// The original goes on with what it can guess of such a text. Here nothing is told of what the lost part may explain: a false warning at every key is worse than a missing one.
test('a name in a part that is not understood may be the variable', () => {
  assert.deepEqual(told(UNUSED, 'mysql', 'create procedure p(a int, b int, c int) begin if a > then set b = 1; end if; end;'), ['c']);
  assert.deepEqual(told(UNUSED, 'postgresql', 'create function f(a int, b int, c int) returns int language plpgsql as $$ begin if a > then return 1; end if; return b; end $$;'), ['c']);
  assert.deepEqual(told(UNUSED, 'oracle', 'create or replace procedure p (a number, b number, c number) is begin if a = then tidy(b); end if; end;\n/'), ['c']);
  assert.deepEqual(told(UNUSED, 'oracle', "declare a number; b number; c number; begin execute immediate 'begin tidy(a); end;' using ; tidy(b); end;\n/"), ['c']);
  assert.deepEqual(told(UNUSED, 'sqlserver', 'create proc p @a int, @c int as begin declare  int; declare @x int; select @x = max(id) from shelf where id = = @a; end'), ['@c']);
});

test('a jump that is half typed keeps the code behind it alive', () => {
  assert.deepEqual(told(DEAD, 'oracle', 'create or replace procedure p (a number) is begin if a = 1 then goto ; end if; return; <<fin>> null; end;\n/'), []);
  assert.deepEqual(told(DEAD, 'postgresql', 'create function f() returns int language plpgsql as $$ begin raise division_by_zero;  1; end $$;'), []);
});

test('a routine that has lost its BEGIN or its END', () => {
  const text = begin => `create procedure p(a int, b int) ${begin} declare x int; set x = a; select x; end;`; assert.deepEqual(told(UNUSED, 'mysql', text('begin')), ['b']); assert.deepEqual(told(UNUSED, 'mysql', text('')), []);
  assert.deepEqual(told(UNUSED, 'sqlserver', 'create function f(@a int) returns int as declare @x int; set @x = @a; return @x end\ngo'), []);
  // The END IF that is left over does not close the block, so that the rest of it is still read.
  const [routine, ...rest] = new SqlModel('create procedure p(a int) begin select 1; end if; select a; end;\nselect 2;', { dialect: 'mysql' }).statements; assert.equal(routine.tree.kind, 'create-routine'); assert.deepEqual(rest.map(({ tree }) => tree.kind), ['query']);
});

test('a routine that runs on into the next one', () => {
  // The first trigger has lost its END, so that it holds the second one.
  const rows = end => `create trigger a after insert on shelf for each row begin insert into board values (new.id); ${end};\ncreate trigger b after delete on shelf for each row insert into board values (old.id);${end ? '' : '\nend;'}`; for (const end of ['end', '']) assert.deepEqual(told(ROWS, 'mysql', rows(end)), []);
  const swallowed = end => `create procedure p(a int) begin select a; ${end};\ncreate procedure q(b int, c int) begin select b; end;${end ? '' : ' end;'}`; assert.deepEqual(told(UNUSED, 'mysql', swallowed('end')), ['c']); assert.deepEqual(told(UNUSED, 'mysql', swallowed('')), []);
});

test('the name of an argument in a call that is half typed', () => {
  const kit = comma => `create or replace package body kit as procedure tidy(most number, depth number) is begin null; end; procedure go is begin tidy(most => 1${comma} depth => 2); end; end;\n/`; for (const comma of [',', '']) assert.deepEqual(told(UNUSED, 'oracle', kit(comma)), []);
});

test('a handler without statements is no problem', () => {
  for (const end of ['end;\n/', '', 'when others then end;\n/']) assert.deepEqual(told(RETURN, 'oracle', `create or replace function f return number is begin return 1; exception when no_data_found then ${end}`), []);
});

test('versioned comments of MySQL are read, others stay comments', () => {
  const kinds = (dialect, text) => new SqlModel(text, { dialect }).statements.map(({ tree }) => tree?.kind);
  assert.deepEqual(kinds('mysql', '/*!40000 drop table shelf */;'), kinds('mysql', 'drop table shelf;')); assert.deepEqual(kinds('mariadb', '/*M!100401 drop table shelf */;'), kinds('mariadb', 'drop table shelf;'));
  assert.deepEqual(kinds('postgresql', '/*!40000 drop table shelf */ select 1;'), ['query']); assert.deepEqual(kinds('mysql', '/* drop table shelf */ select 1;'), ['query']);
  const text = '/*!40000 drop table shelf */;', { comments } = new SqlModel(text, { dialect: 'mysql' }); assert.deepEqual(comments.map(({ start, end }) => text.slice(start, end).trim()), ['/*!40000', '*/']);
});

test('forms that only PL/SQL or MariaDB have are understood', () => {
  const unread = (dialect, text) => { const model = new SqlModel(text, { dialect }); return model.all('unknown').length + model.statements.filter(({ tree }) => !tree).length; };
  assert.equal(unread('oracle', 'declare n number; begin n := sql%bulk_exceptions(1).error_index; n := sql%bulk_rowcount(2); end;\n/'), 0);
  assert.equal(unread('mariadb', 'create procedure p() begin declare a type of shelf.id; declare b row type of shelf; set a = b.id; end;'), 0);
});

test('many batches and declarations are looked at once', () => {
  const batches = Array.from({ length: 3000 }, (_, at) => `declare @v${at} int; select @v${at % 9} = 1;\ngo\n`).join(''), from = performance.now(); assert.equal(told(UNUSED, 'sqlserver', batches).length, 2991); assert.ok(performance.now() - from < 5000);
});
