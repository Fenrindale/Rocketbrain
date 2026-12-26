'use strict';

// The layout of views, indexes, types, rights and all the other things that are made, changed and dropped.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('Views with a name for each column and with options', { dialect: 'postgresql' }, `
create or replace view tall (id, name) with (security_barrier = true) as select id, name from plant where height > 3 with local check option
---
create or replace view tall (id, name) with (security_barrier = true) as
select id, name
from plant
where height > 3
with local check option
===
create materialized view if not exists tall tablespace space1 as
select id

from plant
with no data
---
create materialized view if not exists tall tablespace space1 as
select id

from plant
with no data
===
create temp view v as values (1, 2), (3, 4)
---
create temp view v as
values (1, 2),
       (3, 4)
`);

layouts('Views of the other databases', { dialect: 'oracle' }, `
create or replace force view tall (id, name) as select id, name from plant with read only
---
create or replace force view tall (id, name) as
select id, name
from plant
with read only
===
create materialized view tall
build immediate
refresh fast on commit
as select id from plant
---
create materialized view tall
            build immediate
    refresh fast on commit
as
select id
from plant
`);

layouts('Views of MySQL', { dialect: 'mysql' }, `
create algorithm=merge definer=\`solo\`@\`localhost\` sql security invoker view tall as select id from plant
---
create algorithm = merge definer =\`solo\`@\`localhost\` sql security invoker view tall as
select id
from plant
===
create definer=current_user view tall as select id from plant
---
create definer = current_user view tall as
select id
from plant
===
create sql security
definer view tall as select id from plant
---
create sql security
    definer view tall as
select id
from plant
===
alter view tall as select id from plant
---
alter view tall as select id
                   from plant
`);

layouts('Views of SQL Server', { dialect: 'sqlserver' }, `
create view dbo.tall with schemabinding, encryption as select id, name from dbo.plant with check option
---
create view dbo.tall with schemabinding, encryption as
select id, name
from dbo.plant with
check option
===
alter view dbo.tall as select id from dbo.plant
---
alter view dbo.tall as select id
                       from dbo.plant
`);

layouts('The settings of a view: AS and the query begin lines, the query a step further', { dialect: 'postgresql', options: { VIEW_WRAP_AS: true, VIEW_WRAP_QUERY: true, VIEW_INDENT_QUERY: true } }, `
create view tall as select id, name from plant
---
create view tall
as
    select id, name
    from plant
`);

layouts('The settings of a view: the query goes on behind AS', { dialect: 'postgresql', options: { VIEW_WRAP_QUERY: false } }, `
create view tall as select id, name from plant
---
create view tall as select id, name
                    from plant
`);

layouts('Indexes', { dialect: 'postgresql' }, `
create unique index concurrently if not exists ix on only plant using btree (name desc nulls last, lower(kind)) include (id) with (fillfactor=70) tablespace space1 where height > 3
---
create unique index concurrently if not exists ix on only plant using btree (name desc nulls last, lower(kind)) include (id) with (fillfactor =70) tablespace space1 where height > 3
===
create index ix on plant (name)
with
(fillfactor = 70)
---
create index ix on plant (name)
    with
    (fillfactor = 70)
===
create index ix on plant (name, height,
kind)
---
create index ix on plant (name, height,
                          kind)
`);

layouts('Indexes of SQL Server', { dialect: 'sqlserver' }, `
create nonclustered index ix on dbo.plant (bed_id asc) include (name, height) with (pad_index = off, online = off) on [primary]
---
create nonclustered index ix on dbo.plant (bed_id asc) include (name, height) with (pad_index = off, online = off) on [primary]
===
create spatial index ix on dbo.plant (place)
using geometry_grid
with (bounding_box = (0, 0, 10, 10))
---
create spatial index ix on dbo.plant (place)
    using geometry_grid
    with (bounding_box = (0, 0, 10, 10))
===
drop index ix_a on dbo.plant, ix_b on dbo.bed
---
drop index ix_a on dbo.plant, ix_b on dbo.bed
`);

layouts('Types, domains and sequences', { dialect: 'postgresql' }, `
create type mood as enum ('sad', 'ok', 'happy')
---
create type mood as enum ('sad', 'ok', 'happy')
===
create type spot as (x int, y int, name varchar(20))
---
create type spot as
(
    x    int,
    y    int,
    name varchar(20)
)
===
create type spot as
(x int,
y int)
---
create type spot as
(
    x int,
    y int
)
===
create domain email as text
check (value ~ '@' and
length(value) < 200)
---
create domain email as text
    check (value ~ '@' and
           length(value) < 200)
===
create domain price as numeric(8,2) constraint price_ok check (value > 0) not null
---
create domain price as numeric(8, 2) constraint price_ok check (value > 0) not null
===
create sequence bed_id_seq
    start with 1
    increment by 1
    no minvalue
    cache 1
---
create sequence bed_id_seq
    start with 1
    increment by 1
    no minvalue
    cache 1
`);

layouts('Types of Oracle', { dialect: 'oracle' }, `
create or replace type spot as object (x number, y number, member function far return number) not final
---
create or replace type spot as object
(
    x number,
    y number,
    member function far return number
) not final
===
create or replace type names as table of varchar2(80)
---
create or replace type names as table of varchar2(80)
`);

