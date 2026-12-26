'use strict';

// Changes in the WITH of another statement, the assignments of an INSERT in a routine, and tables that are changed at once.

const assert = require('node:assert/strict');
const test = require('node:test');
const { layout } = require('../src/db/sql-layout');
const { layouts } = require('./helpers/sql-layout-cases');

layouts('a change in WITH stays as it is written, and only what begins a line goes to the right', { dialect: 'postgresql' }, `
with gone as (delete from garden.plant where height is null returning id) insert into garden.log (plant_id) select id from gone
---
with gone as (delete from garden.plant where height is null returning id)
insert
into garden.log (plant_id)
select id
from gone
===
with gone as (delete from garden.plant
where height is null
and name = 'x'
returning id) select 1
---
with gone as (delete from garden.plant
    where height is null
        and name = 'x'
    returning id)
select 1
===
with gone as (
delete from plant p
using bed, garden.pot
where p.bed_id = bed.id
or p.id in (select 1
from pot)
returning p.id,
p.name
)
select * from gone
---
with gone as (
    delete from plant p
        using bed, garden.pot
        where p.bed_id = bed.id
            or p.id in (select 1
                        from pot)
        returning p.id,
            p.name)
select *
from gone
===
with gone as (delete
from only garden.plant
where height is null) select 1
---
with gone as (delete
    from only garden.plant
        where height is null)
select 1
===
with old as (select 1), gone as (
delete from plant
where height is null
and name = 'x'
returning *),
last as (delete from pot
where size is null) select 1
---
with old as (select 1),
     gone as (
         delete from plant
             where height is null
                 and name = 'x'
             returning *),
     last as (delete from pot
         where size is null)
select 1
`);

layouts('an UPDATE in WITH', { dialect: 'postgresql' }, `
with up as (
    update plant p
    set height = 1,
        name = b.name
    from bed b
    join garden.pot c on c.id = b.id
    where p.bed_id = b.id
    returning p.id
)
select 1
---
with up as (
    update plant p
        set height = 1,
            name = b.name
        from bed b
            join garden.pot c on c.id = b.id
        where p.bed_id = b.id
        returning p.id)
select 1
===
with up as (
update plant set
height = 1,
name = 'x'
where id = 1
and bed_id = 2) select 1
---
with up as (
    update plant set
        height = 1,
        name = 'x'
        where id = 1
            and bed_id = 2)
select 1
===
with up as (update
plant
set height = 1
where id = 1) select 1
---
with up as (update
    plant
        set height = 1
        where id = 1)
select 1
===
with up as (
-- first
update plant -- second
set height = 1, -- third
name = 'x'
/* fourth */
where id = 1 -- fifth
) select 1
---
with up as (
-- first
    update plant -- second
        set height = 1, -- third
            name = 'x'
/* fourth */
        where id = 1 -- fifth
)
select 1
`);

layouts('an INSERT in WITH', { dialect: 'postgresql' }, `
with ins as (
insert into plant (id, name)
values (1, 'rose'),
(2, 'lily')
on conflict (id) do update set name = excluded.name,
height = 2
returning id
) select 1
---
with ins as (
    insert into plant (id, name)
        values (1, 'rose'),
               (2, 'lily')
        on conflict (id) do update set name = excluded.name,
            height = 2
        returning id)
select 1
===
with ins as (insert
into plant (id,
name)
values (1,
'rose')
returning id) select 1
---
with ins as (insert
    into plant (id,
                name)
        values (1,
                'rose')
        returning id)
select 1
===
with ins as (
insert into plant (
id, name
)
select 1, 'rose'
from bed
where size = 1
returning id) select 1
---
with ins as (
    insert into plant (
                       id, name
        )
        select 1, 'rose'
        from bed
        where size = 1
        returning id)
select 1
===
with ins as (
insert into plant
(
id,
name
)
values
(1, 'rose')) select 1
---
with ins as (
    insert into plant
        (
         id,
         name
            )
        values (1, 'rose'))
select 1
===
with ins as (
insert into plant(id, name)
values (1, 'rose')
on conflict (id)
do update
set name = 'lily',
height = 1
where plant.height = 2
returning id) select 1
---
with ins as (
    insert into plant (id, name)
        values (1, 'rose')
        on conflict (id)
            do update
                set name = 'lily',
                    height = 1
                where plant.height = 2
        returning id)
select 1
===
with ins as (
insert into plant
default values
returning id) select 1
---
with ins as (
    insert into plant
        default values
        returning id)
select 1
`);

layouts('a MERGE in WITH', { dialect: 'postgresql' }, `
with ch as (
merge into plant as d
using pot on d.id = pot.id
when matched and d.height > 1 then
update set height = pot.size,
name = 'x'
when not matched then
insert (id, name)
values (pot.id, 'y')
returning d.id) select 1
---
with ch as (
    merge into plant as d
        using pot on d.id = pot.id
        when matched and d.height > 1 then
            update set height = pot.size,
                name = 'x'
        when not matched then
            insert (id, name)
                values (pot.id, 'y')
            returning d.id)
select 1
`);

