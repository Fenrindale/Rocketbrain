'use strict';

// Rows that are added, changed and taken away: every part of INSERT, UPDATE, DELETE and MERGE, and the settings of INSERT.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('INSERT: columns, rows and what follows them', { dialect: 'postgresql' }, `
insert into plant (id, name)
values (1, 'oak') returning id, name as n
---
insert into plant (id, name)
values (1, 'oak')
returning id, name as n
===
insert into plant (id,
name) values (1,
'oak'), (2, 'fir')
---
insert into plant (id,
                   name)
values (1,
        'oak'),
       (2, 'fir')
===
insert into plant (id, name) values (1, 'oak') on conflict (id) do update set name = excluded.name, seen = now() where plant.id > 5
---
insert into plant (id, name)
values (1, 'oak')
on conflict (id) do update set name = excluded.name,
                               seen = now()
where plant.id > 5
===
insert into plant (id) values (1) on conflict on constraint plant_pk do nothing
---
insert into plant (id)
values (1)
on conflict on constraint plant_pk do nothing
===
insert into plant default values
---
insert into plant default
values
===
insert into plant (id, name) overriding system value values (1, 'oak')
---
insert into plant (id, name) overriding system value
values (1, 'oak')
===
insert into plant as p (id) select id from old_plant union all select id from bed
---
insert into plant as p (id)
select id
from old_plant
union all
select id
from bed
===
insert into plant (select id, name from old_plant) union select 1, 'oak'
---
insert into plant (select id, name from old_plant)
union
select 1, 'oak'
===
insert into plant (id) (select id from old_plant)
---
insert into plant (id) (select id from old_plant)
===
with n as (select 1 as id) insert into plant (id) select id from n
---
with n as (select 1 as id)
insert
into plant (id)
select id
from n
===
insert into plant (id, tags[1], home.street) values (1, 'a', 'b')
---
insert into plant (id, tags[1], home.street)
values (1, 'a', 'b')
`);

layouts('INSERT of MySQL and MariaDB', { dialect: 'mysql' }, `
insert into plant (id, name) values (1, 'oak') on duplicate key update name = 'oak', seen = seen + 1
---
insert into plant (id, name)
values (1, 'oak')
on duplicate key update name = 'oak',
                        seen = seen + 1
===
insert into plant set id = 1, name = 'oak'
---
insert into plant
set id   = 1,
    name = 'oak'
===
insert ignore into plant partition (p0, p1) (id) values (1)
---
insert ignore into plant partition (p0, p1) (id)
values (1)
===
insert into plant (id) values (1) as new on duplicate key update id = new.id
---
insert into plant (id) values (1) as new
on duplicate key update id = new.id
===
replace into plant (id, name) values (1, 'oak'), (2, 'fir')
---
replace into plant (id, name)
values (1, 'oak'),
       (2, 'fir')
===
insert into plant (id, n) values (1, 2) on duplicate key update n = if(values(n) > 1, values(n), n)
---
insert into plant (id, n)
values (1, 2)
on duplicate key update n = if(values(n) > 1, values(n), n)
===
insert into plant values row(1, 'oak'), row(2, 'fir')
---
insert into plant
values row (1, 'oak'), row
           (2, 'fir')
`);

layouts('INSERT of SQL Server', { dialect: 'sqlserver' }, `
insert into plant (id, name) output inserted.id, inserted.name values (1, 'oak')
---
insert into plant (id, name)
output inserted.id,
       inserted.name
values (1, 'oak')
===
insert into plant (id, name) output inserted.id as n, inserted.name into @t (id, name) values (1, 'oak')
---
insert into plant (id, name)
output inserted.id as n, inserted.name into @t (id, name)
values (1, 'oak')
===
insert into plant (id) exec grow 1, 2
---
insert into plant (id) exec grow 1, 2
===
insert into plant (id) exec
grow 1,
2
---
insert into plant (id) exec
            grow 1,
            2
===
insert into plant (id)
exec grow 1,
2
---
insert into plant (id)
    exec grow 1,
         2
===
insert into plant (id) exec
('select 1')
---
insert into plant (id) exec
    ('select 1')
===
insert top (5) into plant (id) select id from old_plant
---
insert top (5) into plant (id)
select id
from old_plant
`);

layouts('INSERT ALL of Oracle', { dialect: 'oracle' }, `
insert all into plant (id) values (1) into bed (id) values (2) select * from dual
---
insert all into plant (id)
values (1)
into bed (id)
values (2)
select *
from dual
===
insert all when id > 5 then into plant (id) values (id) else into bed (id) values (id) select id from old_plant
---
insert all when id > 5 then into plant (id)
values (id) else
into bed (id)
values (id)
select id
from old_plant
===
insert into plant (id) values (1) returning id into v_id
---
insert into plant (id)
values (1)
returning id into v_id
`);

layouts('Settings: INSERT', { dialect: 'postgresql', options: { INSERT_INTO_NL: 1, INSERT_OPENING: 3, INSERT_CLOSING: 3 } }, `
insert into plant (id, name) values (1, 'oak'), (2, 'fir')
---
insert
into plant
(id, name
)
values
    (1, 'oak'
    ),
    (2, 'fir'
    )
