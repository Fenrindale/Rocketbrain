'use strict';

// Settings of queries and expressions, next to sql-layout-query-settings.test.js: texts where two rules meet, where the length counts, and the words that few people write.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('SUBQUERY_CONTENT, a query that is short stays', { isUnstable: true, dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2 } }, `
select id from plant where bed_id in (select id from bed where kind = 'big' and height > 5 and width > 3)
---
select id
from plant
where bed_id in (
    select id
    from bed
    where kind = 'big' and height > 5 and width > 3)
===
select id, exists (select 1 from sale where plant_id = p.id and price > 5 and day > '2026-01-01') as sold from plant p
---
select id,
       exists (
           select 1
           from sale
           where plant_id = p.id and price > 5 and day > '2026-01-01') as sold
from plant p
===
select id from plant where not exists (select 1 from sale where plant_id = plant.id and price > 5 and kind = 6)
---
select id
from plant
where not exists (
    select 1
    from sale
    where plant_id = plant.id and price > 5 and kind = 6)
===
select id from plant where (bed_id, kind) = (select id, kind from bed where name = 'the long one' and height > 5)
---
select id
from plant
where (bed_id, kind) = (
    select id, kind
    from bed
    where name = 'the long one' and height > 5)
===
select id from (select id from bed where kind = 'big' and height > 5 union all select id from shelf where kind = 'small') x
---
select id
from (
         select id from bed where kind = 'big' and height > 5 union all select id from shelf where kind = 'small') x
===
select greatest((select max(price) from sale), 2) from plant
---
select greatest((
                    select max(price)
                    from sale), 2)
from plant
===
select height, array(select id from bed) from plant
---
select height, array(select id from bed)
from plant
===
with b as (select id from bed where kind = 'big' and height > 5 and width > 3 and depth > 7 and name <> 'x') select id from b
---
with b as (
    select id from bed where kind = 'big' and height > 5 and width > 3 and depth > 7 and name <> 'x')
select id
from b
`);

layouts('SUBQUERY_CONTENT below the opening one', { isUnstable: true, dialect: 'postgresql', options: { SUBQUERY_CONTENT: 3 } }, `
select id from plant where bed_id in (select id from bed where kind = 'big' and height > 5 and width > 3)
---
select id
from plant
where bed_id in (
                select id
                from bed
                where kind = 'big' and height > 5 and width > 3)
===
select id from (select id from bed where kind = 'big' and height > 5 union all select id from shelf where kind = 'small') x
---
select id
from (
     select id from bed where kind = 'big' and height > 5 union all select id from shelf where kind = 'small') x
`);

layouts('SUBQUERY_OPENING on a line of its own', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 2 } }, `
with b as (select id from bed) select id from b
---
with b as (select id from bed)
select id
from b
===
select id from plant where exists (select 1 from bed where kind = 'long_name_long_name_long_name_long_name_long_namex')
---
select id
from plant
where exists
          (select 1 from bed where kind = 'long_name_long_name_long_name_long_name_long_namex')
===
select id from plant where not exists (select 1 from bed where kind = 'long_name_long_name_long_name_long_namex') and height = 5
---
select id
from plant
where not exists
    (select 1 from bed where kind = 'long_name_long_name_long_name_long_namex')
  and height = 5
`);

layouts('SUBQUERY_OPENING below the line', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 3 } }, `
select id from plant where exists (select 1 from bed where kind = 'long_name_long_name_long_name_long_name_long_namex')
---
select id
from plant
where exists
      (select 1 from bed where kind = 'long_name_long_name_long_name_long_name_long_namex')
`);

layouts('SUBQUERY_CLOSING, a query on one line that does not fit', { dialect: 'postgresql', options: { SUBQUERY_CLOSING: 2 } }, `
select id from (select id, kind from bed where name = 'long_name_long_name_long_name_long_name_long_name_long_name_long_name_lox') x
---
select id
from (select id, kind from bed where name = 'long_name_long_name_long_name_long_name_long_name_long_name_long_name_lox'
     ) x
===
select id, (select max(price) from sale where name = 'long_name_long_name_long_name_long_name_long_name_long_name_longx') as top from plant
---
select id,
       (select max(price) from sale where name = 'long_name_long_name_long_name_long_name_long_name_long_name_longx'
       ) as top
from plant
===
select id from bed union (select id
from shelf
order by id, kind)
---
select id
from bed
union
(select id
 from shelf
 order by id, kind
)
`);

layouts('SUBQUERY_CLOSING below the opening one', { dialect: 'postgresql', options: { SUBQUERY_CLOSING: 3 } }, `
select id from (select id, kind from bed where name = 'long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_x') x
---
select id
from (select id, kind
      from bed
      where name = 'long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_x'
     ) x
===
select id from bed union (select id
from shelf
order by id, kind)
---
select id
from bed
union
(select id
 from shelf
 order by id, kind
)
`);

layouts('ORDER_EL_LINE does not reach a query in parentheses', { dialect: 'postgresql', options: { ORDER_EL_LINE: 101 } }, `
select id from (select id, max(height)
from bed
group by id
order by id, kind) x order by id, kind
---
select id
from (select id, max(height)
      from bed
      group by id
      order by id, kind) x
