'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { driverText, words, unfilteredChange, describeStatement, parameters, parameterContext, withParameters, countRows } = require('../src/db/sql-lexis');
const { splitVisibleStatements } = require('../src/db/query-execution-settings');
const { LiveConsoleService } = require('../src/db/live/console-service');

const split = (dialect, text) => splitVisibleStatements(text, { dialect }).map(item => item.sql.replace(/\s+/gu, ' ').trim());

test('a semicolon inside quotes, comments and bodies does not end a statement', () => {
  assert.deepEqual(split('sqlite', "select ';', [a;b] -- c;\n from t; select `x;y`"), ["select ';', [a;b] -- c; from t;", 'select `x;y`']);
  assert.deepEqual(split('sqlite', 'create trigger a after insert on t begin update t set x = case when 1 then 2 end; delete from q; end; select 1'),
    ['create trigger a after insert on t begin update t set x = case when 1 then 2 end; delete from q; end;', 'select 1']);
  assert.deepEqual(split('postgresql', "create function f() returns int as $b$ begin return 1; end $b$ language plpgsql; select E'a\\';b'; /* a /* b; */ ; */ select 2"),
    ['create function f() returns int as $b$ begin return 1; end $b$ language plpgsql;', "select E'a\\';b';", '/* a /* b; */ ; */ select 2']);
  assert.equal(split('h2', 'create alias f as $$ int f() { return 1; } $$; select 1').length, 2);
  assert.equal(split('firebird', 'create procedure p returns(a int) as begin a = 1; suspend; end; select 1 from rdb$database').length, 2);
});

test('transactions are statements and not bodies', () => {
  assert.deepEqual(split('postgresql', 'begin; insert into t values (1); commit;'), ['begin;', 'insert into t values (1);', 'commit;']);
  assert.deepEqual(split('sqlserver', 'begin tran; select 1; commit;'), ['begin tran;', 'select 1;', 'commit;']);
});

test('Oracle programs end at their END or at a slash, SQL Server batches at GO', () => {
  const oracle = split('oracle', "create or replace procedure p is n number; begin if n > 1 then n := 2; end if; end p;\n/\nselect q'[it's; ok]' from dual;\nbegin null; end;\nselect 1 from dual\n/\n");
  assert.equal(oracle.length, 4);
  assert.match(oracle[0], /end p;$/u);
  assert.equal(oracle[1], "select q'[it's; ok]' from dual;");
  const server = split('sqlserver', 'create procedure p as select 1; select 2\ngo\nselect 3; select 4');
  assert.deepEqual(server, ['create procedure p as select 1; select 2', 'select 3;', 'select 4']);
});

/** Each text holds the statements that are joined to make it, one in a line. */
const apart = (dialect, ...statements) => assert.deepEqual(splitVisibleStatements(statements.join('\n'), { dialect, noBackslashEscapes: false }).map(item => item.sql), statements, dialect);

test('only the kind of the object a statement creates or changes gives it a body', () => {
  // A column, an index, a type or a trigger that is switched off has the word further on.
  for (const dialect of ['mysql', 'mariadb', 'sqlserver', 'oracle', 'postgresql', 'sqlite', 'firebird', 'generic']) {
    apart(dialect, 'create table calendar (id int, event varchar(20));', 'delete from calendar;');
    apart(dialect, 'create index ix_event on event (id);', 'delete from event;');
    apart(dialect, 'create table job (id int, function varchar(20), procedure int, package int);', 'drop table job;');
    apart(dialect, 'alter table job disable trigger audit;', 'delete from job;', 'select 1;');
    apart(dialect, 'alter table job add function int;', 'select 1;');
  }
  apart('mysql', 'create table meeting (id int, event varchar(20), begin datetime);', 'select 1;');
  apart('sqlserver', "create event notification told on server for create_database to service 'a', 'b';", 'select 1;');
  apart('oracle', 'create type spot as object (id number, member function area return number);', 'select type body from spot;', 'select 1 from dual;');
  // ALTER has no body in Oracle, so its driver gets no semicolon either.
  apart('oracle', 'alter trigger audit disable;', 'alter procedure tidy compile;', 'alter package tools compile body;', 'select 1 from dual;');
  assert.equal(driverText('alter trigger audit disable;', 'oracle'), 'alter trigger audit disable');
  assert.equal(driverText('create procedure p is begin null; end;', 'oracle'), 'create procedure p is begin null; end;');
  // What may stand before the kind.
  const body = 'begin select 1; select 2; end;';
  for (const head of ['create definer=`root`@`localhost` procedure p()', 'create definer = root@localhost procedure p()', 'create definer=current_user() event e on schedule every 1 day do',
    "alter definer='a'@'%' event e do", 'create or replace definer=root@localhost aggregate function f(n int) returns int']) apart('mariadb', `${head} ${body}`, 'select 3;');
  apart('mysql', 'create definer=root@localhost sql security definer view v as select event from t;', 'select 1;');
  apart('sqlite', 'create temp trigger if not exists t after insert on a begin update a set n = 1; select 2; end;', 'select 1;');
  apart('postgresql', 'create or replace function f() returns int begin atomic select 1; select 2; end;', 'select 1;');
});

