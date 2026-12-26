'use strict';

// Queries, next to sql-layout-queries.test.js: the clauses of single databases, comments between the words, and breaks where they stand seldom.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('UNION DISTINCT', { dialect: 'mysql' }, `
select id from bed union distinct select id from shelf order by id
---
select id
from bed
union
distinct
select id
from shelf
order by id
===
select id from bed
union
distinct
select id from shelf
---
select id
from bed
union
distinct
select id
from shelf
`);

layouts('A name before an equal sign, in lists with breaks', { dialect: 'sqlserver' }, `
select total=sum(price),
first_day=min(day),
kind
from sale
group by kind
---
select total=sum(price),
       first_day=min(day),
       kind
from sale
group by kind
===
select [Kind of Plant] = p.kind, [Height] = max(p.height), Number_Of_All = count(*), [First Day] = min(p.day), Bed = min(p.bed_id), State = max(p.state) from garden.plant p group by p.kind
---
select [Kind of Plant] = p.kind,
       [Height]        = max(p.height),
       Number_Of_All   = count(*),
       [First Day]     = min(p.day),
       Bed             = min(p.bed_id),
       State           = max(p.state)
from garden.plant p
group by p.kind
===
select top 5 Kind = p.kind,
(select max(price)
from sale) as top_price,
Bed = 5 from plant p
---
select top 5 Kind = p.kind,
                    (select max(price)
                     from sale) as top_price,
             Bed  = 5
from plant p
===
select 'kind' = kind,
N'height' = height,
"bed" = bed_id
from plant
---
select 'kind'    = kind,
       N'height' = height,
       "bed"     = bed_id
from plant
===
select distinct kind as k
, height = 5
from plant
---
select distinct          kind as k
              , height = 5
from plant
`);

layouts('Hint clauses of SQL Server', { dialect: 'sqlserver' }, `
select id from plant with (height, kind) where height > 3
---
select id
from plant
with (height, kind)
where height > 3
===
select top (1) id, name from garden.Queue with (rowlock, updlock, readpast) where state = 0 order by id
---
select top (1) id, name
from garden.Queue
with (rowlock, updlock, readpast)
where state = 0
order by id
`);

layouts('The columns of OPENJSON', { dialect: 'sqlserver' }, `
select j.name from bed b cross apply openjson(b.doc, '$.plants') with (name nvarchar(50) '$.name', price decimal(10,2) '$.price', tags nvarchar(max) '$.tags' as json) as j where j.price > 5
---
select j.name
from bed b
         cross apply openjson(b.doc, '$.plants')
                              with (name nvarchar(50) '$.name', price decimal(10, 2) '$.price', tags nvarchar(max) '$.tags' as json) as j
where j.price > 5
`);

layouts('The columns of JSON_TABLE and XMLTABLE', { dialect: 'postgresql' }, `
select j.* from bed b, json_table(b.doc, '$[*]' columns (id for ordinality,
name varchar(100)
path '$.name')) j
---
select j.*
from bed b,
     json_table(b.doc, '$[*]' columns (id for ordinality,
         name varchar(100)
             path '$.name')) j
===
select j.* from bed b, json_table(b.doc, '$[*]' columns (id for ordinality,
nested path '$.plants[*]'
columns (kind int path '$.kind'),
name varchar(10) path '$.name')) j
---
select j.*
from bed b,
     json_table(b.doc, '$[*]' columns (id for ordinality,
         nested path '$.plants[*]'
             columns (kind int path '$.kind'),
         name varchar(10) path '$.name')) j
`);

layouts('What stands behind the parentheses of a query', { dialect: 'sqlserver' }, `
select id from plant where names = (select ', ' + t.name from tag t for xml path(''), type)
.value('.', 'nvarchar(max)')
---
select id
from plant
where names = (select ', ' + t.name from tag t for xml path(''), type)
                  .value('.', 'nvarchar(max)')
`);

layouts('ON behind a name in brackets', { dialect: 'sqlserver' }, `
select p.id from plant as p join [bed]
on p.bed_id = bed.id
---
select p.id
from plant as p
         join [bed] on p.bed_id = bed.id
