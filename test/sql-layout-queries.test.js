'use strict';

// The layout of queries and of the expressions in them.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('A query on one line gets a line for every clause', { dialect: 'postgresql' }, `
select id, name from plant where height > 3 and kind = 'tree' order by name, id limit 10
---
select id, name
from plant
where height > 3
  and kind = 'tree'
order by name, id
limit 10
===
select kind, count(*) as n from plant group by kind having count(*) > 1
---
select kind, count(*) as n
from plant
group by kind
having count(*) > 1
===
select * from plant
---
select *
from plant
===
select 1
---
select 1
`);

layouts('More than five elements of a SELECT stand below each other', { dialect: 'postgresql' }, `
select id, name, kind, height, bed, planted from plant
---
select id, name, kind, height, bed, planted
from plant
===
select id, name, kind, height, bed from plant
---
select id, name, kind, height, bed
from plant
===
select id,
name from plant
---
select id,
       name
from plant
`);

layouts('A JOIN stands to the right of the first table and ON stays behind it', { dialect: 'postgresql' }, `
select p.name from plant p join bed b on p.bed = b.id left join spot s on b.spot = s.id and s.wide > 2 where p.id = 1
---
select p.name
from plant p
         join bed b on p.bed = b.id
         left join spot s on b.spot = s.id and s.wide > 2
where p.id = 1
===
select name from plant join bed using (bed_id) cross join spot
---
select name
from plant
         join bed using (bed_id)
         cross join spot
===
select a.id from plant a, bed b where a.bed = b.id
---
select a.id
from plant a,
     bed b
where a.bed = b.id
`);

layouts('OR and AND of WHERE stand each on a line below the condition before it', { dialect: 'postgresql' }, `
select id from plant where kind = 'tree' or kind = 'bush'
---
select id
from plant
where kind = 'tree'
   or kind = 'bush'
===
select id from plant where (kind = 'tree' or kind = 'bush') and not old and height between 1 and 2
---
select id
from plant
where (kind = 'tree' or kind = 'bush')
  and not old
  and height between 1 and 2
===
select id from plant where kind = 'tree' and (height > 3 or
height < 1)
---
select id
from plant
where kind = 'tree'
  and (height > 3 or
       height < 1)
`);

layouts('A subquery stays on one line as long as it is on one and has one table', { dialect: 'postgresql' }, `
select id from plant where bed in (select id from bed where wide > 2)
---
select id
from plant
where bed in (select id from bed where wide > 2)
===
select id from plant where bed in (select id
from bed where wide > 2)
---
select id
from plant
where bed in (select id
              from bed
              where wide > 2)
===
select id from (select id from plant p, bed b where p.bed = b.id) q
---
select id
from (select id
      from plant p,
           bed b
      where p.bed = b.id) q
===
select name, (select max(id) from bed) as top from plant
---
select name, (select max(id) from bed) as top
from plant
===
select id from plant p where exists (select 1 from bed b join spot s on s.id = b.spot)
---
select id
from plant p
where exists (select 1
              from bed b
                       join spot s on s.id = b.spot)
`);

layouts('WITH and UNION', { dialect: 'postgresql' }, `
with tall as (select id from plant where height > 3) select id from tall
---
with tall as (select id from plant where height > 3)
select id
from tall
===
with tall as (select id from plant where height > 3), small as (select id from plant where height < 1) select id from tall union all select id from small order by id
---
with tall as (select id from plant where height > 3),
     small as (select id from plant where height < 1)
select id
from tall
union all
select id
from small
order by id
===
select id from plant union select id from bed
---
select id
from plant
union
select id
from bed
===
(select id from plant) union (select id from bed)
---
    (select id from plant)
    union
    (select id from bed)
===
values (1, 'a'), (2, 'b')
---
values (1, 'a'),
       (2, 'b')
