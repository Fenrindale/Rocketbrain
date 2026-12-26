'use strict';

// Settings for the statements that change rows where they meet: assignments of an INSERT, INSERT ALL, MERGE with KEY, rows in parentheses; and words with a parenthesis right behind them.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('assignments below the words of ON CONFLICT count from SET', { dialect: 'postgresql', options: { SET_EL_LINE: 101 } }, `
insert into plant (name) values ('fern') on conflict (name) do update set height = 1, bed = 2
---
insert into plant (name)
values ('fern')
on conflict (name) do update set
                                 height = 1,
                                 bed    = 2
===
insert into plant (name) values ('fern') on conflict (name) do update
set height = 1, bed = 2
---
insert into plant (name)
values ('fern')
on conflict (name) do update
    set
        height = 1,
        bed    = 2
===
insert into plant (name) values ('fern') on conflict (name) do update set height = 1
---
insert into plant (name)
values ('fern')
on conflict (name) do update set
    height = 1
===
insert into plant (name) values ('fern') on conflict (name) do update set height = 1, bed = case when bed = 1
then 2 end, name = 'x' where plant.id = 3
---
insert into plant (name)
values ('fern')
on conflict (name) do update set
                                 height = 1,
                                 bed    = case
                                              when bed = 1
                                                  then 2 end,
                                 name   = 'x'
where plant.id = 3
===
create function grow() returns void language plpgsql as $$ begin insert into plant (name)
values ('fern')
on conflict (name) do update set height = 1, bed = 2; end; $$
---
create function grow() returns void
    language plpgsql as
$$
begin
    insert into plant (name)
    values ('fern')
    on conflict (name) do update set height = 1, bed = 2;
end;
$$
`);

layouts('assignments below the words of ON DUPLICATE KEY count from UPDATE', { dialect: 'mysql', options: { SET_EL_LINE: 101 } }, `
insert into plant (name) values ('fern') on duplicate key update height = 1, bed = 2
---
insert into plant (name)
values ('fern')
on duplicate key update
                     height = 1,
                     bed    = 2
===
insert into plant set name = 'fern', height = 1 on duplicate key update height = 1
, bed = 2
---
insert into plant
set
    name   = 'fern',
    height = 1
on duplicate key update
                     height = 1
                   , bed    = 2
===
insert into plant (name) values ('fern') on duplicate key
update height = 1, bed = 2
---
insert into plant (name)
values ('fern')
on duplicate key
    update
        height = 1,
        bed    = 2
===
insert into plant (name) values ('fern') on duplicate key update height = 1
---
insert into plant (name)
values ('fern')
on duplicate key update
    height = 1
`);

layouts('assignments that begin below their words have a line each', { dialect: 'postgresql', options: { SET_EL_LINE: 101, SET_EL_WRAP: 2 } }, `
update plant set height = 1, bed = 2 where id = 3
---
update plant
set
    height = 1,
    bed    = 2
where id = 3
===
update plant set height = 1 where id = 3
---
update plant
set
    height = 1
where id = 3
===
insert into plant (name) values ('fern') on conflict (name) do update set height = 1, bed = 2
---
insert into plant (name)
values ('fern')
on conflict (name) do update set
                                 height = 1,
                                 bed    = 2
===
merge into plant using bed on plant.bed = bed.id when matched then update set height = 1, bed = 2
---
merge into plant
using bed
on plant.bed = bed.id
when matched then
    update
    set
        height = 1,
        bed    = 2
`);

layouts('the rows of INSERT ALL below VALUES', { dialect: 'oracle', options: { INSERT_VALUES_EL_LINE: 101 } }, `
insert all into plant (id, name) values (1, 'fern') into bed values (2) select * from dual
---
insert all into plant (id, name)
values
    (1, 'fern')
into bed
values
    (2)
select *
from dual
===
insert first when a = 1 then into plant (id) values (a) when a = 2 then into bed (id) values (a) else into pot select a from seeds
---
insert first when a = 1 then into plant (id)
values
    (a) when a = 2 then
into bed (id)
values
    (a) else
into pot
select a
from seeds
`);

layouts('the tables of INSERT ALL below INTO', { dialect: 'oracle', options: { INSERT_TABLE_EL_LINE: 101 } }, `
insert all into plant (id, name) values (1, 'fern') into bed values (2) select * from dual
---
insert all into
    plant (id, name)
values (1, 'fern')
into
    bed
values (2)
select *
from dual
===
insert all
into plant (id)
values (1)
select * from dual
---
insert all
    into
    plant (id)
values (1)
select *
from dual
`);

layouts('INTO of INSERT ALL where the clauses are not moved', { dialect: 'oracle', options: { QUERY_SECTION_1ST_WORD_ALIGN: 0 } }, `
insert all into plant (id, name) values (1, 'fern') into bed values (2) select * from dual
---
insert all into plant (id, name)
values (1, 'fern')
into bed
values (2)
select *
from dual
`);

layouts('a table variable stays behind INTO', { dialect: 'sqlserver', options: { INSERT_TABLE_EL_LINE: 101 } }, `
insert into @plants (id) values (1);
---
insert into @plants (id)
values (1);
===
insert into #plants (id) values (1);
---
insert into
    #plants (id)