`);

layouts('PIVOT and UNPIVOT with breaks', { dialect: 'sqlserver' }, `
select * from sale
pivot
(
sum(price)
for month
in
(
[jan],
[feb]
)
) as p
---
select *
from sale
         pivot
         (
         sum(price)
         for month
         in
             (
             [jan],
             [feb]
             )
         ) as p
===
select * from plant p join sale
pivot (
sum(price)
for month in ([1], [2])) v on v.id = p.id
---
select *
from plant p
         join sale
    pivot (
    sum(price)
    for month in ([1], [2])) v on v.id = p.id
===
select * from sale s
pivot (sum(price) for month in ([1], [2])) join bed on kind = bed.kind
---
select *
from sale s
         pivot (sum(price) for month in ([1], [2]))
         join bed on kind = bed.kind
===
select * from bed b left join (select kind, price from sale)
pivot (sum(price) for month in ([1], [2])) p on p.kind = b.kind
---
select *
from bed b
         left join (select kind, price from sale)
    pivot (sum(price) for month in ([1], [2])) p on p.kind = b.kind
`);

layouts('PIVOT and UNPIVOT of Oracle with breaks', { dialect: 'oracle' }, `
select * from sale pivot(sum(price),count(*) for month in(jan,feb,  mar)) p
---
select *
from sale pivot (sum(price),count(*) for month in (jan,feb, mar)) p
===
select * from sale pivot (sum(price) as total,
 count(*) as n
 for month in (
'jan' as jan
, 'feb' as feb))
---
select *
from sale pivot (sum(price) as total,
    count(*) as n
    for month in (
        'jan' as jan
        , 'feb' as feb))
===
select * from sale unpivot(price for month in(jan,feb,  mar)) p
---
select *
from sale unpivot (price for month in (jan,feb, mar)) p
`);

layouts('CONNECT BY NOCYCLE', { dialect: 'oracle' }, `
select id from bed connect by nocycle parent = prior id and level <= 5
---
select id
from bed
connect by nocycle parent = prior id
       and level <= 5
===
select id from bed connect by nocycle parent = prior id or prior shelf_id = house_id
---
select id
from bed
connect by nocycle parent = prior id
        or prior shelf_id = house_id
`);

layouts('The sign for an outer join', { dialect: 'oracle' }, `
select p.id from plant p, bed b where p.bed_id = b.id( + )
---
select p.id
from plant p,
     bed b
where p.bed_id = b.id(+)
===
select p.id from plant p, bed b where b.id (+) = 5
---
select p.id
from plant p,
     bed b
where b.id (+) = 5
`);

layouts('Joins with a partition', { dialect: 'oracle' }, `
select d.day, s.price from sale s partition by (s.kind) right outer join days d on d.day = s.day
---
select d.day, s.price
from sale s partition by (s.kind)
         right outer join days d on d.day = s.day
===
select d.day, s.price from days d left join sale s partition by (s.kind, s.price)
on d.day = s.day
---
select d.day, s.price
from days d
         left join sale s partition by (s.kind, s.price)
                   on d.day = s.day
`);

layouts('The partitions of a table of MySQL', { dialect: 'mysql' }, `
select id from garden.sale partition
(p0, p1) s
---
select id
from garden.sale partition
    (p0, p1) s
`);

layouts('STRAIGHT_JOIN stays in its line, and ON stands below the table before it', { dialect: 'mysql' }, `
select p.id from plant p
straight_join bed b
on b.id = p.bed_id where p.height > 3
---
select p.id
from plant p
         straight_join bed b
     on b.id = p.bed_id
where p.height > 3
===
select p.id from plant p join shelf s on s.id = p.shelf_id
straight_join bed b
on b.id = p.bed_id
---
select p.id
from plant p
         join shelf s on s.id = p.shelf_id
    straight_join bed b
              on b.id = p.bed_id
===
select p.id from plant p
straight_join
bed b on b.id = p.bed_id
---
select p.id
from plant p
         straight_join
         bed b on b.id = p.bed_id
