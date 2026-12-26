'use strict';

// Comments in the routines of MySQL, MariaDB and SQL Server: which stay beside a word or a statement, and where the others stand.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('MySQL: several comments behind the word that begins a block', { dialect: 'mysql' }, `
create procedure rain() begin -- one
-- two
  -- three
set n = 1;
end
---
create procedure rain()
begin -- one
    -- two
    -- three
    set n = 1;
end
===
create procedure rain() begin
if n = 1 then -- one
  -- two
set n = 2;
else -- three
-- four
set n = 3;
end if;
end
---
create procedure rain()
begin
    if n = 1 then -- one
    -- two
        set n = 2;
    else -- three
-- four
        set n = 3;
    end if;
end
===
create procedure rain() begin
while n < 5 do -- one
  -- two
set n = n + 1;
end while;
while n < 9 do
-- one
-- two
set n = n + 1;
end while;
loop -- one
set n = 1;
end loop;
end
---
create procedure rain()
begin
    while n < 5
        do -- one
    -- two
            set n = n + 1;
        end while;
    while n < 9
        do
        -- one
-- two
            set n = n + 1;
        end while;
    loop
        -- one
        set n = 1;
    end loop;
end
===
create procedure rain() begin
repeat -- nothing yet
until n = 1 end repeat;
loop -- nothing yet
end loop;
begin -- nothing yet
end;
while n = 1 do -- nothing yet
end while;
end
---
create procedure rain()
begin
    repeat
        -- nothing yet
    until n = 1 end repeat;
    loop
        -- nothing yet
    end loop;
    begin -- nothing yet
    end;
    while n = 1
        do
            -- nothing yet
        end while;
end
`);

layouts('MySQL: several comments behind a statement go to the next one, one alone stays', { dialect: 'mysql' }, `
create procedure rain() begin
set n = 1; -- one
set n = 2; -- one
  -- two
set n = 3; /* one */ -- two
set n = 4; /* one */ -- two
  -- three
set n = 5;
end
---
create procedure rain()
begin
    set n = 1; -- one
    set n = 2;
    -- one
    -- two
    set n = 3; /* one */ -- two
    set n = 4;
    /* one */ -- two
    -- three
    set n = 5;
end
===
create procedure rain() begin
select n
from plant; /* one */ -- two
set n = 2;
select n
from plant; -- one
set n = 3;
end
---
create procedure rain()
begin
    select n
    from plant;
    /* one */ -- two
    set n = 2;
    select n
    from plant; -- one
    set n = 3;
end
===
create procedure rain() begin
if n = 1 then
set n = 2; -- one
  -- two
elseif n = 2 then
set n = 3; /* one */ -- two
-- three
end if;
loop
set n = 1; /* one */ -- two
  -- three
end loop;
end
---
create procedure rain()
begin
    if n = 1 then
        set n = 2; -- one
    -- two
    elseif n = 2 then
        set n = 3; /* one */ -- two
-- three
    end if;
    loop
        set n = 1;
        /* one */ -- two
        -- three
    end loop;
end
===
create procedure rain() begin
if n = 1 then
call grow(1); -- one
  -- two
set n = 2;
call grow(2); -- one
  -- two
set n = 3;
end if;
end
---
create procedure rain()
begin
    if n = 1 then
        call grow(1); -- one
        -- two
        set n = 2;
        call grow(2);
        -- one
        -- two
        set n = 3;
    end if;
end
`);

layouts('MySQL: comments behind WHEN', { dialect: 'mysql' }, `
create procedure rain() begin
case kind when 1 then -- one
set n = 1;
set n = 2;
/* two */
set n = 3;
when 2 then -- one
  -- two
set n = 1;
else /* one */
set n = 1;
  -- two
set n = 2;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then -- one
        set n = 1;
        set n = 2;
/* two */
        set n = 3;
        when 2 then -- one
        -- two
            set n = 1;
        else /* one */
        set n = 1;
        -- two
        set n = 2;
        end case;