test('a body ends at its own END: what stands behind a semicolon or a comma does not belong to the END before it', () => {
  apart('mysql', 'create procedure p() begin begin select 0; end; if 1 then select 1; end if; end;', 'select 1;', 'select 2;');
  apart('mysql', 'create procedure p() begin declare exit handler for sqlexception begin select 0; end; while 1 do select 1; end while; end;', 'select 1;');
  apart('mysql', 'create procedure p() begin repeat set @n = 1; until 1 end /* so */ repeat; again: loop leave again; end loop again; end;', 'select 1;');
  apart('mysql', 'create procedure p(n int) begin case n when 1 then if n then select 1; end if; else select 2; end case; end;', 'select 1;');
  apart('mysql', 'create procedure p() begin select case when 1 then 1 end, case when 2 then 2 end; select 3; end;', 'select 1;');
  apart('mysql', 'create procedure p() begin select id from t where id = case when 1 then 2 end for update; select 3; end;', 'select 1;');
  apart('oracle', 'begin begin null; end; if 1 = 1 then null; end if; end;', 'select 1 from dual;');
  // A variable, a bind or a column may be called like a word of a block.
  apart('mysql', 'create procedure p() begin set @end = 1; select @end, t.begin from t; end;', 'select 1;');
  apart('sqlserver', 'declare @begin date = getdate();', 'select t.begin from #end t;', 'select 1;');
  apart('sqlserver', 'if 1 = 1 begin declare @end date; select @end; end;', 'delete from orders;');
  apart('sqlserver', 'select * from t where d > :begin;', 'delete from orders;');
  apart('oracle', 'create trigger t before insert on box for each row begin select :old.end into n from dual; end;', 'select 1 from dual;');
  apart('mysql', 'create procedure p() l:begin select 1; end l;', 'select 1;');
  // So may a part of a name in other letters.
  apart('sqlserver', 'select begin시각, 시각begin from t;', 'delete from t;');
  apart('mysql', 'create procedure p() begin select 시각end, end시각 from t; end;', 'select 1;');
});

test('a # begins a comment only where the dialect has it: elsewhere it belongs to a name or is an operator', () => {
  apart('sqlserver', 'select * into #kept from orders;', 'select * from #kept;', 'delete from orders;');
  apart('oracle', 'select sid, serial# from v$session;', 'select 1 from dual;');
  apart('postgresql', "select doc #>> '{a,b}' from t;", 'select 1;');
  apart('mysql', 'select 1 # not; yet\n;', 'select 2;');
  apart('clickhouse', 'select 1 # not; yet\n;', 'select 2;');
});