`);

layouts('The clauses that only one dialect has', { dialect: 'sqlserver' }, `
select top 5 id, name from plant with (nolock) where id > 3 option (recompile)
---
select top 5 id, name
from plant with (nolock)
where id > 3
option (recompile)
===
select id from plant for xml path('p'), root('q')
---
select id
from plant
for xml path('p'), root('q')
===
select id, row_number() over (partition by kind order by id) as n from plant
---
select id, row_number() over (partition by kind order by id) as n
from plant
`);

layouts('Hierarchies and row limits of Oracle', { dialect: 'oracle' }, `
select id, level from plant start with parent is null connect by prior id = parent order siblings by name
---
select id, level
from plant
start with parent is null
connect by prior id = parent
order siblings by name
===
select id from plant order by id fetch first 5 rows only
---
select id
from plant
order by id fetch first 5 rows only
===
select id into v_id from plant where id = 1 for update
---
select id
into v_id
from plant
where id = 1 for update
`);

layouts('Locks and limits of MySQL', { dialect: 'mysql' }, `
select id from plant where id = 1 limit 5, 10 for update
---
select id
from plant
where id = 1
limit 5, 10
for
update
===
select sql_calc_found_rows id, name from plant use index (ix_name) where name like 'a%'
---
select sql_calc_found_rows id, name
from plant use index (ix_name)
where name like 'a%'
`);

layouts('Operators, calls and lists get their blanks', { dialect: 'postgresql' }, `
select a+b*2,-c, f( a ,b ),g(),(a+b)*c,a||'x',a::int,x.y [1] from t
---
select a + b * 2,
       -c,
       f(a, b),
       g(),
       (a + b) * c,
       a || 'x',
       a::int,
       x.y[1]
from t
===
select case when a=1 then 'one' when a=2 then 'two' else 'many' end as word from t
---
select case when a = 1 then 'one' when a = 2 then 'two' else 'many' end as word
from t
===
select case a
when 1 then 'one' else 'many' end from t
---
select case a
           when 1 then 'one'
           else 'many' end
from t
===
select cast(a as numeric(10,2)),extract(year from b),interval '1 day' from t
---
select cast(a as numeric(10, 2)), extract(year from b), interval '1 day'
from t
===
select a from t where a in (1,2,3) and b like 'x%' and c is not null and d between 1 and 2
---
select a
from t
where a in (1, 2, 3)
  and b like 'x%'
  and c is not null
  and d between 1 and 2
===
select coalesce(a,b,0), count(distinct a), sum(a) filter (where b = 1) from t
---
select coalesce(a, b, 0), count(distinct a), sum(a) filter (where b = 1)
from t
`);

layouts('A long operation goes on below its first operand', { dialect: 'postgresql' }, `
select first_part_of_the_sum + second_part_of_the_sum + third_part_of_the_sum + fourth_part_of_the_sum + fifth_part_of_the_sum from t
---
select first_part_of_the_sum + second_part_of_the_sum + third_part_of_the_sum + fourth_part_of_the_sum +
       fifth_part_of_the_sum
from t
===
select concat('a long text to fill the line', 'another long text to fill the line', 'the third long text', 'the fourth long text') from t
---
select concat('a long text to fill the line', 'another long text to fill the line', 'the third long text',
              'the fourth long text')
from t
===
select id from plant where kind in ('a long name of a kind', 'another long name of a kind', 'the third long name of a kind', 'the fourth')
---
select id
from plant
where kind in ('a long name of a kind', 'another long name of a kind', 'the third long name of a kind', 'the fourth')
`);

layouts('Short queries in parentheses', { dialect: 'postgresql' }, `
select id from plant p join
 (select id from bed) b on b.id = p.bed
---
select id
from plant p
         join
         (select id from bed) b on b.id = p.bed
===
select id from plant where exists
 (select 1 from sale)
---
select id
from plant
where exists
              (select 1 from sale)
===
insert into price_list (plant)
(select id from plant)
---
insert into price_list (plant)
        (select id from plant)