layouts('What a policy and a rule say is laid out like every other condition and statement', { dialect: 'postgresql' }, `
create policy own on bed for select to gardener using (owner = current_user and
gone is null)
---
create policy own on bed for select to gardener using (owner = current_user and
                                                       gone is null)
===
create policy own on bed
  using (
    owner = current_user
    and gone is null
  )
  with check ( (select auth.uid()) = id )
---
create policy own on bed
    using (
    owner = current_user
        and gone is null
    )
    with check ((select auth.uid()) = id)
===
create policy own on bed using (exists (select 1 from member m where m.bed_id = bed.id))
---
create policy own on bed using (exists (select 1
                                        from member m
                                        where m.bed_id = bed.id))
===
create rule keep as on delete to bed do instead update bed set gone = true where id = old.id
---
create rule keep as on delete to bed do instead update bed
                                                set gone = true
                                                where id = old.id
===
create rule quiet as on delete to bed where old.id > 5 do instead nothing
---
create rule quiet as on delete to bed where old.id > 5 do instead nothing
`);

layouts('Rights, users and comments', { dialect: 'postgresql' }, `
grant select,insert, update (name) on table bed,plant to solo with grant option
---
grant select, insert, update (name) on table bed,plant to solo with grant option
===
revoke all on all tables in schema public from public
---
revoke all on all tables in schema public from public
===
alter default privileges for role owner in schema public grant select on tables to solo
---
alter default privileges for role owner in schema public grant select on tables to solo
===
create role gardener with login password 'x' valid until '2030-01-01'
---
create role gardener with login password 'x' valid until '2030-01-01'
===
drop function if exists far(int, int), near(int,int) cascade
---
drop function if exists far(int, int), near(int,int) cascade
===
drop function far(int),
near(int)
---
drop function far(int),
near(int)
===
comment on column bed.name is 'as people say it'
---
comment on column bed.name is 'as people say it'
`);

layouts('Rights and users of MySQL', { dialect: 'mysql' }, `
grant select, insert on garden.* to 'solo'@'localhost' with grant option
---
grant select, insert on garden.* to 'solo'@'localhost' with grant option
===
create user 'solo'@'localhost' identified by 'x' require ssl password expire never
---
create user 'solo'@'localhost' identified by 'x' require ssl password expire never
===
rename table bed to beds, plant to plants
---
rename table bed to beds, plant to plants
`);

layouts('Users and files of SQL Server', { dialect: 'sqlserver' }, `
create login solo with password=N'x', default_database=[master], check_policy=off
---
create login solo with password =N'x', default_database = [master], check_policy = off
===
create user solo for login solo with default_schema=dbo
---
create user solo for login solo with default_schema =dbo
===
create database garden on primary (name=garden, filename='garden.mdf', size=10MB, maxsize=unlimited, filegrowth=10%)
---
create database garden on primary (name =garden, filename ='garden.mdf', size =10 MB, maxsize = unlimited, filegrowth =10%)
`);

layouts('What a schema is made with stands below it', { dialect: 'postgresql' }, `
create schema garden authorization solo create table bed (id int, name text) create view v as select id from bed grant select on v to solo
---
create schema garden authorization solo

    create table bed
    (
        id   int,
        name text
    )

    create view v as
    select id
    from bed

    grant select on v to solo
`);

layouts('What a schema is made with, two blank lines apart and without an indent', { dialect: 'postgresql', options: { CREATE_SCHEMA_CONTENT_INDENT: false, CREATE_SCHEMA_BLANK_LINES_MIN: 2, CREATE_SCHEMA_BLANK_LINES_MAX: 3 } }, `
create schema garden create table bed (id int) create table plant (id int)
---
create schema garden


create table bed
(
    id int
)


create table plant
(
    id int
)
`);

layouts('A thing that a database does not know has a line of its own', { dialect: 'mysql' }, `
create synonym p for garden.plant
---
create
synonym p for garden.plant
===
create or replace something else
---
create
or
replace something else
`);

layouts('An unknown thing of SQLite', { dialect: 'sqlite' }, `
create sequence s
---
create
sequence s
===
alter foo bar
---
alter
foo bar
`);

layouts('RENAME of Derby', { dialect: 'derby' }, `
rename
table bed
to beds
---
rename
    table bed
    to beds
`);

layouts('The sign in the options: a blank where the original knows the word', { dialect: 'postgresql' }, `
create view tall with (security_barrier=true) as select id from plant
---
create view tall with (security_barrier=true) as
select id
from plant
===
create index ix on plant (name) with (fillfactor=70, lists=5)
---
create index ix on plant (name) with (fillfactor =70, lists=5)
===
alter table plant set (fillfactor=70, autovacuum_enabled=false, own= 5)
---
alter table plant
    set (fillfactor =70, autovacuum_enabled = false, own= 5)
===
create aggregate total (int) (sfunc=int4pl, stype=int, initcond='0')
---
create aggregate total (int) (sfunc = int4pl, stype =int, initcond = '0')
===
create type mood as enum('sad','ok')
---
create type mood as enum ('sad','ok')
`);

layouts('The settings of a SQLite file', { dialect: 'sqlite' }, `
pragma foreign_keys=off
---
pragma foreign_keys= off
===
pragma user_version=5
---
pragma user_version=5
===
pragma cache_size = -2000
---
pragma cache_size = -2000
===
pragma journal_mode = 'wal'
---
pragma journal_mode = 'wal'
===
pragma table_info(plant)
---
pragma table_info(plant)
`);

layouts('A comment in a schema, whose statements have no indent', { dialect: 'postgresql', options: { CREATE_SCHEMA_CONTENT_INDENT: false } }, `
create schema garden
-- where plants stand
create table bed (id int)
-- the tall ones
create view v as select id from bed
---
create schema garden
-- where plants stand
create table bed
(
    id int
)
-- the tall ones
create view v as
select id
from bed
`);
