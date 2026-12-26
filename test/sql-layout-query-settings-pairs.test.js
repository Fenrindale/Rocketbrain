'use strict';

// Two settings of a query that touch the same words, next to sql-layout-query-settings.test.js, which has each of them alone.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('New line, elements that are only divided where they are long', { dialect: 'postgresql', options: { SELECT_EL_LINE: 101, SELECT_EL_WRAP: 2 } }, `
select id, name from plant
---
select id, name
from plant
===
select id, name, long_name_long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_name_long_namex from plant
---
select id, name, long_name_long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_name_long_namex
from plant
===
select id from plant where bed_id in (select id, kind from bed)
---
select id
from plant
where bed_id in (select id, kind from bed)
`);

layouts('New line, elements that fill their lines', { dialect: 'postgresql', options: { SELECT_EL_LINE: 101, SELECT_EL_WRAP: 3 } }, `
select id, name from plant
---
select id, name
from plant
`);

layouts('New line for the tables', { dialect: 'postgresql', options: { FROM_EL_LINE: 101, FROM_EL_WRAP: 2 } }, `
select id from plant, bed
---
select id
from plant, bed
===
select plant.id from long_name_long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_name_long_namex, shelf, plant
---
select plant.id
from
    long_name_long_name_long_name_long_name_long_namex,
    long_name_long_name_long_name_long_name_long_namex,
    shelf,
    plant
`);

layouts('New line, the queries of a WITH are divided at once', { dialect: 'postgresql', options: { WITH_EL_LINE: 101, WITH_EL_WRAP: 2 } }, `
with a as (select 1), b as (select 2) select id from a
---
with
    a as (select 1),
    b as (select 2)
select id
from a
`);

layouts('New line, a sorting is divided at once', { dialect: 'postgresql', options: { ORDER_EL_LINE: 101, ORDER_EL_WRAP: 2 } }, `
select id from plant order by id, name
---
select id
from plant
order by
    id,
    name
`);

layouts('New line, a condition is divided at once', { dialect: 'postgresql', options: { WHERE_EL_LINE: 101, WHERE_EL_WRAP: 2 } }, `
select id from plant where height > 5 and width > 3
---
select id
from plant
where
      height > 5
  and width > 3
`);

layouts('New line, a condition that fills its lines', { dialect: 'postgresql', options: { WHERE_EL_LINE: 101, WHERE_EL_WRAP: 3 } }, `
select id from plant where height > 5 and width > 3
---
select id
from plant
where
    height > 5 and width > 3
===
select id from plant where height > 5 or width > 3 or kind = 'long_name_long_name_long_name_long_name_long_namex' or name = 'long_name_long_name_long_name_long_namex'
---
select id
from plant
where
    height > 5 or width > 3 or kind = 'long_name_long_name_long_name_long_name_long_namex'
               or name = 'long_name_long_name_long_name_long_namex'
===
select id from plant where height > 5 and width > top(3,
4) and kind = 6
---
select id
from plant
where
    height > 5 and width > top(3,
                               4)
               and kind = 6
===
select id from plant where height > 5 and width > 3 and
kind = 6
---
select id
from plant
where
    height > 5 and width > 3 and kind = 6
`);

layouts('New line, a sorting in parentheses', { dialect: 'postgresql', options: { ORDER_EL_LINE: 101 } }, `
select id from plant where bed_id in (select id
from bed order by id, name)
---
select id
from plant
where bed_id in (select id
                 from bed
                 order by id, name)
===
select id from (select id
from bed order by id, long_name_long_name_long_namex, long_name_long_name_long_namex, long_name_long_name_long_namex) x
---
select id
from (select id
      from bed
      order by id, long_name_long_name_long_namex, long_name_long_name_long_namex, long_name_long_name_long_namex) x
`);

layouts('New line, a sorting in a query that may stand on one line', { dialect: 'postgresql', options: { ORDER_EL_LINE: 101, QUERY_IN_ONE_STRING: 3 } }, `
select id, name from plant, bed order by id, name
---
select id, name
from plant,
     bed
order by id, name
`);

layouts('Elements without a column where their place is left to the text', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false, QUERY_EL_LINE: 0 } }, `
select id
, name from plant
, bed order by id
, name
---
select id
    , name
from plant
    , bed
order by id
    , name
===
select id from plant where height > 5
and width > 3
---
select id
from plant
where height > 5
    and width > 3