===
insert into plant (id, name) select 1, 'oak'
---
insert
into plant
(id, name
)
select 1, 'oak'
`);

layouts('Settings: a line for each column and value', { dialect: 'postgresql', options: { INSERT_EL_WRAP: 1 } }, `
insert into plant (id, name) values (1, 'oak'), (2, 'fir')
---
insert into plant (id,
                   name)
values (1,
        'oak'),
       (2,
        'fir')
===
insert into plant (id
,
name) values (1
, 'oak')
---
insert into plant (id,
                   name)
values ( 1
       , 'oak')
===
insert into plant (id) values (1)
---
insert into plant (id)
values (1)
`);

layouts('Settings: lists that are wrapped only where they have to be keep no break', { dialect: 'postgresql', options: { INSERT_EL_WRAP: 2 } }, `
insert into plant (id,
name) values (1
, 'oak')
---
insert into plant (id, name)
values (1, 'oak')
===
insert into plant (a_long_name_of_a_column, b_long_name_of_a_column, c_long_name_of_a_column, d_long_name_of_a_column, e_long_name_of_a_column) values (1, 2, 3, 4, 5)
---
insert into plant (a_long_name_of_a_column,
                   b_long_name_of_a_column,
                   c_long_name_of_a_column,
                   d_long_name_of_a_column,
                   e_long_name_of_a_column)
values (1, 2, 3, 4, 5)
`);

layouts('Settings: a comma begins the line, and only then is there a blank behind the parenthesis', { dialect: 'postgresql', options: { INSERT_EL_COMMA: 1 } }, `
insert into plant (id, name) values (1, 'oak'), (2, 'fir')
---
insert into plant (id, name)
values (1, 'oak')
     , (2, 'fir')
===
insert into plant (id
, name) values (1, 'oak')
---
insert into plant ( id
                  , name)
values (1, 'oak')
===
insert into plant (id,
name) values (1
, 'oak')
---
insert into plant (id, name)
values ( 1
       , 'oak')
`);

layouts('Settings: a comma ends the line, and what stands before it stays there', { dialect: 'postgresql', options: { INSERT_EL_COMMA: 2 } }, `
insert into plant (id
, name,
bed) values (1
, 'oak', 2)
---
insert into plant (id, name,
                   bed)
values (1, 'oak', 2)
`);

layouts('Settings: the rows as a table', { dialect: 'postgresql', options: { INSERT_MATRIX_ALIGN: true } }, `
insert into plant (id, name, bed) values (1, 'oak', 10), (22, 'silver fir', 2), (333, 'ash', 3)
---
insert into plant (id, name, bed)
values (1,   'oak',        10),
       (22,  'silver fir', 2 ),
       (333, 'ash',        3 )
`);

layouts('Settings: the rows as a table with the names above them', { dialect: 'postgresql', options: { INSERT_MATRIX_ALIGN: true, INSERT_MATRIX_INCLUDING_HEADER: true } }, `
insert into plant (id, name, bed) values (1, 'oak', 10), (22, 'silver fir', 2)
---
insert into plant (id, name,         bed)
values            (1,  'oak',        10 ),
                  (22, 'silver fir', 2  )
`);

layouts('Settings: short rows stay together', { dialect: 'postgresql', options: { INSERT_COLLAPSE_MULTI_ROW_VALUES: true } }, `
insert into plant (id) values (1), (2), (3)
---
insert into plant (id)
values (1), (2), (3)
===
insert into plant (id) values (1),
(2), (3)
---
insert into plant (id)
values (1),
       (2),
       (3)
`);

layouts('UPDATE', { dialect: 'postgresql' }, `
update plant set id = 1, name = 'oak' where id = 2 and name is null
---
update plant
set id   = 1,
    name = 'oak'
where id = 2
  and name is null
===
update plant p set name = b.name from bed b where p.bed = b.id returning p.id
---
update plant p
set name = b.name
from bed b
where p.bed = b.id
returning p.id
===
update plant set (id, name) = (select 1, 'oak'), seen = now()
---
update plant
set (id, name) = (select 1, 'oak'),
    seen       = now()
===
update plant set tags[1] = 'a', tags[1:2] = 'b', home.street = 'c'
---
update plant
set tags[1]     = 'a',
    tags[1:2]   = 'b',
    home.street = 'c'