test('SQL Server and Firebird have no END IF: an IF behind an END is the next statement', () => {
  apart('sqlserver', "if @a = 1 begin print 'x' end\nif @b = 1 begin print 'y' end;", 'delete from orders;');
  apart('sqlserver', "while @a = 1 begin print 'x'; end\nwhile @b = 1 begin print 'y' end\nselect 1;", 'delete from orders;');
  apart('sqlserver', 'if 1 = 1 begin begin tran; select 1; commit; end;', 'begin transaction;', 'select 2;', 'commit;');
  apart('sqlserver', "begin dialog conversation @h from service a to service 'b';", 'end conversation @h;', 'if 1 = 1 begin end conversation @h; select 1; end;', 'select 2;');
  apart('sqlserver', 'begin try select 1; end try begin catch select 2; end catch;', 'select 3;');
  apart('firebird', 'create procedure p as begin if (1 = 1) then begin suspend; end if (2 = 2) then begin suspend; end end;', 'select 1 from rdb$database;');
  apart('firebird', 'alter trigger t inactive;', 'create procedure p as declare variable n int; begin n = 1; end;', 'select 1 from rdb$database;');
  apart('firebird', 'create package k as begin procedure a; end;', 'create package body k as begin procedure a as begin suspend; end end;', 'select 1 from rdb$database;');
  apart('firebird', 'create procedure p as begin execute procedure q(cast(1 as int)); end;', 'select 1 from rdb$database;');
});

test('an Oracle program ends when each routine in it and its own statements had their END', () => {
  const next = 'select 1 from dual;';
  apart('oracle', 'create procedure p is procedure q is begin null; end; begin q; end;', next);
  apart('oracle', 'declare n number; function f(a number default cast(1 as number)) return number is begin return 1; end; begin n := f; end;', next);
  apart('oracle', 'create package k is n number; procedure q; function f return number; end k;', next);
  apart('oracle', 'create or replace editionable package body k as n number; procedure q is begin null; end q; begin n := 1; end k;', next);
  apart('oracle', 'create or replace type body spot as member function area return number is begin return 1; end; end;', next);
  apart('oracle', 'create trigger t for insert on box compound trigger n number; before statement is begin n := 0; end before statement; after statement is begin n := 1; end after statement; end t;', next);
  apart('oracle', 'create trigger t before insert on box for each row declare n number; begin n := 1; end;', next);
  // A block in a declared routine, or in what a package does first, is not the one the program waits for.
  apart('oracle', 'create procedure p is procedure q is begin begin null; exception when others then null; end; end; begin q; end;', next);
  apart('oracle', 'create trigger t before insert on box for each row declare function f return number is begin if 1 = 1 then begin null; end; end if; return 1; end; begin begin null; end; end;', next);
  apart('oracle', 'create package body k as procedure q is begin begin null; end; end; begin begin q; end; if 1 = 1 then begin q; end; end if; end k;', next);
  apart('oracle', 'begin declare procedure q is begin begin null; end; end; n number; begin q; end; end;', next);
  apart('oracle', 'create procedure p is begin select function as f, procedure as g into a, b from t; end;', next);
  // A routine that is written elsewhere has no BEGIN.
  apart('oracle', "create procedure p as language java name 'a.b()';", 'create function top2(n number) return number parallel_enable aggregate using top_impl;', next);
  apart('mariadb', 'create package body k as procedure q is begin select 1; end; begin set @a = 1; end;', 'select 1;');
  apart('mariadb', 'create package body k as procedure q() begin begin select 1; end; end; begin begin set @a = 1; end; end;', 'select 1;');
  // A script as a tool writes it: each program with its slash, and the lines that compile it.
  const script = require('node:fs').readFileSync(require('node:path').join(__dirname, 'fixtures/oracle-probe-runtime.sql'), 'utf8').replace(/\r\n/gu, '\n');
  const found = splitVisibleStatements(script, { dialect: 'oracle' }).map(item => item.sql), count = pattern => script.match(pattern).length;
  assert.equal(found.length, 1 + count(/^\/$/gmu) + count(/^ALTER .*;$/gmu));
  assert.deepEqual(found.filter(sql => !/^(?:CREATE|ALTER|DECLARE)\b/u.test(sql)), []);
});

