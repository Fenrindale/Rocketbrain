'use strict';

// The layout of the routines and batches of SQL Server.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('SQL Server: the head of a procedure and a function', { dialect: 'sqlserver' }, `
create procedure dbo.water @id int, @by varchar(10) = 'x' output as begin set nocount on; select id from plant where id = @id; end
---
create procedure dbo.water @id int, @by varchar(10) = 'x' output as
begin
    set nocount on; select id from plant where id = @id;
end
===
create procedure dbo.water
    @id int,
    @by varchar(10) = 'x',
    @long_name decimal(10,2) output
as
begin
    return 1;
end
---
create procedure dbo.water @id int,
                           @by varchar(10) = 'x',
                           @long_name decimal(10, 2) output
as
begin
    return 1;
end
===
create procedure dbo.water
@id int
,@by int
as select 1
---
create procedure dbo.water @id int
, @by int
as
select 1
===
create procedure dbo.water(@id int, @by int) with recompile, execute as owner as select id from plant
---
create procedure dbo.water(@id int, @by int)
    with recompile , execute as owner as
select id
from plant
===
create or alter procedure dbo.water as set nocount on; update plant set height = 1
---
create or alter procedure dbo.water as
    set nocount on;
update plant
set height = 1
===
create function dbo.height_of(@id int) returns int with schemabinding as begin declare @h int; select @h = height from plant where id = @id; return @h; end
---
create function dbo.height_of(@id int) returns int
    with schemabinding as
begin
    declare @h int; select @h = height from plant where id = @id; return @h;
end
===
create function dbo.tall(@min int) returns table as return (select id, name from plant where height > @min)
---
create function dbo.tall(@min int)
    returns table as return(select id, name
                            from plant
                            where height > @min)
===
create function dbo.tall(@min int) returns @found table (id int, name varchar(10)) as begin insert into @found select id, name from plant; return; end
---
create function dbo.tall(@min int)
    returns @found table
                   (
                       id   int,
                       name varchar(10)
                   ) as
begin
    insert into @found select id, name from plant; return;
end
===
alter procedure dbo.water @id int as select 1
---
alter procedure dbo.water @id int as
select 1
`);

layouts('SQL Server: triggers', { dialect: 'sqlserver' }, `
create trigger dry on plant after insert, update as begin set nocount on; if update(height) print 'x'; end
---
create trigger dry
    on plant
    after insert, update as
begin
    set nocount on; if update(height) print 'x';
end
===
create trigger dry on plant instead of delete as delete from plant where id in (select id from deleted)
---
create trigger dry
    on plant
    instead of delete as delete
                         from plant
                         where id in (select id from deleted)
===
create trigger guard on database for drop_table as print 'x'
---
create trigger guard on database for drop_table as print 'x'
`);

layouts('SQL Server: IF, WHILE and TRY', { dialect: 'sqlserver' }, `
if @a = 1 print 'x' else print 'y'
---
if @a = 1 print 'x' else print 'y'
===
if @a = 1 begin print 'x'; end else begin print 'y'; print 'z'; end
---
if @a = 1
    begin
        print 'x';
    end
else
    begin
        print 'y'; print 'z';
    end
===
if @a = 1
    set @b = 2
else if @a = 2
    set @b = 3
else
    set @b = 4
---
if @a = 1
    set @b = 2
else
    if @a = 2
        set @b = 3
    else
        set @b = 4
===
if exists (select 1 from plant where id = 1) delete from plant where id = 1
---
if exists (select 1
           from plant
           where id = 1)
    delete from plant where id = 1
===
if not exists (select 1 from sys.tables where name = 'plant')
    create table plant (id int)
---
if not exists (select 1
               from sys.tables
               where name = 'plant')
create table plant
(
    id int
)
===
if object_id('plant') is null
    alter table plant add height int
else
    alter table plant add bed int
---
if object_id('plant') is null
alter table plant
    add height int
else
    alter table plant
        add bed int
===
if object_id('plant') is null
    drop table plant
---
if object_id('plant') is null
    drop table plant
===
if @a = 1 set @b = 2
; print 'x'
---
if @a = 1
    set @b = 2;