end
===
create procedure rain() begin
case kind when 1 then
set n = 1;
-- one
set n = 2;
start transaction;
-- two
set n = 3;
-- three
commit;
-- four
set n = 4;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then set n = 1;
-- one
                    set n = 2;
        start transaction;
-- two
        set n = 3;
-- three
        commit;
-- four
                    set n = 4;
        end case;
end
`);

layouts('MySQL: a comment on a line of its own within a list', { dialect: 'mysql' }, `
create procedure rain() begin
set n = 1, -- one
-- two
m = 2;
call grow(1, -- one
2);
fetch beds into n, -- one
m;
end
---
create procedure rain()
begin
    set n = 1, -- one
-- two
        m = 2;
    call grow(1, -- one
              2);
    fetch beds into n, -- one
        m;
end
`);

layouts('MySQL: an IF that does not fit together with the comment behind it', { dialect: 'mysql' }, `
create procedure rain() begin
if new_height > old_height then set report = (select max(id) from plant_log); end if; -- the last entry is the one that counts here
if new_height > old_height then set report = (select max(id) from plant_log); end if; -- it fits
if new_height > old_height then set report = (select max(id) from plant_log); end if; -- two of them are of the next one
-- here
set n = 1;
end
---
create procedure rain()
begin
    if new_height > old_height then
        set report = (select max(id) from plant_log);
    end if; -- the last entry is the one that counts here
    if new_height > old_height then set report = (select max(id) from plant_log); end if; -- it fits
    if new_height > old_height then set report = (select max(id) from plant_log); end if;
    -- two of them are of the next one
-- here
    set n = 1;
end
`);

layouts('SQL Server: comments behind AS, THEN and BEGIN', { dialect: 'sqlserver' }, `
create procedure rain as
-- one
-- two
set nocount on;
select 1;
---
create procedure rain as
    -- one
-- two
    set nocount on;
select 1;
===
create procedure rain as
begin -- one
  -- two
if @n = 1 -- one
set @n = 2;
else begin -- one
-- two
set @n = 3;
end
end
---
create procedure rain as
begin -- one
    -- two
    if @n = 1 -- one
        set @n = 2;
    else
        begin -- one
            -- two
            set @n = 3;
        end
end
===
create procedure rain as
begin
set @n = 1; /* one */ -- two
  -- three
select n
from plant; /* one */ -- two
set @n = 2;
end
---
create procedure rain as
begin
    set @n = 1;
    /* one */ -- two
    -- three
    select n
    from plant;
    /* one */ -- two
    set @n = 2;
end
===
create procedure rain as
begin
declare @a int, -- one
@b int; -- two
exec grow @a = 1, -- one
@b = 2;
end
---
create procedure rain as
begin
    declare @a int, -- one
        @b int; -- two
    exec grow @a = 1, -- one
         @b = 2;
end
===
create trigger tr on plant after insert as -- one
begin
set nocount on;
end
---
create trigger tr
    on plant
    after insert as -- one
begin
    set nocount on;
end
`);

layouts('MySQL: several comments in a loop that begins behind WHEN count from the line of WHEN', { dialect: 'mysql' }, `
create procedure rain() begin
case kind when 1 then loop -- one
  -- two
set n = 1;
end loop;
set m = 1;
when 2 then l1: loop -- one
  -- two
set n = 1;
end loop;
when 3 then while n < 5 do -- one
  -- two
set n = n + 1;
end while;
set m = 1;
else repeat -- one
  -- two
set n = 1;
until n = 1 end repeat;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then loop -- one
        -- two
                        set n = 1;
                    end loop;
                    set m = 1;
        when 2 then l1:
        loop -- one
            -- two
            set n = 1;
        end loop;
        when 3 then while n < 5
                        do -- one
            -- two
                            set n = n + 1;
                        end while;
                    set m = 1;
        else repeat -- one
        -- two
            set n = 1;
        until n = 1 end repeat;
        end case;
end
===
create procedure rain() begin
case kind when 1 then set n = 1;
loop -- one
  -- two