test('a body that no CREATE … BEGIN introduces is one statement in its own dialect', () => {
  const again = 'select 3;';
  for (const head of ['', 'create procedure p() ', 'create trigger t before insert on box for each row ']) for (const body of [
    'if new.n > 1 then set new.n = 1; end if;', "if exists(select 1) then set @a = if(1, 2, 3); elseif 2 then set @a = repeat('x', 3); else set @a = 1; end if;",
    'while @a do set @a = 0; end while;', 'repeat set @a = 1; until @a end repeat;', 'l: loop if @a then leave l; end if; set @a = 1; end loop l;', 'l: begin select 1; end l;',
    'case @a when 1 then select 1; select 2; else begin end; end case;', 'if 1 then case when 1 then select 1; end case; while 0 do if 1 then select 2; end if; end while; end if;'
  ]) apart('mariadb', head + body, again);
  apart('mariadb', 'begin not atomic select 1; select 2; end;', again);
  apart('mariadb', 'begin /* so */ not atomic declare n int default 1; if n then select 1; end if; while 0 do select 2; end while; end;', again);
  apart('mariadb', 'for i in 1..3 do select i; end for;', 'create procedure p() for r in (select n from t) do select r.n; end for;', again);
  apart('mysql', 'create procedure p(n int) case n when 1 then select 1; else select 2; end case;', 'create definer=a@b event e on schedule every 1 day do if 1 then select 1; end if;', again);
  apart('firebird', 'execute block as begin insert into t values (1); insert into t values (2); end;', 'select 1 from rdb$database;');
  apart('firebird', 'execute block (n int = 1) returns (x int) as declare variable y int; declare z cursor for (select 1 from t); begin y = 1; if (y = 1) then begin x = 1; suspend; end end;', 'select 1 from rdb$database;');
  apart('oracle', '<<outer>> begin null; null; end;', '<<outer>>\ndeclare n number; begin <<inner>> begin n := 1; end inner; end outer;', '<<a>> <<b>> begin null; end;', 'select 1 from dual;');
  apart('oracle', 'with function f(n number) return number is begin return n + 1; end; procedure q is begin null; end; select f(1) from dual;', 'select 1 from dual;');
  apart('postgresql', 'create rule r as on insert to t do also (insert into a values (1); insert into b values (2));', 'create rule s as on delete to t do instead nothing;', again);
  // The block keeps its semicolon for the driver, the query with a function does not.
  assert.equal(driverText('<<outer>> begin null; end;', 'oracle'), '<<outer>> begin null; end;');
  assert.equal(driverText('with function f return number is begin return 1; end; select f from dual;', 'oracle'), 'with function f return number is begin return 1; end; select f from dual');
  assert.equal(driverText('execute block as begin suspend; end;', 'firebird'), 'execute block as begin suspend; end');
});

test('the same words where they begin no body end nothing later than their semicolon', () => {
  // A transaction, and what a console writes after it.
  for (const dialect of ['mysql', 'mariadb', 'sqlite', 'postgresql', 'generic']) apart(dialect, 'begin;', 'delete from t;', 'commit;', 'begin work;', 'rollback;');
  for (const dialect of ['mysql', 'mariadb']) {
    apart(dialect, "select if(a, 1, 2), repeat('x', 3) from t;", 'insert into t (a) values (if(1, 2, 3));', 'select case when 1 then 2 end from t;', 'select a from t for update;', 'select 1;');
    apart(dialect, 'create table if not exists t (a int);', 'drop procedure if exists p;', 'drop table if exists t;', 'select 1;');
    apart(dialect, 'create procedure if not exists p() select 1;', 'create procedure p() select if(1, 2, 3), case when 1 then 2 end;', 'select 1;');
    apart(dialect, 'create trigger t before insert on box for each row set new.n = if(new.n is null, 1, new.n);', 'select 1;');
    apart(dialect, 'insert into t select a from b on duplicate key update n = 1;', 'flush tables;', 'set @a = case when 1 in (1, 2) then 1 end;', 'select 1;');
  }
  apart('firebird', 'execute procedure p(1);', 'select block from t;', 'select 1 from rdb$database;');
  apart('oracle', 'with function as (select 1 a from dual) select a from function;', 'select 1 from dual;');
  apart('oracle', 'with x as (select 1 a from dual) select a from x where a << 2;', 'select 1 from dual;');
  apart('postgresql', 'execute block(1);', 'select rule from t;', 'alter rule r on t rename to s;', 'drop rule s on t;', 'select 1;');
  // Where the dialect has no such body its words are read as before.
  apart('postgresql', 'execute block;', 'select 1;');
  apart('generic', 'if 1 then select 1;', 'end if;');
});