print 'x'
===
if @a = 1 print 'x'; print 'z'
---
if @a = 1 print 'x'; print 'z'
===
while @a < 3 begin set @a = @a + 1; if @a = 2 break; end
---
while @a < 3 begin
    set @a = @a + 1; if @a = 2 break;
end
===
while @a < 3
    set @a = @a + 1
---
while @a < 3
    set @a = @a + 1
===
begin try begin tran; update plant set height = 1; commit; end try begin catch if @@trancount > 0 rollback; throw; end catch
---
begin try
    begin tran; update plant set height = 1; commit;
end try begin catch
    if @@trancount > 0 rollback; throw;
end catch
===
begin transaction
update plant set height = 1
commit transaction
---
begin transaction
update plant
set height = 1
commit transaction
===
create procedure p as begin begin transaction update plant set height = 1 exec grow commit transaction end
---
create procedure p as
begin
    begin transaction update plant set height = 1 exec grow commit transaction
end
`);

layouts('SQL Server: declared variables stand below DECLARE where it is alone in its batch', { dialect: 'sqlserver' }, `
declare @a int = 1, @bed varchar(10) = 'x', @c decimal(10, 2)
---
declare @a int = 1, @bed varchar(10) = 'x', @c decimal(10, 2)
===
declare @a int = 1,
@bed varchar(10) = 'x',
@c decimal(10, 2)
---
declare
    @a   int         = 1,
    @bed varchar(10) = 'x',
    @c   decimal(10, 2)
===
declare @a int = 1,
@bed varchar(10) = 'x',
@c decimal(10, 2)
select @a
---
declare @a int = 1,
    @bed varchar(10) = 'x',
    @c decimal(10, 2)
select @a
===
declare @found table (id int primary key, name varchar(10)); insert into @found values (1, 'x')
---
declare @found table
               (
                   id   int primary key,
                   name varchar(10)
               );
insert into @found
values (1, 'x')
===
create procedure p as begin declare @a int = 1,
@bed varchar(10) = 'x'; set @a = 2; end
---
create procedure p as
begin
    declare @a int = 1,
        @bed varchar(10) = 'x';
    set @a = 2;
end
`);

layouts('SQL Server: cursors', { dialect: 'sqlserver' }, `
declare c cursor for select id from plant; open c; fetch next from c into @id; while @@fetch_status = 0 begin print @id; fetch next from c into @id; end; close c; deallocate c;
---
declare c cursor for select id
                     from plant;
open c;
fetch next from c into @id;
while @@fetch_status = 0 begin
    print @id; fetch next from c into @id;
end;
close c;
deallocate c;
===
declare c cursor local fast_forward
for select id from plant
open c
---
declare c cursor local fast_forward
    for select id
        from plant
open c
===
declare c
cursor
for
select id from plant
open c
---
declare c
    cursor
    for
    select id
    from plant
open c
`);

layouts('SQL Server: EXEC, PRINT, RAISERROR and THROW', { dialect: 'sqlserver' }, `
exec dbo.water @id = 1, @by = 'x' output
---
exec dbo.water @id = 1, @by = 'x' output
===
exec @done = dbo.water 1,2
---
exec @done = dbo.water 1, 2
===
exec('select 1')
---
exec ('select 1')
===
execute sp_executesql N'select 1', N'@a int', @a = 1
---
execute sp_executesql N'select 1', N'@a int', @a = 1
===
raiserror ('dry',16,1) with nowait
---
raiserror ('dry',16,1) with nowait
===
throw 50001, 'dry', 1
---
throw 50001, 'dry', 1
===
print 'a' + cast(@a as varchar(10))
---
print 'a' + cast(@a as varchar(10))
===
exec water @a_quite_long_name_of_an_argument = 1, @another_quite_long_name = 2, @and_one_more_long_name = 3, @the_last_of_them = 4
---
exec water @a_quite_long_name_of_an_argument = 1, @another_quite_long_name = 2, @and_one_more_long_name = 3,
     @the_last_of_them = 4
`);

layouts('SQL Server: comments', { dialect: 'sqlserver' }, `
if @a = 1 -- one
    print 'x' -- two