===
update only plant set id = 1
---
update only plant
set id = 1
`);

layouts('UPDATE of MySQL', { dialect: 'mysql' }, `
update plant p join bed b on p.bed = b.id set p.name = b.name where b.id = 1
---
update plant p join bed b on p.bed = b.id
set p.name = b.name
where b.id = 1
===
update plant set id = 1 where id = 2 order by id limit 1
---
update plant
set id = 1
where id = 2
order by id
limit 1
===
update low_priority ignore plant set name = 'oak'
---
update low_priority ignore plant
set name = 'oak'
`);

layouts('UPDATE of SQL Server', { dialect: 'sqlserver' }, `
update p set p.name = b.name output inserted.id, deleted.name from plant p join bed b on p.bed = b.id
---
update p
set p.name = b.name
output inserted.id,
       deleted.name
from plant p
         join bed b on p.bed = b.id
===
update top (5) plant set name = 'oak'
---
update top (5) plant
set name = 'oak'
===
update plant set name = 'oak' output inserted.id as n, deleted.name
---
update plant
set name = 'oak'
output inserted.id as n, deleted.name
`);

layouts('LIMIT of H2', { dialect: 'h2' }, `
delete from plant limit 1
---
delete
from plant
limit 1
===
delete from plant where id = 1 limit 1
---
delete
from plant
where id = 1
limit 1
===
update plant set id = 1 limit 1
---
update plant
set id = 1
limit 1
`);

layouts('DELETE', { dialect: 'postgresql' }, `
delete from plant where id = 1 returning id
---
delete
from plant
where id = 1
returning id
===
delete from plant using bed b where plant.bed = b.id
---
delete
from plant using bed b
where plant.bed = b.id
===
delete from plant using
bed b where plant.bed = b.id
---
delete
from plant using
    bed b
where plant.bed = b.id
===
delete from plant
using
bed b where plant.bed = b.id
---
delete
from plant
    using
        bed b
where plant.bed = b.id
===
delete from only plant
---
delete
from only plant
`);

layouts('DELETE of MySQL', { dialect: 'mysql' }, `
delete p from plant p join bed b on p.bed = b.id where b.id = 1
---
delete p
from plant p
         join bed b on p.bed = b.id
where b.id = 1
===
delete from plant using
bed where bed.id = 1
---
delete
from plant using bed
where bed.id = 1
===
delete from plant where id > 5 order by id limit 3
---
delete
from plant
where id > 5
order by id
limit 3
`);

layouts('MERGE', { dialect: 'sqlserver' }, `
merge into plant p using bed b on p.bed = b.id when matched then update set p.name = b.name when not matched then insert (id, name) values (b.id, b.name);
---
merge into plant p
using bed b
on p.bed = b.id
when matched then
    update
    set p.name = b.name
when not matched then
    insert (id, name)
    values (b.id, b.name);
===
merge into plant p using (select 1 as id) b on (p.bed = b.id) when matched and p.id > 5 then delete;
---
merge into plant p
using (select 1 as id) b
on (p.bed = b.id)
when matched and p.id > 5 then delete;
===
merge into plant p using
(select 1 as id) b on (p.bed = b.id) when matched then delete;
---
merge into plant p
using
        (select 1 as id) b
on (p.bed = b.id)
when matched then delete;
===
merge into plant p using
(select id from bed) b on (p.bed = b.id) when matched then delete;
---
merge into plant p
using
    (select id
     from bed) b
on (p.bed = b.id)
when matched then delete;
===
merge into plant p using bed b on p.bed = b.id when matched
and p.id = 1
and b.id = 2 then delete;
---
merge into plant p
using bed b
on p.bed = b.id
when matched
    and p.id = 1
        and b.id = 2 then delete;
`);

layouts('MERGE KEY of H2', { dialect: 'h2' }, `
merge into plant (id, name) key (id) values (1, 'oak')
---
merge into plant (id, name) key (id) values (1, 'oak')
===
merge into plant (id, name) key (id) values (1, 'oak'), (2, 'fir')
---
merge into plant (id, name) key (id) values (1, 'oak'),
                                            (2, 'fir')
===
merge into plant (id, name)
key (id)
values (1, 'oak')
---
merge into plant (id, name)
    key (id)
    values (1, 'oak')
===
merge into plant (id,
name) key
(id) values (1,
'oak')
---
merge into plant (id,
                  name) key
    (id) values (1,
                 'oak')
===
merge into plant (id) key (id) select id from bed
---
merge into plant (id) key (id) select id
                               from bed
===
merge into plant
using
bed b on plant.bed = b.id when matched then delete
---
merge into plant
    using
        bed b
on plant.bed = b.id
when matched then delete
`);

layouts('A block comment that leads a list: the list stands where it would without the comment in the first column', { dialect: 'postgresql' }, `
select
/* one */
a, b from t
---
select
/* one */
    a,
    b
from t
===
select
/* one */ a, b from t
---
select
/* one */ a,
          b
