'use strict';

// The layout of the expressions in a statement: operations, CASE, calls, windows, casts and queries as values. All that is at most 72 letters long stays on its line.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('What is short gets no line break of ours, wherever it stands', { dialect: 'postgresql' }, `
select plant.name_of_the_plant_in_latin, plant.name_of_the_plant_in_our_language from plant where height + width > 3 and coalesce(plant.price_of_the_plant, plant.price_of_the_bed, 0) > 12
---
select plant.name_of_the_plant_in_latin, plant.name_of_the_plant_in_our_language
from plant
where height + width > 3
  and coalesce(plant.price_of_the_plant, plant.price_of_the_bed, 0) > 12
===
insert into price_list (plant, price) select id, round(price_of_the_plant * long_name_long_name_long_name_long_namex / 100, 2) as price_without_tax from plant
---
insert into price_list (plant, price)
select id, round(price_of_the_plant * long_name_long_name_long_name_long_namex / 100, 2) as price_without_tax
from plant
`);

layouts('A long list of a SELECT has a line for every element', { dialect: 'postgresql' }, `
select long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_namex, long_name_long_name_long_name_longx from plant
---
select long_name_long_name_long_name_long_namex,
       long_name_long_name_long_name_long_namex,
       long_name_long_name_long_name_longx
from plant
===
select long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_x from plant
---
select long_name_long_name_long_name_long_namex,
       long_name_long_name_long_name_long_namex,
       long_name_long_name_long_name_long_x
from plant
===
select max(long_name_long_name_long_namex) as top, min(long_name_long_name_long_namex) as low, count(long_name_long_name_long_namex) as many from plant
---
select max(long_name_long_name_long_namex)   as top,
       min(long_name_long_name_long_namex)   as low,
       count(long_name_long_name_long_namex) as many
from plant
`);

layouts('The elements of a list stand below each other when one of them has several lines', { dialect: 'postgresql' }, `
select id, case when height > 3 then 'tall'
 else 'small' end, name from plant
---
select id,
       case
           when height > 3 then 'tall'
           else 'small' end,
       name
from plant
===
select id, name, (select max(price)
 from sale) from plant
---
select id,
       name,
       (select max(price)
        from sale)
from plant
===
select id, (select max(price)
 from sale), name from plant
---
select id,
       (select max(price)
        from sale),
       name
from plant
`);

layouts('CASE', { dialect: 'postgresql' }, `
select case when height > 3 then 'tall' when height > 1 then 'middle' else 'small' end as size from plant
---
select case when height > 3 then 'tall' when height > 1 then 'middle' else 'small' end as size
from plant
===
select case when height > 3 then 'as tall as a house' when height > 1 then 'as tall as a man' else 'small' end as size from plant
---
select case when height > 3 then 'as tall as a house' when height > 1 then 'as tall as a man' else 'small' end as size
from plant
===
select case kind when 1 then 'tree'
 when 2 then 'bush' end from plant
---
select case kind
           when 1 then 'tree'
           when 2 then 'bush' end
from plant
===
select id from plant where height > 1 and case when wide then price
 else 0 end > 5
---
select id
from plant
where height > 1
  and case
          when wide then price
          else 0 end > 5
===
select case when height > 3 then long_name_long_name_long_name_long_name_long_name_long_namex + 1 when height > 1 then long_name_long_name_long_name_long_name_long_name_long_namex - 1 end from plant
---
select case
           when height > 3 then long_name_long_name_long_name_long_name_long_name_long_namex + 1
           when height > 1 then long_name_long_name_long_name_long_name_long_name_long_namex - 1 end
from plant
===
select case when wide then case when tall then 1
 else 2 end end from plant
---
select case
           when wide then case
                              when tall then 1
                              else 2 end end
from plant
`);

layouts('Names behind the elements stand in one column', { dialect: 'postgresql' }, `
select id as plant,
 name_of_the_plant as name,
 price p from plant
---
select id                as plant,
       name_of_the_plant as name,
       price                p
