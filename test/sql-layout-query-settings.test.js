'use strict';

// Every choice of the settings about queries and expressions (Editor > Code Style > SQL > General, the tabs Queries and Expressions) on texts that it changes.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('Common: Align the first word of clause: Do not change', { dialect: 'postgresql', options: { QUERY_SECTION_1ST_WORD_ALIGN: 0 } }, `
select id from plant where bed in (select id
 from bed)
---
select id
from plant
where bed in (select id
from bed)
===
select id, (select max(price)
 from sale) as top from plant
---
select id,
       (select max(price)
       from sale) as top
from plant
`);

layouts('Common: Align the first word of clause: To left with indent', { dialect: 'postgresql', options: { QUERY_SECTION_1ST_WORD_ALIGN: 2 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
    from plant p
             join bed as b on b.id = p.bed
             join shelf s using (shelf)
    where height > 3
      and wide
    order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
    from plant
    where kind in (1, 2)
      and wide
`);

layouts('Common: Align the first word of clause: To right', { dialect: 'postgresql', options: { QUERY_SECTION_1ST_WORD_ALIGN: 8 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
  from plant p
           join bed as b on b.id = p.bed
           join shelf s using (shelf)
 where height > 3
   and wide
 order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
  from plant
 where kind in (1, 2)
   and wide
`);

layouts('Common: Place clause elements on: Do not change', { dialect: 'postgresql', options: { QUERY_EL_LINE: 0 } }, `
select id from plant join bed on plant.bed = bed.id
 and wide join shelf on shelf.id = bed.shelf
---
select id
from plant
         join bed on plant.bed = bed.id
        and wide
         join shelf on shelf.id = bed.shelf
`);

layouts('Common: Place clause elements on: New line', { dialect: 'postgresql', options: { QUERY_EL_LINE: 101 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select
    id,
    name as plant,
    height  tall
from
    plant p
        join bed as b on b.id = p.bed
        join shelf s using (shelf)
where
      height > 3
  and wide
order by
    name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select
    id,
    name
from
    plant
where
      kind in (1, 2)
  and wide
`);

layouts('Common: Place comma: To begin', { isWorded: true, dialect: 'postgresql', options: { QUERY_EL_COMMA: 1 } }, `
select * from plant, bed b where plant.bed = b.id
---
select *
from plant
   , bed b
where plant.bed = b.id
===
select id,
 name, -- in Latin
 height -- in metres
 from plant
---
select id
     , name   -- in Latin
     , height -- in metres
from plant
`);

layouts('Common: Place comma: To end', { dialect: 'postgresql', options: { QUERY_EL_COMMA: 2 } }, `
select id
, name from plant
---
select id
        ,
       name
from plant
`);

layouts('Common: Collapse short statement: Do not change', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 0 } }, `
select id, name from plant where kind in (1, 2) and wide
---
select id, name from plant where kind in (1, 2) and wide
===
select distinct id, name from plant
---
select distinct id, name from plant
`);

layouts('Common: Collapse short statement: Never', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 1 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as (select id
              from plant
              where height > 3),
     older as (select id
               from plant
               where age > 9)
select id
from tall
===
select id from plant where bed in (select id from bed where wide)
---
select id
from plant
where bed in (select id
              from bed
              where wide)
`);

layouts('Common: Collapse short statement: Always', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 3 } }, `
select id, name from plant where kind in (1, 2) and wide
---
select id, name from plant where kind in (1, 2) and wide
===
select distinct id, name from plant
---
select distinct id, name from plant
`);

layouts('Common: Align section elements: off', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
select * from plant, bed b where plant.bed = b.id
---
select *
from plant,
    bed b
where plant.bed = b.id
===
select id,
 name, -- in Latin
 height -- in metres
 from plant
---
select id,
    name,  -- in Latin
    height -- in metres
from plant
`);

layouts('Common: Align line comments at right of elements: off', { dialect: 'postgresql', options: { QUERY_ALIGN_LINE_COMMENTS: false } }, `
select id,
 name, -- in Latin
 height -- in metres
 from plant
---
select id,
       name, -- in Latin
       height -- in metres
from plant
`);