===
with tall as
 (select id from plant) select id from tall
---
with tall as
             (select id from plant)
select id
from tall
===
select id from plant where exists
 (select sale.id from sale where sale.plant = plant.id and sale.price > 100 and day > 3)
---
select id
from plant
where exists
          (select sale.id from sale where sale.plant = plant.id and sale.price > 100 and day > 3)
`);

layouts('The limit of a query that stays on one line', { dialect: 'postgresql' }, `
select id from plant where long_name_long_namex and exists (select long_name_long_name_long_name_long_name_long_namex from sale where plant = 1 and day = 2)
---
select id
from plant
where long_name_long_namex
  and exists (select long_name_long_name_long_name_long_name_long_namex from sale where plant = 1 and day = 2)
===
select id from plant where long_name_long_namex and exists (select long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_namex from sale where plant = 1 and day = 2)
---
select id
from plant
where long_name_long_namex
  and exists (select long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_name_long_namex
              from sale
              where plant = 1
                and day = 2)
===
select id from plant where kind in (select id, name, height, width, long_name_long_name_long_name_long_namex from sale where plant = 1 and day = 2)
---
select id
from plant
where kind in
      (select id, name, height, width, long_name_long_name_long_name_long_namex from sale where plant = 1 and day = 2)
`);

layouts('Queries in a FROM', { dialect: 'postgresql' }, `
select id from (select id, name from plant) p
---
select id
from (select id, name from plant) p
===
select id from (select id, name
 from plant where height > 3) p join bed b on b.id = p.id
---
select id
from (select id, name
      from plant
      where height > 3) p
         join bed b on b.id = p.id
===
select p.id from plant p, bed b, shelf s where p.bed = b.id and b.shelf = s.id
---
select p.id
from plant p,
     bed b,
     shelf s
where p.bed = b.id
  and b.shelf = s.id
===
select p.id from plant p left join lateral (select max(price) from sale where plant = p.id) s on true
---
select p.id
from plant p
         left join lateral (select max(price) from sale where plant = p.id) s on true
===
select p.id from plant p, lateral
 (select max(price) from sale) s
---
select p.id
from plant p,
     lateral
         (select max(price) from sale) s
===
select n from generate_series(1, 10) as g(n)
---
select n
from generate_series(1, 10) as g(n)
===
select * from generate_series(
1, 10)
---
select *
from generate_series(
        1, 10)
===
select id, name from (values (1, 'fern'), (2, 'moss')) as v(id, name)
---
select id, name
from (values (1, 'fern'), (2, 'moss')) as v(id, name)
`);

layouts('Joins', { dialect: 'postgresql' }, `
select p.id from plant p join bed b on b.id = p.bed and b.wide left join shelf s using (shelf_id) cross join kind natural join sale
---
select p.id
from plant p
         join bed b on b.id = p.bed and b.wide
         left join shelf s using (shelf_id)
         cross join kind
         natural join sale
===
select p.id from plant p join name_of_a_long_table_for_the_beds b on b.name_of_the_bed = p.name_of_the_bed and b.name_of_the_shelf = p.name_of_the_shelf
---
select p.id
from plant p
         join name_of_a_long_table_for_the_beds b
              on b.name_of_the_bed = p.name_of_the_bed and b.name_of_the_shelf = p.name_of_the_shelf
===
select p.id from plant p
 join bed b
 on b.id = p.bed
 and b.wide
---
select p.id
from plant p
         join bed b
              on b.id = p.bed
                  and b.wide
===
select p.id from plant p join (bed b join shelf s on b.shelf = s.id) on p.bed = b.id
---
select p.id
from plant p
         join (bed b join shelf s on b.shelf = s.id) on p.bed = b.id
`);

layouts('GROUP BY and ORDER BY', { dialect: 'postgresql' }, `
select kind, count(*) from plant group by kind, shelf having count(*) > 1 and max(height) > 3 order by 2 desc nulls last, kind
---
select kind, count(*)
from plant
group by kind, shelf
having count(*) > 1
   and max(height) > 3