layouts('AS of a long change in WITH begins a line, unless something within the change can', { dialect: 'postgresql' }, `
with gone as (delete from garden.plant_of_the_last_and_the_first_and_every_other_summer where a_long_name is null returning id) select 1
---
with gone
         as (delete from garden.plant_of_the_last_and_the_first_and_every_other_summer where a_long_name is null returning id)
select 1
===
with gone as (delete from plant where name = 'a long name for a plant that nobody has ever seen in a garden' and height = 2 and bed_id = 1) select 1
---
with gone as (delete from plant where name = 'a long name for a plant that nobody has ever seen in a garden' and
                                      height = 2 and bed_id = 1)
select 1
`);

layouts('assignments behind ON CONFLICT stay on their line in a routine, where they do in the text', { dialect: 'postgresql' }, `
create function f() returns int language plpgsql as $$ begin insert into plant (id, name)
values (1, 'x')
on conflict (id) do update set name = excluded.name, height = 2; end; $$
---
create function f() returns int
    language plpgsql as
$$
begin
    insert into plant (id, name)
    values (1, 'x')
    on conflict (id) do update set name = excluded.name, height = 2;
end;
$$
===
create function f() returns int language plpgsql as $$ begin insert into plant (id, name)
values (1, 'x')
on conflict (id) do update set name = excluded.name,
height = 2; end; $$
---
create function f() returns int
    language plpgsql as
$$
begin
    insert into plant (id, name)
    values (1, 'x')
    on conflict (id) do update set name   = excluded.name,
                                   height = 2;
end;
$$
===
create function f() returns int language plpgsql as $$ begin insert into plant (id, name)
values (1, 'x')
on conflict (id) do update set
name = excluded.name, height = 2; end; $$
---
create function f() returns int
    language plpgsql as
$$
begin
    insert into plant (id, name)
    values (1, 'x')
    on conflict (id) do update set name   = excluded.name,
                                   height = 2;
end;
$$
===
insert into plant (id, name)
values (1, 'x')
on conflict (id) do update set name = excluded.name, height = 2
---
insert into plant (id, name)
values (1, 'x')
on conflict (id) do update set name   = excluded.name,
                               height = 2
`);

layouts('and behind ON DUPLICATE KEY', { dialect: 'mysql' }, `
create procedure p() begin insert into plant (id, name)
values (1, 'x')
on duplicate key update name = values(name), height = 2; end
---
create procedure p()
begin
    insert into plant (id, name)
    values (1, 'x')
    on duplicate key update name = values(name), height = 2;
end
===
create procedure p() begin insert into plant (id, name)
values (1, 'x')
on duplicate key update
name = values(name), height = 2; end
---
create procedure p()
begin
    insert into plant (id, name)
    values (1, 'x')
    on duplicate key update name   = values(name),
                            height = 2;
end
`);

layouts('between the tables that are changed at once the commas stay as they are written', { dialect: 'mysql' }, `
delete a,b from a inner join b on b.a_id = a.id where a.state = 'gone'
---
delete a,b
from a
         inner join b on b.a_id = a.id
where a.state = 'gone'
===
delete a , b from a inner join b on b.a_id = a.id
---
delete a , b
from a
         inner join b on b.a_id = a.id
===
delete a,   b.*
from a, b where a.id = b.id
---
delete a, b.*
from a,
     b
where a.id = b.id
===
delete a,
b from a inner join b on b.a_id = a.id
---
delete a,
    b
from a
         inner join b on b.a_id = a.id
===
delete a
,b from a inner join b on b.a_id = a.id
---
delete a
    ,b
from a
         inner join b on b.a_id = a.id
===
delete from a,b using a inner join b where a.id = b.id
---
delete
from a,
     b using
     a
         inner join b
where a.id = b.id
===
update a,b set a.x = 1,b.y = 2 where a.id = b.id
---
update a,b
set a.x = 1,
    b.y = 2
where a.id = b.id
===
update a as x,
b as y set x.x = 1 where x.id = y.id
---
update a as x,
    b as y
set x.x = 1
where x.id = y.id
===
delete
a,
b
from a, b where a.id = b.id
---
delete
    a,
    b
from a,
     b
where a.id = b.id
===
update
a
,b set a.x = 1 where a.id = b.id
---
update
    a
    ,b
set a.x = 1
where a.id = b.id
`);

layouts('names in parentheses in a SET with leading commas', { dialect: 'oracle' }, `
update t set (a, b
) = (select 1, 2 from dual)
, c = 1 where d = 1
---
update t
set (a, b
    ) = (select 1, 2 from dual)
  , c = 1
where d = 1
===
update t set (a, b
) = (select 1, 2 from dual), c = 1 where d = 1
---
update t
set (a, b
        ) = (select 1, 2 from dual),
    c     = 1
where d = 1
===
update t set d = 1
, (a, b
) = (select 1, 2 from dual where 1 = 1)
, ccccccccc = 1
 where d = 1
---
update t
set d         = 1
  , (a, b
    )         = (select 1, 2 from dual where 1 = 1)
  , ccccccccc = 1
where d = 1
`);

