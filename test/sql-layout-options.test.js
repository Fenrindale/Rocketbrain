'use strict';

// The settings of the layout of SQL that change something.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('Place clause elements on: New line', { dialect: 'postgresql', options: { QUERY_EL_LINE: 101 } }, `
select id, name from plant where height > 3 and old order by name
---
select
    id,
    name
from
    plant
where
      height > 3
  and old
order by
    name
===
select id from plant p join bed b on p.bed = b.id where p.id = 1
---
select
    id
from
    plant p
        join bed b on p.bed = b.id
where
    p.id = 1
===
insert into plant (id, name) values (1, 'oak'), (2, 'fir')
---
insert into
    plant (id, name)
values
    (1, 'oak'),
    (2, 'fir')
===
update plant set name = 'oak', height = 3 where id = 1
---
update plant
set
    name   = 'oak',
    height = 3
where
    id = 1
`);

layouts('Place comma: To begin', { dialect: 'postgresql', options: { QUERY_EL_COMMA: 1 } }, `
select id, name, kind, height, bed, planted from plant p, bed b
---
select id, name, kind, height, bed, planted
from plant p
   , bed b
===
update plant set name = 'oak', height = 3 where id = 1
---
update plant
set name   = 'oak'
  , height = 3
where id = 1
===
with a as (select 1), b as (select 2) select 3
---
with a as (select 1)
   , b as (select 2)
select 3
`);

layouts('Collapse short statement', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 3 } }, `
select id, name from plant where height > 3
---
select id, name from plant where height > 3
===
insert into plant (id, name) values (1, 'oak')
---
insert into plant (id, name) values (1, 'oak')
===
select id from plant p join bed b on p.bed = b.id
---
select id
from plant p
         join bed b on p.bed = b.id
`);

layouts('Collapse short statement: Never', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 1 } }, `
select id from plant where bed in (select id from bed)
---
select id
from plant
where bed in (select id
              from bed)
`);

layouts('Wrap elements of SELECT: Do not change', { dialect: 'postgresql', options: { SELECT_EL_WRAP: 0 } }, `
select id, name, kind, height, bed, planted from plant
---
select id, name, kind, height, bed, planted
from plant
`);

layouts('Keep elements on one line if there are few', { dialect: 'postgresql', options: { SELECT_KEEP_N_ITEMS_IN_LINE: 1 } }, `
select id, name from plant
---
select id,
       name
from plant
`);

layouts('The = signs of SET', { dialect: 'postgresql', options: { SET_ALIGN_EQUAL_SIGN: false } }, `
update plant set name = 'oak', height = 3
---
update plant
set name = 'oak',
    height = 3
`);

layouts('Words in capitals', { isWorded: true, dialect: 'postgresql', options: { KEYWORD_CASE: 2 } }, `
select id, count(*) from plant where name is not null group by id
---
SELECT id, COUNT(*)
FROM plant
WHERE name IS NOT NULL
GROUP BY id
===
create table plant (id int, name varchar(10) not null)
---
CREATE TABLE plant
(
    id   int,
    name varchar(10) NOT NULL
)
`);

layouts('Names in small letters, types in capitals', { isWorded: true, dialect: 'postgresql', options: { IDENTIFIER_CASE: 1, TYPE_CASE: 2 } }, `
select ID, Name from Plant where "Id" = 1
---
select id, name
from plant
where "Id" = 1
===
create table Plant (Id int, Name varchar(10) not null)
---
create table plant
(
    id   INT,
    name VARCHAR(10) not null
)
`);

layouts('An indent of two', { dialect: 'postgresql', options: { 'indent.INDENT_SIZE': 2 } }, `
create table plant (id int, name varchar(10) not null)
---
create table plant
(
  id   int,
  name varchar(10) not null
)
===
select id from plant join bed using (bed_id)
---
select id
from plant
       join bed using (bed_id)
===
create function f() returns int language plpgsql as $$ begin if a then return 1; else
return 2; end if; end $$
---
create function f() returns int
  language plpgsql as
$$
begin
  if a then
    return 1;
  else
    return 2;
  end if;
end
$$
`);

layouts('Tabs', { isUnstable: true, dialect: 'postgresql', options: { 'indent.USE_TAB_CHARACTER': true } }, `
create table plant (id int, name varchar(10) not null)
---
create table plant
(
	id   int,
	name varchar(10) not null
)
===
select id from plant join bed using (bed_id) where bed = 1 and id = 2
---
select id
from plant
	     join bed using (bed_id)
where bed = 1
  and id = 2
===
select id,
name from plant
---
select id,
	   name
from plant
`);

layouts('Line breaks of the text are not kept', { dialect: 'postgresql', options: { 'common.KEEP_LINE_BREAKS': false } }, `
select id,
name
from plant where
height > 3
---
select id, name
from plant
where height > 3
===
select id from plant where bed in (select id
from bed)
---
select id
from plant
where bed in (select id from bed)
`);

layouts('Declarations without columns', { dialect: 'oracle', options: { IMP_DECLARE_ALIGN_TYPE: false, IMP_DECLARE_ALIGN_EQ: false } }, `
declare n number := 1;
long_name varchar2(10) := 'x';
begin null; end;
---
declare
    n number := 1;
    long_name varchar2(10) := 'x';
begin
    null;
