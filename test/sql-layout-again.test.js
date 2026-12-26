'use strict';

// Statements of which a second layout once gave another one than the first (what decides whether a part has several lines is known before the first), and settings that change little enough to be forgotten.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('A schema of SQL Server with a view whose query begins a line', { dialect: 'sqlserver' }, `
create schema garden authorization solo create table bed (id int) create view v as select id from bed
---
create schema garden authorization solo

    create table bed
    (
        id int
    )

    create view v as
    select id
    from bed
===
create schema garden

    create view v as
    with q as (select 1 a)
    select a from q
    union all
    select 2
---
create schema garden

    create view v as
    with q as (select 1 a)
    select a
    from q
    union all
    select 2
`);

layouts('A function with a table, and breaks in its parentheses', { dialect: 'sqlserver', options: { ROUTINE_ARG_CLOSING: 3 } }, `
create function top_bed() returns table as return select 1 id
---
create function top_bed(
) returns table as return select 1 id
===
create function top_bed(@min int
) returns table as return select 1 id
---
create function top_bed(@min int
) returns table as return select 1 id
===
create function top_bed(@min int)
returns table as return select 1 id
---
create function top_bed(@min int
)
    returns table as return select 1 id
`);

layouts('A block where no query shares a line', { dialect: 'mysql', options: { QUERY_IN_ONE_STRING: 1 } }, `
create procedure p() begin declare c cursor for select n from bed; open c; close c; end
---
create procedure p()
begin
    declare c cursor for select n
                         from bed;
    open c; close c;
end
===
create procedure p() begin set y = 2; set x = (select n from bed); set z = 3; end
---
create procedure p()
begin
    set y = 2;
    set x = (select n
             from bed);
    set z = 3;
end
===
create procedure p() begin declare c cursor for select n; open c; end
---
create procedure p()
begin
    declare c cursor for select n; open c;
end
`);

layouts('A block of SQL Server where no query shares a line', { dialect: 'sqlserver', options: { QUERY_IN_ONE_STRING: 1 } }, `
create procedure p as begin set @x = (select n from bed); set @y = 1; end
---
create procedure p as
begin
    set @x = (select n
              from bed);
    set @y = 1;
end
===
create procedure p as begin if exists (select n from bed) set @x = 1; set @y = 1; end
---
create procedure p as
begin
    if exists (select n
               from bed)
        set @x = 1;
    set @y = 1;
end
`);

layouts('The parenthesis of a short query with several tables', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 3 } }, `
with q as (select * from bed, plant) select * from q
---
with q as
(select *
 from bed,
      plant)
select *
from q
===
with q as (select * from bed) select * from q
---
with q as (select * from bed)
select *
from q
===
with q as (select id from bed join plant on true) select * from q
---
with q as
(select id
 from bed
          join plant on true)
select *
from q
`);

layouts('A short query with a CASE that has its own lines', { dialect: 'postgresql', options: { EXPR_CASE_COLLAPSE: false } }, `
with q as (select case when a = 1 then 2 else 3 end x from bed) select * from q
---
with q as (select case
                      when a = 1 then 2
                      else 3 end x
           from bed)
select *
from q
===
select * from (select case when a = 1 then 2 else 3 end x from bed) y
---
select *
from (select case
                 when a = 1 then 2
                 else 3 end x
      from bed) y
===
select a, (select case when a = 1 then 2 else 3 end x from bed) b from plant
---
select a,
       (select case
                   when a = 1 then 2
                   else 3 end x
        from bed) b
from plant
`);

layouts('Place INTO clause elements on: a break before the table that may stay', { dialect: 'mysql', options: { INSERT_TABLE_EL_LINE: 0 } }, `
insert into
plant (id, name) values (1, 2)
---
insert into
    plant (id, name)
values (1, 2)
===
insert into

plant select id from bed
---
insert into
    plant
select id
from bed
===
create procedure sow() begin insert into
plant (id) values (1); end
---
create procedure sow()
begin
    insert into
        plant (id)
    values (1);
end
`);

layouts('Place clause elements on: a break behind INTO that may stay', { dialect: 'postgresql', options: { QUERY_EL_LINE: 0 } }, `
insert into
plant (id, name) values (1, 2)
---
insert into
    plant (id, name)
values (1, 2)
===
select id into
spare from plant
---
select id
into
    spare
from plant
`);

layouts('INTO that need not begin a line goes one step to the right where it does', { dialect: 'mysql', options: { INSERT_INTO_NL: 2 } }, `
insert
into plant (id, name) values (1, 2)
---
insert
    into plant (id, name)
values (1, 2)
===
insert into plant (id) values (1)
---
insert into plant (id)
values (1)
===
with q as (select 1) insert
into plant select * from q
---
with q as (select 1)
insert
into plant
select *
from q
===
create procedure sow() begin insert
into plant (id) values (1); end
---
create procedure sow()
begin
    insert
        into plant (id)
    values (1);
