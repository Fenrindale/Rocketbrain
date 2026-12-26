'use strict';

// The layout of routines, triggers, packages and blocks.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('A routine of PostgreSQL', { dialect: 'postgresql' }, `
create function grow(p_id int, p_by numeric) returns int language plpgsql as $$ declare n int; begin update plant set height = height + p_by where id = p_id; return n; end $$
---
create function grow(p_id int, p_by numeric) returns int
    language plpgsql as
$$
declare
    n int;
begin
    update plant set height = height + p_by where id = p_id; return n;
end
$$
===
create function pick() returns table (id int, name text) language sql stable as $$ select id, name from plant $$
---
create function pick()
    returns table
            (
                id   int,
                name text
            )
    language sql
    stable
as
$$
select id, name
from plant
$$
===
create or replace function f() returns trigger as $$ begin if new.id is null then new.id := 1; end if; return new; end; $$ language plpgsql
---
create or replace function f() returns trigger as
$$
begin
    if new.id is null then new.id := 1; end if; return new;
end;
$$ language plpgsql
===
do $$ declare
r record;
begin for r in select id from plant loop raise notice '%', r.id; end loop; end $$
---
do
$$
    declare
        r record;
    begin
        for r in select id from plant
            loop
                raise notice '%', r.id;
            end loop;
    end
$$
===
create trigger t before insert or update on plant for each row execute function f()
---
create trigger t
    before insert or update
    on plant
    for each row
execute function f()
`);

layouts('A routine of MySQL', { dialect: 'mysql' }, `
create procedure grow(in p_id int, out p_n int) begin declare n int default 0; declare exit handler for sqlexception rollback; select count(*) into n from plant; if n > 0 then set p_n = n; else set p_n = 0; end if; end
---
create procedure grow(in p_id int, out p_n int)
begin
    declare n int default 0; declare exit handler for sqlexception rollback; select count(*) into n from plant;
    if n > 0 then set p_n = n; else set p_n = 0; end if;
end
===
create function twice(n int) returns int deterministic return n * 2
---
create function twice(n int) returns int
    deterministic
    return n * 2
===
create trigger t before insert on plant for each row set new.name = trim(new.name)
---
create trigger t
    before insert
    on plant
    for each row set new.name = trim(new.name)
`);

layouts('A package and a routine of Oracle', { dialect: 'oracle' }, `
create or replace procedure grow(p_id in number, p_by in number default 1) is
n number := 0;
long_name varchar2(10);
begin
update plant set height = height + p_by where id = p_id;
commit;
exception when no_data_found then null; when others then raise;
end grow;
---
create or replace procedure grow(p_id in number, p_by in number default 1) is
    n         number := 0;
    long_name varchar2(10);
begin
    update plant set height = height + p_by where id = p_id;
    commit;
exception
    when no_data_found then null; when others then raise;
end grow;
===
create or replace package garden as
c_max constant number := 5;
procedure grow(p_id number);
function pick return number;
end garden;
---
create or replace package garden as
    c_max constant number := 5;
    procedure grow(p_id number);
    function pick return number;
end garden;
===
declare n number;
begin
for r in (select id from plant) loop n := r.id; end loop;
while n > 0 loop n := n - 1; end loop;
end;
---
declare
    n number;
begin
    for r in (select id from plant)
        loop
            n := r.id;
        end loop;
    while n > 0
        loop
            n := n - 1;
        end loop;
end;
===
create or replace trigger t before insert on plant for each row begin :new.id := 1; end;
---
create or replace trigger t
    before insert
    on plant
    for each row
begin
    :new.id := 1;
end;
`);

layouts('A routine of SQL Server', { dialect: 'sqlserver' }, `
create procedure grow @id int, @by int = 1 as begin set nocount on; update plant set height = height + @by where id = @id; if @@rowcount = 0 print 'none' else print 'one'; end
---
create procedure grow @id int, @by int = 1 as
begin
    set nocount on; update plant set height = height + @by where id = @id;
    if @@rowcount = 0 print 'none' else print 'one';
end
===
create function pick(@id int) returns table as return (select id, name from plant where id = @id)
---
create function pick(@id int)
    returns table as return(select id, name
                            from plant
                            where id = @id)
===
declare @n int = 0;
while @n < 3
begin
set @n = @n + 1;
print @n;
end
---
declare @n int = 0;
while @n < 3
    begin
        set @n = @n + 1;
        print @n;
    end
===
begin try select 1 / 0; end try begin catch print error_message(); throw; end catch
---
begin try
    select 1 / 0;
end try begin catch
    print error_message(); throw;
end catch
`);