order by
    id, kind
`);

layouts('SELECT_NEW_LINE_AFTER_ALL_DISTINCT behind TOP', { dialect: 'sqlserver', options: { SELECT_NEW_LINE_AFTER_ALL_DISTINCT: true } }, `
select top 5 id, name, kind, height, width, depth, bed_id, day, state from plant
---
select top 5
       id,
       name,
       kind,
       height,
       width,
       depth,
       bed_id,
       day,
       state
from plant
===
select top (5) with ties id, name, kind, height, width, depth, bed_id, day, state from plant
---
select top (5) with ties
       id,
       name,
       kind,
       height,
       width,
       depth,
       bed_id,
       day,
       state
from plant
`);

layouts('SELECT_NEW_LINE_AFTER_ALL_DISTINCT behind the words of MySQL', { dialect: 'mysql', options: { SELECT_NEW_LINE_AFTER_ALL_DISTINCT: true } }, `
select straight_join id, name, kind, height, width, depth, bed_id, day, state from plant
---
select straight_join
       id,
       name,
       kind,
       height,
       width,
       depth,
       bed_id,
       day,
       state
from plant
===
select sql_calc_found_rows id, name, kind, height, width, depth, bed_id, day, state from plant
---
select sql_calc_found_rows
       id,
       name,
       kind,
       height,
       width,
       depth,
       bed_id,
       day,
       state
from plant
===
select /*+ no_index(plant) */ distinct id, name, kind, height, width, depth, bed_id, day, state from plant
---
select /*+ no_index(plant) */ distinct
                              id,
                              name,
                              kind,
                              height,
                              width,
                              depth,
                              bed_id,
                              day,
                              state
from plant
`);

layouts('SELECT_USE_AS_WORD changes only the elements of a SELECT', { isWorded: true, dialect: 'oracle', options: { SELECT_USE_AS_WORD: 1 } }, `
select kind k, height as h from sale pivot (sum(price) as total for month in (1 as jan, 2 as feb))
---
select kind as k, height as h
from sale pivot (sum(price) as total for month in (1 as jan, 2 as feb))
`);

layouts('SELECT_USE_AS_WORD in what a change gives back', { isWorded: true, dialect: 'postgresql', options: { SELECT_USE_AS_WORD: 1 } }, `
delete from plant where id = 5 returning id i, name as n
---
delete
from plant
where id = 5
returning id i, name as n
`);

layouts('Names that are quoted', { isWorded: true, dialect: 'mysql', options: { QUOTE_IDENTIFIER: 2 } }, `
select id, 5 from dual where kind = 5
---
select \`id\`, 5
from dual
where \`kind\` = 5
`);

layouts('FROM_ONLY_JOIN_INDENT and a PIVOT', { dialect: 'sqlserver', options: { FROM_ONLY_JOIN_INDENT: 1 } }, `
select * from sale s
pivot (sum(price) for month in ([1], [2])) p
---
select *
from sale s
    pivot (sum(price) for month in ([1], [2])) p
===
select * from sale
unpivot (price for month in ([1], [2])) p
---
select *
from sale
    unpivot (price for month in ([1], [2])) p
`);

layouts('QUERY_ALIGN_ELEMENTS and a PIVOT', { dialect: 'sqlserver', options: { QUERY_ALIGN_ELEMENTS: false } }, `
select * from sale s
pivot (sum(price) for month in ([1], [2])) p
---
select *
from sale s
    pivot (sum(price) for month in ([1], [2])) p
`);