from plant
===
select sum(price) over (partition by shelf order by id rows between unbounded preceding and current row) as running_total_1, count(*) as n from plant
---
select sum(price)
       over (partition by shelf order by id rows between unbounded preceding and current row) as running_total_1,
       count(*)                                                                               as n
from plant
`);

layouts('Calls', { dialect: 'postgresql' }, `
select coalesce(name, latin_name, 'none'), round(price * 1.19, 2), now() from plant
---
select coalesce(name, latin_name, 'none'), round(price * 1.19, 2), now()
from plant
===
select coalesce(long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_namex) from plant
---
select coalesce(long_name_long_name_long_name_long_namex, long_name_long_name_long_name_long_namex,
                long_name_long_name_long_name_long_namex)
from plant
===
select coalesce(name,
 latin_name,
 'none') from plant
---
select coalesce(name,
                latin_name,
                'none')
from plant
===
select string_agg(name, ', ' order by name desc), count(distinct shelf), count(*) filter (where height > 3) from plant
---
select string_agg(name, ', ' order by name desc), count(distinct shelf), count(*) filter (where height > 3)
from plant
===
select percentile_cont(0.5) within group (order by price) from plant
---
select percentile_cont(0.5) within group (order by price)
from plant
===
select extract(year from planted), substring(name from 1 for 3), trim(both ' ' from name) from plant
---
select extract(year from planted), substring(name from 1 for 3), trim(both ' ' from name)
from plant
`);

layouts('Windows', { dialect: 'postgresql' }, `
select row_number() over (partition by shelf order by price desc) from plant
---
select row_number() over (partition by shelf order by price desc)
from plant
===
select sum(price) over (partition by shelf_of_the_plant, bed_of_the_plant order by day_of_planting rows between unbounded preceding and current row) as total from plant
---
select sum(price)
       over (partition by shelf_of_the_plant, bed_of_the_plant order by day_of_planting rows between unbounded preceding and current row) as total
from plant
===
select sum(price) over (partition by shelf
 order by id
 rows unbounded preceding) from plant
---
select sum(price) over (partition by shelf
    order by id
    rows unbounded preceding)
from plant
===
select rank() over w from plant window w as (partition by shelf order by price)
---
select rank() over w
from plant
window w as (partition by shelf order by price)
`);

layouts('Windows of the other dialects', { dialect: 'oracle' }, `
select max(name) keep (dense_rank first order by price desc) over (partition by shelf) from plant
---
select max(name) keep (dense_rank first order by price desc) over (partition by shelf)
from plant
===
select first_value(name) ignore nulls over (order by price) from plant
---
select first_value(name) ignore nulls over (order by price)
from plant
===
select sum(price) over (partition by shelf_of_the_plant, bed_of_the_plant order by day_of_planting rows between unbounded preceding and current row) as total from plant
---
select sum(price)
           over (partition by shelf_of_the_plant, bed_of_the_plant order by day_of_planting rows between unbounded preceding and current row) as total
from plant
`);

layouts('Windows with breaks', { dialect: 'sqlserver' }, `
select sum(price) over (partition by shelf
 order by id
 rows unbounded preceding) from plant
---
select sum(price) over (partition by shelf
    order by id
    rows unbounded preceding)
from plant
===
select string_agg(name, ', ') within group (order by name) from plant
---
select string_agg(name, ', ') within group (order by name)
from plant
`);

layouts('Operations that do not fit go on below', { dialect: 'postgresql' }, `
select id from plant where long_name_long_name_long_name_long_name_long_namex + long_name_long_name_long_name_long_name_long_namex + long_name_long_name_long_name_long_name_long_namex > 3
---
select id
from plant
where long_name_long_name_long_name_long_name_long_namex + long_name_long_name_long_name_long_name_long_namex +
      long_name_long_name_long_name_long_name_long_namex > 3
===
select id from plant where name like 'a%' and long_name_long_name_long_name_long_name_long_namex = coalesce(long_name_long_name_long_name_long_name_long_namex, 'none') || long_name_long_name_long_namex
---
select id
from plant
where name like 'a%'
  and long_name_long_name_long_name_long_name_long_namex =
      coalesce(long_name_long_name_long_name_long_name_long_namex, 'none') || long_name_long_name_long_namex
