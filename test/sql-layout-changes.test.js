'use strict';

// The layout of INSERT, UPDATE, DELETE and MERGE.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('INSERT', { dialect: 'postgresql' }, `
insert into plant (id, name) values (1, 'oak')
---
insert into plant (id, name)
values (1, 'oak')
===
insert into plant (id, name) values (1, 'oak'), (2, 'fir'), (3, 'ash')
---
insert into plant (id, name)
values (1, 'oak'),
       (2, 'fir'),
       (3, 'ash')
===
insert into plant values (1, 'oak') returning id
---
insert into plant
values (1, 'oak')
returning id
===
insert into plant (id, name) select id, name from old_plant where id > 5
---
insert into plant (id, name)
select id, name
from old_plant
where id > 5
===
insert into plant (id, name) values (1, 'oak') on conflict (id) do update set name = excluded.name, seen = 1
---
insert into plant (id, name)
values (1, 'oak')
on conflict (id) do update set name = excluded.name,
                               seen = 1
===
insert into plant default values
---
insert into plant default
values
`);

layouts('INSERT of the other dialects', { dialect: 'mysql' }, `
insert ignore into plant (id, name) values (1, 'oak') on duplicate key update name = 'oak', height = 3
---
insert ignore into plant (id, name)
values (1, 'oak')
on duplicate key update name   = 'oak',
                        height = 3
===
insert into plant set id = 1, name = 'oak'
---
insert into plant
set id   = 1,
    name = 'oak'
===
replace into plant (id) values (1)
---
replace into plant (id)
values (1)
`);

layouts('UPDATE has its = signs in one column', { dialect: 'postgresql' }, `
update plant set name = 'oak', height = 3 where id = 1 and bed = 2
---
update plant
set name   = 'oak',
    height = 3
where id = 1
  and bed = 2
===
update plant p set name = b.name from bed b where p.bed = b.id returning p.id
---
update plant p
set name = b.name
from bed b
where p.bed = b.id
returning p.id
===
update plant set (name, height) = ('oak', 3) where id = 1
---
update plant
set (name, height) = ('oak', 3)
where id = 1
`);

layouts('UPDATE and DELETE with several tables', { dialect: 'mysql' }, `
update plant p join bed b on p.bed = b.id set p.name = b.name where b.id = 1
---
update plant p join bed b on p.bed = b.id
set p.name = b.name
where b.id = 1
===
delete p from plant p join bed b on p.bed = b.id where b.id = 1
---
delete p
from plant p
         join bed b on p.bed = b.id
where b.id = 1
===
delete from plant where id = 1 order by id limit 5
---
delete
from plant
where id = 1
order by id
limit 5
`);

layouts('DELETE', { dialect: 'postgresql' }, `
delete from plant where id = 1
---
delete
from plant
where id = 1
===
delete from plant using bed where plant.bed = bed.id
---
delete
from plant using bed
where plant.bed = bed.id
===
delete from plant
---
delete
from plant
`);

layouts('MERGE', { dialect: 'oracle' }, `
merge into plant p using old_plant o on (p.id = o.id) when matched then update set p.name = o.name, p.height = 3 when not matched then insert (id, name) values (o.id, o.name)
---
merge into plant p
using old_plant o
on (p.id = o.id)
when matched then
    update
    set p.name   = o.name,
        p.height = 3
when not matched then
    insert (id, name)
    values (o.id, o.name)
===
merge into plant p using (select id from old_plant) o on (p.id = o.id) when matched then delete
---
merge into plant p
using (select id
       from old_plant) o
on (p.id = o.id)
when matched then delete
===
insert all into plant (id) values (1) into bed (id) values (2) select 1 from dual
---
insert all into plant (id)
values (1)
into bed (id)
values (2)
select 1
from dual
`);