order by 2 desc nulls last, kind
===
select kind from plant order by kind desc,
 shelf desc,
 name
---
select kind
from plant
order by kind desc,
         shelf desc,
         name
===
select kind from plant order by long_name_long_name_long_name_long_namex desc, long_name_long_name_long_name_long_namex desc, long_name_long_namex desc
---
select kind
from plant
order by long_name_long_name_long_name_long_namex desc, long_name_long_name_long_name_long_namex desc,
         long_name_long_namex desc
===
select kind from plant order by coalesce(long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_namex) || long_name_long_x desc
---
select kind
from plant
order by
    coalesce(long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_namex) || long_name_long_x
    desc
===
select kind, shelf from plant group by rollup (kind, shelf), cube (bed)
---
select kind, shelf
from plant
group by rollup (kind, shelf), cube (bed)
===
select kind, shelf from plant group by grouping sets ((kind, shelf), kind, ())
---
select kind, shelf
from plant
group by grouping sets ((kind, shelf), kind, ())
===
select distinct on (kind) kind, name from plant order by kind, height desc
---
select distinct on (kind) kind, name
from plant
order by kind, height desc
`);

layouts('WITH', { dialect: 'postgresql' }, `
with tall as (select id from plant where height > 3), old as (select id from plant where age > 9) select t.id from tall t join old o on t.id = o.id
---
with tall as (select id from plant where height > 3),
     old as (select id from plant where age > 9)
select t.id
from tall t
         join old o on t.id = o.id
===
with recursive steps (n) as (select 1 union all select n + 1 from steps where n < 5) select n from steps
---
with recursive steps (n) as (select 1 union all select n + 1 from steps where n < 5)
select n
from steps
===
with tall as materialized (select id
 from plant) select id from tall
---
with tall as materialized (select id
                           from plant)
select id
from tall
===
with sold as (insert into sale values (1) returning id) select id from sold
---
with sold as (insert into sale values (1) returning id)
select id
from sold
===
with shares as (select id, sum(price) over (partition by shelf
 order by id) from plant) select id from shares
---
with shares as (select id,
                       sum(price) over (partition by shelf
                           order by id)
                from plant)
select id
from shares
`);

layouts('UNION, INTERSECT and EXCEPT', { dialect: 'postgresql' }, `
select id from plant union all select id from bed except select id from shelf order by 1 limit 5
---
select id
from plant
union all
select id
from bed
except
select id
from shelf
order by 1
limit 5
===
(select id from plant order by height limit 1) union all (select id from bed)
---
    (select id from plant order by height limit 1)
    union all
    (select id from bed)
`);

layouts('The end of a query', { dialect: 'postgresql' }, `
select id from plant order by id limit 10 offset 5 for update of plant skip locked
---
select id
from plant
order by id
limit 10 offset 5 for update of plant skip locked
===
select id from plant offset 5 rows fetch next 5 rows only
---
select id
from plant
offset 5 rows fetch next 5 rows only
===
values (1, 'fern'), (2, 'moss')
---
values (1, 'fern'),
       (2, 'moss')
`);

layouts('INTO, FETCH and hints of Oracle', { dialect: 'oracle' }, `
select /*+ index(p plant_x) */ id from plant p order by id fetch first 10 rows with ties
---
select /*+ index(p plant_x) */ id
from plant p
order by id fetch first 10 rows
with ties
===
select id from plant order by id offset 5 rows fetch next 10 rows only
---
select id
from plant
order by id
offset 5 rows fetch next 10 rows only
===
select id from plant for update of price wait 5
---
select id
from plant for update of price wait 5
===
select level, sys_connect_by_path(name, '/') from plant start with parent is null connect by nocycle prior id = parent order siblings by name
---
select level, sys_connect_by_path(name, '/')
from plant
start with parent is null
connect by nocycle prior id = parent
order siblings by name
===
select id from plant minus select plant from sale
---
select id
from plant
minus
select plant
from sale
`);

layouts('Tables of Oracle with something behind them', { dialect: 'oracle' }, `
select id from plant as of timestamp systimestamp - 1 where height > 3
---
select id
from plant as of timestamp systimestamp - 1
where height > 3
===
select id from plant
 sample (10)