===
update plant set price = long_name_long_name_long_name_long_name_long_namex * long_name_long_name_long_name_long_name_long_namex + long_name_long_name_long_namex
---
update plant
set price = long_name_long_name_long_name_long_name_long_namex * long_name_long_name_long_name_long_name_long_namex +
            long_name_long_name_long_namex
`);

layouts('IN, BETWEEN, LIKE, IS', { dialect: 'postgresql' }, `
select id from plant where kind in (1, 2, 3) and shelf not in (select id from shelf) and price between 1 and 2 and name not like 'a%' and bed is not null
---
select id
from plant
where kind in (1, 2, 3)
  and shelf not in (select id from shelf)
  and price between 1 and 2
  and name not like 'a%'
  and bed is not null
===
select id from plant where kind in (1,
 2,
 3)
---
select id
from plant
where kind in (1,
               2,
               3)
===
select id from plant where (shelf, bed) in ((1, 2), (3, 4))
---
select id
from plant
where (shelf, bed) in ((1, 2), (3, 4))
`);

layouts('What stands behind the character of ESCAPE belongs to it', { dialect: 'postgresql' }, `
select id from plant where name like '!%%' escape '!' and height > 3 and wide
---
select id
from plant
where name like '!%%' escape '!' and height > 3 and wide
===
select id from plant where height > 3 and name like '!%%' escape '!' and wide
---
select id
from plant
where height > 3
  and name like '!%%' escape '!' and wide
===
select id from plant where (name like '!%%' escape '!') and height > 3
---
select id
from plant
where (name like '!%%' escape '!')
  and height > 3
`);

layouts('Arrays keep the blanks between their elements', { dialect: 'postgresql' }, `
select array[1,2], array[1, 2], array[[1,2],[3,4]], (array[1,2])[1], tags[1:2] from plant
---
select array [1,2], array [1, 2], array [[1,2],[3,4]], (array [1,2])[1], tags[1:2]
from plant
===
select id from plant where tags @> array['a','b']
---
select id
from plant
where tags @> array ['a','b']
`);

layouts('Casts', { dialect: 'postgresql' }, `
select price::numeric(10,2), cast(price as numeric(10,2)), date '2026-01-01', interval '1 day' from plant
---
select price::numeric(10, 2), cast(price as numeric(10, 2)), date '2026-01-01', interval '1 day'
from plant
===
select planted at time zone 'utc' at time zone 'cet', name collate "C" from plant
---
select planted at time zone 'utc' at time zone 'cet', name collate "C"
from plant
`);

layouts('CONVERT has the value and the style in a list of their own', { dialect: 'sqlserver' }, `
select convert(varchar(20), planted, 121), try_convert(int, name) from plant
---
select convert(varchar(20), planted, 121), try_convert(int, name)
from plant
===
select convert(varchar(20), planted,
 121) from plant
---
select convert(varchar(20), planted,
                            121)
from plant
===
select convert(date,
 planted) from plant
---
select convert(date,
               planted)
from plant
`);

layouts('CONTAINS and FREETEXT are conditions', { dialect: 'sqlserver' }, `
select id from plant where contains(name, 'fern') and freetext((name, note), 'green')
---
select id
from plant
where contains (name, 'fern')
  and freetext ((name, note), 'green')
===
select id from plant where contains(name,
 'fern')
---
select id
from plant
where contains (name,
          'fern')
`);

layouts('Keys of a JSON object', { dialect: 'sqlserver' }, `
select json_object('id': id, 'name':name) from plant
---
select json_object('id': id, 'name':name)
from plant
`);

layouts('AGAINST has no blank before its parenthesis', { dialect: 'mysql' }, `
select match(name, note) against ('fern' in boolean mode) from plant
---
select match(name, note) against('fern' in boolean mode)
from plant
===
select date_add(planted, interval 1 day), planted + interval 2 hour, group_concat(distinct name order by name separator ', ') from plant
---
select date_add(planted, interval 1 day),
       planted + interval 2 hour,
       group_concat(distinct name order by name separator ', ')