===
select id from plant where height > 5
or width > 3
---
select id
from plant
where height > 5
    or width > 3
===
with a as (select 1)
, b as (select 2) select id from a
---
with a as (select 1)
    , b as (select 2)
select id
from a
`);

layouts('Conditions without a column, the operators at the end', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false, WHERE_EL_BOUND: 2 } }, `
select id from plant where height > 5 and width > 3
---
select id
from plant
where height > 5 and
    width > 3
===
select id from plant where height > 5
or width > 3
---
select id
from plant
where height > 5 or
    width > 3
`);

layouts('The column of AS in WITH is for the queries that begin a line', { dialect: 'postgresql', options: { WITH_ALIGN_AS: true, WITH_EL_WRAP: 0 } }, `
with a as (select 1), long as (select 2) select id from a
---
with a as (select 1), long as (select 2)
select id
from a
===
with a (id, name) as (select 1, 2), long as (select id
from bed) select id from a
---
with a (id, name) as (select 1, 2),
     long         as (select id
                      from bed)
select id
from a
`);

layouts('The column of AS in WITH, commas in the middle', { dialect: 'postgresql', options: { WITH_ALIGN_AS: true, WITH_EL_COMMA: 3 } }, `
with a (id, name) as (select 1, 2), long as (select id
from bed) select id from a
---
with a (id, name) as (select 1, 2), long as (select id
                                             from bed)
select id
from a
`);

layouts('The column of the joined tables is for the joins that begin a line', { dialect: 'postgresql', options: { FROM_ALIGN_JOIN_TABLES: true, FROM_WRAP_JOIN_2: false } }, `
select id from plant join bed on bed.id = bed_id left join shelf on shelf.id = shelf_id
---
select id
from plant
         join bed on bed.id = bed_id left join shelf on shelf.id = shelf_id
`);

layouts('The first join in the line of FROM, the others not below it', { dialect: 'postgresql', options: { FROM_WRAP_JOIN_1: false, FROM_ONLY_JOIN_INDENT: 1 } }, `
select id from plant join bed on bed.id = bed_id left join shelf on shelf.id = shelf_id
---
select id
from plant join bed on bed.id = bed_id
    left join shelf on shelf.id = shelf_id
`);

layouts('The first join in the line of FROM, no column', { dialect: 'postgresql', options: { FROM_WRAP_JOIN_1: false, QUERY_ALIGN_ELEMENTS: false } }, `
select id from plant join bed on bed.id = bed_id left join shelf on shelf.id = shelf_id
---
select id
from plant join bed on bed.id = bed_id
         left join shelf on shelf.id = shelf_id
===
select id from shelf, plant join bed on bed.id = bed_id join house using (id)
---
select id
from shelf,
    plant join bed on bed.id = bed_id
        join house using (id)
`);

layouts('The queries of a WITH without a column, below AS', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 3, QUERY_ALIGN_ELEMENTS: false } }, `
with a as (select id from bed), b as (select id
from shelf) select id from a
---
with a as
(select id from bed),
    b as
    (select id
     from shelf)
select id
from a
`);

layouts('The queries of a WITH without a column, below the parenthesis', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, QUERY_ALIGN_ELEMENTS: false } }, `
with a as (select id from bed), b as (select id
from shelf) select id from a
---
with a as (
    select id
    from bed),
    b as (
        select id
        from shelf)
select id
from a
`);

layouts('The queries of a WITH without a column, the closing parenthesis below them', { dialect: 'postgresql', options: { SUBQUERY_CLOSING: 6, QUERY_ALIGN_ELEMENTS: false } }, `
with a as (select id from bed), b as (select id
from shelf) select id from a
---
with a as (select id from bed),
    b as (select id
          from shelf
          )
select id
from a
`);

layouts('The closing parenthesis below the queries of a WITH', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 3, SUBQUERY_CLOSING: 6 } }, `
with a as (select id from bed), b as (select id
from shelf) select id from a
---
with a as (
          select id
          from bed
          ),
     b as (
          select id
          from shelf
          )
select id
from a
`);

layouts('A query on one line has none in it that goes over several', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, QUERY_IN_ONE_STRING: 3 } }, `
select id, (select max(price) from sale where plant_id = p.id) as top from plant p where bed_id in (select id from bed)
---
select id,
       (
           select max(price)
           from sale
           where plant_id = p.id) as top
