'use strict';

// Where a comment stands that has a line of its own, or that has one below it: before every clause, between the elements, around JOIN and AND, and behind any word.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('Before a clause a comment stands in the column of the clauses', { dialect: 'postgresql' }, `
select p.id, p.name
  -- the beds, too
  from plant p
     /* only big ones */
 where p.size > 5
    -- newest first
    -- then by name
 order by p.made
---
select p.id, p.name
-- the beds, too
from plant p
/* only big ones */
where p.size > 5
-- newest first
-- then by name
order by p.made
===
update plant
    -- the name alone
set name = 'oak'
    /* one of them */
where id = 1
    -- and give it back
returning id
---
update plant
-- the name alone
set name = 'oak'
/* one of them */
where id = 1
-- and give it back
returning id
===
insert into plant (id, name)
    -- from the old table
select id, name
    -- of last year
from old_plant
    /* twice is no fault */
on conflict (id) do nothing
---
insert into plant (id, name)
-- from the old table
select id, name
-- of last year
from old_plant
/* twice is no fault */
on conflict (id) do nothing
===
delete
    -- all of them
from plant
    -- but these
where id > 5
---
delete
-- all of them
from plant
-- but these
where id > 5
===
select name
from plant
    -- those of the garden, too
union all
    -- newer ones
select name
from garden
---
select name
from plant
-- those of the garden, too
union all
-- newer ones
select name
from garden
`);

layouts('Between the elements a line comment stands in their column, a block comment behind the clause', { dialect: 'postgresql' }, `
select id,
 -- what it is called
 name,
 /* in cm */
 size
from plant
---
select id,
       -- what it is called
       name,
    /* in cm */
       size
from plant
===
select id
 -- what it is called
 , name
from plant
---
select id
     -- what it is called
     , name
from plant
===
update plant
set id = 1,
  -- its name
  name = 'oak',
  /* in cm */
  size = 5
where id = 2
---
update plant
set id   = 1,
    -- its name
    name = 'oak',
    /* in cm */
    size = 5
where id = 2
===
insert into plant (id,
 -- its name
 name)
values (1,
 -- no name
 null),
 -- the second one
 (2, 'fir')
---
insert into plant (id,
    -- its name
                   name)
values (1,
           -- no name
        null),
       -- the second one
       (2, 'fir')
===
insert into plant (
 -- both
 id, name)
values (
 -- the first one
 1, 'oak'
 -- no more
 )
---
insert into plant (
    -- both
    id, name)
values (
           -- the first one
           1, 'oak'
           -- no more
       )
===
select id
from plant
group by id,
 -- and
 name
order by id,
 /* or */
 name
---
select id
from plant
group by id,
         -- and
         name
order by id,
    /* or */
         name
`);

layouts('Around JOIN, AND and OR', { dialect: 'postgresql' }, `
select p.id
from plant p
  -- the beds
  join bed b
    -- by their number
    on b.id = p.bed
---
select p.id
from plant p
         -- the beds
         join bed b
    -- by their number
              on b.id = p.bed
===
select p.id
from plant p
join
  -- the beds
  bed b on b.id = p.bed
---
select p.id
from plant p
         join
     -- the beds
         bed b on b.id = p.bed
===
select id
from plant
where size > 5
  -- not too big
  and size < 50
  /* or a known one */
  or name = 'oak'
---
select id
from plant
where size > 5
    -- not too big
    and size < 50
    /* or a known one */
   or name = 'oak'
===
select id
from plant
where size > 5
  and
  -- not too big
  size < 50
  or
  /* a known one */
  name = 'oak'
---
select id
from plant
where size > 5
    and
    -- not too big
      size < 50
   or
    /* a known one */
    name = 'oak'
===
delete
from plant
where id in (select plant
 -- the old ones
 from old_plant
 -- of last year
 where size > 5
 -- and small ones
 and size < 9)
---
delete
from plant
where id in (select plant
             -- the old ones
             from old_plant
             -- of last year
             where size > 5
               -- and small ones
               and size < 9)