layouts('WITH clause: Place elements on: New line', { dialect: 'postgresql', options: { WITH_EL_LINE: 101 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with
    tall as (select id from plant where height > 3),
    older as (select id from plant where age > 9)
select id
from tall
`);

layouts('WITH clause: Wrap subqueries: Do not change', { dialect: 'postgresql', options: { WITH_EL_WRAP: 0 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9)
select id
from tall
`);

layouts('WITH clause: Wrap subqueries: Chop if long', { dialect: 'postgresql', options: { WITH_EL_WRAP: 2 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9)
select id
from tall
`);

layouts('WITH clause: Place comma: To begin', { dialect: 'postgresql', options: { WITH_EL_COMMA: 1 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as (select id from plant where height > 3)
   , older as (select id from plant where age > 9)
select id
from tall
`);

layouts('WITH clause: Place comma: In the middle', { dialect: 'postgresql', options: { WITH_EL_COMMA: 3 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9)
select id
from tall
`);

layouts('WITH clause: Align AS: on', { dialect: 'postgresql', options: { WITH_ALIGN_AS: true } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall  as (select id from plant where height > 3),
     older as (select id from plant where age > 9)
select id
from tall
`);

layouts('SELECT clause: Place elements on: New line', { dialect: 'postgresql', options: { SELECT_EL_LINE: 101 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select
    id,
    name as plant,
    height  tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select
    id,
    name
from plant
where kind in (1, 2)
  and wide
`);

layouts('SELECT clause: Wrap elements: Do not change', { dialect: 'postgresql', options: { SELECT_EL_WRAP: 0 } }, `
select a, b, c, d, e, f, g, h from plant
---
select a, b, c, d, e, f, g, h
from plant
`);

layouts('SELECT clause: Wrap elements: Chop if long', { dialect: 'postgresql', options: { SELECT_EL_WRAP: 2 } }, `
select a, b, c, d, e, f, g, h from plant
---
select a, b, c, d, e, f, g, h
from plant
`);

layouts('SELECT clause: Wrap elements: Wrap if long', { dialect: 'postgresql', options: { SELECT_EL_WRAP: 3 } }, `
select a, b, c, d, e, f, g, h from plant
---
select a, b, c, d, e, f, g, h
from plant
`);

layouts('SELECT clause: Place comma: To begin', { isWorded: true, dialect: 'postgresql', options: { SELECT_EL_COMMA: 1 } }, `
select id,
 name, -- in Latin
 height -- in metres
 from plant
---
select id
     , name   -- in Latin
     , height -- in metres
from plant
===
select id, (select max(price)
 from sale) as top from plant
---
select id
     , (select max(price)
        from sale) as top
from plant
`);

layouts('SELECT clause: Place comma: To end', { dialect: 'postgresql', options: { SELECT_EL_COMMA: 2 } }, `
select id
, name from plant
---
select id
        ,
       name
from plant
`);

layouts('SELECT clause: Keep elements on one line if ≤: 0', { dialect: 'postgresql', options: { SELECT_KEEP_N_ITEMS_IN_LINE: 0 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id,
       name as plant,
       height  tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id,
       name
from plant
where kind in (1, 2)
  and wide
`);

layouts('SELECT clause: Keep elements on one line if ≤: 1', { dialect: 'postgresql', options: { SELECT_KEEP_N_ITEMS_IN_LINE: 1 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id,
       name as plant,
       height  tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id,
       name
from plant
where kind in (1, 2)
  and wide
`);

layouts('SELECT clause: Keep elements on one line if ≤: 2', { dialect: 'postgresql', options: { SELECT_KEEP_N_ITEMS_IN_LINE: 2 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id,
       name as plant,
       height  tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select name_of_the_plant_in_latin, name_of_the_plant_in_english, name_of_the_bed_where_it_stands, name_of_the_shelf from plant
---
select name_of_the_plant_in_latin,
       name_of_the_plant_in_english,
       name_of_the_bed_where_it_stands,
       name_of_the_shelf
from plant
`);

layouts('SELECT clause: Keep elements on one line if ≤: 3', { dialect: 'postgresql', options: { SELECT_KEEP_N_ITEMS_IN_LINE: 3 } }, `
select name_of_the_plant_in_latin, name_of_the_plant_in_english, name_of_the_bed_where_it_stands, name_of_the_shelf from plant
---
select name_of_the_plant_in_latin,
       name_of_the_plant_in_english,
       name_of_the_bed_where_it_stands,
       name_of_the_shelf
from plant
`);

layouts('SELECT clause: Use AS: Add always', { isWorded: true, dialect: 'postgresql', options: { SELECT_USE_AS_WORD: 1 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height as tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
`);

layouts('SELECT clause: Use AS: Remove', { isWorded: true, dialect: 'postgresql', options: { SELECT_USE_AS_WORD: 2 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select id, (select max(price)
 from sale) as top from plant
---
select id,
       (select max(price)
        from sale) top
from plant
`);

layouts('FROM clause: Place elements on: Do not change', { dialect: 'postgresql', options: { FROM_EL_LINE: 0 } }, `
select id from plant join bed on plant.bed = bed.id
 and wide join shelf on shelf.id = bed.shelf
---
select id
from plant
         join bed on plant.bed = bed.id
        and wide
         join shelf on shelf.id = bed.shelf
`);

layouts('FROM clause: Place elements on: New line', { dialect: 'postgresql', options: { FROM_EL_LINE: 101 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from
    plant p
        join bed as b on b.id = p.bed
        join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from
    plant
where kind in (1, 2)
  and wide
`);

layouts('FROM clause: Wrap elements: Do not change', { dialect: 'postgresql', options: { FROM_EL_WRAP: 0 } }, `
select * from plant, bed b where plant.bed = b.id
---
select *
from plant, bed b
where plant.bed = b.id
===
select id from name_of_a_table_for_the_plants, name_of_a_table_for_the_beds, name_of_a_table_for_the_shelves, name_of_a_table_for_all
---
select id
from name_of_a_table_for_the_plants, name_of_a_table_for_the_beds, name_of_a_table_for_the_shelves,
     name_of_a_table_for_all
`);

layouts('FROM clause: Wrap elements: Chop if long', { dialect: 'postgresql', options: { FROM_EL_WRAP: 2 } }, `
select * from plant, bed b where plant.bed = b.id
---
select *
from plant, bed b
where plant.bed = b.id
`);

layouts('FROM clause: Wrap elements: Wrap if long', { dialect: 'postgresql', options: { FROM_EL_WRAP: 3 } }, `
select * from plant, bed b where plant.bed = b.id
---
select *
from plant, bed b
where plant.bed = b.id
===
select id from name_of_a_table_for_the_plants, name_of_a_table_for_the_beds, name_of_a_table_for_the_shelves, name_of_a_table_for_all
---
select id
from name_of_a_table_for_the_plants, name_of_a_table_for_the_beds, name_of_a_table_for_the_shelves,
     name_of_a_table_for_all
`);

layouts('FROM clause: Place comma: To begin', { dialect: 'postgresql', options: { FROM_EL_COMMA: 1 } }, `
select * from plant, bed b where plant.bed = b.id
---
select *
from plant
   , bed b
where plant.bed = b.id
===
select id from name_of_a_table_for_the_plants, name_of_a_table_for_the_beds, name_of_a_table_for_the_shelves, name_of_a_table_for_all
---
select id
from name_of_a_table_for_the_plants
   , name_of_a_table_for_the_beds
   , name_of_a_table_for_the_shelves
   , name_of_a_table_for_all
`);

layouts('FROM clause: Wrap the first JOIN: off', { dialect: 'postgresql', options: { FROM_WRAP_JOIN_1: false } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p join bed as b on b.id = p.bed
             join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select count(*) from plant p join bed on p.bed = bed.id group by kind, shelf having count(*) > 1 order by kind desc, shelf asc
---
select count(*)
from plant p join bed on p.bed = bed.id
group by kind, shelf
having count(*) > 1
order by kind desc, shelf asc
`);

layouts('FROM clause: Wrap the next JOIN: off', { dialect: 'postgresql', options: { FROM_WRAP_JOIN_2: false } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select id from plant join bed on plant.bed = bed.id
 and wide join shelf on shelf.id = bed.shelf
---
select id
from plant
         join bed on plant.bed = bed.id
    and wide join shelf on shelf.id = bed.shelf
`);

layouts('FROM clause: Indent JOIN: off', { dialect: 'postgresql', options: { FROM_INDENT_JOIN: false } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
     join bed as b on b.id = p.bed
     join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select count(*) from plant p join bed on p.bed = bed.id group by kind, shelf having count(*) > 1 order by kind desc, shelf asc
---
select count(*)
from plant p
     join bed on p.bed = bed.id
group by kind, shelf
having count(*) > 1
order by kind desc, shelf asc
`);

layouts('FROM clause: Place JOIN in join-only queries under: FROM indented', { dialect: 'postgresql', options: { FROM_ONLY_JOIN_INDENT: 1 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
    join bed as b on b.id = p.bed
    join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select count(*) from plant p join bed on p.bed = bed.id group by kind, shelf having count(*) > 1 order by kind desc, shelf asc
---
select count(*)
from plant p
    join bed on p.bed = bed.id
group by kind, shelf
having count(*) > 1
order by kind desc, shelf asc
`);

layouts('FROM clause: Place JOIN in join-only queries under: FROM', { dialect: 'postgresql', options: { FROM_ONLY_JOIN_INDENT: 2 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
join bed as b on b.id = p.bed
join shelf s using (shelf)
where height > 3
  and wide
order by name desc, id
===
select count(*) from plant p join bed on p.bed = bed.id group by kind, shelf having count(*) > 1 order by kind desc, shelf asc
---
select count(*)
from plant p
join bed on p.bed = bed.id
group by kind, shelf
having count(*) > 1
order by kind desc, shelf asc
`);

layouts('FROM clause: Align table aliases: on', { dialect: 'postgresql', options: { FROM_ALIGN_ALIASES: true } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant           p
         join bed as b on b.id = p.bed
         join shelf  s using (shelf)
where height > 3
  and wide
order by name desc, id
`);

layouts('FROM clause: Wrap ON/USING: on', { dialect: 'postgresql', options: { FROM_WRAP_ON: true } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b
              on b.id = p.bed
         join shelf s
              using (shelf)
where height > 3
  and wide
order by name desc, id
===
select count(*) from plant p join bed on p.bed = bed.id group by kind, shelf having count(*) > 1 order by kind desc, shelf asc
---
select count(*)
from plant p
         join bed
              on p.bed = bed.id
group by kind, shelf
having count(*) > 1
order by kind desc, shelf asc
`);

layouts('FROM clause: Place ON/USING under: JOIN', { dialect: 'postgresql', options: { FROM_PLACE_ON: 10 } }, `
select id from plant join bed
 on plant.bed = bed.id
---
select id
from plant
         join bed
         on plant.bed = bed.id
`);

layouts('FROM clause: Place ON/USING under: JOIN indented', { dialect: 'postgresql', options: { FROM_PLACE_ON: 11 } }, `
select id from plant join bed
 on plant.bed = bed.id
---
select id
from plant
         join bed
    on plant.bed = bed.id
`);

layouts('FROM clause: Place ON/USING under: JOIN continuously indented', { dialect: 'postgresql', options: { FROM_PLACE_ON: 12 } }, `
select id from plant join bed
 on plant.bed = bed.id
---
select id
from plant
         join bed
        on plant.bed = bed.id
`);

layouts('FROM clause: Place ON/USING under: Table indented', { dialect: 'postgresql', options: { FROM_PLACE_ON: 21 } }, `
select id from plant join bed
 on plant.bed = bed.id
---
select id
from plant
         join bed
                  on plant.bed = bed.id
`);

layouts('WHERE and HAVING clauses: Place elements on: New line', { dialect: 'postgresql', options: { WHERE_EL_LINE: 101 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where
      height > 3
  and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where
      kind in (1, 2)
  and wide
`);

layouts('WHERE and HAVING clauses: Wrap elements: Do not change', { dialect: 'postgresql', options: { WHERE_EL_WRAP: 0 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3 and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where kind in (1, 2) and wide
`);

layouts('WHERE and HAVING clauses: Wrap elements: Chop if long', { dialect: 'postgresql', options: { WHERE_EL_WRAP: 2 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3 and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where kind in (1, 2) and wide
`);

layouts('WHERE and HAVING clauses: Wrap elements: Wrap if long', { dialect: 'postgresql', options: { WHERE_EL_WRAP: 3 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3 and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where kind in (1, 2) and wide
`);

layouts('WHERE and HAVING clauses: Place top-level AND/OR: Auto', { dialect: 'postgresql', options: { WHERE_EL_BOUND: 0 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3 and
      wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where kind in (1, 2) and
      wide
`);

layouts('WHERE and HAVING clauses: Place top-level AND/OR: To end', { dialect: 'postgresql', options: { WHERE_EL_BOUND: 2 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3 and
      wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where kind in (1, 2) and
      wide
`);

layouts('GROUP BY and ORDER BY clauses: Place elements on: New line', { dialect: 'postgresql', options: { ORDER_EL_LINE: 101 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3
  and wide
order by
    name desc, id
===
select count(*) from plant p join bed on p.bed = bed.id group by kind, shelf having count(*) > 1 order by kind desc, shelf asc
---
select count(*)
from plant p
         join bed on p.bed = bed.id
group by
    kind, shelf
having count(*) > 1
order by
    kind desc, shelf asc
`);

layouts('GROUP BY and ORDER BY clauses: Wrap elements: Chop', { dialect: 'postgresql', options: { ORDER_EL_WRAP: 1 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using (shelf)
where height > 3
  and wide
order by name desc,
         id
===
select count(*) from plant p join bed on p.bed = bed.id group by kind, shelf having count(*) > 1 order by kind desc, shelf asc
---
select count(*)
from plant p
         join bed on p.bed = bed.id
group by kind,
         shelf
having count(*) > 1
order by kind desc,
         shelf asc
`);

layouts('Subquery: Place the opening parenthesis: Aligned', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 3 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as
(select id from plant where height > 3),
     older as
(select id from plant where age > 9)
select id
from tall
`);

layouts('Subquery: Place the opening parenthesis: Indented', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 4 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as
    (select id from plant where height > 3),
     older as
    (select id from plant where age > 9)
select id
from tall
`);

layouts('Subquery: Place subquery: Wrapped unindented', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 2 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as (
    select id
    from plant
    where height > 3),
     older as (
    select id
    from plant
    where age > 9)
select id
from tall
===
select id from plant where bed in (select id from bed where wide)
---
select id
from plant
where bed in (
    select id
    from bed
    where wide)
`);

layouts('Subquery: Place subquery: Wrapped aligned', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 3 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as (
             select id
             from plant
             where height > 3),
     older as (
             select id
             from plant
             where age > 9)
select id
from tall
===
select id from plant where bed in (select id from bed where wide)
---
select id
from plant
where bed in (
             select id
             from bed
             where wide)
`);

layouts('Subquery: Place subquery: Wrapped indented', { dialect: 'postgresql', options: { SUBQUERY_CONTENT: 4 } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as (
                 select id
                 from plant
                 where height > 3),
     older as (
                 select id
                 from plant
                 where age > 9)
select id
from tall
===
select id from plant where bed in (select id from bed where wide)
---
select id
from plant
where bed in (
                 select id
                 from bed
                 where wide)
`);

layouts('Subquery: Place the closing parenthesis: Unindented', { dialect: 'postgresql', options: { SUBQUERY_CLOSING: 2 } }, `
select id from plant where bed in (select id
 from bed)
---
select id
from plant
where bed in (select id
              from bed
)
===
select id, (select max(price)
 from sale) as top from plant
---
select id,
       (select max(price)
        from sale
       ) as top
from plant
`);

layouts('Subquery: Place the closing parenthesis: To begin', { dialect: 'postgresql', options: { SUBQUERY_CLOSING: 3 } }, `
select id from plant where bed in (select id
 from bed)
---
select id
from plant
where bed in (select id
              from bed
             )
===
select id, (select max(price)
 from sale) as top from plant
---
select id,
       (select max(price)
        from sale
       ) as top
from plant
`);

layouts('Subquery: Place the closing parenthesis: Under opening', { dialect: 'postgresql', options: { SUBQUERY_CLOSING: 4 } }, `
select id from plant where bed in (select id
 from bed)
---
select id
from plant
where bed in (select id
              from bed
             )
===
select id, (select max(price)
 from sale) as top from plant
---
select id,
       (select max(price)
        from sale
       ) as top
from plant
`);

layouts('Subquery: Place the closing parenthesis: Under elements', { dialect: 'postgresql', options: { SUBQUERY_CLOSING: 6 } }, `
select id from plant where bed in (select id
 from bed)
---
select id
from plant
where bed in (select id
              from bed
              )
===
select id, (select max(price)
 from sale) as top from plant
---
select id,
       (select max(price)
        from sale
        ) as top
from plant
`);

layouts('Subquery: Space after keyword: Yes', { dialect: 'postgresql', options: { SUBQUERY_PAR_SPACE_BEFORE: 1 } }, `
select id from plant where exists(select 1 from bed) and bed in(select id from bed)
---
select id
from plant
where exists (select 1 from bed)
  and bed in (select id from bed)
`);

layouts('Subquery: Spaces within parentheses: on', { dialect: 'postgresql', options: { SUBQUERY_PAR_SPACE_INSIDE: true } }, `
with tall as (select id from plant where height > 3), older as (select id from plant where age > 9) select id from tall
---
with tall as ( select id from plant where height > 3 ),
     older as ( select id from plant where age > 9 )
select id
from tall
===
select id from plant where bed in (select id from bed where wide)
---
select id
from plant
where bed in ( select id from bed where wide )
`);

layouts('Cortege: Space within parentheses: on', { dialect: 'postgresql', options: { CORTEGE_SPACE_WITHIN_PARENTHESES: true } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id = p.bed
         join shelf s using ( shelf )
where height > 3
  and wide
order by name desc, id
===
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where kind in ( 1, 2 )
  and wide
`);

layouts('Cortege: Space before comma: on', { dialect: 'postgresql', options: { CORTEGE_SPACE_BEFORE_COMMA: true } }, `
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where kind in (1 , 2)
  and wide
===
select id from plant where (shelf, bed) in ((1, 2), (3, 4))
---
select id
from plant
where (shelf , bed) in ((1 , 2) , (3 , 4))
`);

layouts('Cortege: Space after comma: off', { dialect: 'postgresql', options: { CORTEGE_SPACE_AFTER_COMMA: false } }, `
select id, name from plant where kind in (1, 2) and wide
---
select id, name
from plant
where kind in (1,2)
  and wide
===
select id from plant where (shelf, bed) in ((1, 2), (3, 4))
---
select id
from plant
where (shelf,bed) in ((1,2),(3,4))
`);

layouts('Binary expression: Use spaces around operators: Do not change', { dialect: 'postgresql', options: { EXPR_SPACE_AROUND_OPERATOR: 0 } }, `
select id,name from plant where a=1
---
select id, name
from plant
where a=1
===
select id from plant where exists(select 1 from bed) and bed in(select id from bed)
---
select id
from plant
where exists(select 1 from bed)
  and bed in(select id from bed)
`);

layouts('Binary expression: Use spaces around operators: No', { dialect: 'postgresql', options: { EXPR_SPACE_AROUND_OPERATOR: 2 } }, `
select id, name as plant, height tall from plant p join bed as b on b.id = p.bed join shelf s using (shelf) where height > 3 and wide order by name desc, id
---
select id, name as plant, height tall
from plant p
         join bed as b on b.id=p.bed
         join shelf s using (shelf)
where height>3
  and wide
order by name desc, id
===
select * from plant, bed b where plant.bed = b.id
---
select *
from plant,
     bed b
where plant.bed=b.id
`);

layouts('Binary expression: Align operands in binary expressions: off', { dialect: 'postgresql', options: { EXPR_BINARY_OP_ALIGN: false } }, `
select id from plant join bed on plant.bed = bed.id
 and wide join shelf on shelf.id = bed.shelf
---
select id
from plant
         join bed on plant.bed = bed.id
        and wide
         join shelf on shelf.id = bed.shelf
`);

layouts('Binary expression: Space within parenthesized sub-expressions: on', { dialect: 'postgresql', options: { EXPR_SPACE_WITHIN_PARENTHESES: true } }, `
select id from plant where price * (1 + tax) - discount > coalesce(price, 0)
---
select id
from plant
where price * ( 1 + tax ) - discount > coalesce(price, 0)
`);

layouts('Function or procedure call: Space within parentheses: on', { dialect: 'postgresql', options: { EXPR_CALL_SPACE_INSIDE_PARENTHESES: true } }, `
select count(*) from plant p join bed on p.bed = bed.id group by kind, shelf having count(*) > 1 order by kind desc, shelf asc
---
select count( * )
from plant p
         join bed on p.bed = bed.id
group by kind, shelf
having count( * ) > 1
order by kind desc, shelf asc
===
select id, (select max(price)
 from sale) as top from plant
---
select id,
       (select max( price )
        from sale) as top
from plant
`);

layouts('Function or procedure call: Space before comma: on', { dialect: 'postgresql', options: { EXPR_CALL_SPACE_BEFORE_COMMA: true } }, `
select id from plant where price * (1 + tax) - discount > coalesce(price, 0)
---
select id
from plant
where price * (1 + tax) - discount > coalesce(price , 0)
===
select id from plant where name_of_the_plant_in_latin = 'a' || coalesce(name_of_the_plant_in_english, name_of_the_plant)
---
select id
from plant
where name_of_the_plant_in_latin = 'a' || coalesce(name_of_the_plant_in_english , name_of_the_plant)
`);

layouts('Function or procedure call: Space after comma: off', { dialect: 'postgresql', options: { EXPR_CALL_SPACE_AFTER_COMMA: false } }, `
select id from plant where price * (1 + tax) - discount > coalesce(price, 0)
---
select id
from plant
where price * (1 + tax) - discount > coalesce(price,0)
===
select id from plant where name_of_the_plant_in_latin = 'a' || coalesce(name_of_the_plant_in_english, name_of_the_plant)
---
select id
from plant
where name_of_the_plant_in_latin = 'a' || coalesce(name_of_the_plant_in_english,name_of_the_plant)
`);

layouts('CASE clause: Wrap WHEN: off', { dialect: 'postgresql', options: { EXPR_CASE_WHEN_WRAP: false } }, `
select case when height > 3 then 'tall' when wide then 'wide'
 else 'small' end as size from plant
---
select case when height > 3 then 'tall'
            when wide then 'wide'
            else 'small' end as size
from plant
`);

layouts('CASE clause: Indent WHEN if wrapped: off', { dialect: 'postgresql', options: { EXPR_CASE_WHEN_INDENT: false } }, `
select case when height > 3 then 'tall' when wide then 'wide'
 else 'small' end as size from plant
---
select case
       when height > 3 then 'tall'
       when wide then 'wide'
       else 'small' end as size
from plant
`);

layouts('CASE clause: Wrap THEN: on', { dialect: 'postgresql', options: { EXPR_CASE_THEN_WRAP: true } }, `
select case when height > 3 then 'tall' when wide then 'wide'
 else 'small' end as size from plant
---
select case
           when height > 3
               then 'tall'
           when wide
               then 'wide'
           else 'small' end as size
from plant
===
select case when height > 3 then 'as tall as a house' when wide then 'as wide as a house' else 'small' end as size from plant
---
select case
           when height > 3
               then 'as tall as a house'
           when wide
               then 'as wide as a house'
           else 'small' end as size
from plant
`);

layouts('CASE clause: Align THEN: on', { dialect: 'postgresql', options: { EXPR_CASE_THEN_ALIGN: true } }, `
select case when height > 3 then 'tall' when wide then 'wide'
 else 'small' end as size from plant
---
select case
           when height > 3 then 'tall'
           when wide       then 'wide'
           else 'small' end as size
from plant
`);

layouts('CASE clause: Align END: Align with CASE', { dialect: 'postgresql', options: { EXPR_CASE_END: 1 } }, `
select case when height > 3 then 'tall' when wide then 'wide'
 else 'small' end as size from plant
---
select case
           when height > 3 then 'tall'
           when wide then 'wide'
           else 'small'
       end as size
from plant
`);

layouts('CASE clause: Align END: Align with WHEN', { dialect: 'postgresql', options: { EXPR_CASE_END: 2 } }, `
select case when height > 3 then 'tall' when wide then 'wide'
 else 'small' end as size from plant
---
select case
           when height > 3 then 'tall'
           when wide then 'wide'
           else 'small'
           end as size
from plant
`);

layouts('CASE clause: Collapse short clause: off', { dialect: 'postgresql', options: { EXPR_CASE_COLLAPSE: false } }, `
select case when height > 3 then 'as tall as a house' when wide then 'as wide as a house' else 'small' end as size from plant
---
select case
           when height > 3 then 'as tall as a house'
           when wide then 'as wide as a house'
           else 'small' end as size
from plant
===
select case kind when 1 then 'tree' end as kind, id from plant
---
select case kind
           when 1 then 'tree' end as kind,
       id
from plant
`);

layouts('The lines of a CASE by "Wrap THEN" leave the list around it on its line, the original changes that once more', { isUnstable: true, dialect: 'postgresql', options: { EXPR_CASE_THEN_WRAP: true } }, `
select id, case when height > 3 then 'tall' when height > 1 then 'middle' else 'small' end as kind, name from plant
---
select id, case
               when height > 3
                   then 'tall'
               when height > 1
                   then 'middle'
               else 'small' end as kind, name
from plant
===
select case when height > 3 then 'tall' else 'small' end as kind, name from plant
---
select case when height > 3 then 'tall' else 'small' end as kind, name
from plant
`);

layouts('Clauses to the right, with joins and a subquery', { dialect: 'postgresql', options: { QUERY_SECTION_1ST_WORD_ALIGN: 8 } }, `
select id, name from plant p join bed b on b.id = p.bed where height > 3 and wide order by name limit 5
---
select id, name
  from plant p
           join bed b on b.id = p.bed
 where height > 3
   and wide
 order by name
 limit 5
===
select id from plant where bed in (select id
 from bed
 where wide)
---
select id
  from plant
 where bed in (select id
                 from bed
                where wide)
`);

layouts('Elements that are not aligned, with their names in one column', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
select id as plant,
 name_of_the_plant as name
 from plant
---
select id             as plant,
    name_of_the_plant as name
from plant
===
select id from plant where height > 3 and wide
---
select id
from plant
where height > 3
  and wide
`);

layouts('Elements on lines of their own', { dialect: 'postgresql', options: { QUERY_EL_LINE: 101 } }, `
select * from plant where height > 3 and wide
---
select *
from
    plant
where
      height > 3
  and wide
===
select p.id from plant p join
 (select id from bed) b on b.id = p.bed
---
select
    p.id
from
    plant p
        join
            (select id from bed) b on b.id = p.bed
===
with tall as (select id from plant) select id from tall order by id desc
---
with
    tall as (select id from plant)
select
    id
from
    tall
order by
    id desc
`);

layouts('Commas at the beginning', { dialect: 'postgresql', options: { QUERY_EL_COMMA: 1 } }, `
select id, case when wide then 1
 else 2 end, name from plant
---
select id
     , case
           when wide then 1
           else 2 end
     , name
from plant
===
select id from plant group by kind,
 shelf order by kind,
 shelf
---
select id
from plant
group by kind, shelf
order by kind, shelf
`);

layouts('AND at the end of the line', { dialect: 'postgresql', options: { WHERE_EL_BOUND: 2 } }, `
select id from plant where height > 3 and wide and (tall
 or old)
---
select id
from plant
where height > 3 and
      wide and
      (tall
          or old)
`);

layouts('Short statements on one line, and those that are too long', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 3 } }, `
select id, name from plant where height > 3 order by name
---
select id, name from plant where height > 3 order by name
===
select id, name_of_the_plant_in_latin, name_of_the_plant_in_english from plant where height > 3 and price_of_the_plant > 12 order by name_of_the_plant_in_latin
---
select id, name_of_the_plant_in_latin, name_of_the_plant_in_english
from plant
where height > 3
  and price_of_the_plant > 12
order by name_of_the_plant_in_latin
`);

layouts('Subqueries with lines for their parentheses', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 4, SUBQUERY_CONTENT: 4, SUBQUERY_CLOSING: 4 } }, `
select id from plant where bed in (select id
 from bed) and wide
---
select id
from plant
where bed in (
                 select id
                 from bed
             )
  and wide
===
with tall as (select id
 from plant), wide as (select id
 from plant) select id from tall
---
with tall as
    (
        select id
        from plant
    ),
     wide as
    (
        select id
        from plant
    )
select id
from tall
`);

layouts('Blanks in the parentheses of a query that is a value', { dialect: 'h2', options: { EXPR_SPACE_WITHIN_PARENTHESES: true } }, `
select id, (select max(price) from sale) as best from plant where bed in (select id from bed)
---
select id, ( select max(price) from sale ) as best
from plant
where bed in ( select id from bed )
`);

layouts('No blanks around operators', { dialect: 'postgresql', options: { EXPR_SPACE_AROUND_OPERATOR: 2 } }, `
select price - tax, price * 2, name || '!' from plant where height >= 3 and not wide
---
select price-tax, price*2, name||'!'
from plant
where height>=3
  and not wide
`);

layouts('AS for every name, and for none', { isWorded: true, dialect: 'postgresql', options: { SELECT_USE_AS_WORD: 1, FROM_ALIGN_ALIASES: true } }, `
select id plant, name as title from plant p join name_of_a_table n on n.id = p.id
---
select id as plant, name as title
from plant                    p
         join name_of_a_table n on n.id = p.id
`);

layouts('A comma goes behind a comment to the next line', { isWorded: true, dialect: 'postgresql', options: { QUERY_EL_COMMA: 1 } }, `
select id, -- the number
 name from plant
---
select id -- the number
     , name
from plant
`);

layouts('What is behind a comma at the beginning counts from the line of the clause', { dialect: 'postgresql', options: { QUERY_EL_COMMA: 1 } }, `
select id, height
 as size, case when wide then 1
 end as wide from plant
---
select id
     , height
        as size
     , case
           when wide then 1
    end as wide
from plant
===
select id from plant p, bed
 as b join
 shelf s on s.id = b.shelf
---
select id
from plant p
   , bed
    as b
         join
shelf s on s.id = b.shelf
`);

layouts('Tables and conditions of joins without columns', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false } }, `
select id from plant p join
 bed b on b.id = p.bed join
 (select id from shelf) s on true
---
select id
from plant p
         join
bed b on b.id = p.bed
         join
    (select id from shelf) s on true
===
select id from plant where height
 > 3
---
select id
from plant
where height
    > 3
===
with tall as
 (select id from plant) select id from tall
---
with tall as
        (select id from plant)
select id
from tall
`);

layouts('The place of the elements as it is', { dialect: 'postgresql', options: { QUERY_EL_LINE: 0 } }, `
select id from plant p join
 bed b on b.id = p.bed
 and b.wide
---
select id
from plant p
         join
         bed b on b.id = p.bed
             and b.wide
`);

layouts('The parenthesis of a subquery on the line of its word, and on its own', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 1 } }, `
with tall as
 (select id from plant), wide as
 (select id from plant) select id from tall
---
with tall as (select id from plant),
     wide as (select id from plant)
select id
from tall
`);

layouts('The parenthesis of a subquery below its word', { dialect: 'postgresql', options: { SUBQUERY_OPENING: 3 } }, `
select id from plant where exists
 (select 1 from sale)
---
select id
from plant
where exists
      (select 1 from sale)
`);

layouts('Commas of WITH in the middle', { dialect: 'postgresql', options: { WITH_EL_COMMA: 3 } }, `
with tall as (select id from plant), wide
 as (select id from plant) select id from tall
---
with tall as (select id from plant), wide
    as (select id from plant)
select id
from tall
`);

layouts('AS goes away and its break stays', { isWorded: true, dialect: 'postgresql', options: { SELECT_USE_AS_WORD: 2 } }, `
select id, height as
 size from plant
---
select id,
       height
           size
from plant
`);

layouts('Operands that are not aligned', { dialect: 'postgresql', options: { EXPR_BINARY_OP_ALIGN: false } }, `
select id from plant where kind
 in (1, 2) and price +
 tax > 3
---
select id
from plant
where kind
        in (1, 2)
  and price +
    tax > 3
`);

layouts('Conditions below WHERE: what stands directly in one counts from it, what stands deeper from the line', { dialect: 'postgresql', options: { QUERY_EL_LINE: 101 } }, `
select id from plant where wide and height
 > 3 and (tall or kind
 = 'tree')
---
select
    id
from
    plant
where
      wide
  and height
          > 3
  and (tall or kind
    = 'tree')
`);

layouts('A window with a break in it stands further to the right than its list', { dialect: 'postgresql', options: { QUERY_EL_LINE: 101 } }, `
select sum(price) over (partition by kind
 order by id) as total, id from plant
---
select
            sum(price) over (partition by kind
        order by id) as total,
            id
from
    plant
===
select sum(price) over (partition by kind order by id) as total, id from plant
---
select
    sum(price) over (partition by kind order by id) as total,
    id
from
    plant
`);

layouts('A window with a break in it, and the elements behind it, without columns', { dialect: 'postgresql', options: { QUERY_ALIGN_ELEMENTS: false, QUERY_EL_LINE: 101 } }, `
select id, sum(price) over (partition by kind
 order by id) as total from plant
---
select
    id,
            sum(price) over (partition by kind
        order by id) as total
from
    plant
`);

layouts('The elements of ROLLUP on lines of their own', { dialect: 'postgresql', options: { ORDER_EL_WRAP: 1 } }, `
select kind, count(*) from plant group by kind, rollup (bed, height)
---
select kind, count(*)
from plant
group by kind, rollup (
         bed,
         height)
===
select kind, count(*) from plant group by rollup (bed, height), kind
---
select kind, count(*)
from plant
group by rollup (bed,
                 height),
                 kind
`);

layouts('The elements of ROLLUP below its parenthesis', { dialect: 'postgresql', options: { ORDER_EL_LINE: 101 } }, `
select kind, count(*) from plant group by rollup (bed, height), kind
---
select kind, count(*)
from plant
group by
    rollup (
    bed, height), kind
`);

// The original writes a--b, which begins a comment.
layouts('No blanks around operators, but two signs do not become a comment', { dialect: 'postgresql', options: { EXPR_SPACE_AROUND_OPERATOR: 2 } }, `
select price - -tax from plant
---
select price- -tax
from plant
`);