---
select id
from plant
    sample (10)
===
select id from plant
 partition (p1) where height > 3
---
select id
from plant
    partition (p1)
where height > 3
===
select id from plant partition (p1), bed
---
select id
from plant partition (p1), bed
`);

layouts('PIVOT and UNPIVOT', { dialect: 'oracle' }, `
select * from (select kind, height from plant) pivot (max(height) as top for kind in (1 as tree, 2 as bush))
---
select *
from (select kind, height from plant) pivot (max(height) as top for kind in (1 as tree, 2 as bush))
===
select * from plant unpivot (size for name in (height, width))
---
select *
from plant unpivot (size for name in (height, width))
`);

layouts('MATCH_RECOGNIZE', { dialect: 'oracle' }, `
select * from sale match_recognize (partition by plant order by day measures first(price) as begin_price, last(price) as end_price one row per match pattern (strt down+ up+) define down as price < prev(price), up as price > prev(price))
---
select *
from sale match_recognize (partition by plant order by day measures first(price) as begin_price, last(price) as end_price one row per match pattern (strt down+ up+) define down as price < prev(price), up as price > prev(price))
`);

layouts('MODEL', { dialect: 'oracle' }, `
select kind, year, total from sales model partition by (kind) dimension by (year) measures (total) rules (total[2027] = total[2026] * 2)
---
select kind, year, total
from sales model partition by (kind) dimension by (year) measures (total) rules (total[2027] = total[2026] * 2)
`);

layouts('TOP, hints and FOR JSON of SQL Server', { dialect: 'sqlserver' }, `
select top (5) percent with ties id, name from plant with (nolock) order by id
---
select top (5) percent with ties id, name
from plant with (nolock)
order by id
===
select p.id from plant p with (index(plant_x), nolock) join bed b on b.id = p.bed option (recompile, maxdop 1)
---
select p.id
from plant p with (index (plant_x), nolock)
         join bed b on b.id = p.bed
option (recompile, maxdop 1)
===
select id from plant for json path, root('plants')
---
select id
from plant
for json path, root('plants')
===
select p.id from plant p cross apply (select top 1 price from sale where plant = p.id) s outer apply dbo.notes(p.id) n
---
select p.id
from plant p
         cross apply (select top 1 price from sale where plant = p.id) s
         outer apply dbo.notes(p.id) n
===
select * from openjson(@list) with (id int '$.id', name nvarchar(20) '$.name')
---
select *
from openjson(@list) with (id int '$.id', name nvarchar(20) '$.name')
===
select * from (select kind, height from plant) s pivot (max(height) for kind in ([1], [2])) p
---
select *
from (select kind, height from plant) s pivot (max(height) for kind in ([1], [2])) p
===
select @id = id, @name = name from plant
---
select @id = id, @name = name
from plant
`);

layouts('Variables and limits of MySQL', { dialect: 'mysql' }, `
select sql_calc_found_rows id from plant use index (plant_x) where height > 3 limit 5, 10
---
select sql_calc_found_rows id
from plant use index (plant_x)
where height > 3
limit 5, 10
===
select @n := @n + 1, id into @a, @b from plant limit 1
---
select @n := @n + 1, id
into @a, @b
from plant
limit 1
===
select id, name from plant group by id, name with rollup having count(*) > 1
---
select id, name
from plant
group by id, name
with rollup
having count(*) > 1
===
select id from plant for update of plant nowait
---
select id
from plant for
update of plant nowait
`);

layouts('STRAIGHT_JOIN stays in its line', { dialect: 'mysql' }, `
select p.id from plant p straight_join bed b on b.id = p.bed join shelf s on s.id = b.shelf
---
select p.id
from plant p straight_join bed b on b.id = p.bed
         join shelf s on s.id = b.shelf