else -- three
    print 'y'
---
if @a = 1 -- one
    print 'x' -- two
else -- three
    print 'y'
===
create procedure p -- one
@a int, -- two
@b int -- three
as select 1
---
create procedure p -- one
    @a int, -- two
    @b int -- three
as
select 1
===
begin -- one
set @a = 1 -- two
; set @b = 2; end
---
begin -- one
    set @a = 1 -- two
    ; set @b = 2;
end
===
begin try exec p; end try -- one
begin catch throw; end catch
---
begin try
    exec p;
end try -- one
begin catch
    throw;
end catch
===
begin exec p; /* one */ end
---
begin
    exec p; /* one */
end
`);

layouts('Settings: parameters without parentheses below the name', { dialect: 'sqlserver', options: { ROUTINE_ARG_CONTENT: 2 } }, `
create procedure water @id int, @by int as select 1
---
create procedure water @id int, @by int as
select 1
===
create procedure water @id int,
@by int as select 1
---
create procedure water
    @id int,
    @by int as
select 1
`);

layouts('Settings: parameters without parentheses, chopped where they do not fit', { dialect: 'sqlserver', options: { ROUTINE_ARG_WRAP: 2 } }, `
create procedure water @id int,
@by int as select 1
---
create procedure water @id int, @by int as
select 1
===
create procedure water @a_long_name_of_a_parameter int, @another_long_name varchar(10), @and_one_more_long_name varchar(10), @last int as select 1
---
create procedure water @a_long_name_of_a_parameter int,
                       @another_long_name varchar(10),
                       @and_one_more_long_name varchar(10),
                       @last int as
select 1
`);

layouts('Settings: the first parameter keeps its line', { dialect: 'sqlserver', options: { ROUTINE_ARG_OPENING: 0 } }, `
create procedure water
@id int,
@by int as select 1
---
create procedure water
    @id int,
    @by int as
select 1
===
create procedure water @id int,
@by int as select 1
---
create procedure water @id int,
                       @by int as
select 1
`);

layouts('Settings: declared variables beside DECLARE', { dialect: 'sqlserver', options: { IMP_DECLARE_CONTENT_WRAP: false } }, `
declare @a int = 1,
@bed varchar(10) = 'x'
---
declare @a   int         = 1,
        @bed varchar(10) = 'x'
`);

layouts('Settings: each declared variable on a line', { dialect: 'sqlserver', options: { IMP_DECLARE_EL_WRAP: 1, IMP_DECLARE_ALIGN_EQ: false } }, `
declare @a int = 1, @bed varchar(10) = 'x',
@c int
---
declare
    @a   int = 1,
    @bed varchar(10) = 'x',
    @c   int
`);

layouts('Settings: declared variables on one line where they fit', { dialect: 'sqlserver', options: { IMP_DECLARE_EL_WRAP: 2 } }, `
declare @a int = 1,
@bed varchar(10) = 'x',
@c int
---
declare
    @a int = 1, @bed varchar(10) = 'x', @c int
`);

layouts('Settings: branches of IF', { dialect: 'sqlserver', options: { IMP_IF_THEN_INDENT_THEN_ELSE: true, IMP_IF_THEN_WRAP_ELSE: false } }, `
if @a = 1 begin print 'x'; end else begin print 'y'; end
---
if @a = 1
        begin
            print 'x';
        end else
    begin
        print 'y';
    end
`);

layouts('Settings: BEGIN behind the condition', { dialect: 'sqlserver', options: { IMP_IF_THEN_WRAP_INNER: false } }, `
if @a = 1 begin print 'x'; end else begin print 'y'; end
---
if @a = 1 begin
    print 'x';
end
else begin
    print 'y';
end
`);

layouts('Settings: breaks of the text are not kept, but for those of parameters', { dialect: 'sqlserver', options: { 'common.KEEP_LINE_BREAKS': false } }, `
create procedure water
    @id int,
    @by int
as
begin
    set @a =
        1;
    set @b = 2;
end
---
create procedure water @id int,
                       @by int as
begin
    set @a = 1;
    set @b = 2;
end
`);