values (1);
`);

layouts('MERGE with KEY of H2 takes the settings of a list for its names', { dialect: 'h2', options: { CORTEGE_SPACE_BEFORE_L_PAREN: false, CORTEGE_SPACE_WITHIN_PARENTHESES: true } }, `
merge into plant (id, name) key (id) values (1, 'fern'), (2, 'moss')
---
merge into plant( id, name ) key ( id ) values (1, 'fern'),
                                               (2, 'moss')
===
merge into plant
(id, name)
key
(id) values (1,
 2)
---
merge into plant
    ( id, name )
    key
        ( id ) values (1,
                       2)
`);

layouts('MERGE with KEY of H2 and rows below VALUES', { dialect: 'h2', options: { INSERT_VALUES_EL_LINE: 101 } }, `
merge into plant (id, name) key (id) values (1, 'fern'), (2, 'moss')
---
merge into plant (id, name) key (id) values
                                         (1, 'fern'),
                                         (2, 'moss')
===
merge into plant key (id) values (1, 'fern')
---
merge into plant key (id) values
                              (1, 'fern')
`);

layouts('MERGE with KEY of H2 and the closing parenthesis on a line of its own', { dialect: 'h2', options: { INSERT_CLOSING: 3 } }, `
merge into plant (id, name) key (id) values (1, 'fern'), (2, 'moss')
---
merge into plant (id, name) key (id) values (1, 'fern'
                                            ), (2, 'moss'
                                            )
`);

layouts('MERGE with KEY of H2', { dialect: 'h2' }, `
merge into plant(id, name) key(id) values (1, 'fern'), (2, 'moss')
---
merge into plant (id, name) key (id) values (1, 'fern'),
                                            (2, 'moss')
===
merge into plant (id, name) key (id) select a, b from seeds where c = 1
---
merge into plant (id, name) key (id) select a, b
                                     from seeds
                                     where c = 1
`);

layouts('SET, VALUES and the INSERT of a MERGE have a blank before a parenthesis, RETURNING and the names of tables keep none', { dialect: 'postgresql' }, `
insert into plant(id) values(1), (2) returning(id)
---
insert into plant(id)
values (1),
       (2)
returning(id)
===
update plant set(id, bed) = (1, 2) where(id = 1) returning(id), bed
---
update plant
set (id, bed) = (1, 2)
where (id = 1)
returning(id), bed
===
insert into plant(id) values(1) on conflict(id) do update set(id, bed) = (1, 2)
---
insert into plant(id)
values (1)
on conflict(id) do update set (id, bed) = (1, 2)
===
merge into plant using bed on(plant.bed = bed.id) when matched then update set(id) = (1) when not matched then insert(id) values(1)
---
merge into plant
using bed
on (plant.bed = bed.id)
when matched then
    update
    set (id) = (1)
when not matched then
    insert (id)
    values (1)
===
values(1, 2), (3, 4)
---
values (1, 2),
       (3, 4)
===
delete from plant returning (id), bed
---
delete
from plant
returning (id), bed
`);

layouts('rows in parentheses count from the word VALUES', { dialect: 'postgresql', options: { INSERT_VALUES_EL_LINE: 101 } }, `
select a from (values (1, 2), (3, 4)) as x (a, b)
---
select a
from (values (1, 2), (3, 4)) as x (a, b)
===
with q as (values (1, 2), (3, 4)) select a from q
---
with q as (values (1, 2), (3, 4))
select a
from q
===
select a from plant where (id, bed) in (values (1, 2), (3, 4))
---
select a
from plant
where (id, bed) in (values (1, 2), (3, 4))
`);

layouts('rows in parentheses with an opening parenthesis that begins a line', { dialect: 'postgresql', options: { INSERT_OPENING: 3 } }, `
select a from (values (1, 2), (3, 4)) as x (a, b)
---
select a
from (values
          (1, 2),
          (3, 4)) as x (a, b)
===
insert into plant (id) select a from (values (1), (2)) x (a)
---
insert into plant
(id)
select a
from (values
          (1),
          (2)) x (a)
`);

layouts('rows in parentheses with a closing parenthesis on a line of its own', { dialect: 'sqlserver', options: { INSERT_CLOSING: 3 } }, `
merge into plant as p using (values (1, 5), (2, 7)) as s (id, bed) on p.id = s.id when matched then delete;
---
merge into plant as p
using (values (1, 5
              ), (2, 7
              )) as s (id, bed)
on p.id = s.id
when matched then delete;
`);

layouts('the names behind INTO of OUTPUT', { dialect: 'sqlserver', options: { CORTEGE_SPACE_BEFORE_L_PAREN: false } }, `
insert into plant (id) output inserted.id into @log (id) values (1);
---
insert into plant (id)
output inserted.id into @log(id)
values (1);
===
update plant set bed = 1 output
inserted.id into
garden.log
(id, bed);
---
update plant
set bed = 1
output inserted.id into
    garden.log
        (id, bed);