`);

layouts('QUALIFY of H2', { dialect: 'h2' }, `
select id from plant qualify row_number() over (partition by shelf order by price) = 1
---
select id
from plant qualify row_number() over (partition by shelf order by price) = 1
`);

layouts('Tables of SQLite', { dialect: 'sqlite' }, `
select id from plant indexed by plant_x where name glob 'f*' and note match 'fern'
---
select id
from plant indexed by plant_x
where name glob 'f*'
  and note match 'fern'
===
select id from plant order by name collate nocase desc limit 5 offset 10
---
select id
from plant
order by name collate nocase desc
limit 5 offset 10
`);

layouts('Comments between the parts of a query', { dialect: 'postgresql' }, `
select id, -- the number
 name /* in Latin */ from plant -- all of them
 where height > 3 -- metres
 and wide
---
select id, -- the number
       name /* in Latin */
from plant -- all of them
where height > 3 -- metres
  and wide
===
select id
 -- only the tall ones
 from plant
 where height > 3
---
select id
-- only the tall ones
from plant
where height > 3
`);

layouts('Types of the columns behind a call', { dialect: 'postgresql' }, `
select * from json_to_record('{}') as x(id
 int, name text)
---
select *
from json_to_record('{}') as x(id
                                   int, name text)
===
select * from json_to_record('{}') as
 x(id int,
 name text)
---
select *
from json_to_record('{}') as x(id int,
                               name text)
`);

layouts('Blank lines stay between clauses, elements and conditions, and nowhere else', { dialect: 'postgresql' }, `
select id,

 height

 from plant

 where wide

 and height > 3

 order by id
---
select id,

       height

from plant

where wide

  and height > 3

order by id
===
select sum(price)

 over (order by id) as total from plant p join bed b

 on b.id = p.bed order by id

 desc
---
select sum(price)
       over (order by id) as total
from plant p
         join bed b
              on b.id = p.bed
order by id
    desc
===
select case

 when wide

 then 1

 else 2

 end as size, greatest(id

, height) from plant where kind in

 (1, 2)
---
select case

           when wide
               then 1

           else 2
           end as size,
       greatest(id
           , height)
from plant
where kind in
      (1, 2)
===
with tall

 as (select id from plant),

 wide as (select 1) select id from tall
---
with tall
         as (select id from plant),

     wide as (select 1)
select id
from tall
`);

layouts('A closing parenthesis on its own line says nothing about the commas', { dialect: 'postgresql' }, `
with tall as (select id from plant)
, wide as (select id from plant
), old as (select 1) select id from tall
---
with tall as (select id from plant)
   , wide as (select id
              from plant)
   , old as (select 1)
select id
from tall
`);

layouts('The line comments behind conditions, tables and queries of WITH stand in one column, but the last of a statement does not', { dialect: 'postgresql' }, `
select id from plant where wide -- not only
 and -- also
 height > 3
---
select id
from plant
where wide -- not only
  and      -- also
    height > 3
===
select id from plant where wide -- not only
 and height > 3 -- metres
 and bed = 1 -- the first
 order by id
---
select id
from plant
where wide       -- not only
  and height > 3 -- metres
  and bed = 1    -- the first
order by id
===
select id from plant where wide -- not only
 and height > 3 -- metres
---
select id
from plant
where wide -- not only
  and height > 3 -- metres
===
select id from plant, -- all of them
 bed -- and theirs
 where wide order by id, -- first
 height -- then
 limit 3
---
select id
from plant, -- all of them
     bed    -- and theirs
where wide
order by id,    -- first
         height -- then
limit 3
===
with tall as (select 1), -- one
 widest as (select 2) -- two
 select id from tall