from t
===
select a from
/* one */
t join u on 1 = 1
---
select a
from
/* one */
    t
        join u on 1 = 1
===
update t set
/* one */
a = 1, b = 2
---
update t
set
/* one */
    a = 1,
    b = 2
===
update t set /* one */ a = 1, b = 2
---
update t
set /* one */ a = 1,
              b = 2
===
insert into t (a)
values
/* one */
(1), (2)
---
insert into t (a)
values
/* one */
    (1),
    (2)
`);

layouts('OUTPUT follows the settings of SET: elements on the next line', { dialect: 'sqlserver', options: { SET_EL_LINE: 101 } }, `
delete from t output deleted.a, deleted.b
---
delete
from t
output
    deleted.a,
    deleted.b
===
delete from t output deleted.a, deleted.b as x, deleted.c into @t
---
delete
from t
output
    deleted.a, deleted.b as x,
    deleted.c into @t
===
update t set a = 1 output deleted.a
---
update t
set
    a = 1
output
    deleted.a
`);

layouts('OUTPUT follows the settings of SET: wrapped only where it has to be', { dialect: 'sqlserver', options: { SET_EL_WRAP: 3 } }, `
delete from t output deleted.a, deleted.b
---
delete
from t
output deleted.a, deleted.b
`);

layouts('OUTPUT follows the settings of SET: a comma begins the line', { dialect: 'sqlserver', options: { SET_EL_COMMA: 1 } }, `
delete from t output deleted.a, deleted.b
---
delete
from t
output deleted.a
     , deleted.b
`);

layouts('OUTPUT with $action', { dialect: 'sqlserver' }, `
delete from t output deleted.a, $action
---
delete
from t
output deleted.a, $action
===
delete from t output deleted.a + 1, deleted.b, deleted.c
---
delete
from t
output deleted.a + 1, deleted.b,
                      deleted.c
`);
layouts('RETURNING behind ON CONFLICT with a condition', { dialect: 'sqlite' }, `
insert into plant (id, name) values (1, 'oak') on conflict (id) do update set name = 'fir' where size > 5 returning id
---
insert into plant (id, name)
values (1, 'oak')
on conflict (id) do update set name = 'fir'
where size > 5
returning id
===
insert into plant (id, name) values (1, 'oak') on conflict (id) do nothing returning id, name
---
insert into plant (id, name)
values (1, 'oak')
on conflict (id) do nothing
returning id, name
===
insert into plant (id, name) values (1, 'oak') on conflict (id) do update set name = 'fir' on conflict do update set name = 'elm' where size > 5 returning id
---
insert into plant (id, name)
values (1, 'oak')
on conflict (id) do update set name = 'fir' on conflict do update set name = 'elm'
where size > 5 returning id
`);

layouts('A list whose first element is a query', { dialect: 'postgresql' }, `
select id from plant where bed in ((select id from bed), 2)
---
select id
from plant
where bed in ((select id from bed), 2)
===
delete from plant where bed in ((select max(id) from bed) + 1, 2) and size > 5
---
delete
from plant
where bed in ((select max(id) from bed) + 1, 2)
  and size > 5
`);
layouts('What stands in a row alone counts from the line, not from the parenthesis', { dialect: 'oracle' }, `
insert into plant (name) values (cast(tall
as
varchar(20)))
---
insert into plant (name)
values (cast(tall
    as
    varchar(20)))
===
insert into plant (name) values (case
when tall = 1 then
'a'
else 'b'
end)
---
insert into plant (name)
values (case
            when tall = 1 then
                'a'
            else 'b'
    end)
===
insert into plant (name) values ((tall
+ 1)
* 2)
---
insert into plant (name)
values ((tall
    + 1)
    * 2)
===
insert into plant (name) values (1), ((tall
+ 1)
* 2)
---
insert into plant (name)
values (1),
       ((tall
           + 1)
           * 2)
===
insert into plant (name) values (1
)
---
insert into plant (name)
values (1)
===
insert into plant (name, tall) values ((tall
+ 1), 2
-- none
)
---
insert into plant (name, tall)
values ((tall
    + 1), 2
-- none
       )
`);

layouts('RETURNING of one value and of several INTO variables', { dialect: 'oracle' }, `
insert into plant (name) values ('oak')
returning id
into :x
---
insert into plant (name)
values ('oak')
returning id
    into :x
===
insert into plant (name) values ('oak')
returning id, name
into :x, :y
---
insert into plant (name)
values ('oak')
returning id, name
into :x, :y
===
update plant set tall = 1
returning id, name
bulk collect
into :x, :y
---
update plant
set tall = 1
returning id, name
    bulk collect
into :x, :y
===
delete from plant
returning id, name
into :x, :y
---
delete
from plant
returning id, name
into :x, :y
`);
