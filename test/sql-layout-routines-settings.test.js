'use strict';

// Settings of the code of routines (Editor > Code Style > SQL > Code and Script) in MySQL and SQL Server.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('Settings: a semicolon on a line of its own, and the signs for a version of MySQL', { dialect: 'mysql', options: { SCRIPT_STMT_SEMICOLON_WRAP: 1 } }, `
/*!50003 set n = 1 */;
select 1;
/* one */;
---
/*!50003 set n = 1 */
;
select 1
;
/* one */;
`);

layouts('Settings: blank lines behind every statement, and the signs for a version of MySQL', { dialect: 'mysql', options: { SCRIPT_STMT_FOLLOWS_BLANK_LINE: 1 } }, `
/*!50003 set n = 1 */;
/*!50003 set n = 2 */;
select 1;
---
/*!50003 set n = 1 */;

/*!50003 set n = 2 */;

select 1;
`);

layouts('Settings: the semicolon behind IF of SQL Server is not that of the script', { dialect: 'sqlserver', options: { SCRIPT_STMT_SEMICOLON_WRAP: 1 } }, `
if @n = 1 set @n = 2;
select 1;
---
if @n = 1 set @n = 2;
select 1
;
`);

layouts('Settings: no blank lines in code, also in a query and around a comment', { dialect: 'mysql', options: { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: 0 } }, `
select a

from t


where b = 1;


-- one

select 1;
---
select a
from t
where b = 1;
-- one
select 1;
===
create procedure rain() begin

set n = 1;


set n = 2;

end
---
create procedure rain()
begin
    set n = 1;
    set n = 2;
end
`);

layouts('Settings: three blank lines in code', { dialect: 'sqlserver', options: { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: 3 } }, `
create procedure rain as
begin
set @n = 1;



set @n = 2;





set @n = 3;
end
---
create procedure rain as
begin
    set @n = 1;



    set @n = 2;



    set @n = 3;
end
`);

layouts('Settings: statements on lines of their own, but for a transaction without a semicolon', { dialect: 'sqlserver', options: { IMP_COMMON_WRAP_EVERY_STATEMENT: true } }, `
create procedure rain as
begin
set @n = 1; set @n = 2;
if @n = 1 begin set @n = 2; set @n = 3; end
begin tran
end
---
create procedure rain as
begin
    set @n = 1;
    set @n = 2;
    if @n = 1
        begin
            set @n = 2;
            set @n = 3;
        end
    begin tran
end
`);

layouts('Settings: the types of parameters in one column', { dialect: 'mysql', options: { ROUTINE_ARG_ALIGN_TYPES: true } }, `
create procedure rain(in p_id int,
in p_name varchar(10),
out p_height int)
begin
set n = 1;
end
---
create procedure rain(in p_id      int,
                      in p_name    varchar(10),
                      out p_height int)
begin
    set n = 1;
end
`);

layouts('Settings: loops on one line, with a label', { dialect: 'mysql', options: { IMP_LOOP_COLLAPSE: true } }, `
create procedure rain() begin
l1: repeat set n = 1; until n = 1 end repeat;
l2: loop set n = 1; end loop;
end
---
create procedure rain()
begin
    l1: repeat set n = 1; until n = 1 end repeat;
    l2: loop set n = 1; end loop;
end
`);

layouts('Settings: ELSE beside the statement before it, but not behind a comment', { dialect: 'mysql', options: { IMP_IF_THEN_WRAP_ELSE: false } }, `
create procedure rain() begin
if n = 1 then
set n = 2; -- one
else
set n = 3;
end if;
if n = 1 then
set n = 2;
else
set n = 3;
end if;
end
---
create procedure rain()
begin
    if n = 1 then
        set n = 2; -- one
    else
        set n = 3;
    end if;
    if n = 1 then
        set n = 2;
    else
        set n = 3;
    end if;
end
`);

layouts('Settings: breaks of the text are not kept: CALL and COMMIT behind a short statement', { dialect: 'mysql', options: { 'common.KEEP_LINE_BREAKS': false } }, `
create procedure rain()
comment 'x'
deterministic
begin
set n = 1;
call grow(1);
set n = 2;
start transaction;
set n = 1;
commit;
end
---
create procedure rain()
    comment 'x'
    deterministic
begin
    set n = 1;
    call grow(1);
    set n = 2;
    start transaction; set n = 1; commit;
end
`);

layouts('Settings: DO behind a condition of one line, and below one of several', { dialect: 'mysql', options: { IMP_LOOP_LOOP_WRAP: false } }, `
create procedure rain() begin
while n < 5 do -- one
  -- two
set n = n + 1;
end while;
while n < 5
and m = 1 do
set n = n + 1;
end while;
end
---
create procedure rain()
begin
    while n < 5 do -- one
    -- two
        set n = n + 1;
    end while;
    while n < 5
        and m = 1
        do
            set n = n + 1;
        end while;
end
===
create procedure rain() begin
case kind when 1 then while n < 5 do
set n = n + 1;
end while;
set m = 1;
else while n < 5
and m = 1 do
set n = n + 1;
end while;
set m = 1;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then while n < 5 do
                        set n = n + 1;
                    end while;
                    set m = 1;
        else while n < 5
            and m = 1
                 do
                     set n = n + 1;
                 end while;
             set m = 1;
        end case;
end
`);

layouts('MySQL: the label behind END where END goes one step right', { dialect: 'mysql', options: { IMP_LOOP_END_INDENT: true } }, `
create procedure rain() begin
day: while n < 5 do
set n = n + 1;
end while
day;
night: loop
set n=1;
end loop
night;
end
---
create procedure rain()
begin
    day:
    while n < 5
        do
            set n = n + 1;
            end while
        day;
    night:
    loop
        set n = 1;
        end loop
        night;
end
`);

layouts('Settings: a blank line behind a statement stands before the comment of a view', { dialect: 'sqlserver', options: { SCRIPT_STMT_FOLLOWS_BLANK_LINE: 1 } }, `
set @n = 1; -- beds
create view bed as
select 1 as id;
---
set @n = 1;

-- beds
create view bed as
select 1 as id;
===
set @n = 1;
/* beds */
alter view bed as
select 1 as id;
---
set @n = 1;

/* beds */
    alter view bed as
    select 1 as id;
`);

layouts('Settings: no blank lines in code, also between statements of SQL Server without a semicolon and before GO', { dialect: 'sqlserver', options: { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: 0 } }, `
set @n=1

set @m=1


go

select 1;

select 2
---
set @n = 1
set @m = 1
go

select 1;

select 2
`);

layouts('Settings: a blank line behind a statement, and comments at the beginning of a script', { dialect: 'sqlserver', options: { SCRIPT_STMT_FOLLOWS_BLANK_LINE: 1 } }, `
-- beds
/* all of them */
select 1;
---
-- beds
/* all of them */

select 1;
===
-- beds

/* all of them */
create view bed as select 1 as id;
---
-- beds

/* all of them */
create view bed as
select 1 as id;
`);