`);

layouts('Joins in parentheses', { dialect: 'postgresql' }, `
select p.id from (plant p inner join bed b on b.id = p.bed_id and b.width = 5 inner join shelf s on s.id = b.shelf_id and s.kind = 'f' inner join house h on h.id = s.house_id)
---
select p.id
from (plant p inner join bed b on b.id = p.bed_id and b.width = 5 inner join shelf s on s.id = b.shelf_id and s.kind = 'f' inner join house h
      on h.id = s.house_id)
`);

layouts('Comments among the words of a join', { dialect: 'postgresql' }, `
select p.id from plant p left -- c
outer join bed b on b.id = p.bed_id
---
select p.id
from plant p
         left -- c
         outer join bed b on b.id = p.bed_id
===
select p.id from plant p left /* c */ outer join bed b on b.id = p.bed_id
---
select p.id
from plant p
         left /* c */
         outer join bed b on b.id = p.bed_id
===
select id from plant cross /* c */ join bed
---
select id
from plant
         cross /* c */
         join bed
===
select id from plant natural -- c
 join bed
---
select id
from plant
         natural -- c
         join bed
`);

layouts('Comments behind WITH', { dialect: 'postgresql' }, `
with recursive -- all beds
tree as (select id from bed) select id from tree
---
with recursive -- all beds
    tree as (select id from bed)
select id
from tree
===
with -- c
tree as (select 1)
, bush as (select 2)
select 1
---
with -- c
    tree as (select 1)
   , bush as (select 2)
select 1
`);

layouts('DISTINCT and ON on lines of their own', { dialect: 'postgresql' }, `
select distinct
on (kind)
 kind from plant
---
select distinct
    on (kind) kind
from plant
`);

layouts('LIMIT, OFFSET and FETCH with an expression', { dialect: 'postgresql' }, `
select id from plant limit (bed_id
+ 5)
---
select id
from plant
limit (bed_id
    + 5)
===
select id from plant limit(5)
---
select id
from plant
limit(5)
===
select id from plant limit 5::bigint
---
select id
from plant
limit 5::bigint
===
select id from plant limit coalesce(:lim, 10) offset coalesce(:off, 0)
---
select id
from plant
limit coalesce(:lim, 10) offset coalesce(:off, 0)
===
select id from plant limit cast(5 as int)
---
select id
from plant
limit cast(5 as int)
===
select id from plant limit (select 5)
---
select id
from plant
limit (select 5)
===
select id from plant limit 10 offset f(5, 6)
---
select id
from plant
limit 10 offset f(5, 6)
`);

layouts('FETCH with an expression', { dialect: 'sqlserver' }, `
select id from plant order by id offset @page*@size rows fetch next (@size) rows only
---
select id
from plant
order by id
offset @page * @size rows fetch next (@size) rows only
===
select id from plant order by id offset (@page - 1) * @size rows fetch next @size rows only
---
select id
from plant
order by id
offset (@page - 1) * @size rows fetch next @size rows only
`);

layouts('LIMIT with two numbers', { dialect: 'mysql' }, `
select id from plant limit 5,10
---
select id
from plant
limit 5,10
`);

layouts('TOP with an expression', { dialect: 'sqlserver' }, `
select top (@size +
 1) id from plant
---
select top (@size +
            1) id
from plant
===
select top (case when @size > 5
then 5 else 6 end) id from plant
---
select top (case
                when @size > 5
                    then 5
                else 6 end) id
from plant
===
select top (datediff(day, @first,
 @last) + 1) id from plant
---
select top (datediff(day, @first,
                     @last) + 1) id
from plant
`);

layouts('Without a blank behind the word', { dialect: 'postgresql' }, `
select(id), name from plant
---
select(id), name
from plant
===
select distinct(kind) from plant
---
select distinct(kind)
from plant
===
select kind from plant group by(kind)
---
select kind
from plant
group by(kind)
===
select*from plant
---
select*
from plant
===
select distinct*from plant
---
select distinct*
from plant
===
select all(id), name from plant
---
select all(id), name
from plant
`);

layouts('Comments before the first of the elements that begin with commas', { dialect: 'postgresql' }, `
select
-- the number
plant_id
, name
, kind from plant
---
select
-- the number
    plant_id
     , name
     , kind