===
with old as (
 -- of last year
 select id from plant
 -- all of them
 )
 -- and now
select id from old
---
with old as (
    -- of last year
    select id
    from plant
    -- all of them
)
-- and now
select id
from old
`);

layouts('A comment behind a word, and one on the next line', { dialect: 'postgresql' }, `
select id, -- the number
 -- and the name
 name
from plant -- all
 -- big and small
where size > 5 -- big ones
 -- alone
 and id < 9
---
select id, -- the number
       -- and the name
       name
from plant -- all
-- big and small
where size > 5 -- big ones
  -- alone
  and id < 9
===
insert into plant ( -- the table
 -- of plants
 id, name)
values ( -- one row
 -- alone
 1, 'oak')
---
insert into plant ( -- the table
    -- of plants
    id, name)
values ( -- one row
           -- alone
           1, 'oak')
===
select p. -- the plant
 -- alone
 id
from plant p
---
select p.-- the plant
-- alone
           id
from plant p
===
select id
from plant p -- plants
  -- and beds
  join bed b on b.id = p.bed
---
select id
from plant p -- plants
-- and beds
         join bed b on b.id = p.bed
===
select id
from plant /* all */
 where /* big */
 size > 5
---
select id
from plant /* all */
where /* big */
    size > 5
`);

layouts('Comments in the statements of MySQL', { dialect: 'mysql' }, `
insert into plant (id, name)
values (1, 'oak')
  -- twice
  on duplicate key update
  -- the name
  name = 'oak'
---
insert into plant (id, name)
values (1, 'oak')
-- twice
on duplicate key update
    -- the name
    name = 'oak'
===
update plant p
  -- with its bed
  join bed b on b.id = p.bed
  -- a new name
  set p.name = b.name,
  # and the size
  p.size = 5
  -- of one
  where p.id = 1
  # the first
  limit 1
---
update plant p
    -- with its bed
    join bed b on b.id = p.bed
-- a new name
set p.name = b.name,
    # and the size
    p.size = 5
-- of one
where p.id = 1
# the first
limit 1
===
delete from plant
  # small ones
  where size < 5
  -- of last year
  and made < '2026-01-01'
  -- ten of them
  limit 10
---
delete
from plant
# small ones
where size < 5
  -- of last year
  and made < '2026-01-01'
-- ten of them
limit 10
`);

layouts('Comments in the statements of SQL Server', { dialect: 'sqlserver' }, `
update p
  -- a new name
  set name = b.name
  -- from the bed
  from plant p
  -- of the plant
  join bed b on b.id = p.bed
  -- big ones
  where p.size > 5
---
update p
-- a new name
set name = b.name
-- from the bed
from plant p
         -- of the plant
         join bed b on b.id = p.bed
-- big ones
where p.size > 5
===
merge into plant as p
  -- the new ones
  using new_plant n
  -- by number
  on p.id = n.id
  -- known ones
  when matched then
  -- get a name
  update set name = n.name
  -- others
  when not matched then
  -- come in
  insert (id, name)
  -- as they are
  values (n.id, n.name);
---
merge into plant as p
    -- the new ones
using new_plant n
    -- by number
on p.id = n.id
    -- known ones
when matched then
    -- get a name
    update
    set name = n.name
    -- others
when not matched then
    -- come in
    insert (id, name)
    -- as they are
    values (n.id, n.name);
`);

layouts('Comments in the statements of Oracle', { dialect: 'oracle' }, `
merge into plant p
  -- the new ones
  using new_plant n
  -- by number
  on (p.id = n.id)
  -- known ones
  when matched then update set p.name = n.name
  /* only big ones */
  where n.size > 5
  -- others
  when not matched then insert (id, name) values (n.id, n.name)
---
merge into plant p
    -- the new ones
using new_plant n
    -- by number
on (p.id = n.id)
    -- known ones
when matched then
    update
    set p.name = n.name
    /* only big ones */
    where n.size > 5
    -- others
when not matched then
    insert (id, name)
    values (n.id, n.name)
`);