layouts('a comma that a setting leaves alone on its line counts from its query', { dialect: 'postgresql', options: { SELECT_EL_COMMA: 2 } }, `
merge into t using (select a
, b from u) x on (t.a = x.a) when matched then delete
---
merge into t
using (select a
               ,
              b
       from u) x
on (t.a = x.a)
when matched then delete
===
insert into t (a, b) select a
, b from (select a
, b from u) x
---
insert into t (a, b)
select a
        ,
       b
from (select a
              ,
             b
      from u) x
`);

layouts('LIMIT of a change begins a line in H2, FETCH FIRST does not', { dialect: 'h2' }, `
delete from plant where id = 1 and name = 'x' limit 5
---
delete
from plant
where id = 1
  and name = 'x'
limit 5
===
delete from plant where id = 1 and name = 'x' fetch first 5 rows only
---
delete
from plant
where id = 1
  and name = 'x' fetch first 5 rows only
===
update plant set name = 'x' where id = 1
fetch first row only
---
update plant
set name = 'x'
where id = 1 fetch first row only
`);

test('variables of SQL*Plus, of the drivers of Python and of templates stay in one piece', () => {
  const of = (text, dialect) => layout(text, { dialect }).text;
  assert.equal(of('update plant set height = height * (1 +  &pct / 100), name = &&name where id = &1', 'oracle'), 'update plant\nset height = height * (1 + &pct / 100),\n    name   = &&name\nwhere id = &1');
  assert.equal(of('insert into plant (id, name) values (%s,%s),(%(id)s,%(name)s)', 'postgresql'), 'insert into plant (id, name)\nvalues (%s, %s),\n       (%(id)s, %(name)s)');
  // However many there are, the statement is one that is known.
  const many = Array.from({ length: 20 }, () => '%s').join(','), names = Array.from({ length: 20 }, (_, at) => `&v${at}`).join(',');
  assert.equal(of(`insert into plant values (${many})`, 'mysql'), `insert into plant\nvalues (${many.replaceAll(',', ', ')})`); assert.equal(of(`insert into plant values (${names})`, 'oracle'), `insert into plant\nvalues (${names.replaceAll(',', ', ')})`);
  assert.equal(of('select a from t_&year where b=&id.5 and c in %s', 'oracle'), 'select a\nfrom t_&year\nwhere b = &id.5\n  and c in %s'); assert.equal(of('delete from plant where id in %s and name=%(name)s', 'postgresql'), 'delete\nfrom plant\nwhere id in %s\n  and name =%(name)s');
  assert.equal(of('insert into plant (id) values (<%= a %>,<%= b %>)', 'mysql'), 'insert into plant (id)\nvalues (<%= a %>, <%= b %>)');
  // An operator has its blanks.
  assert.deepEqual([of('select a%s from t', 'mysql'), of('select a % s from t', 'mysql'), of('select a & b from t', 'mysql')], ['select a % s\nfrom t', 'select a % s\nfrom t', 'select a & b\nfrom t']);
});

layouts('comments behind the rows of a VALUES that goes on stand in one column', { dialect: 'postgresql' }, `
values (1, 'a'), -- one
 (3333, 'bcd') -- two
limit 3
---
values (1, 'a'),     -- one
       (3333, 'bcd') -- two
limit 3
===
values (1, 2) -- one
 , (3333, 4) -- two
order by 1
---
values (1, 2)    -- one
     , (3333, 4) -- two
order by 1
===
insert into plant values (1, 2), -- one
 (3333, 4) -- two
returning id
---
insert into plant
values (1, 2),   -- one
       (3333, 4) -- two
returning id
`);

layouts('where no breaks are kept, an INSERT keeps those beside the commas of a list', { dialect: 'postgresql', options: { 'common.KEEP_LINE_BREAKS': false } }, `
insert into plant
    ( id
    , name
    , height
    )
values
    ( 1, 'fern', 3 )
  , ( 2, 'moss', 1 );
---
insert into plant ( id
                  , name
                  , height)
values (1, 'fern', 3)
     , (2, 'moss', 1);
===
insert into plant (id, name) values (1
, 2), (2,
 3);
---
insert into plant (id, name)
values ( 1
       , 2),
       (2,
        3);
===
update plant set id = 1
 , name = 'x' where id in (1
 , 2);
---
update plant
set id   = 1
  , name = 'x'
where id in (1, 2);
`);

layouts('where no breaks are kept, short rows go together unless one of them is broken', { dialect: 'postgresql', options: { 'common.KEEP_LINE_BREAKS': false, INSERT_COLLAPSE_MULTI_ROW_VALUES: true } }, `
insert into plant (id, name) values
(1, 2), (2, 3);
---
insert into plant (id, name)
values (1, 2), (2, 3);
===
insert into plant (id, name) values (1, 2)
, (2, 3);
---
insert into plant (id, name)
values (1, 2), (2, 3);
===
insert into plant (id, name) values (1,
 2), (2, 3);
---
insert into plant (id, name)
values (1,
        2),
       (2, 3);
===
insert into plant (id, name) values (1, 2), (2, 3), -- the last
 (4, 5);
---
insert into plant (id, name)
values (1, 2),
       (2, 3), -- the last
       (4, 5);
`);