from plant
===
select -- c
height -- c
, name -- d
, kind -- e
from plant
---
select      -- c
    height  -- c
     , name -- d
     , kind -- e
from plant
===
select /* c */
id
, name
, kind from plant
---
select /* c */
    id
     , name
     , kind
from plant
===
select
    -- numbers
    id
    , name
    , sum(price) as total -- the sum
    -- more
    , kind
from plant
---
select
     -- numbers
    id
     , name
     , sum(price) as total -- the sum
     -- more
     , kind
from plant
===
select id from -- c
plant
, bed
, shelf
---
select id
from -- c
    plant
   , bed
   , shelf
===
select kind from plant group by -- c
kind
, name
, bed_id
---
select kind
from plant
group by -- c
    kind
       , name
       , bed_id
`);

layouts('LATERAL', { dialect: 'postgresql' }, `
select p.id from plant p left join lateral(select max(price) from sale) s on true
---
select p.id
from plant p
         left join lateral (select max(price) from sale) s on true
===
select id from plant left join lateral ( values (1), (2) ) v on true
---
select id
from plant
         left join lateral ( values (1), (2) ) v on true
`);

layouts('VALUES ROW', { dialect: 'mysql' }, `
values
row(1, 2),
row(3, 4)
---
values
    row (1, 2), row
        (3, 4)
`);

layouts('A short query on a line of its own behind a comment', { dialect: 'postgresql' }, `
select n from /* the numbers */
(select id n from plant where height > 3) x
---
select n
from /* the numbers */
        (select id n from plant where height > 3) x
`);

layouts('The words of the outermost group on lines of their own', { dialect: 'postgresql' }, `
select kind from plant
group by grouping sets ((),
 (kind))
---
select kind
from plant
group by grouping sets ((),
    (kind))
`);

layouts('A sorting with commas in front, elements of several lines', { dialect: 'postgresql' }, `
select id from plant order by id
, height
+ width
, name
---
select id
from plant
order by id
       , height
    + width
       , name
===
select id from plant order by height
+ width
, name
---
select id
from plant
order by height
    + width
       , name
===
select id from plant group by id
, height
+ width
, name
---
select id
from plant
group by id
       , height
    + width
       , name
===
select id from plant order by id
, height + width +
depth asc
---
select id
from plant
order by id
       , height + width +
         depth
    asc
===
select id from plant order by top(height,
width) desc
, id
---
select id
from plant
order by top(height,
             width)
    desc
       , id
===
select id from plant order by id
, height desc
, case when kind = 5 then 6
else 7 end asc
, name
---
select id
from plant
order by id
       , height desc
       , case
             when kind = 5 then 6
             else 7 end
                asc
       , name
===
select id from plant order by id
, (select max(price)
from sale) desc nulls last
, name
---
select id
from plant
order by id
       , (select max(price)
          from sale)
    desc nulls last
       , name
`);

layouts('A short query with a break in the text begins a line of a sorting', { dialect: 'postgresql' }, `
select id from plant order by id, (select
height), name
---
select id
from plant
order by id,
         (select height), name
`);

layouts('The direction of a sorting on a line of its own', { dialect: 'postgresql' }, `
select id from plant order by id, top(height,
width)
desc, name
---
select id
from plant
order by id, top(height,
                 width)
    desc, name
`);

layouts('A query as an argument', { dialect: 'postgresql' }, `
select greatest(
(select max(price) from sale), 2
) as top from plant
---
select greatest(
               (select max(price) from sale), 2
       ) as top
from plant
===
select height, array(
select id from bed where kind = 'big'
) as beds from plant
---
select height,
       array(
               select id from bed where kind = 'big'
       ) as beds
from plant
`);

layouts('Comments in CAST and in CASE', { dialect: 'postgresql' }, `
select id, cast(
-- c
case kind when 1 then 2 else 3 end as int) as k from plant
---
select id,
       cast(
-- c
               case kind when 1 then 2 else 3 end as int) as k
from plant
===
select id, cast(
-- c
rank() over (partition by kind order by day) as int) as k from plant
---
select id,
       cast(
-- c
               rank() over (partition by kind order by day) as int) as k