from plant p
where bed_id in (
    select id
    from bed)
`);

layouts('A blank before commas, wherever these stand', { dialect: 'postgresql', options: { CORTEGE_SPACE_BEFORE_COMMA: true, QUERY_EL_COMMA: 1 } }, `
insert into plant (id, name) values (1, 'a'), (2, 'b')
---
insert into plant (id , name)
values (1 , 'a')
     , (2 , 'b')
`);

layouts('No blank behind commas that begin a line', { dialect: 'postgresql', options: { CORTEGE_SPACE_AFTER_COMMA: false } }, `
insert into plant (id
, name) values (1
, 'a'), (2, 'b')
---
insert into plant (id
                  ,name)
values (1
       ,'a'),
       (2,'b')
`);

layouts('No column, commas in front of elements of several lines', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
select id
, height
+ width
, name from plant
---
select id
     , height
    + width
     , name
from plant
===
select id
, top(height
, width)
, name from plant
---
select id
     , top(height
    , width)
     , name
from plant
===
select id from plant order by id
, height desc
, height
+ width asc
---
select id
from plant
order by id
       , height desc
       , height
    + width
    asc
`);

layouts('An unfolded query counts from the line of the clause', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, SELECT_EL_WRAP: 3 } }, `
select id, (select max(price) from sale where plant_id = 5) as top, name from plant
---
select id, (
    select max(price)
    from sale
    where plant_id = 5) as top, name
from plant
===
select id from plant order by id, (select max(price) from sale where plant_id = 5), name
---
select id
from plant
order by id, (
    select max(price)
    from sale
    where plant_id = 5), name
`);

layouts('An unfolded query among the tables', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, FROM_EL_WRAP: 3 } }, `
select id from plant, (select id
from bed) b, shelf
---
select id
from plant, (
    select id
    from bed) b, shelf
`);

layouts('An unfolded query with breaks in the text', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, SELECT_KEEP_N_ITEMS_IN_LINE: 0 } }, `
select id from (select id, name from bed where height = 5
and width = 6) b
---
select id
from (
         select id,
                name
         from bed
         where height = 5
           and width = 6) b
`);

layouts('Only a query behind FROM, the joins not below the first table', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, FROM_ONLY_JOIN_INDENT: 1 } }, `
select id from (select id, name from bed where height = 5
and width = 6) b
---
select id
from (
    select id, name
    from bed
    where height = 5
      and width = 6) b
`);

layouts('The parenthesis of a query alone behind FROM', { dialect: 'postgresql', options: { SUBQUERY_CLOSING: 2, FROM_ONLY_JOIN_INDENT: 2 } }, `
select id from (select id, name from bed where height = 5
and width = 6) b
---
select id
from (select id, name
      from bed
      where height = 5
        and width = 6
) b
`);

layouts('Queries of a WITH below the parenthesis, no column', { isUnstable: true, dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, QUERY_ALIGN_ELEMENTS: false } }, `
with recursive a as (select id from bed), b as (select id from shelf) select id from a
---
with recursive
    a as (
        select id
        from bed),
    b as (
        select id
        from shelf)
select id
from a
`);

layouts('Unfolded queries of a condition that fills its lines', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, WHERE_EL_WRAP: 3 } }, `
select id from plant where bed_id in (select id
from bed) and height = 5
---
select id
from plant
where bed_id in (
    select id
    from bed) and height = 5
`);

layouts('Unfolded queries in the column of the joined tables', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2, FROM_ALIGN_JOIN_TABLES: true } }, `
select id from plant left join (select id, max(price) as top
from sale
group by id) s on s.id = plant.id
---
select id
from plant
         left join (
                       select id, max(price) as top
                       from sale
                       group by id) s on s.id = plant.id
`);

layouts('Commas in front by the setting, a direction on a line of its own', { dialect: 'postgresql', options: { QUERY_EL_COMMA: 1 } }, `
select id from plant order by top(height,
width) desc, id
---
select id
from plant
order by top(height,
             width)
    desc, id
`);

layouts('Parentheses on a new line behind WITH RECURSIVE', { isUnstable: true, dialect: 'postgresql', options: { SUBQUERY_OPENING: 3 } }, `
with recursive tall as (select id from plant), old as (select id from bed) select * from tall
---
with recursive tall as
(select id from plant),
               old as
(select id from bed)
select *
from tall
`);