test('a driver gets no closing semicolon, an Oracle program keeps its own', () => {
  assert.equal(driverText('select 1 ; -- done;', 'h2'), 'select 1');
  assert.equal(driverText("select ';'", 'h2'), "select ';'");
  assert.equal(driverText('begin null; end;', 'oracle'), 'begin null; end;');
  assert.equal(driverText('select 1 from dual;', 'oracle'), 'select 1 from dual');
});

test('an UPDATE or DELETE without a WHERE of its own is found', () => {
  assert.equal(unfilteredChange('update t set a = (select 1 where 1 = 1)', 'postgresql').hasWhere, false);
  assert.equal(unfilteredChange('delete from t where id = 1', 'h2').hasWhere, true);
  assert.equal(unfilteredChange('with x as (select 1 where 1) delete from t', 'sqlite').command, 'DELETE');
  assert.equal(unfilteredChange('select 1', 'sqlite'), undefined);
  assert.equal(unfilteredChange("-- delete from t\nselect 'update t'", 'sqlite'), undefined);
});

test('in SQL Server every change of a text is looked at, since no semicolon has to stand between two of them', () => {
  const asks = (sql, at) => { const found = unfilteredChange(sql, 'sqlserver'); assert.deepEqual([found?.hasWhere, sql.slice(found?.start, found?.end)], [false, sql.slice(at, at + 6)], sql); };
  for (const [before, change] of [['select 1\n', 'delete from orders'], ['select a from t ', 'delete orders'], ['select a from t as x\n', 'delete from orders'], ['delete from a where id = 1\n', 'delete from orders'],
    ['set nocount on\n', 'delete orders'], ['declare @n int = 1\n', 'update orders set n = @n'], ['if exists (select 1 from a)\n  ', 'update top (5) orders set n = 1'], ['if 1 = 1 select 1 else ', 'delete from orders'],
    ['begin tran\n', 'delete from [orders]\ncommit'], ['with old as (select * from orders where n = 1)\n', 'delete from old'], ["print 'x' /* so */ ", 'delete /* all */ from orders'], ['again: ', 'delete from orders\ngoto again'], ['again:', 'delete from orders'],
    ['select 1;\n', 'update "orders" set n = 1'], ['insert into a (b) values (1)\n', 'delete from #kept'], ['', 'delete from orders\nselect * from a where id = 1'], ['', 'update statistics set n = 1'],
    // A name in letters other than a to z, with the statement behind it.
    ['select * from 고객\n', 'delete from 주문'], ['select a as 값/* so */', 'delete from orders'], ['', 'delete from 주문\nselect * from 고객 where id = 1']]) asks(before + change, before.length);
  const none = sql => assert.equal(unfilteredChange(sql, 'sqlserver'), undefined, sql);
  // A name, a part of another statement, a right, and what a routine will do when it is called.
  for (const sql of ['select id,\n  delete,\n  name from t', 'select [delete], "update" from t', 'select t.delete from t', 'select * from a where @update = 1 and :delete = 1', 'select 1 from #delete',
    'create table a (id int references b (id)\n  on\n  delete cascade\n  on update set null)', 'alter table a add constraint f foreign key (x) references b (y)\n  on delete no action\n  on update cascade',
    'merge a using b on a.id = b.id\nwhen matched then\n  update set n = 1\nwhen not matched by source then\n  delete;', 'create trigger t on a for insert,\n  update,\n  delete as\ndelete from orders', 'create or alter procedure p as\ndelete from orders',
    'grant select,\n  delete, update on a to b\ngrant update on a to b', 'deny delete on a to b', "select 'x\ndelete from orders'", '-- so\n/*\ndelete from orders */ select 1', 'update statistics orders\nselect 1',
    'declare c cursor for select a from b\nfor update\nopen c', 'select 주문delete from t', 'select geography::delete from t', 'select 1']) none(sql);
  for (const sql of ['update a set n = 1 where id = 1\ndelete from b where id = 2', 'select 1 delete from orders where id = 1', 'delete a from a join b on a.id = b.id where b.n = 1',
    'delete from 주문 where id = 1', 'update orders set n = 값 where id = 1', 'select 이름 from 고객 delete from 주문 where id = 1']) assert.equal(unfilteredChange(sql, 'sqlserver').hasWhere, true, sql);
  // The others have a semicolon between two statements, and their text holds one.
  assert.equal(unfilteredChange('select 1\ndelete from orders', 'postgresql'), undefined);
  assert.equal(describeStatement('select 1\ndelete from orders', 'sqlserver').unboundedDml.command, 'DELETE');
});