end
`);

layouts('A row whose closing parenthesis has a line of its own goes back to VALUES', { dialect: 'postgresql', options: { INSERT_CLOSING: 3 } }, `
insert into plant values

(1)
---
insert into plant
values (1
       )
===
insert into plant values
(1,
2)
---
insert into plant
values (1,
        2
       )
===
insert into plant (id) values

(1), (2)
---
insert into plant (id
)
values
    (1
    ), (2
    )
===
insert into plant (id) values (1), (2)
---
insert into plant (id
)
values (1
       ), (2
       )
`);

layouts('No empty line before a row that a setting puts below VALUES', { dialect: 'mysql', options: { INSERT_OPENING: 3 } }, `
insert into plant values

(1)
---
insert into plant
values
    (1)
===
insert into plant values

(1), (2)
---
insert into plant
values
    (1),
    (2)
`);

layouts('The rows on a line of their own keep the empty one', { dialect: 'oracle', options: { INSERT_CLOSING: 3, INSERT_VALUES_EL_LINE: 101 } }, `
insert into plant values

(1)
---
insert into plant
values

    (1
    )
===
insert into plant (id) values

(1), (2)
---
insert into plant (id
)
values

    (1
    ), (2
    )
`);

layouts('Each element on a line: a short SELECT behind INSERT, and the table behind INTO', { dialect: 'postgresql', options: { QUERY_EL_LINE: 101 } }, `
insert into plant (id, bed) select 1, 2
---
insert into
    plant (id, bed)
select
    1,
    2
===
insert into plant select 1
---
insert into
    plant
select
    1
===
select 1, 2
---
select 1, 2
===
insert into plant (select 1, 2)
---
insert into
    plant (select 1, 2)
===
select id into spare from plant
---
select
    id
into
    spare
from
    plant
===
select id into
spare from plant
---
select
    id
into
    spare
from
    plant
===
select id into garden.spare from plant
---
select
    id
into
    garden.spare
from
    plant
===
select id into temp table spare from plant
---
select
    id
into temp table
    spare
from
    plant
`);

layouts('The table of SELECT INTO has the setting of INSERT', { dialect: 'sqlserver', options: { INSERT_TABLE_EL_LINE: 101 } }, `
select id into spare from plant
---
select id
into
    spare
from plant
===
select id
into spare from plant
---
select id
into
    spare
from plant
`);

layouts('One assignment does not know where commas go', { dialect: 'mysql', options: { SET_EL_COMMA: 1 } }, `
update plant set name =
1 where id = 2
---
update plant
set name =
        1
where id = 2
===
update plant set name
= 'a'
---
update plant
set name
        = 'a'
===
update plant set name =
1, bed = 2
---
update plant
set name =
    1
  , bed  = 2
`);

layouts('Without a column of the elements a value goes one step to the right of SET', { dialect: 'mysql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
update plant set name =
1 +
2, bed = 3
---
update plant
set name =
    1 +
    2,
    bed  = 3
===
update plant set name
=
1, bed
= 3
---
update plant
set name
    =
    1,
    bed
    = 3
===
update plant set name =
(select id from bed)
---
update plant
set name =
        (select id from bed)
===
update plant set name = 1 +
2
---
update plant
set name = 1 +
           2
`);