===
update plant set bed = 1 output inserted.id into garden.log
(id, bed);
---
update plant
set bed = 1
output inserted.id into garden.log
    (id, bed);
`);

layouts('the parenthesis of an INSERT behind other words counts from INSERT', { dialect: 'oracle', options: { INSERT_OPENING: 3 } }, `
create procedure grow as begin forall i in 1..3 insert into plant (id, bed) values (1, 2); end;
---
create procedure grow as
begin
    forall i in 1..3 insert into plant
                     (id, bed)
                     values
                         (1, 2);
end;
===
create procedure grow as begin insert into plant (id) values (1); exception when others then insert into faults (id, bed) values (1, 2); end;
---
create procedure grow as
begin
    insert into plant
    (id)
    values
        (1);
exception
    when others then insert into faults
                     (id, bed)
                     values
                         (1, 2);
end;
===
create procedure grow as begin merge into plant p using bed on (p.bed = bed.id) when not matched then insert (id, bed) values (bed.id, 1); end;
---
create procedure grow as
begin
    merge into plant p
    using bed
    on (p.bed = bed.id)
    when not matched then
        insert
        (id, bed)
        values
            (bed.id, 1);
end;
`);

layouts('assignments with breaks as written, of which a long line has more', { dialect: 'postgresql', options: { SET_EL_WRAP: 0 } }, `
update plant set id = 1, bed = 2, name = 'x' where id = 1;
---
update plant
set id = 1, bed = 2, name = 'x'
where id = 1;
===
update plant set name = 'a rather long name of a plant', bed = 'a rather long name of a bed', garden = 'a rather long name of a garden' where id = 1;
---
update plant
set name   = 'a rather long name of a plant', bed = 'a rather long name of a bed',
    garden = 'a rather long name of a garden'
where id = 1;
===
update plant
set id = 1,

    bed = 2, name = 'x'
where id = 1;
---
update plant
set id  = 1,
    bed = 2, name = 'x'
where id = 1;
===
update plant p set name = (select s.name || ' ' || s.kind || ' ' || s.colour from species s where s.id = p.species_id), bed = 'unknown' where p.name is null;
---
update plant p
set name = (select s.name || ' ' || s.kind || ' ' || s.colour from species s where s.id = p.species_id), bed = 'unknown'
where p.name is null;
`);

layouts('the values of OUTPUT with breaks as written', { dialect: 'sqlserver', options: { SET_EL_WRAP: 0 } }, `
delete from plant output deleted.a_rather_long_name_of_a_column, deleted.another_long_name_of_a_column, deleted.the_last_long_name_of_a_column where id = 1;
---
delete
from plant
output deleted.a_rather_long_name_of_a_column, deleted.another_long_name_of_a_column,
       deleted.the_last_long_name_of_a_column
where id = 1;
===
delete from plant output deleted.id,
 deleted.name, deleted.bed where id = 1;
---
delete
from plant
output deleted.id,
       deleted.name, deleted.bed
where id = 1;
`);

layouts('the names behind OUTPUT … INTO follow the settings of a list', { dialect: 'sqlserver', options: { CORTEGE_SPACE_BEFORE_COMMA: true, CORTEGE_SPACE_WITHIN_PARENTHESES: true } }, `
merge plant using bed on plant.bed = bed.id when matched then update set name = 'x' output $action, inserted.id into @log (kind, id);
---
merge plant
using bed
on plant.bed = bed.id
when matched then
    update
    set name = 'x' output $action, inserted.id into @log ( kind , id );
===
delete from plant output deleted.id, deleted.name into dbo.Log (id, name) where id = 1;
---
delete
from plant
output deleted.id,
       deleted.name into dbo.Log ( id , name )
where id = 1;
===
merge plant using bed on plant.bed = bed.id when matched then update set name = 'x' output $action, inserted.id
into @log
(kind, id);
---
merge plant
using bed
on plant.bed = bed.id
when matched then
    update
    set name = 'x' output $action, inserted.id
    into @log
        ( kind , id );
`);

layouts('the names behind INTO that begin a line', { dialect: 'sqlserver' }, `
update plant set bed = 1 output inserted.id
into @log
(id, bed) where id = 2;
---
update plant
set bed = 1
output inserted.id
    into @log
    (id, bed)
where id = 2;
===
merge plant using bed on plant.bed = bed.id when matched then update set name = 'x' output $action, inserted.id
into @log
(kind, id);
---
merge plant
using bed
on plant.bed = bed.id
when matched then
    update
    set name = 'x' output $action, inserted.id
    into @log
        (kind, id);
===
update plant set bed = 1 output inserted.id into
garden.log
(id, bed);
---
update plant
set bed = 1
output inserted.id into
    garden.log
        (id, bed);
`);
