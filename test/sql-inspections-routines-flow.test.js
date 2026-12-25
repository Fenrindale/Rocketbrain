'use strict';

const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations were seen in the original DataGrip, also where it is wrong: raise_application_error goes on, a FOR loop is not looked into, a label before OPEN is lost.

const DEAD = 'SqlUnreachableCodeInspection', NO_RETURN = 'SqlMissingReturnInspection', CURSOR = 'SqlIllegalCursorStateInspection', GOTO = 'SqlGotoInspection';

sqlInspectionCases('code that is never reached: SQL Server', [
  { id: DEAD, dialect: 'sqlserver', name: 'THROW leaves, RAISERROR by its severity, both ways of an IF', shown: 'unused', code: "create procedure p1 @n int as begin if @n = 1 begin throw 50000, 'x', 1; «print 'never'»; end if @n = 2 begin raiserror('x', 16, 1); «print 'goes on'»; end if @n = 3 return 1 else return 2; «print 'after both'»; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'loops, BREAK and CONTINUE, a loop without an end', shown: 'unused', code: "create procedure p1 @n int as begin while @n < 3 begin set @n = @n + 1; if @n = 2 begin break; «print 'x'»; end if @n = 1 begin continue; «print 'y'»; end print 'z'; end while 1 = 1 begin print 'forever'; end print 'after forever'; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'conditions of constants', code: "create procedure p1 @n int as begin while 1 = 1 begin if @n = 2 break; print 'forever'; end print 'after'; while 1 = 0 begin print 'never in'; end print 'after 2'; if 1 = 0 print 'const'; if 1 = 1 return; print 'after 3'; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'TRY and CATCH', shown: 'unused', code: "create procedure p1 @n int as begin begin try print 'a'; throw 50000, 'x', 1; «print 'b'»; end try begin catch print 'c'; throw; «print 'd'»; end catch «print 'e'»; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'both of them return', shown: 'unused', code: "create procedure p1 @n int as begin begin try return 1; end try begin catch return 2; end catch «print 'e'»; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'GOTO', shown: 'unused', code: "create procedure p1 @n int as begin goto done; «print 'x'»; done: print 'y'; return; «other:» «print 'z'»; «goto done»; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'a script is not looked at', code: "declare @n int = 1; print 'a'; return; print 'b';\ngo\nprint 'c';" },
  { id: DEAD, dialect: 'sqlserver', name: 'GOTO out of a loop', code: "create procedure p1 @n int as begin while @n < 10 begin if @n = 3 goto out_there; set @n += 1; end goto finish; out_there: print 'here'; finish: print 'end'; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'GOTO back', shown: 'unused', code: "create procedure p1 @n int as begin again: set @n += 1; if @n < 5 goto again; goto again; «print 'never'»; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'a label that only dead code jumps to', shown: 'unused', code: "create procedure p1 @n int as begin return; «goto b»; «b:» «print 'a'»; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'GOTO out of TRY', shown: 'unused', code: "create procedure p1 @n int as begin begin try goto done; «print 'x'»; end try begin catch goto done; end catch «print 'y'»; done: print 'z'; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'BREAK in TRY in a loop', shown: 'unused', code: "create procedure p1 @n int as begin while @n = 1 begin begin try break; «print 'a'»; end try begin catch continue; end catch «print 'y'»; end print 'z'; end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'comments, no semicolons', shown: 'unused', code: `create procedure p1 @n int as begin return /* why */ 1 -- because
/* before */ «print 'x'» /* after */ -- end
«select 1 as a» «update box set n = 1» end` },
  { id: DEAD, dialect: 'sqlserver', name: 'severities', shown: 'unused', code: "create procedure p1 @n int as begin if @n = 1 begin raiserror('x', 0, 1) with nowait; print 'a'; end if @n = 2 begin raiserror('x', 10, 1); print 'b'; end if @n = 3 begin raiserror(@n, 1, 1); print 'c'; end if @n = 4 begin raiserror('x', 11, 1); «print 'd'»; end if @n = 5 begin raiserror('x', @n, 1); print 'd'; end if @n = 6 begin raiserror('x', 19, 1) with log; «print 'd'»; end if @n = 6 begin raiserror 50001 'x'; print 'd'; end if @n = 7 begin raiserror('x', 16, 1, 'a', @n); «print 'd'»; end if @n = 8 begin raiserror('x', 5 + 11, 1); print 'd'; end if @n = 9 begin raiserror('x', -1, 1); print 'd'; end end;" },
  { id: DEAD, dialect: 'sqlserver', name: 'procedures one after the other', shown: 'unused', code: `create procedure p1 @n int as if @n = 1 return 1 else return 2 «print 'x'»
go
create procedure p2 @n int as return
go` },
  { id: DEAD, dialect: 'sqlserver', name: 'another CREATE in the same batch', shown: 'unused', code: "create function f4() returns int as begin return 1; end create function f5() returns int as begin return 1; «print 'a'»; end print 'c';" },
  { id: DEAD, dialect: 'sqlserver', name: 'the statement after a function is no part of it', code: "create function f1() returns table as return select 1 as a; print 'a'; print 'b';" }
]);
sqlInspectionCases('code that is never reached: Oracle', [
  { id: DEAD, dialect: 'oracle', name: 'RETURN, RAISE and raise_application_error', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin if n = 1 then return; «x := 1»; end if; if n = 2 then raise no_data_found; «x := 2»; end if; if n = 3 then raise_application_error(-20001, 'x'); x := 3; end if; if n = 4 then raise; x := 4; elsif n = 5 then return; else return; end if; if n = 6 then return; elsif n = 7 then return; end if; x := 5; if n = 6 then return; else raise no_data_found; end if; «x := 6»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'loops', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin loop exit when n = 1; x := 1; exit; «x := 2»; end loop; loop x := 3; end loop; «x := 4»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'a FOR loop is not looked into', code: `create or replace procedure p1 (n in number) is x number; begin for i in 1..3 loop continue; x := 3; end loop; for i in 1..3 loop continue when n = 1; return; end loop; for r in (select 1 as a from dual) loop exit; x := 5; end loop; x := 7; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'labels', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin <<outer_one>> loop <<inner_one>> loop exit outer_one; «x := 1»; end loop; «x := 2»; end loop; x := 3; <<a2>> for i in 1..3 loop for j in 1..3 loop continue a2; x := 4; end loop; x := 5; end loop; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'handlers', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin begin return; «x := 1»; exception when no_data_found then return; «x := 2»; when others then raise; «x := 3»; end; «x := 4»; exception when others then x := 5; raise; «x := 6»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'a handler that goes on', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin begin return; exception when no_data_found then null; end; «x := 4»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'CASE without ELSE', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin case n when 1 then return; when 2 then return; end case; x := 1; case n when 1 then return; when 2 then return; else return; end case; «x := 2»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'GOTO', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin goto a1; «x := 1»; <<a1>> x := 2; goto a2; «<<a3>> x := 3»; <<a2>> null; return; «<<a4>> null»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'local routines and packages', shown: 'unused', code: `create or replace package body k1 is procedure p1 is procedure p2 is begin return; «null»; end; function f2 return number is begin return 1; «null»; end; begin p2; return; «p2»; end; begin null; return; null; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'PIPE ROW, EXIT in a handler', shown: 'unused', code: `create or replace function f1 return number is x number; begin pipe row (1); x := 1; loop begin x := 2; exception when others then exit; «x := 3»; end; end loop; «x := 4»; «return 1»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'GOTO out of a handler', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin begin return; exception when others then goto a1; end; «x := 1»; «<<a1>> x := 2»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'EXIT of a label that is not there', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin loop if n = 1 then exit nowhere; x := 1; end if; end loop; «x := 2»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'EXIT of a labelled block', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin <<b1>> begin loop exit b1; x := 1; end loop; «x := 2»; end b1; «x := 3»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'the original loses a label before OPEN', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; cursor c is select 1 as a from dual; begin goto a; «x := 1»; «<<a>> open c»; end;
/` },
  { id: DEAD, dialect: 'oracle', name: 'GOTO in IF', shown: 'unused', code: `create or replace procedure p1 (n in number) is x number; begin if n = 1 then goto b1; end if; return; «<<a1>> x := 2»; «return»; <<b1>> x := 3; end;
/` }
]);
sqlInspectionCases('code that is never reached: PostgreSQL', [
  { id: DEAD, dialect: 'postgresql', name: 'RETURN and the levels of RAISE', shown: 'unused', code: "create function f1(n int) returns int as $$ declare x int; begin if n = 1 then return 1; «x := 1»; end if; if n = 2 then raise exception 'x'; «x := 2»; end if; if n = 3 then raise notice 'x'; x := 3; end if; if n = 4 then raise; x := 4; elsif n = 5 then return 1; else return 2; end if; if n = 5 then raise 'abc'; «x := 5»; end if; if n = 6 then raise division_by_zero; «x := 6»; end if; if n = 7 then raise sqlstate '22012'; «x := 7»; end if; if n = 8 then raise warning 'x'; x := 8; end if; if n = 9 then raise using message = 'x'; «x := 9»; end if; if n = 10 then assert false; x := 10; end if; if n = 6 then return 1; else raise exception 'no_data_found'; end if; «x := 6»; end; $$ language plpgsql;" },
  { id: DEAD, dialect: 'postgresql', name: 'loops', shown: 'unused', code: 'create function f1(n int) returns int as $$ declare x int; r record; a int[]; begin loop exit when n = 1; x := 1; exit; «x := 2»; end loop; for i in 1..3 loop continue; x := 3; end loop; for r in select 1 as a loop exit; x := 5; end loop; foreach x in array a loop return 1; x := 6; end loop; while n = 1 loop x := 3; continue; «x := 4»; end loop; loop x := 3; end loop; «x := 4»; end; $$ language plpgsql;' },
  { id: DEAD, dialect: 'postgresql', name: 'labels', shown: 'unused', code: 'create function f1(n int) returns int as $$ <<whole>> declare x int; begin <<outer_one>> loop <<inner_one>> loop exit outer_one; «x := 1»; end loop; «x := 2»; end loop; x := 3; <<b1>> begin exit b1; x := 4; end; x := 5; <<a2>> while n = 1 loop while n = 2 loop continue a2; «x := 4»; end loop; x := 5; end loop; exit whole; x := 6; end; $$ language plpgsql;' },
  { id: DEAD, dialect: 'postgresql', name: 'handlers', shown: 'unused', code: 'create function f1(n int) returns int as $$ declare x int; begin begin return 1; «x := 1»; exception when no_data_found then return 2; «x := 2»; when others then raise; «x := 3»; end; «x := 4»; «begin return 1; exception when others then null; end»; «x := 5»; exception when others then return 3; «x := 6»; end; $$ language plpgsql;' },
  { id: DEAD, dialect: 'postgresql', name: 'a loop that a handler leaves', shown: 'unused', code: 'create function f1(n int) returns int as $$ declare x int; begin begin return 1; exception when others then null; end; «x := 5»; «loop begin x := 1; exception when others then exit; end; end loop»; «x := 6»; end; $$ language plpgsql;' },
  { id: DEAD, dialect: 'postgresql', name: 'RETURN NEXT and RETURN QUERY go on', shown: 'unused', code: "create function f1(n int) returns setof int as $$ declare x int; begin return next 1; return query select 1; return query execute 'select 1'; x := 1; case n when 1 then return; when 2 then return; end case; x := 1; case n when 1 then return; «x := 3»; when 2 then return; else return; end case; «x := 2»; end; $$ language plpgsql;" },
  { id: DEAD, dialect: 'postgresql', name: 'DO, triggers, procedures, a body in quotes', shown: 'unused', code: "do $$ begin return; raise notice 'x'; end; $$; create function t1() returns trigger as $$ begin return new; «raise notice 'x'»; end; $$ language plpgsql; create procedure p1() as $$ begin return; «raise notice 'x'»; end; $$ language plpgsql; create procedure p2() language plpgsql as ' begin return; raise notice $a$x$a$; end; ';" }
]);
sqlInspectionCases('code that is never reached: MySQL and MariaDB', [
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'RETURN and SIGNAL', shown: 'unused', code: "create function f1(n int) returns int deterministic begin declare x int; if n = 1 then return 1; «set x = 1»; end if; if n = 2 then signal sqlstate '45000'; «set x = 2»; end if; if n = 3 then signal sqlstate '45000' set message_text = 'x'; «set x = 3»; end if; if n = 4 then resignal; set x = 4; elseif n = 5 then return 1; else return 2; end if; if n = 6 then return 1; else return 2; end if; «set x = 5»; end;" },
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'loops', shown: 'unused', code: 'create procedure p1(n int) begin declare x int; l1: loop if n = 1 then leave l1; «set x = 0»; end if; set x = 1; leave l1; «set x = 2»; end loop; l2: while n = 2 do iterate l2; «set x = 3»; end while l2; l3: repeat iterate l3; «set x = 4»; until «n = 3» end repeat l3; «repeat set x = 5; until n = 3 end repeat»; «set x = 6»; «loop set x = 7; end loop»; «set x = 8»; end;' },
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'LEAVE of a block, handlers', shown: 'unused', code: 'create procedure p1(n int) whole: begin declare x int; declare exit handler for sqlexception begin set x = 1; resignal; «set x = 2»; end; declare continue handler for not found set x = 3; b1: begin leave b1; set x = 4; end b1; set x = 5; if n = 1 then leave whole; end if; set x = 6; leave whole; set x = 7; end whole;' },
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'loops with labels', shown: 'unused', code: 'create procedure p1(n int) begin declare x int; l1: loop l2: loop leave l1; «set x = 1»; end loop l2; «set x = 2»; end loop l1; set x = 3; l3: while n = 1 do l4: while n = 2 do iterate l3; «set x = 4»; end while; set x = 5; end while; end;' },
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'CASE', code: 'create procedure p1(n int) whole: begin declare x int; case n when 1 then leave whole; set x = 0; when 2 then leave whole; end case; set x = 1; case when n = 1 then leave whole; when n = 2 then leave whole; else leave whole; set x = 2; end case; set x = 3; end;' },
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'triggers and events', code: "create table box (n int); create trigger t1 before insert on box for each row whole: begin if new.n = 1 then signal sqlstate '45000'; set new.n = 1; end if; leave whole; set new.n = 2; end; create event e1 on schedule every 1 day do whole: begin leave whole; delete from box; end;" },
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'a delimiter', shown: 'unused', code: `delimiter //
create function f1(n int) returns int begin return 1; «set n = 1»; -- c
end//
delimiter ;` },
  { id: DEAD, dialect: ['mysql', 'mariadb'], name: 'a body of one statement', shown: 'unused', code: 'create function f1(n int) returns int if n = 1 then return 1; «set n = 2»; else return 3; end if;' }
]);
sqlInspectionCases('a function that ends without RETURN', [
  { id: NO_RETURN, dialect: 'oracle', name: 'IF', code: `create or replace function f1 (n in number) return number is begin if n = 1 then return 1; end if; end «f1»;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'RAISE and handlers', code: `create or replace function f1 (n in number) return number is begin raise no_data_found; end;
/
create or replace function f2 (n in number) return number is begin raise_application_error(-20001, 'x'); «end»;
/
create or replace function f3 (n in number) return number is begin loop null; end loop; end;
/
create or replace function f4 (n in number) return number is begin loop exit; end loop; «end»;
/
create or replace function f5 (n in number) return number is begin for i in 1..2 loop return 1; end loop; «end»;
/
create or replace function f6 (n in number) return number is begin return; end;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'PIPELINED', code: `create or replace function f1 (n in number) return t1 pipelined is begin pipe row (1); «end»;
/
create or replace function f2 (n in number) return t1 pipelined is begin pipe row (1); return; end;
/
create or replace function f3 (n in number) return t1 pipelined is begin if n = 1 then return; end if; «end»;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'a handler that returns', code: `create or replace function f1 (n in number) return number is begin return 1; exception when no_data_found then «null»; end;
/
create or replace function f2 (n in number) return number is begin return 1; exception when no_data_found then return 2; when others then raise; end;
/
create or replace function f3 (n in number) return number is begin begin return 1; exception when no_data_found then «null»; end; end;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'LANGUAGE and others', code: `create or replace function f1 (n in number) return number result_cache is begin null; «end»;
/
create or replace function f2 (n in number) return number as language java name 'a.b()';
/
create or replace type body t1 is member function f3 return number is begin null; end; constructor function t1 return self as result is begin null; end; static function f4 return t1 is begin null; end; end;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'several handlers', code: `create or replace function f1 (n in number) return number is x number; begin x := 1; «exception» when no_data_found then x := 1; «x := 2»; when too_many_rows then «if» n = 1 then return 1; else x := 3; end if; when others then x := 4; begin x := 5; «end»; end;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'what stands last in a handler', code: `create or replace function f1 (n in number) return number is x number; begin return 1; exception when no_data_found then «if» n = 1 then return 1; end if; when too_many_rows then loop exit; end «loop»; when zero_divide then for i in 1..2 loop return 1; end «loop»; when invalid_number then while n = 1 loop return 1; end «loop»; when dup_val_on_index then begin null; «exception» when others then «x := 3»; end; when value_error then goto a1; when storage_error then «dbms_output.put_line('x')»; when login_denied then «<<a1>>» x := 1; when others then «case» n when 1 then return 1; when 2 then x := 2; end case; end;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'an empty handler', code: `create or replace function f1 (n in number) return number is x number; begin return 1; exception when no_data_found then «raise_application_error(-20001, 'x')»; when others then insert into box values (1); «commit»; end f1;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'blocks in each other', code: `create or replace function f1 (n in number) return number is x number; begin begin x := 1; end; «end»;
/
create or replace function f2 (n in number) return number is begin <<a>> begin if n = 1 then exit a; end if; return 1; end a; end;
/
create or replace function f3 (n in number) return number is begin if n = 1 then null; else raise no_data_found; end if; «end»;
/
create or replace function f4 (n in number) return number is begin loop if n = 1 then exit; end if; end loop; «end»;
/
create or replace function f5 (n in number) return number is begin goto x; <<x>> null; «end»;
/
create or replace function f6 (n in number) return number is begin case n when 1 then return 1; else return 2; end case; end;
/
create or replace function f7 (n in number) return number is begin case n when 1 then return 1; when 2 then return 2; end case; «end»;
/` },
  { id: NO_RETURN, dialect: 'oracle', name: 'an endless loop', code: `create or replace function f1 (n in number) return number is x number; begin loop begin x := 1; exit; exception when others then null; end; end loop; return x; end;
/` },
  { id: NO_RETURN, dialect: 'sqlserver', name: 'not in SQL Server', code: 'create function f1 (@n int) returns int as begin if @n = 1 return 1; end;' },
  { id: NO_RETURN, dialect: 'postgresql', name: 'not in PostgreSQL', code: 'create function f1(n int) returns int as $$ begin if n = 1 then return 1; end if; end $$ language plpgsql;' }
]);
sqlInspectionCases('the state of a cursor: SQL Server', [
  { id: CURSOR, dialect: 'sqlserver', name: 'twice opened, twice closed', shown: 'warning', code: `create table box (n int, m int);
go
create procedure p1 as begin declare @x int; declare c1 cursor for select n from box; fetch next from «c1» into @x; open «c1»; fetch next from c1 into @x; open «c1»; close c1; close «c1»; fetch next from «c1» into @x; deallocate c1; open «c1»; deallocate c1; end;` },
  { id: CURSOR, dialect: 'sqlserver', name: 'IF', shown: 'warning', code: `create table box (n int, m int);
go
create procedure p1 @n int as begin declare @x int; declare c1 cursor for select n from box; if @n = 1 open c1; fetch next from «c1» into @x; while @@fetch_status = 0 begin fetch next from c1 into @x; end if @n = 2 close c1; close «c1»; open c1; end;` },
  { id: CURSOR, dialect: 'sqlserver', name: 'cursor variables', shown: 'warning', code: `create table box (n int, m int);
go
create procedure p1 @n int, @c cursor varying output as begin declare @c1 cursor, @x int; set @c1 = cursor for select n from box; fetch next from «@c1» into @x; open «@c1»; open «@c1»; close @c1; close «@c1»; fetch next from «@c» into @x; close @c; end;` },
  { id: CURSOR, dialect: 'sqlserver', name: 'TRY and CATCH', shown: 'warning', code: `create table box (n int, m int);
go
create procedure p1 @n int as begin declare @x int; declare c1 cursor for select n from box; declare c2 cursor for select n from box; begin try open c1; fetch next from c1 into @x; close c1; deallocate c1; end try begin catch close «c1»; open c2; end catch open c1; fetch next from c2 into @x; close c2; end;` },
  { id: CURSOR, dialect: 'sqlserver', name: 'global names, a cursor that is declared later', shown: 'warning', code: `create table box (n int, m int);
go
create procedure p1 @n int as begin declare @x int, @c cursor; fetch next from «c1» into @x; fetch next from nowhere into @x; close nowhere; declare c1 cursor for select n from box; fetch next from global c1 into @x; open global «c1»; set @c = cursor for select n from box; open @c; set @c = cursor for select m from box; open «@c»; close @c; exec p2 @c output; fetch next from «@c» into @x; deallocate @c; end;` },
  { id: CURSOR, dialect: 'sqlserver', name: 'functions, triggers, BREAK', shown: 'warning', code: `create table box (n int, m int);
go
create function f1 (@n int) returns int as begin declare @x int; declare c1 cursor for select n from box; fetch next from «c1» into @x; while @x = 1 begin if @n = 1 break; open c1; close c1; if @n = 2 continue; open c1; end close c1; return 1; end;
go
create trigger t1 on box after insert as begin declare @x int; declare c1 cursor for select n from box; fetch next from c1 into @x; end;` },
  { id: CURSOR, dialect: 'sqlserver', name: 'loops', shown: 'warning', code: 'create procedure p1 @k int as begin declare @x int; declare c cursor for select 1 as a; fetch next from «c» into @x; while @k = 1 begin open c; end end;' },
  { id: CURSOR, dialect: 'sqlserver', name: 'a loop that opens', shown: 'warning', code: "create procedure p1 @k int as begin declare @x int; declare c cursor for select 1 as a; fetch next from «c» into @x; if @k = 2 print 'x'; open «c»; end;" },
  { id: CURSOR, dialect: 'sqlserver', name: 'the ways through TRY', shown: 'warning', code: "create procedure p1 @k int as begin declare @x int; declare c cursor for select 1 as a; if @k = 1 begin try open c; end try begin catch print 'a'; end catch fetch next from «c» into @x; end;" },
  { id: CURSOR, dialect: 'sqlserver', name: 'GOTO', shown: 'warning', code: 'create procedure p1 @k int as begin declare @x int; declare c cursor for select 1 as a; open c; if @k = 1 begin close c; goto a; end; open «c»; a: fetch next from «c» into @x; end;' },
  { id: CURSOR, dialect: 'sqlserver', name: 'GOTO in loops', shown: 'warning', code: 'create procedure p1 @k int as begin declare @x int; declare c cursor for select 1 as a; declare d cursor for select 2; if @k = 1 begin open d; open c; close d; end; else begin open d; end; fetch next from «c» into @x; fetch next from «d» into @x; end;' }
]);
sqlInspectionCases('the state of a cursor: Oracle', [
  { id: CURSOR, dialect: 'oracle', name: 'twice opened, twice closed', shown: 'warning', code: `create table box (n number, m number); create or replace procedure p1 is x number; cursor c1 is select n from box; begin fetch «c1» into x; open «c1»; open «c1»; fetch c1 into x; close c1; close «c1»; fetch «c1» into x; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: '%ISOPEN and the end without CLOSE', shown: 'warning', code: `create table box (n number, m number); create or replace procedure p1 is x number; cursor c1 is select n from box; cursor c2 (k number) is select n from box where m = k; begin open c1; loop fetch c1 into x; exit when c1%notfound; end loop; if c2%isopen then close «c2»; end if; if not c2%isopen then open c2(1); end if; fetch «c2» into x; close c2; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'REF CURSOR', shown: 'warning', code: `create table box (n number, m number); create or replace procedure p1 (p in out sys_refcursor) is x number; type t1 is ref cursor; c1 sys_refcursor; c2 t1; begin fetch «c1» into x; open «c1» for select n from box; open «c1» for select n from box; close c1; close «c1»; fetch «c2» into x; close c2; fetch «p» into x; close p; open p for select 1 from dual; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'handlers', code: `create table box (n number, m number); create or replace procedure p1 is x number; cursor c1 is select n from box; cursor c2 is select n from box; begin open c1; fetch c1 into x; close c1; exception when others then if c1%isopen then close c1; end if; close c1; open c2; close c2; close c2; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'handlers in nested blocks', shown: 'warning', code: `create table box (n number, m number); create or replace procedure p1 is x number; cursor c1 is select n from box; cursor c2 is select n from box; begin open c1; begin fetch c1 into x; exception when others then close c1; open c2; end; fetch c1 into x; close c1; close «c2»; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'loops', code: `create table box (n number, m number); create or replace procedure p1 (k number) is x number; cursor c1 is select n from box; cursor c2 is select n from box; cursor c3 is select n from box; cursor c4 is select n from box; begin loop open c1; exit when k = 1; end loop; fetch c1 into x; while k = 1 loop open c2; fetch c2 into x; end loop; fetch c2 into x; for i in 1..3 loop open c3; fetch c3 into x; fetch c4 into x; end loop; fetch c3 into x; loop fetch c4 into x; if x = 1 then close c4; end if; end loop; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'CASE and ELSIF', shown: 'warning', code: `create table box (n number, m number); create or replace procedure p1 (k number) is x number; cursor c1 is select n from box; cursor c2 is select n from box; begin if k = 1 then open c1; elsif k = 2 then open c1; else open c1; end if; fetch c1 into x; case k when 1 then close c1; when 2 then close c1; else close c1; end case; open c1; case k when 1 then open c2; when 2 then open c2; end case; fetch «c2» into x; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'attributes and other uses', shown: 'warning', code: `create table box (n number, m number); create or replace procedure p1 (k number) is x number; cursor c1 is select n from box; cursor "c1" is select n from box; r c1%rowtype; begin fetch «C1» into r; open "c1"; fetch c1 bulk collect into x limit 10; if c1%found then null; end if; fetch "c1" into x; for r in c1 loop null; end loop; open «c1»; p2(c1); close c1; fetch nope into x; open nope; close k1.c1; fetch p1.c1 into x; open p1.c1; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'routines in each other, triggers', shown: 'warning', code: `create table box (n number, m number); create or replace function f1 (k number) return number is x number; cursor c1 is select n from box; procedure p2 is begin fetch c1 into x; open c1; end; begin fetch «c1» into x; begin fetch c1 into x; end; open «c1»; return 1; end;
/
create or replace trigger t1 before insert on box for each row declare x number; cursor c1 is select n from box; begin fetch c1 into x; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'cursors of a block', shown: 'warning', code: `create table box (n number, m number); create or replace procedure p1 (k number) is x number; begin declare cursor c1 is select n from box; begin fetch «c1» into x; open «c1»; end; declare cursor c1 is select n from box; begin fetch «c1» into x; close c1; close «c1»; end; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'cursors of a package', shown: 'warning', code: `create or replace package k1 is cursor c1 return number; c2 sys_refcursor; procedure p1; end;
/
create or replace package body k1 is cursor c3 is select 1 as a from dual; c4 sys_refcursor; procedure p1 is x number; begin fetch «c1» into x; fetch «c2» into x; fetch «c3» into x; fetch «c4» into x; open «c1»; open k1.c3; end; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'a loop that closes', shown: 'warning', code: `create or replace procedure p1 (k number) is x number; cursor c is select 1 as a from dual; begin open c; while k = 1 loop close c; end loop; open «c»; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'GOTO', shown: 'warning', code: `create or replace procedure p1 (k number) is x number; cursor c is select 1 as a from dual; begin open c; if k = 1 then goto a; end if; close c; <<a>> fetch «c» into x; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'EXIT of a block', shown: 'warning', code: `create or replace procedure p1 (k number) is x number; cursor c is select 1 as a from dual; begin <<b>> begin open c; exit b; close c; end; fetch «c» into x; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'loops with labels', shown: 'warning', code: `create or replace procedure p1 (k number) is x number; cursor c is select 1 as a from dual; begin loop loop open c; if k = 1 then exit; end if; close c; end loop; if k = 2 then exit; end if; end loop; open «c»; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'handlers and what the block did', shown: 'warning', code: `create or replace procedure p1 (k number) is x number; cursor c is select 1 as a from dual; cursor d is select 2 as a from dual; begin open c; open d; if k = 1 then close c; close d; end if; fetch «c» into x; fetch «d» into x; end;
/` },
  { id: CURSOR, dialect: 'oracle', name: 'GOTO to a cursor statement', shown: 'warning', code: `create or replace procedure p1 (n in number) is x number; e exception; cursor c is select 1 as a from dual; begin open c; if n = 1 then goto a; end if; close c; <<a>> x := 1; fetch «c» into x; end;
/` }
]);
sqlInspectionCases('the state of a cursor: PostgreSQL, MySQL and MariaDB', [
  { id: CURSOR, dialect: 'postgresql', name: 'twice opened, twice closed', shown: 'warning', code: 'create table box (n int, m int); create function f1() returns void as $$ declare x int; c1 cursor for select n from box; begin fetch «c1» into x; open «c1»; open «c1»; fetch c1 into x; close c1; close «c1»; fetch «c1» into x; move c1; end; $$ language plpgsql;' },
  { id: CURSOR, dialect: 'postgresql', name: 'refcursor', shown: 'warning', code: "create table box (n int, m int); create function f1(p refcursor) returns void as $$ declare x int; c1 refcursor; c2 cursor for select n from box; begin fetch «c1» into x; open «c1» for select n from box; open «c1» for execute 'x'; close c1; close «c1»; fetch «p» into x; open c2; fetch c2 into x; return; end; $$ language plpgsql;" },
  { id: CURSOR, dialect: 'postgresql', name: 'handlers, FOR, MOVE', shown: 'warning', code: "create table box (n int, m int); create function f1(k int) returns void as $$ declare x int; c1 cursor for select n from box; c2 cursor (a int) for select n from box where m = a; begin begin open c1; exception when others then fetch c1 into x; close c2; end; for r in c2(1) loop fetch c1 into x; end loop; move c2; move next from c2; open c2 (1); open «c2» (a := 2); open «c1» no scroll for select 1; if found then null; end if; fetch next from c2 into x; update box set n = 1 where current of c2; close c2; fetch «c2» into x; end; $$ language plpgsql; do $$ declare c1 cursor for select 1; x int; begin fetch c1 into x; end; $$; create procedure p1() as $$ declare c1 cursor for select 1; x int; begin fetch «c1» into x; end; $$ language plpgsql; create procedure p1() as ' declare c1 cursor for select 1; x int; begin fetch c1 into x; end; ' language plpgsql; create function t1() returns trigger as $$ declare c1 refcursor; x int; begin fetch «c1» into x; fetch new into x; fetch nowhere into x; end; $$ language plpgsql;" },
  { id: CURSOR, dialect: 'postgresql', name: 'a loop', shown: 'warning', code: 'create function f1(k int) returns int as $$ declare x int; c cursor for select 1 as a; begin loop fetch «c» into x; open «c»; exit when k = 1; close c; close c; end loop; open «c»; end; $$ language plpgsql;' },
  { id: CURSOR, dialect: ['mysql', 'mariadb'], name: 'twice opened, twice closed', shown: 'warning', code: 'create table box (n int, m int); create procedure p1() begin declare x int; declare c1 cursor for select n from box; fetch «c1» into x; open «c1»; open «c1»; fetch c1 into x; close c1; close «c1»; fetch «c1» into x; end;' },
  { id: CURSOR, dialect: ['mysql', 'mariadb'], name: 'closed on one way only', shown: 'warning', code: 'create table box (n int, m int); create procedure p1(k int) begin declare x int; declare done int default 0; declare c1 cursor for select n from box; declare c2 cursor for select n from box; declare c3 cursor for select n from box; declare continue handler for not found set done = 1; open c1; l1: loop fetch c1 into x; if done = 1 then close c1; leave l1; end if; end loop; close «c1»; if k = 1 then open c2; end if; fetch «c2» into x; close c2; while k = 1 do open c3; fetch c3 into x; close c3; end while; open c3; end;' },
  { id: CURSOR, dialect: ['mysql', 'mariadb'], name: 'handlers, blocks, triggers', shown: 'warning', code: 'create table box (n int, m int); create procedure p1(k int) begin declare x int; declare c1 cursor for select n from box; declare c2 cursor for select n from box; declare exit handler for not found begin close c1; close c1; fetch c2 into x; end; open c1; begin declare c1 cursor for select n from box; fetch «c1» into x; end; fetch c1 into x; repeat close c1; open c1; until k = 1 end repeat; fetch nowhere into x; close c1; l1: while k = 1 do if k = 2 then iterate l1; end if; open c2; end while; fetch «c2» into x; end; create trigger t1 before insert on box for each row begin declare x int; declare c1 cursor for select n from box; fetch c1 into x; end; create function f1() returns int begin declare x int; declare c1 cursor for select n from box; fetch «c1» into x; return 1; end;' },
  { id: CURSOR, dialect: ['mysql', 'mariadb'], name: 'a loop', shown: 'warning', code: 'create procedure p1(k int) begin declare x int; declare c cursor for select 1 as a; lp: loop fetch «c» into x; open «c»; if k = 1 then leave lp; end if; close c; close c; end loop; open «c»; end;' },
  { id: CURSOR, dialect: ['mysql', 'mariadb'], name: 'REPEAT', shown: 'warning', code: 'create procedure p1(k int) begin declare x int; declare c cursor for select 1 as a; repeat open c; until k = 1 end repeat; fetch c into x; open «c»; end;' },
  { id: CURSOR, dialect: ['mysql', 'mariadb'], name: 'CLOSE in a loop with ITERATE', shown: 'warning', code: 'create procedure p1(k int) begin declare x int; declare c cursor for select 1 as a; lp: repeat open c; if k = 1 then leave lp; end if; close c; until k = 1 end repeat; open «c»; end;' }
]);
sqlInspectionCases('GOTO', [
  { id: GOTO, dialect: 'oracle', name: 'to its own label: the labels of Oracle are a part of the statement', code: `create or replace procedure p1 (n in number) is x number; begin <<a>> goto a; <<b>> <<c>> goto b; <<d>> /* x */ goto d; loop «<<e>> goto e»; end loop; end;
/` },
  { id: GOTO, dialect: 'sqlserver', name: 'to its own label', code: 'create procedure p1 as begin a: «goto a»; b: c: «goto b»; end;' },
  { id: GOTO, dialect: 'oracle', name: 'in and out of loops', code: `create or replace procedure p1 (n in number) is x number; begin loop <<a>> null; ««goto a»»; end loop; loop «goto b»; <<b>> null; end loop; loop loop «goto c»; end loop; <<c>> null; end loop; <<d>> loop ««goto d»»; end loop; while n = 1 loop «goto e»; end loop; <<e>> null; for i in 1..2 loop begin «goto f»; end; end loop; <<f>> null; begin goto g; end; <<g>> null; if n = 1 then goto h; end if; <<h>> null; «goto h»; end;
/
begin goto a; <<a>> null; «goto a»; loop «goto b»; end loop; <<b>> null; end;
/
create or replace trigger t1 before insert on box begin <<a>> null; «goto a»; end;
/` },
  { id: GOTO, dialect: 'sqlserver', name: 'in and out of loops', code: `create procedure p1 @n int as begin while 1 = 1 begin a: print 'a'; ««goto a»»; end while 1 = 1 begin «goto b»; b: print 'a'; end while 1 = 1 «goto c»; c: print 'c'; d: while 1 = 1 begin if @n = 1 ««goto d»»; end if @n = 1 goto e; e: print 'e'; «goto e»; goto nowhere; end;
go
goto x; x: print 'x'; «goto x»;
go
goto x; X: print 'x'; «goto X»;` },
  { id: GOTO, dialect: 'oracle', name: 'with a label before it', code: `create or replace trigger t1 before insert on box begin <<a>> null; «<<b>> goto a»; «<<c>> <<d>> goto a»; <<e>> commit; <<f>> <<g>> rollback; if 1 = 1 then «<<h>> goto a»; end if; end;
/` }
]);