end;
`);

layouts('Quotes that are not needed go away', { isWorded: true, dialect: 'postgresql', options: { QUOTE_IDENTIFIER: 1 } }, `
select "id", "Name", "order" from "plant"
---
select id, "Name", "order"
from plant
`);

layouts('the parentheses of an INSERT stand where the settings ask for them', { dialect: 'postgresql', options: { INSERT_OPENING: 3, INSERT_CONTENT: 2, INSERT_CLOSING: 2 } }, `
insert into shelf (id, place, width) values (1, 'hall', 80)
---
insert into shelf
(
    id, place, width
)
values
    (
        1, 'hall', 80
    )
`);

layouts('a list in an INSERT ends under its elements', { dialect: 'postgresql', options: { INSERT_CONTENT: 3, INSERT_CLOSING: 6 } }, `
insert into shelf (id, place, width) values (1, 'hall', 80), (2, 'room', 60)
---
insert into shelf (
                  id, place, width
                  )
values (
       1, 'hall', 80
       ), (
          2, 'room', 60
          )
`);

layouts('a subquery has its parentheses on lines of their own', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 4, SUBQUERY_CONTENT: 2, SUBQUERY_CLOSING: 2 } }, `
select id from (select id from shelf where width > 5) s where id in (select shelf_id from book)
---
select id
from (
         select id
         from shelf
         where width > 5
     ) s
where id in (
    select shelf_id
    from book
)
`);

layouts('a subquery begins behind its parenthesis and ends below it', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 4, SUBQUERY_CLOSING: 4 } }, `
select id from (select id from shelf where width > 5) s
---
select id
from (
         select id
         from shelf
         where width > 5
     ) s
`);

layouts('the parenthesis of a new table stands on the line of its name', { dialect: 'postgresql', options: { TABLE_OPENING: 1 } }, `
create table shelf (id int not null, place varchar(20) default 'hall')
---
create table shelf (
                       id    int not null,
                       place varchar(20) default 'hall'
                   )
===
create type size as (width int, height numeric(5, 2))
---
create type size as (
                        width  int,
                        height numeric(5, 2)
                    )
`);

layouts('the columns of a new table begin beside the parenthesis', { dialect: 'postgresql', options: { TABLE_CONTENT: 1, TABLE_CLOSING: 1 } }, `
create table shelf (id int not null, place varchar(20) default 'hall')
---
create table shelf
(id    int not null,
 place varchar(20) default 'hall')
`);

layouts('a short table stays on one line, but not one with breaks', { dialect: 'postgresql', options: { TABLE_COLLAPSE: true } }, `
create table shelf (id int not null, place varchar(20))
---
create table shelf (id int not null, place varchar(20))
===
create table shelf (id int not null,
place varchar(20))
---
create table shelf
(
    id int not null, place varchar(20)
)
`);

layouts('the parameters of a routine have a line each and their types stand in a column', { dialect: 'postgresql', options: { ROUTINE_ARG_OPENING: 4, ROUTINE_ARG_CONTENT: 2, ROUTINE_ARG_CLOSING: 2, ROUTINE_ARG_WRAP: 1, ROUTINE_ARG_ALIGN_TYPES: true } }, `
create function widest(place_id int, at date) returns int language sql as $$ select 1 $$
---
create function widest
    (
        place_id int,
        at       date
    ) returns int
    language sql as
$$
select 1
$$
`);

layouts('the dollar signs around a body stay beside the words', { dialect: 'postgresql', options: { ROUTINE_PG_L_QUOTE_WRAP_BEFORE: false, ROUTINE_PG_R_QUOTE_WRAP_BEFORE: false } }, `
create function widest() returns int language plpgsql as $$ begin return 1; end $$
---
create function widest() returns int
    language plpgsql as $$
begin
    return 1;
end $$
===
do $$ begin perform tidy(); end $$
---
do $$
    begin
        perform tidy();
    end $$
`);

layouts('AS of a function begins a line', { dialect: 'postgresql', options: { ROUTINE_AS_WRAP: true } }, `
create function widest() returns int language sql as $$ select 1 $$
---
create function widest() returns int
    language sql
as
$$
select 1
$$
`);

layouts('no blanks around operators, but words keep theirs', { dialect: 'postgresql', options: { EXPR_SPACE_AROUND_OPERATOR: 2 } }, `
select (width + 1) * 2, place || 'x' from shelf where width >= 5 and place like 'h%'
---
select (width+1)*2, place||'x'
from shelf
where width>=5
  and place like 'h%'
`);

layouts('operators keep the blanks that they have', { dialect: 'postgresql', options: { EXPR_SPACE_AROUND_OPERATOR: 0 } }, `
select width+1, width - 1 from shelf where width=5
---
select width+1, width - 1
from shelf
where width=5
`);

layouts('blanks in parentheses, one setting for calls, lists and expressions each', { dialect: 'postgresql', options: { EXPR_CALL_SPACE_INSIDE_PARENTHESES: true, CORTEGE_SPACE_WITHIN_PARENTHESES: true, EXPR_SPACE_WITHIN_PARENTHESES: true } }, `
select greatest(width, 5), (width + 1) * 2, now() from shelf where id in (1, 2)
---
select greatest( width, 5 ), ( width + 1 ) * 2, now( )
from shelf
where id in ( 1, 2 )
`);

layouts('blanks around the commas of lists and of calls', { dialect: 'postgresql', options: { CORTEGE_SPACE_AFTER_COMMA: false, EXPR_CALL_SPACE_BEFORE_COMMA: true } }, `
select greatest(width, 5) from shelf where id in (1, 2)
---
select greatest(width , 5)
from shelf
where id in (1,2)
`);