test('a SQL Server console sends no text with such a change before it was agreed to', async () => {
  const sent = [], state = { open: true, catalog: 'shop', schema: 'dbo', inTransaction: false, isolation: 'READ_COMMITTED' };
  const service = new LiveConsoleService({ engine: 'sqlserver', dialect: 'sqlserver', switches: 'catalog', close: async () => {}, connect: async () => ({ state: () => state, closed: () => false, onLost() {}, close: async () => {}, run: async text => { sent.push(text); return { results: [{ updated: 1 }] }; } }) });
  await service.openSession('a', { readOnly: false });
  for (const [sql, command] of [['select 1\ndelete from orders', 'DELETE'], ['update a set n = 1 where id = 1\nupdate a set n = 2', 'UPDATE']]) {
    await assert.rejects(service.query(sql, { sessionId: 'a' }), { code: 'ROCKETBRAIN_UNBOUNDED_DML', message: `Review the ${command} without an outer WHERE clause before running it.` });
    assert.deepEqual(sent.splice(0), []);
    await service.query(sql, { sessionId: 'a', allowUnboundedDml: true });
    assert.deepEqual(sent.splice(0), [sql]);
  }
  await service.query('select id, delete from t', { sessionId: 'a' });
  assert.equal(sent.length, 1);
  await service.dispose();
});

test('placeholders are found outside quotes, and their values go in as they were typed', () => {
  assert.deepEqual(parameters("select :a, '?', x::int, ?, a ?| b, ':no', :b_1 where t = ?", 'postgresql').map(item => item.key), ['a', '1', 'b_1', '2']);
  const given = { a: '5', b: "'it''s'", c: null };
  assert.equal(withParameters("select :a, :b, :c, ':a'", 'postgresql', item => given[item.key]), "select 5, 'it''s', NULL, ':a'");
  assert.equal(withParameters('select * from box where label = :name', 'sqlite', () => 'keep'), 'select * from box where label = keep');
});

test('the context of a placeholder is the expression around it', () => {
  const context = (sql, dialect = 'mysql') => parameters(sql, dialect).map(item => parameterContext(sql, item, dialect));
  assert.deepEqual(context('select * from box where label = :name'), ['label = _']);
  assert.deepEqual(context('select * from t where a = ?\n  and b >  ? + 1 order by c'), ['a = _', 'b > _ + 1']);
  assert.deepEqual(context('insert into a(b) values (:v, :w)'), ['(_, :w)', '(:v, _)'], 'one of several values is shown among the others');
  assert.deepEqual(context('insert into a(b) values (:v)'), ['']);
});

test('a console knows of a statement only whether it may write and what it changes without a WHERE', () => {
  assert.deepEqual(describeStatement('select 1', 'mysql'), { sql: 'select 1', first: 'SELECT', mayWrite: false });
  assert.equal(describeStatement("call refill('a')", 'mysql').mayWrite, true);
  assert.equal(describeStatement('-- note\nuse shop', 'mysql').first, 'USE');
  assert.equal(describeStatement('delete from box', 'mysql').unboundedDml.command, 'DELETE');
  assert.equal(describeStatement('delete from box where id = 1', 'mysql').unboundedDml, undefined);
});

test('Count Rows wraps queries only', () => {
  assert.equal(countRows('select a from t order by a;', 'sqlserver'), 'SELECT COUNT(*) FROM (select a from t) t');
  assert.equal(countRows('select a from t order by a limit 3', 'sqlite'), 'SELECT COUNT(*) FROM (select a from t order by a limit 3) t');
  assert.equal(countRows('select a into b from t', 'postgresql'), null);
  assert.equal(countRows('delete from t', 'sqlite'), null);
  assert.deepEqual(words('select (a) b', 'h2').map(item => [item.word, item.depth]), [['SELECT', 0], ['A', 1], ['B', 0]]);
});