layouts('Without a column of the elements a function behind FROM goes one step to the right', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
select * from
plants_of(1)
---
select *
from
    plants_of(1)
===
select * from
plant
---
select *
from plant
`);

layouts('PERFORM stays at the left like SELECT', { dialect: 'postgresql', options: { QUERY_SECTION_1ST_WORD_ALIGN: 2 } }, `
create function sow() returns int as \$\$ begin perform 1 from plant; return 1; end \$\$ language plpgsql
---
create function sow() returns int as
\$\$
begin
    perform 1 from plant; return 1;
end
\$\$ language plpgsql
===
create function sow() returns int as \$\$ begin perform id, bed
 from plant where id = 1; return 1; end \$\$ language plpgsql
---
create function sow() returns int as
\$\$
begin
    perform id, bed
        from plant
        where id = 1;
    return 1;
end
\$\$ language plpgsql
`);

layouts('TABLE of Oracle stands beside FROM, where another function keeps its line', { dialect: 'oracle' }, `
select * from
table(plants_of(1))
---
select *
from table (plants_of(1))
===
select * from
table (plants_of(1)), bed where id = 1
---
select *
from table (plants_of(1)),
     bed
where id = 1
===
select * from
plants_of(1)
---
select *
from
    plants_of(1)
`);

layouts('A short query on one line: Always, outside a block', { dialect: 'sqlserver', options: { QUERY_IN_ONE_STRING: 3 } }, `
declare @c int = (select count(*) from plant)
---
declare @c int = (select count(*) from plant)
===
set @c = (select id from plant where id = 1)
---
set @c = (select id from plant where id = 1)
===
merge into plant p using bed b on (p.bed = b.id) when matched then update set name = b.name;
---
merge into plant p
using bed b
on (p.bed = b.id)
when matched then
    update set name = b.name;
===
create function f() returns table as return (select id from plant)
---
create function f() returns table as return(select id from plant)
===
declare c cursor for select id from plant
---
declare c cursor for select id from plant
`);

layouts('A short query on one line: Always, in views, tables and changes', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 3 } }, `
create view v as (select id from plant)
---
create view v as
( select id from plant)
===
explain select id from plant
---
explain select id from plant
===
create table spare as (select id from plant)
---
create table spare as (select id from plant)
===
insert into plant (id) select id from bed
---
insert into plant (id) select id from bed
===
update plant set name = 1 where id = 2
---
update plant set name = 1 where id = 2
===
delete from plant where id = 1
---
delete from plant where id = 1
`);

layouts('A short query on one line: as it is written', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 0 } }, `
create view v as (select id from plant)
---
create view v as
( select id from plant)
===
explain select id
from plant
---
explain
select id
from plant
===
select id from (select id from plant) a
---
select id from (select id from plant) a
===
update plant set name = 1
where id = 2
---
update plant
set name = 1
where id = 2
===
delete from plant where id = 1
---
delete from plant where id = 1
`);

layouts('A short query on one line: Always, in a routine', { dialect: 'mysql', options: { QUERY_IN_ONE_STRING: 3 } }, `
create procedure sow() begin declare c cursor for select id from plant; set @c = (select id from plant); select id from plant; end
---
create procedure sow()
begin
    declare c cursor for select id from plant; set @c = (select id from plant); select id from plant;
end
===
create procedure sow() begin insert into plant (id) values (1); update plant set name = 1 where id = 2; end
---
create procedure sow()
begin
    insert into plant (id) values (1); update plant set name = 1 where id = 2;
end
`);

layouts('THEN in a column although a condition has a break', { dialect: 'postgresql', options: { EXPR_CASE_THEN_ALIGN: true, EXPR_CASE_COLLAPSE: false } }, `
select case when a = 1 and
b = 2 then 3 when a > 100 then 4 else 5 end from plant
---
select case
           when a = 1 and
                b = 2   then 3
           when a > 100 then 4
           else 5 end
from plant
===
select case when a = 1 then 2 when a >= 100 then 4 else 5 end from plant
---
select case
           when a = 1    then 2
           when a >= 100 then 4
           else 5 end
from plant
`);

layouts('The commas between the numbers of a type have the blanks of a tuple', { dialect: 'mysql', options: { CORTEGE_SPACE_BEFORE_COMMA: true, CORTEGE_SPACE_AFTER_COMMA: false } }, `
create table bed (width decimal(10, 2), id int)
---
create table bed
(
    width decimal(10 ,2) ,
    id    int
)
===
create procedure sow(width decimal(9,1)) begin select width; end
---
create procedure sow(width decimal(9 ,1))
begin
    select width;
end
`);

layouts('The arguments of EXEC have the commas of a call', { dialect: 'sqlserver', options: { EXPR_CALL_SPACE_BEFORE_COMMA: true, EXPR_CALL_SPACE_AFTER_COMMA: false } }, `
exec sow 1, 2
---
exec sow 1 ,2
===
exec sow @bed = 'a', @size = 3 output
---
exec sow @bed = 'a' ,@size = 3 output
===
insert into plant exec sow 1, 2
---
insert into plant exec sow 1 ,2
`);

layouts('Without the breaks of the text a line that begins anyway keeps the blank lines before it', { dialect: 'postgresql', options: { 'common.KEEP_LINE_BREAKS': false } }, `
select id, size

from bed

where id = 1

  and size = 2
---
select id, size

from bed

where id = 1

  and size = 2
===
insert

into bed (id)
values (1)
---
insert

into bed (id)
values (1)
===
update bed

set id = 1,

    size =

2
---
update bed

set id   = 1,

    size = 2
===
select coalesce(first_name_of_plant, 'none of them'), coalesce(second_name_of_plant, 'none of them'),

coalesce(third_name_of_plant, 'none of them') from bed
---
select coalesce(first_name_of_plant, 'none of them'),
       coalesce(second_name_of_plant, 'none of them'),

       coalesce(third_name_of_plant, 'none of them')
from bed
`);

layouts('Where the blanks around operators stay as they are, the blank lines beside them stay, too', { dialect: 'oracle', options: { EXPR_SPACE_AROUND_OPERATOR: 0 } }, `
select id from bed where width

= 1
---
select id
from bed
where width

          = 1
===
select id +

1, width+2 from bed
---
select id +

       1,
       width+2
from bed
`);

layouts('What SQL Server does not know in a schema is a statement of its own', { dialect: 'sqlserver' }, `
create schema garden
create function top_bed() returns int as begin return 1 end
---
create schema garden
create function top_bed() returns int as
begin
    return 1
end
===
create schema garden
create table bed (id int)
create index by_id on bed (id)
---
create schema garden

    create table bed
    (
        id int
    )
create index by_id on bed (id)
`);