from plant
===
select id, sum(case kind
 -- the first
 -- and the second
 when 1 then 2
 else 3 end) from plant
---
select id,
       sum(case kind
           -- the first
           -- and the second
               when 1 then 2
               else 3 end)
from plant
`);

layouts('A single argument behind DISTINCT begins a line where it does not fit', { dialect: 'postgresql' }, `
select id, count(distinct long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_x) as n, name from plant
---
select id,
       count(distinct
             long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_x) as n,
       name
from plant
===
select id, sum(distinct coalesce(height, width, depth, long_name_long_name_long_name_long_name_long_name_long_name_long_namex)) as n, name from plant
---
select id,
       sum(distinct
           coalesce(height, width, depth, long_name_long_name_long_name_long_name_long_name_long_name_long_namex)) as n,
       name
from plant
`);

layouts('GROUP_CONCAT over the margin', { dialect: 'mysql' }, `
select id, group_concat(distinct long_name_long_name_long_name_long_name_long_name_long_namex order by name separator ' | ') as names, kind from plant
---
select id,
       group_concat(distinct long_name_long_name_long_name_long_name_long_name_long_namex order by name separator
                    ' | ') as names,
       kind
from plant
===
select id, group_concat(distinct kind, long_name_long_name_long_name_long_name_long_name_long_name_long_namex order by name, id) as names, kind from plant
---
select id,
       group_concat(distinct kind, long_name_long_name_long_name_long_name_long_name_long_name_long_namex order by name,
                    id) as names,
       kind
from plant
`);

layouts('MATCH AGAINST and an INTERVAL over the margin', { dialect: 'mysql' }, `
select id, match (name, notes) against ('long_name_long_name_long_name_long_name_long_name_long_name_long_namex' in natural language mode) as score from plant
---
select id,
       match(name, notes)
             against('long_name_long_name_long_name_long_name_long_name_long_name_long_namex' in natural language
                     mode) as score
from plant
===
select id, date_add(day_of_the_first_sale, interval long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_namex day) as next from plant
---
select id,
       date_add(day_of_the_first_sale, interval
                long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_namex day) as next
from plant
`);

layouts('CONVERT USING with breaks', { dialect: 'mysql' }, `
select id, convert(name using
utf8mb4) from plant
---
select id,
       convert(name using
               utf8mb4)
from plant
===
select id, convert(name
using utf8mb4) from plant
---
select id,
       convert(name
               using utf8mb4)
from plant
`);

layouts('Named windows over the margin', { dialect: 'postgresql' }, `
select id from plant window w as (partition by kind order by day), v as (partition by kind, long_name_long_name_long_name_long_name_long_namex order by day rows between unbounded preceding and current row)
---
select id
from plant
window w as (partition by kind order by day),
       v as (partition by kind, long_name_long_name_long_name_long_name_long_namex order by day
               rows between unbounded preceding and current row)
===
select id from plant window w as (partition by kind order by day), v as (partition by kind, long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_namex order by day rows between unbounded preceding and current row)
---
select id
from plant
window w as (partition by kind order by day),
       v as (
               partition by kind, long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_namex
               order by day rows between unbounded preceding and current row)
`);

layouts('The frame of a window with breaks', { dialect: 'postgresql' }, `
select id, sum(price) over (order by day range between interval '1' day
preceding and interval
'1' day following) from sale
---
select id,
       sum(price) over (order by day range between interval '1' day
           preceding and interval
               '1' day following)
from sale
===
select id, sum(price) over w from sale window w as (partition by kind
order by day rows between unbounded preceding
and current row)
---
select id, sum(price) over w
from sale
window w as (partition by kind
        order by day rows between unbounded preceding
            and current row)
`);

layouts('The fields of an interval of Oracle', { dialect: 'oracle' }, `
select (last_day - first_day) day(3) to second(2) as d, kind from plant
---
select (last_day - first_day) day (3) to second (2) as d, kind
from plant
===
select id from plant where (last_day - first_day) day to second(2) > height and kind = 1
---
select id
from plant
where (last_day - first_day) day to second (2) > height
  and kind = 1
