'use strict';

// Rows, the frame of a statement and their settings, second part: what counts for the width of a line, comments in rows, closing parentheses, tables of rows, and changes on one line.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('The semicolon and the comment behind it count for the width of the last line', { dialect: 'postgresql' }, `
insert into plant (id, name, note) values ('xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'yyyyyyyyyyyyyy', 'zzz')
---
insert into plant (id, name, note)
values ('xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'yyyyyyyyyyyyyy', 'zzz')
===
insert into plant (id, name, note) values ('xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'yyyyyyyyyyyyyy', 'zzz');
---
insert into plant (id, name, note)
values ('xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'yyyyyyyyyyyyyy',
        'zzz');
===
select id from plant where xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx = 'yyyyyyyyyyyyyyyy';
---
select id
from plant
where
    xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx = 'yyyyyyyyyyyyyyyy';
===
insert into plant (id, name, note) values (1, 2, 3); -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
---
insert into plant (id, name, note)
values (1, 2,
        3); -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
===
insert into plant (id, name, note) values (1, 2, 3); /* the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so */
---
insert into plant (id, name, note)
values (1, 2,
        3); /* the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so */
===
insert into plant (id, name, note) values (1, 2, 3) -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
---
insert into plant (id, name, note)
values (1, 2,
        3) -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
===
insert into plant (id, name, note) values (1, 2, 3), -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
(4, 5, 6);
---
insert into plant (id, name, note)
values (1, 2,
        3), -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
       (4, 5, 6);
===
insert into plant (id, name, note) values (1, f(2, 3)); -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
---
insert into plant (id, name, note)
values (1,
        f(2, 3)); -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
===
insert into plant (id, name, note) values (1, 2, 3)
; -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
---
insert into plant (id, name, note)
values (1, 2, 3)
; -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
===
insert into plant (id, name, note) values (1, 2, 3); /* the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year
 and on */
---
insert into plant (id, name, note)
values (1, 2, 3); /* the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year
 and on */
===
update plant set height = 1 + 2 + 3; -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
---
update plant
set height = 1 + 2 + 3; -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
===
delete from plant where id = 1 and height = 2; -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
---
delete
from plant
where id = 1
  and height = 2; -- the leaves of this tree are green until the first days of the autumn and they fall in the first storm of the year, or so
`);

layouts('The semicolon that MERGE cannot do without does not count', { dialect: 'sqlserver' }, `
merge into plant using tree on plant.id = tree.id when not matched then insert (id, name) values (xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx, bbbbbbbbbbbb, cccc);
---
merge into plant
using tree
on plant.id = tree.id
when not matched then
    insert (id, name)
    values (xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx, bbbbbbbbbbbb, cccc);
`);

layouts('The first name of a long list stays behind the parenthesis', { dialect: 'postgresql' }, `
insert into plant (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa, bbbbbbbbbbbbbbbbbbb, cccc) values (1, 2, 3);
---
insert into plant (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa,
                   bbbbbbbbbbbbbbbbbbb, cccc)
values (1, 2, 3);
`);

layouts('What stands in a row counts from the line, a comment from the parenthesis', { dialect: 'postgresql' }, `
insert into plant (id) values (height
*
2), (1)
---
insert into plant (id)
values (height
    *
        2),
       (1)
===
insert into plant (id) values (1), (height
*
2)
---
insert into plant (id)
values (1),
       (height
           *
        2)
===
insert into plant (id, name) values ((height
+ 2), 1), (1, (height
+ 2))
---
insert into plant (id, name)
values ((height
    + 2), 1),
       (1, (height
           + 2))
===
insert into plant (id, name) values (1,
    -- no name
  null)
---
insert into plant (id, name)
values (1,
           -- no name
        null)
===
insert into plant (id, name) values (1,
    /* no name */
  null), (1, 2)
---
insert into plant (id, name)
values (1,
           /* no name */
        null),
       (1, 2)
===
insert into plant (id) values
((select max(id)
from tree)), (1)
---
insert into plant (id)
values ((select max(id)
         from tree)),
       (1)
`);

layouts('SET with several names of SQLite', { dialect: 'sqlite' }, `
update plant set (id,
name) = (select 1, 'oak')
---
update plant
set (id,
        name) = (select 1, 'oak')
===
update plant set
(id,
name)
=
(select 1, 'oak') where id = 2
---
update plant
set (id,
        name)
        =
            (select 1, 'oak')
where id = 2
===
update plant set height = 1, (id,
name) = (select 1, 'oak')
---
update plant
set height    = 1,
    (id,
        name) = (select 1, 'oak')
`);

layouts('Settings: the closing parenthesis stands below the first row', { dialect: 'postgresql', options: { INSERT_CLOSING: 3 } }, `
insert into plant (id, name) values (1, 'oak'), (3, 'fir')
---
insert into plant (id, name
)
values (1, 'oak'
       ), (3, 'fir'
       )
===
insert into plant (id) values (1)
---
insert into plant (id
)
values (1
       )
===
insert into plant (id, name) values (1, f(1, 2)), (2, f(3, 4))
---
insert into plant (id, name
)
values (1, f(1, 2)
       ), (2, f(3, 4)
       )
`);

layouts('Settings: the closing parenthesis below a single value', { dialect: 'postgresql', options: { INSERT_CLOSING: 6 } }, `
insert into plant (id) values (1)
---
insert into plant (id
)
values (1
           )
===
insert into plant (id) values (1), (2)
---
insert into plant (id
)
values (1
           ), (2
                  )
===
insert into plant (id, name) values (1, 'oak')
---
insert into plant (id, name
                   )
values (1, 'oak'
        )
`);

layouts('Settings: a single value on its own line', { dialect: 'postgresql', options: { INSERT_CLOSING: 4, INSERT_CONTENT: 4 } }, `
insert into plant (id) values (1)
---
insert into plant (
    id
                  )
values (
           1
       )
===
insert into plant (id, name) values (1, 'oak')
---
insert into plant (
                      id, name
                  )
values (
           1, 'oak'
       )
`);

layouts('Settings: the closing parenthesis and a kept opening one: each row has a line', { dialect: 'postgresql', options: { INSERT_CLOSING: 4, INSERT_OPENING: 0 } }, `
insert into plant (id, name) values (1, 'oak'), (3, 'fir')
---
insert into plant (id, name
                  )
values (1, 'oak'
       ),
       (3, 'fir'
       )
`);

layouts('Settings: names that are chopped begin where the line does', { dialect: 'postgresql', options: { INSERT_EL_WRAP: 1 } }, `
insert into plant
(id, name)
values (1, 'oak')
---
insert into plant
(id,
 name)
values (1,
        'oak')
===
insert into plant
(id)
values (1)
---
insert into plant
    (id)
values (1)
===
insert into plant
(id, name)
select 1, 'oak'
---
insert into plant
(id,
 name)
select 1, 'oak'
`);

layouts('Settings: above a table of rows the names keep no break', { dialect: 'postgresql', options: { INSERT_MATRIX_ALIGN: true } }, `
insert into plant (id,
name) values (1, 'oak'), (20, 'fir')
---
insert into plant (id, name)
values (1,  'oak'),
       (20, 'fir')
===
insert into plant (id,
name) select 1, 'oak'
---
insert into plant (id, name)
select 1, 'oak'
`);

layouts('Settings: a table of rows with a line for every name', { dialect: 'postgresql', options: { INSERT_MATRIX_ALIGN: true, INSERT_MATRIX_INCLUDING_HEADER: true, INSERT_EL_WRAP: 1 } }, `
insert into plant (id, name,
height) values (1, f(1, 2), 'x'),
(3, 4, 'yyy')
---
insert into plant (id,
                      name,
                               height)
values            (1, f(1, 2), 'x'   ),
                  (3, 4,       'yyy' )
===
insert into plant (a_long_name, name) values (1, 2),
(3, 40)
---
insert into plant (a_long_name,
                      name)
values            (1, 2   ),
                  (3, 40  )
`);

layouts('Settings: without the breaks of the text those in the lists of an INSERT stay', { dialect: 'postgresql', options: { 'common.KEEP_LINE_BREAKS': false } }, `
insert into plant (id,
name, height) values (1,
'oak', 2.5), (20, 'fir tree', 12)
---
insert into plant (id,
                   name, height)
values (1,
        'oak', 2.5),
       (20, 'fir tree', 12)
===
insert into plant
(id, name)
values
(1, 'oak')
---
insert into plant (id, name)
values (1, 'oak')
===
insert into plant values (1,
f(1,
2))
---
insert into plant
values (1,
        f(1, 2))
===
insert into plant (id) values (1),

(2)
---
insert into plant (id)
values (1),

       (2)
===
update plant set id = 1,
name = 2
---
update plant
set id   = 1,
    name = 2
`);

layouts('Settings: a short change on one line', { dialect: 'postgresql', options: { QUERY_IN_ONE_STRING: 3 } }, `
merge into plant p using tree t on (p.id = t.id) when matched then update set name = t.name, height = 1 when not matched then insert (id, name) values (t.id, t.name)
---
merge into plant p
using tree t
on (p.id = t.id)
when matched then
    update set name = t.name, height = 1
when not matched then
    insert (id, name) values (t.id, t.name)
===
merge into plant p using tree t on (p.id = t.id) when matched then delete
---
merge into plant p
using tree t
on (p.id = t.id)
when matched then delete
===
merge into plant p using tree t on (p.id = t.id) when matched then update set name = t.name,
height = 1 when not matched then insert (id, name) values (t.id, t.name)
---
merge into plant p
using tree t
on (p.id = t.id)
when matched then
    update
    set name   = t.name,
        height = 1
when not matched then
    insert (id, name) values (t.id, t.name)
===
with old as (select id from plant) delete from plant where id in (select id from old)
---
with old as (select id from plant) delete from plant where id in (select id from old)
===
with old as (select id from plant) insert into plant (id) values (1)
---
with old as (select id from plant) insert into plant (id) values (1)
===
with old as (select id from plant), b as (select 1) delete from plant where id = 1
---
with old as (select id from plant),
     b as (select 1)
delete
from plant
where id = 1
===
with old as (select id from plant)
delete from plant where id = 1
---
with old as (select id from plant)
delete
from plant
where id = 1
`);

layouts('Settings: comments before a clause where the clauses do not stand below each other', { dialect: 'postgresql', options: { QUERY_SECTION_1ST_WORD_ALIGN: 0 } }, `
update plant
    -- before set
set height = 1
    /* before where */
where id = 2
---
update plant
-- before set
set height = 1
/* before where */
where id = 2
===
select id
    -- before from
from plant
    -- joined
    join tree on tree.id = plant.id
    -- filtered
where height = 2
---
select id
-- before from
from plant
         -- joined
         join tree on tree.id = plant.id
-- filtered
where height = 2
`);

layouts('Settings: comments before a clause that is indented', { dialect: 'postgresql', options: { QUERY_SECTION_1ST_WORD_ALIGN: 2 } }, `
update plant
    -- before set
set height = 1
    /* before where */
where id = 2
---
update plant
-- before set
set height = 1
/* before where */
    where id = 2
===
insert into plant (id)
    -- the row
values (1)
---
insert into plant (id)
-- the row
    values (1)
`);

layouts('Settings: a comment does not count for the clauses at the right', { dialect: 'postgresql', options: { QUERY_SECTION_1ST_WORD_ALIGN: 8 } }, `
update plant
-- a comment before SET
set height = 1
where id = 2
---
update plant
-- a comment before SET
   set height = 1
 where id = 2
===
select id
    -- from
from plant
    -- c
where height = 2
---
select id
-- from
  from plant
  -- c
 where height = 2
`);

layouts('Settings: the closing parenthesis brings the names to the left', { dialect: 'postgresql', options: { INSERT_CLOSING: 4 } }, `
insert into plant
(id, name)
values (1, 'oak')
---
insert into plant
(id, name
)
values (1, 'oak'
       )
===
insert into plant
(id, name)
select 1, 'oak'
---
insert into plant
(id, name
)
select 1, 'oak'
`);

layouts('The conditions of MERGE: each clause of a query has its line', { dialect: 'sqlserver' }, `
merge into plant using tree t on (plant.id = t.id and not exists (select 1 from soil where soil.id = 1)) when matched then delete;
---
merge into plant
using tree t
on (plant.id = t.id and not exists (select 1
                                    from soil
                                    where soil.id = 1))
when matched then delete;
===
merge into plant using tree t on (plant.id in (select id from soil where kind = (select 1 from kind where id = 1) and wet = 1)) when matched then delete;
---
merge into plant
using tree t
on (plant.id in (select id
                 from soil
                 where kind = (select 1 from kind where id = 1)
                   and wet = 1))
when matched then delete;
===
merge into plant using tree t on (plant.id = t.id) when matched and t.name in (select name from soil) then delete;
---
merge into plant
using tree t
on (plant.id = t.id)
when matched and t.name in (select name
                            from soil) then delete;
===
merge into plant using tree t on (plant.id = t.id) when matched then update set name = (select name from soil);
---
merge into plant
using tree t
on (plant.id = t.id)
when matched then
    update
    set name = (select name from soil);
`);

layouts('Settings: names that lose their breaks there still begin where the line does, until the next layout', { isUnstable: true, dialect: 'postgresql', options: { INSERT_MATRIX_ALIGN: true } }, `
insert into plant
(id,
name)
values (1, 'oak')
---
insert into plant
(id, name)
values (1, 'oak')
`);

layouts('Behind OUTPUT the call of a procedure begins a line', { dialect: 'sqlserver' }, `
insert into plant (id) output inserted.id into @t (n) exec dbo.many_plants 1
---
insert into plant (id)
output inserted.id into @t (n)
exec dbo.many_plants 1
===
insert into plant (id) output inserted.id exec dbo.many_plants 1
---
insert into plant (id)
output inserted.id
exec dbo.many_plants 1
===
insert into plant (id) exec dbo.many_plants 1
---
insert into plant (id) exec dbo.many_plants 1
===
create procedure p as begin insert into plant (id) output inserted.id into @t (n) exec dbo.many_plants 1; select 1; end
---
create procedure p as
begin
    insert into plant (id) output inserted.id into @t (n) exec dbo.many_plants 1; select 1;
end
`);

layouts('FORMAT JSON keeps its blanks', { dialect: 'h2' }, `
insert into plant values (1 format json)
---
insert into plant
values (1 format json)
===
update plant set info = '[1]' format json where id = 1
---
update plant
set info = '[1]' format json
where id = 1
===
select info format json from plant
---
select info format json
from plant
`);

layouts('An UPDATE that is not finished keeps its SET', { isBroken: true, dialect: 'sqlserver' }, `
update plant
set height =
where id = 1;
---
update plant
set height =
where id = 1;
===
update plant
set height = 1
where;
---
update plant
set height = 1
where;
===
update plant
set height = 1
where exists (select id from soil limit 1)
select 2
---
update plant
set height = 1
where exists (select id from soil limit 1)
select 2
===
update plant
set height =
set nocount on
select 1
---
update plant
set height =
set nocount on
select 1
`);