from plant
`);

layouts('A cursor as a value', { dialect: 'oracle' }, `
select id, cursor(select price from sale) from plant
---
select id, cursor (select price from sale)
from plant
===
select id from plant p, bed b where p.bed = b.id(+)
---
select id
from plant p,
     bed b
where p.bed = b.id(+)
===
select interval '1' day, q'[it's]', :kind from dual
---
select interval '1' day, q'[it's]', :kind
from dual
`);

layouts('Queries as values', { dialect: 'postgresql' }, `
select id, (select max(price) from sale where sale.plant = plant.id) as best from plant
---
select id, (select max(price) from sale where sale.plant = plant.id) as best
from plant
===
select id from plant where height > (select avg(height) from plant) and exists (select 1 from sale where sale.plant = plant.id)
---
select id
from plant
where height > (select avg(height) from plant)
  and exists (select 1 from sale where sale.plant = plant.id)
===
select id from plant where height > (select avg(height)
 from plant)
---
select id
from plant
where height > (select avg(height)
                from plant)
===
select id from plant where price > any (select price from sale) and tags = array(select name from tag)
---
select id
from plant
where price > any (select price from sale)
  and tags = array(select name from tag)
`);

layouts('A short condition behind a longer one, the original changes its own layout once more', { isUnstable: true, dialect: 'postgresql' }, `
select id from plant where shelf in (select id from shelf where long_name_long_name_long_name_long_name_long_name_long_namex = 1 and width between 10 and 20)
---
select id
from plant
where shelf in (select id
                from shelf
                where long_name_long_name_long_name_long_name_long_name_long_namex = 1 and width between 10 and 20)
`);

layouts('The parts of an interval in a call stand below the arguments', { dialect: 'mysql' }, `
select date_add(planted, interval
 1 day), planted + interval 2
 hour from plant
---
select date_add(planted, interval
                1 day),
       planted + interval 2
           hour
from plant
`);

layouts('The types of the columns of a JSON table', { dialect: 'mysql' }, `
select * from json_table('[1]', '$[*]' columns (id for ordinality, name
 varchar(20) path '$.name')) as j
---
select *
from json_table('[1]', '$[*]' columns (id for ordinality, name
    varchar(20) path '$.name')) as j
`);

layouts('The blanks beside the arrow of a named argument stay as they are, those beside := do not', { dialect: 'postgresql' }, `
select grow(plant=>3, metres => 2, speed=>-1), grow(plant:=3)
---
select grow(plant=>3, metres => 2, speed=> -1), grow(plant := 3)
`);

layouts('A long operation in a call breaks inside of it, and a single long argument stays beside the parenthesis', { dialect: 'oracle' }, `
select substr('The plant ' || name_of_the_plant || ' stands in the bed ' || name_of_the_bed || ' and is ' || height || ' metres high', 1, 200) from plant
---
select substr('The plant ' || name_of_the_plant || ' stands in the bed ' || name_of_the_bed || ' and is ' || height ||
              ' metres high', 1, 200)
from plant
===
select trim('The plant ' || name_of_the_plant || ' stands in the bed ' || name_of_the_bed || ' and is ' || height || ' metres high') from plant
---
select trim('The plant ' || name_of_the_plant || ' stands in the bed ' || name_of_the_bed || ' and is ' || height ||
            ' metres high')
from plant
`);

layouts('CONTAINS: a blank before the parenthesis, and what begins a line in it counts from the line', { dialect: 'sqlserver' }, `
select id from plant where contains
(name, 'tall') or wide = 1
---
select id
from plant
where contains
    (name, 'tall')
   or wide = 1
===
select id from plant where wide = 1 or contains(name,
'tall')
---
select id
from plant
where wide = 1
   or contains (name,
    'tall')
`);

layouts('The colon of a slice and that of JSON stay as they are', { dialect: 'postgresql' }, `
select sizes[1:2], sizes[low : high], json_object('kind': kind) from plant
---
select sizes[1:2], sizes[low : high], json_object('kind': kind)
from plant
`);
