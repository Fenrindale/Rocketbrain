'use strict';

const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations were seen in the original DataGrip.

const UNUSED = 'SqlUnusedVariableInspection';

sqlInspectionCases('variables, parameters and cursors that nothing uses', [
  { id: UNUSED, dialect: 'sqlserver', name: 'the kinds of them', shown: 'unused', code: `create table box (n int, m int);
go
create procedure p1 @a int, «@b» int = 1, «@c» int output, «@d» int = 2 output as begin declare «@x» int, «@y» int = 1, @z int; declare «@t» table (n int); declare «c1» cursor for select n from box; declare «@c2» cursor; set @z = 2; select @a = 1; end;` },
  { id: UNUSED, dialect: 'oracle', name: 'the kinds of them', shown: 'unused', code: `create or replace procedure p1 («a» in number, «b» in number default 1, «c» out number, «d» in out number) is «x» number; y number := 1; «z» constant number := 2; cursor «c1» is select 1 as a from dual; cursor «c2» (k number) is select 1 as a from dual; e exception; type t is record (a number); «r» t; subtype s is number; pragma exception_init(e, -1); begin for «i» in 1..2 loop null; end loop; for «j» in (select 1 as a from dual) loop null; end loop; y := 2; end;
/` },
  { id: UNUSED, dialect: 'postgresql', name: 'the kinds of them', shown: 'unused', code: 'create function f1(a int, «b» int default 1, out c int, inout «d» int, «int») returns record as $$ declare «x» int; y int := 1; «z» constant int := 2; «c1» cursor for select 1 as a; «c2» cursor (k int) for select 1 as a; r record; «al» alias for $1; begin for «i» in 1..2 loop null; end loop; for r in select 1 as a loop null; end loop; y := 2; end; $$ language plpgsql;' },
  { id: UNUSED, dialect: ['mysql', 'mariadb'], name: 'the kinds of them', shown: 'unused', code: "create procedure p1(«a» int, in «b» int, out «c» int, inout «d» int) begin declare «x» int; declare y, «w» int default 1; declare «c1» cursor for select 1 as a; declare e condition for sqlstate '42S02'; declare continue handler for not found set y = 1; set y = 2; end;" },
  { id: UNUSED, dialect: 'h2', name: 'a variable of the session', shown: 'unused', code: 'set «@x» = 1; set «@x» = 2;' },
  { id: UNUSED, dialect: 'h2', name: 'letters', shown: 'unused', code: 'set @x = 1; select @X; set «@Y» 2;' },
  { id: UNUSED, dialect: 'h2', name: 'read before it is set', code: 'select @x; set @x = 1; select @k; insert into t values (@k); set @k = 1;' },
  { id: UNUSED, dialect: 'h2', name: 'set in an expression', shown: 'unused', code: 'set @x = (select 1); set «@y» = @x; set «@a» = 1, @b = 2;' },
  { id: UNUSED, dialect: ['mysql', 'mariadb'], name: 'variables of the session are for others', code: 'set @x = 1; set x = 1; set @y := 2; create procedure p1() begin set @z = 1; end;' }
]);
sqlInspectionCases('the uses: Oracle', [
  { id: UNUSED, dialect: 'oracle', name: 'loops and the heads of routines', shown: 'unused', code: `create table item (id number, price number); create or replace procedure p1 is k number; begin for id in (select id from item) loop null; end loop; for «price» in (select id from item) loop null; end loop; for «i» in 1..k loop null; end loop; for k in 1..k loop null; end loop; for id in (select 1 from item where id = 1) loop null; end loop; for «id» in (select item.id from item) loop null; end loop; for item in (select id from item) loop null; end loop; for «a» in (select 1 as a from dual) loop null; end loop; for «i» in reverse 1..2 loop null; end loop; for j in 1..2 loop dbms_output.put_line(j); end loop; forall «q» in 1..2 insert into item values (1, 2); forall q in 1..2 insert into item values (q, 2); end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'packages and routines in each other', shown: 'unused', code: `create or replace package k1 is a number; cursor c1 is select 1 as x from dual; procedure p(q number); function f(z number) return number; end;
/
create or replace package body k1 is «b» number; cursor «c2» is select 1 as x from dual; e exception; type t is record (x number); procedure p(«q» number) is «l» number; procedure i(«w» number) is begin null; end; begin null; end; function f(«z» number) return number is begin return 1; end; procedure o(v number); procedure o(«v» number) is begin null; end; begin null; end;
/
declare «x» number; y number; procedure p(«z» number) is begin y := 1; end; begin null; exception when others then declare «w» number; begin null; end; end;
/
create or replace trigger t1 before insert on item for each row declare «x» number; begin null; end;
/
create or replace function f1 (n number) return number is language java name 'a.b()';
/
create or replace type tt as object (x number, member function f(a number) return number);
/
create or replace type body tt as member function f(«a» number) return number is «b» number; begin return 1; end; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'a table with the name counts', shown: 'unused', code: `create table item (id number, price number); create or replace procedure p1 (item number, «id» number, «price» varchar2, «dual» number) is begin insert into item (id) values (1); for r in (select r.price from item r) loop null; end loop; end;
/
create or replace procedure p2 (item number, other number) is x number; begin select 1 into x from item; select 1 into x from other; end;
/
create or replace procedure p3 (item number, other number) is begin update item set id = 1; delete from other; end;
/
create or replace procedure p4 (item number, other number) is begin insert into other values (1); insert into item values (1, 2); end;
/
create or replace procedure p5 (item number, other number) is «item2» item%rowtype; «other2» other.x%type; begin null; end;
/
create or replace procedure p6 (item number, a number) is begin delete from item a where a.id = 1; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'records', shown: 'unused', code: `create table item (id number, price number); create or replace procedure p1 («id» number, «q» number) is type t is record (x number, y number); r t; s t; v number; w number; type l is table of number index by pls_integer; a l; b l; n number; e1 exception; begin r.x := 1; s := null; a(1) := 2; b.delete; select count(*) into n from item; <<lp>> for i in 1..2 loop exit lp when lp.i = 1; end loop; open c for select 1 from dual; execute immediate 'x' into v using w; end;
/
create or replace procedure p2 (id number, q number, z varchar2) is begin p2(id => 1, q => 2); p1(id, 1); update item set price = p2.q; insert into item (id) values (z); end p2;
/
create or replace procedure p3 (a number, «b» number) is procedure n(a number) is begin a := 1; end; begin n(b => 1); end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'EXECUTE IMMEDIATE', shown: 'unused', code: `create or replace procedure p1 (n number, «m» number, k number) is x number; begin execute immediate 'select n from dual' into x; execute immediate 'begin p2(:m); end;' using 1; dbms_output.put_line('k'); execute immediate 'begin select k into x from dual; end;'; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'labels', shown: 'unused', code: `create or replace procedure p1 is k number; begin <<a>> for i in 1..2 loop <<b>> for «i» in 1..2 loop k := a.i; end loop b; end loop a; <<c>> declare z number; «w» number; begin c.z := 1; end; k := p1.k; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'RETURNING', shown: 'unused', code: `create table item (id number, price number, a number, b number); create or replace procedure p1 (x number, y number, «id» number, «a» number, «b» number) is begin insert into item (price) values (1) returning id into x; update item set price = 1 returning a into y; delete from item returning price into b; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'a column of the changed table hides a variable', shown: 'unused', code: `create table item (id number, price number, a number, b number); create procedure f1(«id» number, «a» number, «b» number) is begin update item set price = id; end;
/
create procedure f2(«id» number, «a» number, «b» number) is begin update item set price = 1 where id = a + 1; end;
/
create procedure f3(«id» number, a number, b number) is begin update item set price = (select max(q.id) from item q where q.a = b) where a in (select a from item); end;
/
create procedure f7(«id» number, «a» number, «b» number) is begin merge into item q using item r on (q.id = r.id and a = 1) when matched then update set price = b; end;
/
create procedure f9(«id» number, «a» number, b number) is begin insert into item values (id, a, 1, 2); delete from item where b = 1; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'changes with other tables', shown: 'unused', code: `create table item (id number, price number, a number, b number); create table box (n number, m number, a number); create procedure p1(«b» number, m number, a number) is begin update item i set (price, id) = (select m, a from box) where b = 1; end;
/
create procedure p2(«b» number, m number, a number) is begin insert into item (id) select m from box where a = 1; end;
/
create procedure p3(«b» number, m number, a number) is begin merge into item q using (select m from box where a = 1) r on (q.id = r.m) when matched then update set price = 1 where b = 1; end;
/
create procedure p4(b number, m number, a number) is begin delete item where b = 1 and a in (select m from box); end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'named arguments', shown: 'unused', code: `create or replace procedure p1 («id» number, «q» number) is begin null; end;
/
create or replace procedure p2 is begin p1(id => 1, q => 2); end;
/
begin p1(id => 1, q => 2); end;
/
create or replace package body k1 is procedure a1 (id number, q number) is begin null; end; procedure a2 is begin a1(id => 1, q => 2); a1(1, 2); end; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'CURRENT OF', code: 'create procedure p1 as declare c cursor for select 1 as a; delete from box where current of c;' },
  { id: UNUSED, dialect: 'oracle', name: 'forms of one routine', shown: 'unused', code: `create or replace package body k1 as procedure aa(«m» varchar2) is begin null; end; procedure aa(«m» varchar2, «n» number) is begin null; end; procedure bb(«m» varchar2) is begin null; end; procedure log(«m» varchar2) is begin null; end; end;
/
create or replace package body k2 as procedure aa(«m» varchar2) is «x» number; begin null; end; procedure aa(m varchar2, «n» number) is «x» number; begin aa(m); end; function cc(«m» varchar2) return number is begin return 1; end; function cc(«n» number) return number is begin return 1; end; end;
/
create or replace package body k3 as procedure log(«m» varchar2) is «x» number; begin null; end; end;
/
create or replace procedure log(«m» varchar2) is «x» number; begin null; end;
/
declare procedure aa(«m» varchar2) is begin null; end; procedure aa(«m» varchar2, «n» number) is begin null; end; procedure log(«m» varchar2) is begin null; end; procedure dd(«o» varchar2) is begin null; end; begin null; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'a named argument names the parameter of every form', shown: 'unused', code: `create or replace package body k1 as procedure aa(m varchar2) is begin null; end; procedure aa(m varchar2, «n» number) is begin null; end; procedure aa(«o» varchar2, «n» number) is begin null; end; procedure cc is begin aa(m => 1); end; end;
/
create or replace package body k2 as procedure aa(m varchar2) is begin null; end; procedure aa(m varchar2, n number) is begin null; end; procedure aa(«o» varchar2, n number) is begin null; end; procedure cc is begin aa(m => 1, n => 2); end; end;
/
create or replace package body k3 as procedure aa(m varchar2) is begin null; end; procedure aa(m varchar2, n number) is begin null; end; procedure cc is begin k3.aa(m => 1, n => 2); aa(1, 2); end; end;
/
create or replace package body k4 as procedure aa(m varchar2) is begin null; end; procedure cc is begin k4.aa(m => 1); end; end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'named arguments from outside a package', shown: 'unused', code: `create or replace package k1 as procedure aa(m varchar2, n number); end;
/
create or replace package body k1 as procedure aa(«m» varchar2, «n» number) is begin null; end; procedure bb(«m» varchar2, «n» number) is begin null; end; end;
/
begin k1.aa(m => 1, n => 2); k1.bb(m => 1, n => 2); end;
/
create or replace package body k2 as procedure cc(«m» varchar2, «n» number) is begin null; end; procedure dd is begin k1.aa(m => 1, n => 1); bb(m => 1, n => 1); end; end;
/
begin k2.cc(m => 1, n => 2); cc(m => 1); end;
/` },
  { id: UNUSED, dialect: 'oracle', name: 'named arguments of local routines', shown: 'unused', code: `create or replace procedure bb(«m» varchar2, «n» number) is procedure aa(m varchar2, «n» number) is begin null; end; procedure aa(«n» number) is begin null; end; begin aa(m => 1); end;
/
create or replace procedure cc(m varchar2, «n» number) is begin cc(m => 1); end;
/
create or replace package body k2 as procedure cc(«m» varchar2, «n» number) is procedure aa(m varchar2, «n» number) is begin null; end; procedure dd(m varchar2, «n» number) is begin dd(m => 1); end; begin aa(m => 1); end; procedure cc(q varchar2) is begin cc(q => 1); end; end;
/` }
]);
sqlInspectionCases('the uses: PostgreSQL', [
  { id: UNUSED, dialect: 'postgresql', name: 'loops, aliases, arguments', shown: 'unused', code: `create function f1(int, text, «a» int, «"B"» int, variadic «c» int[]) returns void as $$ <<outer_one>> declare x int; «y» alias for $2; z record; r record; "Q" int; arr int[]; cur cursor (k int) for select 1; «cc» refcursor; «n1» constant text := 'a'; begin for «i» in 1..2 loop null; end loop; for z in select 1 as a loop null; end loop; for i in reverse 2..1 by 1 loop raise notice '%', i; end loop; foreach x in array arr loop null; end loop; for r in execute 'select 1' loop null; end loop; for «q1» in cur (1) loop null; end loop; for «i» in i..3 loop null; end loop; perform outer_one."Q"; perform $1; end; $$ language plpgsql;` },
  { id: UNUSED, dialect: 'postgresql', name: 'functions', shown: 'unused', code: "create function f1(«a» int) returns int as $$ select 1 $$ language sql; create function f2(a int, «b» int) returns int as $$ select $1 $$ language sql; create function f3(a int) returns int as 'select 1' language sql; create function f4(a int) returns int as 'begin return 1; end' language plpgsql; create function f5(«a» int) returns int language sql return 1; create function f6(«a» int) returns int language sql begin atomic select 1; end; create function f7(a int) returns int as $$ return 1 $$ language plpython3u; create function f8(«a» int, out b int, inout «c» int) as $$ begin null; end $$ language plpgsql; create function f9(«a» int) returns table (n int, m int) as $$ begin return query select 1, 2; end $$ language plpgsql; create procedure p1(«a» int, in «b» int default 1) as $$ declare x int; begin x := 1; end $$ language plpgsql; create function f10(«a» int) returns int as $$ $$ language sql; create function f11(«a» int) returns trigger as $$ declare «x» int; begin return new; end $$ language plpgsql; do $$ declare «x» int; begin null; end $$; create function f12(«int4») returns int as $$ select 1 $$ language sql; create function f13(«character varying», «numeric(10, 2)», «pg_catalog.int4», «int[]») returns int as $$ select 1 $$ language sql;" },
  { id: UNUSED, dialect: 'postgresql', name: 'names of inner blocks', shown: 'unused', code: "create table item (id int, price int); create function f1(id int, «price» int, a int) returns int as $$ declare b int; a int; begin select id into b from item; a := 1; return b; end $$ language plpgsql; create function f2(«id» int) returns int as $$ begin update item set id = 1; return 1; end $$ language plpgsql; create function f3(id int) returns int as $$ select f3.id $$ language sql; create function f4(«id» int, item int) returns int as $$ select 1 from item $$ language sql; create function f5(id int) returns int as $$ begin for id in 1..2 loop return id; end loop; end $$ language plpgsql; create function f6(«id» int) returns int as $$ begin insert into item (id) values (1) on conflict (id) do update set id = excluded.id; return 1; end $$ language plpgsql; create function f7(«id» int) returns int as $$ begin execute 'select $1' using 1; raise notice 'id'; return 1; end $$ language plpgsql; create function f8(«b» int) returns int as $$ begin select 1 as b; return 1; end $$ language plpgsql;" },
  { id: UNUSED, dialect: 'postgresql', name: 'a table with the name counts', shown: 'unused', code: 'create table item (id int, price int); create function f1(item int, other int) returns int as $$ begin perform 1 from item; perform 1 from other; return 1; end $$ language plpgsql; create function f2(item int, other int) returns int as $$ begin update item set id = 1; delete from other; return 1; end $$ language plpgsql; create function f3(item int, other int) returns int as $$ begin insert into item values (1); insert into other values (1); return 1; end $$ language plpgsql; create function f4(«item» int, «other» int) returns int as $$ select 1 from public.item, a.other $$ language sql; create function f5(item int, a int) returns int as $$ select a.id from item a $$ language sql; create function f6(«item» int, «a» int) returns int as $$ select 1 from (select 1) a join b using (item) $$ language sql;' },
  { id: UNUSED, dialect: 'postgresql', name: 'loops over cursors make their own variable', shown: 'unused', code: "create function f1(«cc» refcursor) returns void as $$ declare cur cursor (k int) for select 1; cur2 cursor for select 1; «r» record; begin for «q1» in cur (1) loop null; end loop; for «q2» in cur2 loop null; end loop; for q3 in cur2 loop raise notice '%', q3.a; end loop; for «r» in cur2 loop null; end loop; for q4 in select 1 loop null; end loop; for q5 in execute 'x' loop null; end loop; for «cur2» in cur2 loop null; end loop; end; $$ language plpgsql;" },
  { id: UNUSED, dialect: 'postgresql', name: 'a text that is run says nothing', shown: 'unused', code: "create function f1(«n» int, «m» int, «k» int) returns int as $$ begin execute 'select n'; execute 'select ' || 'm'; perform format('select %s', 'k'); return 1; end $$ language plpgsql; create function f2(«id» int, «a» int, «b» int) returns int as $$ begin update item set price = 1 returning id; delete from item returning a; return 1; end $$ language plpgsql; create table item (id int, price int, a int, b int); create function f3(«id» int, «a» int, b int) returns int as $$ begin update item set price = 1 returning id; delete from item returning a; insert into item (price) select b from item; return 1; end $$ language plpgsql; create function f4(«id» int, a int, «b» int) returns int as $$ begin update item set price = id; delete from item where a = 1; insert into item (price) values (1) on conflict (price) do update set price = b; return 1; end $$ language plpgsql; create function f5(id int, «a» int, «b» int) returns int as $$ begin insert into item (price) values (1) on conflict (price) where a = 1 do update set price = f5.id + b; return 1; end $$ language plpgsql; create function f6(«id» int, «a» int, «b» int) returns int as $$ begin insert into item (price) values (1) returning (select a) into b; return 1; end $$ language plpgsql;" },
  { id: UNUSED, dialect: 'postgresql', name: 'RETURNING and ON CONFLICT', shown: 'unused', code: 'create table item (id int, price int, a int, b int); create function f1(x int, y int, z int) returns int as $$ begin insert into item (price) values (1) returning id into x; update item set price = 1 returning y; delete from item returning price + z; return 1; end $$ language plpgsql; create function f2(x int, y int, z int) returns int as $$ begin insert into item (price) values (1) on conflict (price) do update set price = x; insert into item (price) values (1) on conflict (price) do update set price = 1 where y = 1; insert into item (price) values (1) on conflict (z) do nothing; return 1; end $$ language plpgsql; create function f3(x int, y int, z int) returns int as $$ begin insert into nowhere (price) values (1) returning id into x; update nowhere set price = 1 returning y; delete from nowhere returning price + z; return 1; end $$ language plpgsql; create function f4(x int, y int, z int) returns int as $$ begin insert into nowhere (price) values (1) on conflict (price) do update set price = x; insert into nowhere (price) values (1) on conflict (price) do update set price = 1 where y = 1; insert into nowhere (price) values (1) on conflict (z) do nothing; return 1; end $$ language plpgsql; create function f5(«a» int, «b» int, «id» int) returns int as $$ begin update item set price = 1 returning (select a); update item set price = 1 returning b into id; return 1; end $$ language plpgsql; create function f6(«a» int, b int, id int) returns int as $$ begin update item set price = 1 from item q returning a; delete from item using item q where b = 1; select price into id from item; return 1; end $$ language plpgsql;' },
  { id: UNUSED, dialect: 'postgresql', name: 'a column of the changed table hides a variable', shown: 'unused', code: 'create table item (id int, price int, a int, b int); create function f1(«id» int, «a» int, «b» int) returns int as $$ begin update item set price = id; return 1; end $$ language plpgsql; create function f2(«id» int, «a» int, «b» int) returns int as $$ begin update item set price = 1 where id = a + 1; return 1; end $$ language plpgsql; create function f3(«id» int, a int, b int) returns int as $$ begin update item set price = (select max(q.id) from item q where q.a = b) where a in (select a from item); return 1; end $$ language plpgsql; create function f4(«id» int, «a» int, b int) returns int as $$ begin update item set price = b from item q where q.id = 1; return 1; end $$ language plpgsql; create function f5(«id» int, «a» int, «b» int) returns int as $$ begin update item set (price, a) = (id, b); return 1; end $$ language plpgsql; create function f6(id int, «a» int, «b» int) returns int as $$ begin update nowhere set price = id; return 1; end $$ language plpgsql; create function f7(«id» int, «a» int, «b» int) returns int as $$ begin merge into item q using item r on q.id = r.id and a = 1 when matched then update set price = b; return 1; end $$ language plpgsql; create function f8(«id» int, «a» int, «b» int) returns int as $$ update item set price = id where a = 1 $$ language sql; create function f9(«id» int, «a» int, b int) returns int as $$ begin insert into item values (id, a); insert into item select b; return 1; end $$ language plpgsql; create function f10(id int, a int, b int) returns int as $$ begin select price from item order by id; select a from item group by a having b = 1; return 1; end $$ language plpgsql;' },
  { id: UNUSED, dialect: 'postgresql', name: 'changes with FROM and USING', shown: 'unused', code: 'create table item (id int, price int, a int, b int); create table box (n int, m int, a int); create function f1(«b» int, m int, a int) returns int as $$ begin update item set price = b from box where m = 1 and a = 1; return 1; end $$ language plpgsql; create function f2(b int, m int, a int) returns int as $$ begin delete from item using box where m = 1 and a = 1 and b = 1; return 1; end $$ language plpgsql; create function f3(«b» int, «m» int, «a» int) returns int as $$ begin update item q set price = b, id = q.a; return 1; end $$ language plpgsql; create function f4(«b» int, «m» int, «a» int) returns int as $$ begin merge into item q using box r on m = 1 when matched then update set price = a when not matched then insert (id) values (b); return 1; end $$ language plpgsql; create function f5(«b» int, m int, «a» int) returns int as $$ begin update item set price = b from box returning m, a; return 1; end $$ language plpgsql; create function f6(«b» int, «m» int, a int) returns int as $$ begin with q as (update item set price = b returning a) select a from q; return 1; end $$ language plpgsql; create function f7(«b» int, m int, «a» int) returns int as $$ begin update item set price = 1 where exists (select 1 from box where m = b); return 1; end $$ language plpgsql; create function f8(«b» int, «m» int, «a» int) returns int as $$ begin update item set price = 1 where exists (select 1 where b = 1); return 1; end $$ language plpgsql; create function f9(«b» int, m int, «a» int) returns int as $$ begin insert into item (id) values ((select a)), ((select max(m) from box)); return 1; end $$ language plpgsql; create function f10(b int, m int, «a» int) returns int as $$ begin insert into item (id) select m from box where b = 1; return 1; end $$ language plpgsql; create function f11(«b» int, m int, «a» int) returns int as $$ begin update item set price = 1 from (select m from box) q where a = 1 and m = 1; return 1; end $$ language plpgsql;' },
  { id: UNUSED, dialect: 'postgresql', name: 'named arguments are no uses', shown: 'unused', code: 'create function p1 («id» int, «q» int) returns int as $$ select 1 $$ language sql; select p1(id => 1, q := 2); create procedure p2 («id» int, «q» int) as $$ begin null; end $$ language plpgsql; call p2(id => 1, q => 2);' },
  { id: UNUSED, dialect: 'postgresql', name: '#variable_conflict', shown: 'unused', code: `create table item (id int, price int); create function k1(«id» int) returns int as $$ #variable_conflict use_column
begin return (select price from item where id = id); end $$ language plpgsql; create function k2(id int) returns int as $$ #variable_conflict use_variable
begin return (select price from item where id = id); end $$ language plpgsql; create function k3(id int, price int) returns int as $$ #variable_conflict use_column
declare a int; begin select 1 into a; a := id; return a + k3.price; end $$ language plpgsql;` },
  { id: UNUSED, dialect: 'postgresql', name: 'declarations that use each other', shown: 'unused', code: 'create or replace function f1 («a» int) returns int as $$ declare «x» int := later; «later» int; begin return 1; end $$ language plpgsql; do $$ declare x int := 1; «y» int := x; «z» int := z; «cur» cursor (k int, l int) for select k; «cur2» cursor for select x; begin null; end $$;' }
]);
sqlInspectionCases('the uses: SQL Server', [
  { id: UNUSED, dialect: 'sqlserver', name: 'tables, cursors, parameters', shown: 'unused', code: `create procedure p1 «@a» int, «@b» int output, «@c» cursor varying output, «@d» dbo.tt readonly as declare @x int, @t table (n int), «@c1» cursor, «@y» int = 2, «@z» as int; declare «c1» cursor for select 1 as a; declare «c2» cursor local fast_forward for select 1 as a; declare «c3» insensitive cursor for select 1 as a; set @x = 1; insert into @t values (1);
go
declare «@s» int; declare «@s2» int = 1; declare «c4» cursor for select 1 as a;
go
create function f1 («@a» int) returns @r table (n int) as begin return; end;
go
create function f2 («@a» int) returns table as return select 1 as x;
go
create function f3 («@a» int, @b int) returns int as begin exec p1 @a = 1, @b = @b; return 1; end;
go
create trigger t1 on box after insert as declare «@x» int;
go
create function f4 (@a int) returns int as external name a.b.c;
go
alter procedure p1 «@a» int as return;` },
  { id: UNUSED, dialect: 'sqlserver', name: 'more places', shown: 'unused', code: `create table item (id int, price int);
go
create procedure p1 «@a» int, @b int, «@c» int, @d int as begin exec p2 @a = 1; exec p2 @x = @b; exec sp_executesql N'select @c', N'@c int', @c = @d; declare @t table (n int); select * from @t; declare @u table (n int); insert @u select 1; declare @v table (n int); select [@v].n from @v; declare @i int; select @i = id from item; declare @j int; set @j += 1; declare «@k» int = @k; end;
go
print @z; declare «@z» int; if 1 = 1 begin declare @q int; end; set @q = 1;
go
declare @z int;` },
  { id: UNUSED, dialect: 'sqlserver', name: 'EXEC of a text', shown: 'unused', code: "create procedure p1 «@a» int, «@b» int, «@c» int as begin exec('select @a'); exec sp_executesql N'select @b'; declare @s nvarchar(100) = N'select @c'; exec sp_executesql @s; end;" },
  { id: UNUSED, dialect: 'sqlserver', name: 'batches', shown: 'unused', code: `create procedure p1 as begin declare «@k» int = @k + 1; declare @j int = 1, «@i» int = @j; end;
go
declare @x int; set @x = 1;
go
declare @x int;
go
set @y = 1; declare «@y» int;
go
declare @y int;` },
  { id: UNUSED, dialect: 'sqlserver', name: 'OUTPUT', shown: 'unused', code: `create table item (id int, price int);
go
create procedure p1 @x int, «@y» int as begin update item set price = 1 output @x, inserted.id; end;` },
  { id: UNUSED, dialect: 'sqlserver', name: 'the same name in several batches', shown: 'unused', code: `declare @x int;
go
declare @x int; set @x = 1;
go
declare @y int; set @y = 1;
go
declare @y int;
go
declare @y int;
go
declare @z int;
go
print @z;
go
declare «@w» int;
go
declare «@w» int;` },
  { id: UNUSED, dialect: 'sqlserver', name: 'cursors in several batches', shown: 'unused', code: `declare @x int;
go
create procedure p1 as begin declare @x int; set @x = 1; end;
go
declare @q int; set @q = 1;
go
create procedure p2 as begin declare «@q» int; end;
go
create procedure p3 as begin declare @k int; set @k = 1; end;
go
create procedure p4 as begin declare «@k» int; end;
go
declare @t table (n int); insert into @t values (1);
go
declare @t table (n int);
go
declare c1 cursor for select 1 as a; open c1;
go
declare c1 cursor for select 1 as a;` },
  { id: UNUSED, dialect: 'sqlserver', name: 'named arguments are no uses', shown: 'unused', code: 'create procedure p1 «@a» int, «@b» int as return;\ngo\nexec p1 @a = 1, @b = 2;' },
  { id: UNUSED, dialect: 'sqlserver', name: 'CURRENT OF', code: 'create procedure p1 as declare c cursor for select 1 as a; delete from box where current of c;' },
  { id: UNUSED, dialect: 'sqlserver', name: 'types with brackets and a schema', shown: 'unused', code: `declare «@own» [text], «@o» int;
go
declare «@other» dbo.text;
go
declare «@a» [int], «@b» dbo.thing, «@c» [dbo].[thing] = 1, «@d» sys.int;
go
create procedure p1 «@e» [int], «@f» dbo.thing, «@g» int as declare «@h» [int], «@i» dbo.thing, «@j» int;` },
  { id: UNUSED, dialect: 'sqlserver', name: 'more in one DECLARE', shown: 'unused', code: `declare «@a» int, «@t» table (n int), «@b» int, «@c» int = 1;
go
declare «@t2» table (n int), @u2 table (n int);
go
create procedure p1 as declare «@d» int, «@t3» table (n int), @e int; select @e = 1;
go
declare «@c1» cursor, «@f» int;` },
  { id: UNUSED, dialect: 'sqlserver', name: 'nothing is read behind a table', shown: 'unused', code: `declare «@t2» table (n int), @x int, @u2 table (n int); select @x = 1;
go
declare «@t3» table (n int), @y int = 1, @z varchar(10);
go
create procedure p1 as declare @t4 table (n int), @y int = 1; insert into @t4 values (1);` }
]);
sqlInspectionCases('the uses: MySQL and MariaDB', [
  { id: UNUSED, dialect: ['mysql', 'mariadb'], name: 'more places', shown: 'unused', code: "create function f1(«a» int) returns int return 1; create function f2(«a» int, b int) returns int return b; create procedure p1(«a» int) begin declare x int; begin declare «y» int; declare x int; set x = 1; end; end; create event e1 on schedule every 1 day do begin declare «x» int; end; create trigger t1 before insert on box for each row begin declare «x» int; end; create procedure p2(«a» int) begin declare exit handler for sqlexception begin declare «z» int; end; end; create function f3(a int) returns int soname 'x.so'; create procedure p3(«a» int) language sql comment 'x' select 1; alter procedure p3 comment 'y';" },
  { id: UNUSED, dialect: ['mysql', 'mariadb'], name: 'a table with the name counts', code: 'create table item (id int, price int); create procedure p1 (item int, other int) begin select 1 from item; select 1 from other; end; create procedure p2 (item int, other int) begin update item set id = 1; delete from other; insert into other values (1); end;' },
  { id: UNUSED, dialect: ['mysql', 'mariadb'], name: 'cursors and handlers', shown: 'unused', code: "create table item (id int, price int); create procedure p1(id int, a int, b int) begin declare x, y int; select id into x from item; set y = y + 1; call p2(a); update item set price = 1 where price = b; end; create procedure p2(out n int) begin declare c cursor for select 1; declare «d» cursor for select 1; open c; fetch c into n; close c; end; create procedure p3(`A` int, `b c` int) begin select a, `b c`; end; create procedure p4(n int) begin declare exit handler for not found set n = 1; end; create procedure p5(n int, k int) begin prepare s from 'select n'; execute s using @n; select 1 limit k; end; create procedure p6(item int) begin declare item2 int; select item.id from item; select item2.id from item item2; end;" },
  { id: UNUSED, dialect: ['mysql', 'mariadb'], name: 'PREPARE', shown: 'unused', code: `create procedure p1(n int, «m» int, k int) begin prepare s from 'select n'; prepare s from 'select 1 as m from box'; prepare s from 'select k from box where k = 1'; end; create procedure p2(«n» int, m int, k int) begin prepare s from "select n"; prepare s from 'select ?, m.x, \`k\` from m'; end; create procedure p3(«n» int) begin set @q = 'select n'; prepare s from @q; end; create procedure p4(n int) begin prepare s from 'select n garbage nonsense from'; end;` },
  { id: UNUSED, dialect: 'mariadb', name: 'EXECUTE IMMEDIATE', shown: 'unused', code: "create procedure p1(n int, m int, «k» int) begin execute immediate 'select n'; execute immediate 'select 1' using m; execute immediate concat('select ', 'k'); end;" },
  { id: UNUSED, dialect: ['mysql', 'mariadb'], name: 'a column of the changed table hides a variable', shown: 'unused', code: 'create table item (id int, price int, a int, b int); create procedure f1(«id» int, «a» int, «b» int) begin update item set price = id; end; create procedure f2(«id» int, «a» int, «b» int) begin update item set price = 1 where id = a + 1; end; create procedure f3(«id» int, a int, b int) begin update item set price = (select max(q.id) from item q where q.a = b) where a in (select a from item); end; create procedure f9(«id» int, «a» int, b int) begin insert into item values (id, a, 1, 2); delete from item where b = 1; insert into item (id) values (1) on duplicate key update price = a; end;' },
  { id: UNUSED, dialect: ['mysql', 'mariadb'], name: 'changes with joins', shown: 'unused', code: 'create table item (id int, price int, a int, b int); create table box (n int, m int, a int); create procedure p1(«b» int, m int, «a» int) begin update item join box on m = 1 set price = b where a = 1; end; create procedure p2(«b» int, «m» int, «a» int) begin update item, box set price = b where m = 1; end; create procedure p3(b int, m int, a int) begin delete item from item join box on m = 1 where a = 1 and b = 1; end; create procedure p4(b int, «m» int, a int) begin delete from item where b = 1 order by a limit 1; end; create procedure p5(«b» int, «m» int, «a» int) begin update item set price = 1 order by b limit 1; end; create procedure p6(«b» int, «m» int, «a» int) begin insert into item set id = b; replace into item (id) values (a); end; create procedure p7(«b» int, m int, «a» int) begin insert into item (id) select m from box on duplicate key update price = b; end; create procedure p8(«b» int, «m» int, «a» int) begin update item i set price = b where i.a = a; end;' }
]);