---
with tall as (select 1),  -- one
     widest as (select 2) -- two
select id
from tall
`);

layouts('The line comments stay where they are', { dialect: 'postgresql', options: { QUERY_ALIGN_LINE_COMMENTS: false } }, `
select id from plant, -- all of them
 bed -- and theirs
 where wide -- not only
 and height > 3 -- metres
 order by id
---
select id
from plant, -- all of them
     bed -- and theirs
where wide -- not only
  and height > 3 -- metres
order by id
`);

layouts('A comment above the second join stands one step from the clause, above the first one it stands as the join does', { dialect: 'postgresql' }, `
select id from plant
   -- first
 join bed on b = c
   -- second
 join pot on d = e
---
select id
from plant
         -- first
         join bed on b = c
    -- second
         join pot on d = e
`);

layouts('A comment behind a query in parentheses stands on a line of its own when its UNION goes on', { dialect: 'postgresql' }, `
(select id from plant) -- all
 union (select id from bed) -- too
 order by id
---
    (select id from plant)
    -- all
    union
    (select id from bed)
    -- too
    order by id
===
(select id from plant) -- all
 union (select id from bed) -- too
---
    (select id from plant)
    -- all
    union
    (select id from bed) -- too
`);

layouts('Comments between conditions below WHERE stand as those do, and in no column', { dialect: 'postgresql', options: { WHERE_EL_LINE: 101 } }, `
select id from plant where wide -- not only
 and height > 3 -- metres
 -- and
 and bed = 1 order by id
---
select id
from plant
where
      wide -- not only
  and height > 3 -- metres
      -- and
  and bed = 1
order by id
`);

layouts('Without alignment of the elements a short query among the tables stands a step further, and the comments have a column of their own', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
select id, -- one
 height, -- two
 bed -- three
 from plant, (select id from bed) b
---
select id,  -- one
    height, -- two
    bed     -- three
from plant,
        (select id from bed) b
===
select id from (select id from bed -- all
 ) b
---
select id
from (select id
      from bed -- all
) b
`);

layouts('A comment above a join below FROM', { dialect: 'postgresql', options: { FROM_EL_LINE: 0 } }, `
select id from plant join bed on b = c
 -- second
 join pot on d = e
---
select id
from plant
         join bed on b = c
        -- second
         join pot on d = e
`);

layouts('A long query of WITH is divided at its clauses, and AS goes to the next line where no break within the query comes before what does not fit', { dialect: 'postgresql' }, `
with tallest_ones as (select id, height, width from plant where name_of_the_plant = 'a sunflower that is taller than the house') select id from tallest_ones
---
with tallest_ones as (select id, height, width
                      from plant
                      where name_of_the_plant = 'a sunflower that is taller than the house')
select id
from tallest_ones
===
with a_name_that_takes_nearly_the_whole_line_and_leaves_no_room_for_its_query as (select id from plant where height > 300) select 1
---
with a_name_that_takes_nearly_the_whole_line_and_leaves_no_room_for_its_query
         as (select id from plant where height > 300)
select 1
===
with greeting_of_the_garden as (select 'a long text that stands alone in this query and is not divided, as it is one string') select 1
---
with greeting_of_the_garden
         as (select 'a long text that stands alone in this query and is not divided, as it is one string')
select 1
===
with q as (select a_name_that_takes_nearly_the_whole_line_and_leaves_no_room_for_what_stands_behind_it_in_this_query_of_all from plant) select 1
---
with q
         as (select a_name_that_takes_nearly_the_whole_line_and_leaves_no_room_for_what_stands_behind_it_in_this_query_of_all
             from plant)
select 1
`);

layouts('A SELECT without elements', { dialect: 'postgresql' }, `
select id from bed where exists (select from plant where plant.bed_id = bed.id)
---
select id
from bed
where exists (select from plant where plant.bed_id = bed.id)
===
select from plant where height > 3
---
select
from plant
where height > 3
`);