`);

layouts('The braces of ODBC', { dialect: 'postgresql' }, `
select { fn concat('a', 'b') }, {d '2026-01-01'}, {ts '2026-01-01 10:00:00'}
---
select { fn concat('a', 'b') }, {d '2026-01-01'}, {ts '2026-01-01 10:00:00'}
===
select {fn convert(id, sql_varchar)}, {t '10:00:00'}, { ts '2026-01-01' } from plant
---
select {fn convert(id, sql_varchar)}, {t '10:00:00'}, { ts '2026-01-01' }
from plant
`);

layouts('A direction behind a break in an argument', { dialect: 'sqlserver' }, `
select string_agg(name order by height
desc, ',') from plant
---
select string_agg(name order by height
                  desc, ',')
from plant
`);

layouts('ROW keeps the blanks behind its commas', { dialect: 'postgresql' }, `
select row(1, 2), row (1,2), (1, 2), row(p.*) from plant p
---
select row (1, 2), row (1,2), (1, 2), row (p.*)
from plant p
`);

layouts('ROW is a call in H2', { dialect: 'h2' }, `
select row (1, 2), row(1,2), (1, 2) from plant
---
select row(1, 2), row(1, 2), (1, 2)
from plant
`);

layouts('A query of up to 72 letters stays on its line with breaks beside its parentheses', { dialect: 'postgresql' }, `
select id from plant where bed_id in (
select id from bed where kind = 'long_name_long_name_long_name_long_namx')
---
select id
from plant
where bed_id in (select id
                 from bed
                 where kind = 'long_name_long_name_long_name_long_namx')
===
select id from plant where exists (select id from bed where kind = 'long_name_long_name_long_name_long_namx'
)
---
select id
from plant
where exists (select id
              from bed
              where kind = 'long_name_long_name_long_name_long_namx')
===
select id, (
select max(price) from sale where kind = 'long_name_long_name_long_nax') as top from plant
---
select id,
       (select max(price)
        from sale
        where kind = 'long_name_long_name_long_nax') as top
from plant
===
select p.id from (
select id from bed where kind = 'long_name_long_name_long_name_long_namx') p
---
select p.id
from (select id
      from bed
      where kind = 'long_name_long_name_long_name_long_namx') p
`);

layouts('A comma at the end while the rows are written', { isBroken: true, dialect: 'mysql' }, `
values row(1, 2), row(3, 4),
---
values row (1, 2), row
           (3, 4),
===
values row(), row
---
values row (), row
`);

layouts('The column of AS is as wide as the longest element is before its lines are divided', { isUnstable: true, dialect: 'postgresql' }, `
select id as number,
cast(case when kind = 'UTF8' then 'UCS' else long_name_long_name_long_name_long_name_long_nax end as text) as name,
day as last from plant
---
select id                                                                                                         as number,
       cast(case
                when kind = 'UTF8' then 'UCS'
                else long_name_long_name_long_name_long_name_long_nax end as text)                                as name,
       day                                                                                                        as last
from plant
===
select id as number,
sum(long_name_long_name_long_name_long_name_long_name_longx) over (partition by region order by sold_on) as running,
day as last from sale
---
select id                                                                                                       as number,
       sum(long_name_long_name_long_name_long_name_long_name_longx)
       over (partition by region order by sold_on)                                                              as running,
       day                                                                                                      as last
from sale
===
select id as number,
sum(price) over (partition by long_name_long_name_long_name_long_name_long_name_long_nx order by sold_on) as running,
day as last from sale
---
select id                                                                                                        as number,
       sum(price)
       over (partition by long_name_long_name_long_name_long_name_long_name_long_nx order by sold_on)            as running,
       day                                                                                                       as last
from sale
`);

layouts('Two parentheses that are still open behind FROM', { isBroken: true, dialect: 'mysql' }, `
select id from ((select id
---
select id
from ((select id
`);

layouts('DISTINCT in parentheses without a function', { isBroken: true, dialect: 'postgresql' }, `
select (distinct kind) from plant
---
select (distinct kind)
from plant
===
select id, (distinct kind) from plant where height > 5
---
select id, (distinct kind)
from plant
where height > 5
`);
