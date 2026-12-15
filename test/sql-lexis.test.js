'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { driverText, words, unfilteredChange, describeStatement, parameters, parameterContext, withParameters, countRows } = require('../src/db/sql-lexis');
const { splitVisibleStatements } = require('../src/db/query-execution-settings');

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
  assert.deepEqual(context('insert into a(b) values (:v, :w)'), ['', '']);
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