layouts('QUERY_ALIGN_ELEMENTS and WITH RECURSIVE', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
with recursive a as (
select id from bed
where kind = 5
union all select 2), b as (select id
from shelf) select id from a
---
with recursive
    a as (select id
          from bed
          where kind = 5
          union all
          select 2),
    b as (select id
          from shelf)
select id
from a
`);

layouts('QUERY_IN_ONE_STRING, a list of many elements is too long for it', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 3 } }, `
select name, height, width, depth, kind, bed_id, first_day, last_day, state_of_the_plant from plant where height = 5
---
select name,
       height,
       width,
       depth,
       kind,
       bed_id,
       first_day,
       last_day,
       state_of_the_plant
from plant
where height = 5
`);

layouts('SELECT_EL_WRAP, all or none by the letters of the clause', { dialect: 'mysql', options: { SELECT_EL_WRAP: 2 } }, `
select name, height, f(g(h(kind))), a.b, long_name_long_name_long_name_long_name_long_name_long_name_long_name_longx from plant
---
select name,
       height,
       f(g(h(kind))),
       a.b,
       long_name_long_name_long_name_long_name_long_name_long_name_long_name_longx
from plant
`);

layouts('WHERE_EL_WRAP, all or none by the letters of the clause', { dialect: 'mysql', options: { WHERE_EL_WRAP: 2 } }, `
select id from plant where kind in ('tree', 'bush') and f(g(h(name)), a.b) = 5 and kind <> 'long_name_long_name_long_name_long_name_long_nx'
---
select id
from plant
where kind in ('tree', 'bush')
  and f(g(h(name)), a.b) = 5
  and kind <> 'long_name_long_name_long_name_long_name_long_nx'
`);

layouts('ORDER_EL_WRAP, all or none by the letters of the clause', { dialect: 'mysql', options: { ORDER_EL_WRAP: 2 } }, `
select id from plant order by name_of_the_plant, height_of_the_plant, width_of_the_plant, f(g(h(kind, day), id), bed), a.bcdefgh, ijklm
---
select id
from plant
order by name_of_the_plant,
         height_of_the_plant,
         width_of_the_plant,
         f(g(h(kind, day), id), bed),
         a.bcdefgh,
         ijklm
`);

layouts('FROM_EL_WRAP, all or none by the letters of the clause', { dialect: 'mysql', options: { FROM_EL_WRAP: 2 } }, `
select id from garden.plant p, garden.bed b, house.shelf s, long_name_long_name_long_name_long_name_long_name_long_name_long_nx t
---
select id
from garden.plant p,
     garden.bed b,
     house.shelf s,
     long_name_long_name_long_name_long_name_long_name_long_name_long_nx t
`);

layouts('FROM_INDENT_JOIN and STRAIGHT_JOIN', { dialect: 'mysql', options: { FROM_INDENT_JOIN: false } }, `
select p.id from plant p
straight_join bed b
on b.id = p.bed_id join shelf s on s.id = p.shelf_id
---
select p.id
from plant p
         straight_join bed b
     on b.id = p.bed_id
     join shelf s on s.id = p.shelf_id
`);

layouts('CORTEGE_SPACE_WITHIN_PARENTHESES in the hints of SQL Server', { dialect: 'sqlserver', options: { CORTEGE_SPACE_WITHIN_PARENTHESES: true } }, `
select id from plant with (nolock) join bed with (nolock, index (by_name, by_kind)) on bed_id = id
---
select id
from plant with ( nolock )
         join bed with ( nolock, index ( by_name, by_kind )) on bed_id = id
`);

layouts('CORTEGE_SPACE_BEFORE_COMMA in the hints of SQL Server', { dialect: 'sqlserver', options: { CORTEGE_SPACE_BEFORE_COMMA: true } }, `
select id from plant with (nolock, index (by_name, by_kind))
---
select id
from plant
with (nolock, index (by_name, by_kind))
`);

layouts('CORTEGE_SPACE_AFTER_COMMA in the hints of MySQL', { dialect: 'mysql', options: { CORTEGE_SPACE_AFTER_COMMA: false } }, `
select id from plant force index (by_name, by_kind)
---
select id
from plant force index (by_name,by_kind)
`);

layouts('EXPR_SPACE_WITHIN_PARENTHESES in TOP', { dialect: 'sqlserver', options: { EXPR_SPACE_WITHIN_PARENTHESES: true } }, `
select top (5) id from plant where (height + 5) * 3 > 7
---
select top ( 5 ) id
from plant
where ( height + 5 ) * 3 > 7
`);

layouts('EXPR_SPACE_WITHIN_PARENTHESES in ROW', { dialect: 'postgresql', options: { EXPR_SPACE_WITHIN_PARENTHESES: true } }, `
select row (1, 2), (1, 2) from plant
---
select row ( 1, 2 ), (1, 2)
from plant
`);

layouts('EXPR_CALL_SPACE_BEFORE_COMMA in calls with words', { dialect: 'mysql', options: { EXPR_CALL_SPACE_BEFORE_COMMA: true } }, `
select group_concat(kind order by name, id), convert(id, char(10)) from plant
---
select group_concat(kind order by name , id), convert(id , char(10))
from plant
`);

layouts('EXPR_CALL_SPACE_AFTER_COMMA in CONVERT', { dialect: 'sqlserver', options: { EXPR_CALL_SPACE_AFTER_COMMA: false } }, `
select convert(varchar(10), day, 120), try_convert(int, name) from plant
---
select convert(varchar(10),day,120), try_convert(int,name)
from plant
`);

layouts('EXPR_CALL_SPACE_INSIDE_PARENTHESES in AGAINST', { dialect: 'mysql', options: { EXPR_CALL_SPACE_INSIDE_PARENTHESES: true } }, `
select match (name) against ('tree' in boolean mode) from plant
---
select match( name ) against( 'tree' in boolean mode )
from plant
`);

layouts('EXPR_CALL_SPACE_INSIDE_PARENTHESES in ARRAY', { dialect: 'postgresql', options: { EXPR_CALL_SPACE_INSIDE_PARENTHESES: true } }, `
select id, array(select id from bed) from plant
---
select id, array( select id from bed )
from plant
`);

layouts('A table without the last parenthesis', { isBroken: true, dialect: 'mysql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
select id from plant p, ((select 5) x
---
select id
from plant p,
    ((select 5) x
`);