set n = 1;
end loop;
when 2 then begin -- one
  -- two
set n = 1;
end;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then set n = 1;
                    loop -- one
                    -- two
                        set n = 1;
                    end loop;
        when 2 then begin -- one
            -- two
            set n = 1;
        end;
        end case;
end
`);

layouts('MySQL: comments behind THEN of a long condition and on their own lines behind DO', { dialect: 'mysql' }, `
create procedure rain() begin
case kind when 1 then while n < 5 do
  -- one
  -- two
set n = n + 1;
end while;
set m = 1;
when 2 then -- one
set plant_number = concat(name_of_the_plant, name_of_the_garden, name_of_the_bed, number_1, name_2);
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then while n < 5
                        do
                        -- one
                        -- two
                            set n = n + 1;
                        end while;
                    set m = 1;
        when 2 then -- one
        set plant_number = concat(name_of_the_plant, name_of_the_garden, name_of_the_bed, number_1, name_2);
        end case;
end
`);

layouts('MySQL: a comment behind a semicolon belongs to the view or routine below it, but not to a table', { dialect: 'mysql' }, `
select bed from plant; -- the rain
create procedure rain()
begin
set n=1;
end;
---
select bed
from plant;
-- the rain
create procedure rain()
begin
    set n = 1;
end;
===
select bed from plant; /* first */ create view bed as select 1;
---
select bed
from plant;
/* first */ create view bed as
select 1;
===
set @a = 1; -- the rain

create view bed as select 1;
---
set @a = 1; -- the rain

create view bed as
select 1;
===
set @a = 1; -- one

-- two
-- three
create view bed as select 1;
---
set @a = 1; -- one

-- two
-- three
create view bed as
select 1;
===
set @a = 1; -- one

-- two
select 1;
---
set @a = 1;
-- one

-- two
select 1;
===
set @a = 1; -- beds
create table bed (id int);
---
set @a = 1; -- beds
create table bed
(
    id int
);
===
set @a = 1; -- every day
create event rain on schedule every 1 day do set @a = 1;
---
set @a = 1; -- every day
create event rain on schedule every 1 day do set @a = 1;
`);

layouts('SQL Server: comments before views and routines, ALTER one step to the right, and blanks behind GO', { dialect: 'sqlserver' }, `
drop view if exists bed; -- beds
create view bed as
select 1 as id;
---
drop view if exists bed;
-- beds
create view bed as
select 1 as id;
===
go -- beds
create view bed as
select 1 as id;
go   
select 1;
---
go
-- beds
create view bed as
select 1 as id;
go
select 1;
===
-- beds
alter view bed as
select 1 as id;
---
-- beds
    alter view bed as
    select 1 as id;
===
-- rain
alter procedure rain as
begin
set @n=1;
end;
---
-- rain
alter procedure rain as
begin
    set @n = 1;
end;
===
/* rain */
alter function rain() returns int as
begin
return 1;
end;
---
/* rain */
    alter function rain() returns int as
    begin
        return 1;
    end;
===
-- rain

alter trigger rain on bed after insert as
begin
set @n=1;
end;
---
-- rain

alter trigger rain on bed after insert as
    begin
        set @n = 1;
    end;
`);

layouts('Comments behind the last parameter of SQL Server without parentheses: the later ones stand at the margin', { dialect: 'sqlserver' }, `
create procedure bed_dig @bed int -- which one
  -- not a pot
as
set @bed=1
---
create procedure bed_dig @bed int -- which one
-- not a pot
as
    set @bed = 1
===
create procedure bed_dig @bed int,
@depth int -- in centimetres
  -- at least ten
-- at most fifty
with recompile
as
set @bed=1
---
create procedure bed_dig @bed int,
                         @depth int -- in centimetres
-- at least ten
-- at most fifty
    with recompile
as
    set @bed = 1
===
create procedure bed_dig @bed int
  -- which one
  -- not a pot
as
set @bed=1
---
create procedure bed_dig @bed int
    -- which one
    -- not a pot
as
    set @bed = 1
`);
