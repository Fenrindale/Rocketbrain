'use strict';

const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations were seen in the original DataGrip.

const TRANSITION = 'SqlTriggerTransitionInspection', TRANSACTION = 'SqlTransactionStatementInTriggerInspection';

sqlInspectionCases('rows that a trigger does not have', [
  { id: TRANSITION, dialect: ['mysql', 'mariadb', 'sqlite'], name: 'OLD in INSERT, NEW in DELETE', shown: 'warning', code: 'create table box (n int, m int); create trigger t1 before insert on box for each row begin insert into box (n) select «old».n from box; insert into box (n) values (new.n); insert into box (n) values («old».m); insert into box (n) values («Old».m), («OLD».n + «old».n); end; create trigger t2 after delete on box for each row begin insert into box (n) values («new».n); insert into box (n) values (old.n); end; create trigger t3 after update on box for each row begin insert into box (n) values (new.n); insert into box (n) values (old.n); end;' },
  { id: TRANSITION, dialect: 'sqlite', name: 'UPDATE OF, INSTEAD OF, WHEN', shown: 'warning', code: 'create table box (n int, m int); create view v1 as select n, m from box; create trigger t1 after update of n on box when old.n <> new.n begin delete from box where n = old.n; end; create trigger t2 instead of insert on v1 when new.n > 1 begin insert into box values (new.n, «old».m); end; create trigger t3 instead of delete on v1 when «new».n > 1 begin insert into box values (old.n, «new».m); end; create trigger t4 insert on box when «old».n > 1 begin insert into box values («old».n, new.m); end; create trigger t5 delete on box begin insert into box values ((select «new».n), (select x.n from box x where x.n = «new».m)); end;' },
  { id: TRANSITION, dialect: ['mysql', 'mariadb'], name: 'a trigger of one statement', shown: 'warning', code: 'create table box (n int, m int); create trigger t1 before insert on box for each row set new.n = «old».n; create trigger t2 before delete on box for each row set «new».n = 1; create trigger t3 before delete on box for each row set @x = «`new`».`n`, @y = «`NEW`».n; create trigger t4 before delete on box for each row begin declare new int; set new = 1; end;' },
  { id: TRANSITION, dialect: 'oracle', name: ':old and :new', shown: 'warning', code: `create table box (n number, m number); create or replace trigger t1 before insert on box for each row declare x number := «:old».n; begin x := «:old».n; :new.n := x; if inserting then x := «:old».m; end if; «:old».n := 1; end;
/
create or replace trigger t2 after delete on box for each row when («new».n > 1) begin insert into box values (:old.n, «:new».n); end;
/
create or replace trigger t3 before insert or update on box for each row when (old.n > 1) begin insert into box values (:old.n, :new.n); end;
/
create or replace trigger t4 before insert or delete on box for each row begin insert into box values (:old.n, :new.n); end;
/
create or replace trigger t5 before delete on box referencing old as o «new» as w for each row begin insert into box values (:o.n, «:w».n); insert into box values (:old.n, :new.n); end;
/
create or replace trigger t6 before delete on box begin insert into box values (:old.n, «:new».n); end;
/` },
  { id: TRANSITION, dialect: 'oracle', name: 'WHEN and compound triggers', shown: 'warning', code: `create table box (n number, m number); create or replace trigger t1 before insert on box for each row when («old».n > 1) begin null; end;
/
create or replace trigger t2 for insert on box compound trigger before each row is begin :new.n := «:old».n; end before each row; after statement is begin null; end after statement; end t2;
/
create or replace trigger t3 instead of insert on v1 for each row begin insert into box values («:old».n, :new.n); end;
/` },
  { id: TRANSITION, dialect: 'postgresql', name: 'PostgreSQL knows them only in the head', shown: 'warning', code: "create table box (n int, m int); create function f1() returns trigger as $$ begin if tg_op = 'INSERT' then new.n := old.n; end if; return new; end; $$ language plpgsql; create trigger t1 before insert on box for each row when («old».n > 1) execute function f1(); create trigger t2 before delete on box for each row when («new».n > 1) execute function f1(); create trigger t3 before update on box for each row when (new.n > 1 and old.n > 1) execute function f1(); create trigger t4 before insert or update on box for each row when (old.n > 1) execute function f1(); create trigger t5 after insert on box referencing new table as nt «old» table as ot for each statement execute function f1();" },
  { id: TRANSITION, dialect: 'sqlserver', name: 'inserted and deleted', shown: 'warning', code: `create table box (n int, m int);
go
create trigger t1 on box after insert as begin insert into box select n, m from «deleted»; insert into box select n, m from inserted; insert into box select «d».n, i.m from inserted i join «deleted» d on «d».n = i.n; if exists (select * from «Deleted») print 'x'; select «deleted».n from «deleted»; end;
go
create trigger t2 on box for delete as begin insert into box select n, m from deleted; insert into box select n, m from «inserted»; select «inserted».n, «[inserted]».m from «[inserted]»; end;
go
create trigger t3 on box after insert, update as select n from deleted;
go
create trigger t4 on box instead of delete, insert as select n from deleted union select n from inserted;
go
create trigger t5 on box instead of insert as begin update box set n = 1 output «deleted».n, inserted.n where n = 1; insert into box output inserted.n, «deleted».m select n, m from «deleted»; end;
go
alter trigger t1 on box after insert as select n from «deleted»;` },
  { id: TRANSITION, dialect: 'sqlserver', name: 'an alias farther left takes the name of the table', shown: 'warning', code: `create table bag (n int);
go
create trigger t1 on bag after insert as begin select x.n from bag as deleted join deleted as x on 1 = 1; select «x».n from «deleted» as x join bag as deleted on 1 = 1; select x.n, deleted.n from bag as deleted, deleted as x; select 1 from bag as deleted where exists (select 1 from deleted); select 1 from bag b where exists (select 1 from «deleted») and exists (select 1 from bag as deleted); delete x from bag as deleted join deleted as x on 1 = 1; update x set n = 1 from bag as Deleted join deleted as x on 1 = 1; end;` },
  { id: TRANSITION, dialect: 'postgresql', name: 'whole rows', shown: 'warning', code: 'create table box (n int, m int); create trigger t1 before insert on box for each row when (new.* is distinct from «old».*) execute function f1(); create trigger t2 before insert on box for each row when («old» is null) execute function f1(); create trigger t3 before insert on box for each row when («old» is distinct from new) execute function f1(); create trigger t4 before insert on box for each row when ((«old»).n = 1) execute function f1(); create trigger t5 before insert on box for each row when (pg_trigger_depth() = 0 and «"old"».n = 1 or "OLD".n = 2) execute function f1(); create trigger t6 before truncate on box for each statement execute function f1(); create trigger t7 before insert on box for each row when («old».nope = 1) execute function f1(); create constraint trigger t8 after insert on box deferrable initially deferred for each row when («old».n = 1) execute procedure f1();' },
  { id: TRANSITION, dialect: 'sqlserver', name: 'only in triggers', shown: 'warning', code: `create table box (n int, m int);
go
update box set n = 1 output deleted.n, inserted.n;
go
create procedure p1 as select * from deleted;
go
create trigger t1 on all server for create_table as select * from deleted;
go
create trigger t2 on database for create_table as select * from inserted;
go
create trigger t3 on box after insert as select n from #deleted; select «deleted» from box;` },
  { id: TRANSITION, dialect: ['mysql', 'mariadb'], name: 'columns that are not there', shown: 'warning', code: 'create table box (n int, m int); create trigger t1 before insert on box for each row begin declare x int default «old».n; set new.n = (select max(b.n) from box b where b.m = «old».m); set @y = «old».nope; if «old».n = 1 then set x = new.n; end if; update box set n = «old».n, m = new.m where n = «old».n; select «old» from box; select «old».* from box; select b.old from box b; insert into box set n = «old».n; delete from box where n = «old».n; end;' },
  { id: TRANSITION, dialect: 'oracle', name: 'more places', shown: 'warning', code: `create table box (n number, m number); create or replace trigger t1 before insert on box for each row declare r box%rowtype; procedure p2 is begin r.n := «:old».n; end; begin r.n := nvl(«:OLD».n, :New.n); if «:old».n is null then null; end if; update box set n = «:old».n where m = «:old».m; select «:old».n into r.n from dual; p1(«:old».n); exception when others then r.n := «:old».m; end;
/
create or replace trigger t2 after update of n on box for each row begin null; end;
/
create or replace trigger t3 before insert on box referencing new as n «old» as o for each row when («o».n > 1 or n.n > 1 or old.n > 1) begin :n.n := «:o».n; end;
/
create or replace trigger t4 before insert on box referencing «old» o new n for each row begin :n.n := «:o».n; end;
/
create or replace trigger t5 before delete on box for each row follows t4 when («new».n is null) call p1(«:new».n)
/` },
  { id: TRANSITION, dialect: ['mysql', 'mariadb', 'sqlite'], name: 'aliases with these names', shown: 'warning', code: 'create table box (n int, m int); create trigger t1 before insert on box for each row begin update box set n = (select old.n from box old where old.m = 1); delete from box where n in (select x.n from box x where x.m = «old».m); update box set n = (select old from (select 1 as old) q); update box set n = (select q.old from (select 1 as old) q); end;' },
  { id: TRANSITION, dialect: 'sqlite', name: 'columns with these names', shown: 'warning', code: 'create table bag (old int, new int, n int); create trigger t1 before insert on bag for each row begin update bag set old = 1 where old = 2; update bag set old = «old».new, new = new.old; insert into bag (old, new) values (1, 2); select old, bag.old from bag; update bag set new = 1 where exists (select 1 from bag old where old.n = 1); end;' },
  { id: TRANSITION, dialect: 'postgresql', name: 'WHEN and UPDATE OF', shown: 'warning', code: 'create table box (n int, m int); create trigger t1 before update of n on box for each row when (old.n is distinct from new.n) execute function f1(); create or replace trigger t2 before insert on box for each row when (box.n = 1 or coalesce(«old».n, «old».m) > («old».n + 1)) execute function f1(«old», new); create trigger t3 after delete on box referencing «new» table as nt for each statement execute function f1(); create trigger t4 after delete on box referencing «new» row as nt old as ot for each row when (nt.n > 1 and ot.n > 1) execute function f1(); create trigger t5 instead of insert on v1 for each row when (new.n > 1) execute function f1();' },
  { id: TRANSITION, dialect: 'oracle', name: 'other names for both', code: `create or replace trigger t2 before insert on box referencing old as new new as old for each row begin :old.n := :new.n; end;
/` },
  { id: TRANSITION, dialect: 'oracle', name: 'OLD AS new', shown: 'warning', code: `create or replace trigger t2 before insert on box referencing «old» as new for each row begin :old.n := «:new».n; end;
/` },
  { id: TRANSITION, dialect: 'oracle', name: 'OLD AS old', shown: 'warning', code: `create or replace trigger t2 before insert on box referencing «old» as old new as new for each row begin «:old».n := :new.n; end;
/` },
  { id: TRANSITION, dialect: 'oracle', name: 'NEW AS old', code: `create or replace trigger t2 before insert on box referencing new as old for each row begin :old.n := :new.n; end;
/` },
  { id: TRANSITION, dialect: 'oracle', name: 'a variable with the name', shown: 'warning', code: `create or replace trigger t2 before insert on box for each row begin :new.n := «:old».n; declare old number; begin old := 1; :new.n := :old.n; end; :new.n := «:old».n; end;
/` },
  { id: TRANSITION, dialect: ['mysql', 'mariadb'], name: 'variables and loops', shown: 'warning', code: "create table box (n int, m int); create trigger t1 before delete on box for each row begin declare c cursor for select «new».n from box; declare continue handler for not found set «new».n = 1; if «new».n > 1 then set «new».n = «new».n + 1, @x = 1; end if; signal sqlstate '45000' set message_text = «new».n; call p1(«new».n, «new»); end;" }
]);
sqlInspectionCases('COMMIT and ROLLBACK in a trigger', [
  { id: TRANSACTION, dialect: 'sqlserver', name: 'SQL Server', code: `create table box (n int, m int);
go
create trigger t1 on box after insert as begin begin tran; save transaction a; «rollback tran a»; «commit»; «rollback»; «commit work»; if @@trancount > 0 «rollback transaction»; begin try «commit» end try begin catch «rollback» end catch begin distributed transaction; set transaction isolation level read committed; set implicit_transactions on; exec p1; end;
go
create procedure p1 as begin commit; end;
go
alter trigger t1 on box after insert as rollback;
go
rollback;` },
  { id: TRANSACTION, dialect: ['mysql', 'mariadb'], name: 'MySQL and MariaDB', code: 'create table box (n int, m int); create trigger t1 before insert on box for each row begin start transaction; savepoint a; «rollback to savepoint a»; «rollback to a»; release savepoint a; «commit»; «rollback»; if new.n = 1 then «commit work and chain»; end if; set transaction read only; set autocommit = 0; set @@autocommit = 1; lock tables box write; unlock tables; call p1(); truncate table box; create table x (n int); end; create procedure p1() begin commit; end; create trigger t2 before insert on box for each row «commit»; create event e1 on schedule every 1 day do commit; create function f1() returns int begin commit; return 1; end;' },
  { id: TRANSACTION, dialect: 'oracle', name: 'Oracle', code: `create table box (n number, m number); create or replace trigger t1 before insert on box for each row declare procedure p2 is begin «commit»; end; begin savepoint a; «rollback to savepoint a»; «commit»; «rollback»; set transaction read only; lock table box in exclusive mode; if :new.n = 1 then «commit»; end if; execute immediate 'commit'; exception when others then «rollback»; end;
/
create or replace trigger t2 before insert on box for each row declare pragma autonomous_transaction; begin commit; end;
/
create or replace trigger t3 for insert on box compound trigger before each row is begin «commit»; end before each row; end t3;
/
create or replace trigger t4 after logon on database begin «commit»; end;
/
create or replace procedure p1 is begin commit; end;
/` },
  { id: TRANSACTION, dialect: 'postgresql', name: 'PostgreSQL', code: 'create table box (n int, m int); create function f1() returns trigger as $$ begin «commit»; «rollback»; return new; end; $$ language plpgsql; create trigger t1 before insert on box for each row execute function f1();' },
  { id: TRANSACTION, dialect: 'sqlite', name: 'not in SQLite', code: 'create table box (n int, m int); create trigger t1 before insert on box for each row begin select 1; commit; end;' },
  { id: TRANSACTION, dialect: 'oracle', name: 'autonomous transactions', code: `create table box (n number, m number); create or replace trigger t1 before insert on box for each row declare procedure p2 is pragma autonomous_transaction; begin commit; end; procedure p3 is begin rollback; end; begin declare pragma autonomous_transaction; begin commit; end; «commit»; end;
/
create or replace trigger t2 before insert on box for each row declare pragma autonomous_transaction; procedure p2 is begin commit; end; begin begin commit; end; p2; end;
/
create or replace trigger t3 for insert on box compound trigger pragma autonomous_transaction; before each row is begin commit; end before each row; end t3;
/
create or replace trigger t4 for insert on box compound trigger before each row is pragma autonomous_transaction; begin commit; end before each row; after each row is begin commit; end after each row; end t4;
/
create or replace trigger t5 before create on schema begin «commit»; end;
/` },
  { id: TRANSACTION, dialect: 'sqlserver', name: 'triggers of the database, triggers of one statement', code: `create trigger t1 on all server for logon as «rollback»;
go
create trigger t2 on database for drop_table as begin «rollback»; end;
go
create trigger t3 on box for insert as if 1 = 1 «commit tran a» else «rollback tran»;
go
create or alter trigger t4 on box for insert as «rollback»;
go
create trigger t5 on box for insert as while 1 = 1 begin «rollback»; end; exec('rollback');` },
  { id: TRANSACTION, dialect: 'postgresql', name: 'functions of triggers', code: `create function f1() returns trigger as 'begin commit; return new; end;' language plpgsql; create function f2() returns event_trigger as $$ begin «commit»; end; $$ language plpgsql; create function f3() returns pg_catalog.trigger as $$ begin «commit»; return new; end; $$ language plpgsql; create or replace function f4() returns trigger language plpgsql as $$ begin if 1 = 1 then «rollback and chain»; end if; return new; exception when others then «commit»; end; $$; create function f5() returns int as $$ begin commit; return 1; end; $$ language plpgsql; create function f6() returns "trigger" as $$ begin commit; return new; end; $$ language plpgsql;` },
  { id: TRANSACTION, dialect: 'oracle', name: 'the pragma of a routine declared beside it', code: `create or replace trigger t1 before insert on box for each row declare procedure p3 is begin rollback; end; procedure p2 is pragma autonomous_transaction; begin commit; end; begin «commit»; end;
/` },
  { id: TRANSACTION, dialect: 'oracle', name: 'the pragma of a block before', code: `create or replace trigger t1 before insert on box for each row begin declare pragma autonomous_transaction; begin null; end; «commit»; begin commit; end; end;
/` },
  { id: TRANSACTION, dialect: 'oracle', name: 'the pragma of a block behind', code: `create or replace trigger t1 before insert on box for each row begin begin «commit»; end; «commit»; declare pragma autonomous_transaction; begin null; end; end;
/` },
  { id: TRANSACTION, dialect: 'oracle', name: 'another pragma', code: `create or replace trigger t1 before insert on box for each row declare e exception; pragma exception_init (e, -1); procedure p2 is begin «commit»; end; begin «commit»; end;
/` },
  { id: TRANSACTION, dialect: 'oracle', name: 'sections of a compound trigger', code: `create or replace trigger t4 for insert on box compound trigger before each row is begin «commit»; end before each row; after each row is pragma autonomous_transaction; begin commit; end after each row; end t4;
/` }
]);
