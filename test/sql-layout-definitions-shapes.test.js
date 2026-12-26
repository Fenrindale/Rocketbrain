'use strict';

// Definitions as people write them: long options and lists, comments at every place, partitions, and what each database has of its own.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('Options that are too long begin the next line', { dialect: 'sqlserver' }, `
create table dbo.Bed (Id int not null, constraint PK_Bed primary key clustered (Id asc) with (pad_index = off, statistics_norecompute = off, ignore_dup_key = off, allow_row_locks = on, allow_page_locks = on, fillfactor = 80) on [primary]) on [primary]
---
create table dbo.Bed
(
    Id int not null,
    constraint PK_Bed primary key clustered (Id asc) with (pad_index = off, statistics_norecompute = off, ignore_dup_key = off, allow_row_locks = on, allow_page_locks = on, fillfactor = 80) on [primary]
) on [primary]
===
create view dbo.WideBed as select Id from dbo.Bed where Width > 5 with check option
---
create view dbo.WideBed as
select Id
from dbo.Bed
where Width > 5
with check option
===
alter table dbo.Bed add Colour int not null, constraint DF_Colour default 0 for Colour
---
alter table dbo.Bed
    add Colour int not null, constraint DF_Colour default 0 for Colour
===
create table dbo.Item (Price money not null, Tax as (Price * 0.19) persisted constraint CK_Tax check (Tax > 0), Total as (Price * 1.19))
---
create table dbo.Item
(
    Price money not null,
    Tax   as (Price * 0.19) persisted constraint CK_Tax check (Tax > 0),
    Total as (Price * 1.19)
)
`);

layouts('Options that are too long begin the next line', { dialect: 'postgresql' }, `
create table measured_value_of_a_garden (id bigint not null) with (fillfactor = 70, autovacuum_vacuum_scale_factor = 0.02, autovacuum_enabled = true, autovacuum_analyze_scale_factor = 0.01, toast_tuple_target = 2048)
---
create table measured_value_of_a_garden
(
    id bigint not null
)
    with (fillfactor = 70, autovacuum_vacuum_scale_factor = 0.02, autovacuum_enabled = true, autovacuum_analyze_scale_factor = 0.01, toast_tuple_target = 2048)
===
create table old_bed as select id, name from bed with no data
---
create table old_bed as
select id, name
from bed with no data
===
create policy bed_of_a_team on bed for update using (team_id in (select team_id from member where user_id = 5)) with check (width > 0)
---
create policy bed_of_a_team on bed for update using (team_id in (select team_id
                                                                 from member
                                                                 where user_id = 5)) with check (width > 0)
===
create view a_view_with_a_rather_long_name (first_column_of_the_view, second_column_of_the_view, third_column_of_the_view, last_one) as select a, b, c, d from bed
---
create view a_view_with_a_rather_long_name
            (first_column_of_the_view, second_column_of_the_view, third_column_of_the_view, last_one) as
select a, b, c, d
from bed
`);

layouts('What Oracle has of its own', { dialect: 'oracle' }, `
alter table bed drop constraint bed_uq drop index
---
alter table bed
    drop constraint bed_uq drop index
===
create materialized view bed_day tablespace users build immediate refresh fast on commit enable query rewrite as select id from bed
---
create materialized view bed_day tablespace users build immediate refresh fast on commit enable query rewrite as
select id
from bed
===
create view wide_bed (id, name) as select id, name from bed
---
create view wide_bed (id, name) as
select id, name
from bed
`);

layouts('What MariaDB has of its own', { dialect: 'mariadb' }, `
alter online table bed add column width int
---
alter online table bed
    add column width int
===
alter table bed wait 5 add column width int
---
alter table bed wait 5
    add column width int
===
create table bed (id int, width int) with system versioning
---
create table bed
(
    id    int,
    width int
) with system versioning
`);

layouts('What H2 has of its own', { dialect: 'h2' }, `
create type mood as decimal(12, 2)
---
create type mood as decimal(12, 2)
===
alter
table
bed
alter
column
width
bigint
not
null
---
alter
    table
    bed
    alter
        column
        width
        bigint
        not
            null
===
create table bed (width int, area int as (width * 2), check (width > 0))
---
create table bed
(
    width int,
    area  int as (width * 2),
    check (width > 0)
)
`);

layouts('All comments of a table that end a line stand in one column', { dialect: 'postgresql' }, `
create table bed ( -- what is planted in
id int, -- the number
name varchar(20) not null -- never empty
default 'x', width int check (width > 0 -- in feet
and width < 90), -- both
note text)
---
create table bed
(                              -- what is planted in
    id    int,                 -- the number
    name  varchar(20) not null -- never empty
        default 'x',
    width int check (width > 0 -- in feet
        and width < 90),       -- both
    note  text
)
===
create table bed (id int, -- the number
constraint bed_pk -- one
primary key (id) -- column
)
---
create table bed
(
    id int,              -- the number
    constraint bed_pk    -- one
        primary key (id) -- column
)
===
create table bed -- outside
(id int, -- the number
long_name varchar(20) -- c
) -- after it
---
create table bed -- outside
(
    id        int,        -- the number
    long_name varchar(20) -- c
) -- after it
`);

layouts('Comments between the elements of a table', { dialect: 'mysql' }, `
create table bed (
-- the number
id int,
/* what it is called */
name varchar(20),
-- the end
key (name))
---
create table bed
(
-- the number
    id   int,
/* what it is called */
    name varchar(20),
-- the end
    key (name)
)
===
create table bed (id int
-- behind it
, name varchar(20) # beside it
, width int)
---
create table bed
(
    id    int
-- behind it
    ,
    name  varchar(20) # beside it
    ,
    width int
)
`);

layouts('The partitions of a new table and their words', { dialect: 'mysql' }, `
create table sale (id int) partition by range (id) (partition p1
values less than (5), partition p2
values less than (6))
---
create table sale
(
    id int
) partition by range (id) (partition p1
    values less than (5), partition p2
    values less than (6))
===
create table sale (id int) partition by range (id) (
partition p1
values less than (5), partition p2
values less than (6)
engine = innodb)
---
create table sale
(
    id int
) partition by range (id) (
    partition p1
        values less than (5), partition p2
        values less than (6)
        engine = innodb)
===
create table sale (id int) partition by range (id)
(partition p1
values less than (5),
partition p2
values less than (6))
---
create table sale
(
    id int
) partition by range (id)
    (partition p1
        values less than (5),
    partition p2
        values less than (6))
===
create table sale (id int)
partition by range (id)
(partition p1
values less than (5),
partition p2
values less than (6))
---
create table sale
(
    id int
)
    partition by range (id)
        (partition p1
        values less than (5),
        partition p2
            values less than (6))
`);

layouts('Added partitions stand below the first of them', { dialect: 'mysql' }, `
alter table sale add partition (partition p1
values less than (5))
---
alter table sale
    add partition (partition p1
        values less than (5))
===
alter table sale add partition (partition p1
values less than (5),
partition p2
values less than (6))
---
alter table sale
    add partition (partition p1
                       values less than (5),
                   partition p2
                       values less than (6))
===
alter table sale add partition (
partition p1
values less than (5),
partition p2
values less than (6)
engine = innodb)
---
alter table sale
    add partition (
        partition p1
            values less than (5),
        partition p2
            values less than (6)
            engine = innodb)
===
alter table sale reorganize partition p1 into (partition p3
values less than (3),
partition p4
values less than (5))
---
alter table sale
    reorganize partition p1 into (partition p3
                                      values less than (3),
                                  partition p4
                                      values less than (5))
`);

layouts('The names of a view with breaks of the text', { dialect: 'postgresql' }, `
create view wide_bed (id,
name) as select id, name from bed
---
create view wide_bed
            (id,
             name)
as
select id, name
from bed
===
create view wide_bed
(id, name)
as select id, name from bed
---
create view wide_bed
    (id, name)
as
select id, name
from bed
`);

layouts('What follows the first change of a sequence belongs to it', { dialect: 'postgresql' }, `
alter sequence bill_no
  restart with 2000
  increment by 5
  cache 20
---
alter sequence bill_no
    restart with 2000
        increment by 5
        cache 20
===
create sequence bill_no
  start with 1000
  increment by 5
---
create sequence bill_no
    start with 1000
    increment by 5
===
create statistics bed_stat (dependencies)
  on width,
  height
  from bed
---
create statistics bed_stat (dependencies)
    on width,
       height
        from bed
===
create statistics bed_stat on width, height
  from bed
---
create statistics bed_stat on width, height
    from bed
`);

layouts('The key of the partitions with its way of counting, and sizes', { dialect: 'mysql' }, `
create table log (id int, what text) partition by linear key algorithm=2 (id) partitions 4
---
create table log
(
    id   int,
    what text
) partition by linear key algorithm = 2 (id) partitions 4
===
create table log (id int, what text) partition by linear
hash
(id)
partitions 4
---
create table log
(
    id   int,
    what text
) partition by linear
    hash
    (id)
    partitions 4
===
create tablespace garden add datafile 'garden.ibd' file_block_size=16k
---
create tablespace garden add datafile 'garden.ibd' file_block_size = 16k
`);

layouts('The names behind ALTER VIEW stay where they are', { dialect: 'mysql' }, `
alter view wide_bed (id,
name) as select id, name from bed
---
alter view wide_bed (id,
                     name) as select id, name
                              from bed
===
alter view wide_bed
(id,
name) as select id, name from bed
---
alter view wide_bed
    (id,
     name) as select id, name
              from bed
`);

layouts('A computed column without a type', { dialect: 'oracle' }, `
create table bed (width number, area generated always as (width * height) virtual, height number default 5 not null)
---
create table bed
(
    width  number,
    area   generated always as (width * height) virtual,
    height number default 5 not null
)
`);

layouts('The log of a materialized view', { dialect: 'oracle' }, `
create materialized view log
  on bed
  with rowid, sequence (id, width)
  including new values
---
create materialized view log
    on bed
    with rowid, sequence (id, width)
    including new values
===
create materialized view log on bed tablespace garden
  with primary key
---
create materialized view log on bed tablespace garden
    with primary key
`);

layouts('TABLESPACE begins a line behind the first of its kind', { dialect: 'oracle' }, `
create table bed (id number primary key, name varchar2(10)) organization index tablespace garden overflow tablespace garden_more
---
create table bed
(
    id   number primary key,
    name varchar2(10)
) organization index tablespace garden overflow
                     tablespace garden_more
===
create table bed (id number primary key) nologging on commit delete rows tablespace garden
---
create table bed
(
    id number primary key
) nologging on commit delete rows tablespace garden
===
create table bed (id number, plants plant_list) nested table plants store as bed_plants (tablespace garden) tablespace garden
---
create table bed
(
    id     number,
    plants plant_list
) nested table plants store as bed_plants (tablespace garden) tablespace garden
`);

layouts('COLLATE behind a default belongs to the column', { dialect: 'sqlite' }, `
create table bed (id integer, name text
 not null
 default 'x'
 collate nocase)
---
create table bed
(
    id   integer,
    name text
        not null
        default 'x'
        collate nocase
)
`);

layouts('A comma in front of the next change goes to the end of the line', { dialect: 'postgresql' }, `
alter table bed
    add column width int
  , add column height int default 5
  , drop column size
---
alter table bed
    add column width  int,
    add column height int default 5,
    drop column size
`);

layouts('A comma in front of the next change goes to the end of the line', { dialect: 'mysql' }, `
alter table bed
    add column width int
  , drop column size
---
alter table bed
    add column width int,
    drop column size
`);

layouts('A comma in front of the next element stays there', { dialect: 'sqlserver' }, `
alter table bed add width int null
  , height int null
---
alter table bed
    add width int null
        , height int null
`);

layouts('Texts without blanks', { dialect: 'postgresql' }, `
alter role solo set work_mem='5MB'
---
alter role solo set work_mem = '5MB'
===
alter table bed set(fillfactor=70,autovacuum_enabled=false)
---
alter table bed
    set(fillfactor =70,autovacuum_enabled = false)
===
alter default privileges in schema garden grant select,insert on tables to solo,other
---
alter default privileges in schema garden grant select, insert on tables to solo,other
===
create statistics bed_stat on width,height from bed
---
create statistics bed_stat on width, height from bed
===
create table bed(id int,width numeric(5,2)default 5 not null,primary key(id,width))
---
create table bed
(
    id    int,
    width numeric(5, 2) default 5 not null,
    primary key (id, width)
)
===
create table bed_a partition of bed for values with(modulus 4,remainder 0)
---
create table bed_a partition of bed for values with (modulus 4, remainder 0)
===
create tablespace fast owner solo location '/fast' with(random_page_cost=1.1)
---
create tablespace fast owner solo location '/fast' with(random_page_cost=1.1)
`);

layouts('Texts without blanks', { dialect: 'mysql' }, `
create table bed(id int,name varchar(20)default 'x' not null,key by_name(name,id))engine=innodb,comment='x'
---
create table bed
(
    id   int,
    name varchar(20) default 'x' not null,
    key by_name (name, id)
) engine = innodb,comment ='x'
===
alter table bed add(width int,height int)
---
alter table bed
    add(width int,height int)
===
alter table bed add column(width int,height int)
---
alter table bed
    add column (width int,height int)
===
create server far foreign data wrapper mysql options(host 'x',port 5)
---
create server far foreign data wrapper mysql options (host 'x', port 5)
`);

layouts('Texts without blanks', { dialect: 'sqlserver' }, `
create database garden on(name=garden_a,filename='a.mdf',size=5MB)
---
create database garden on (name =garden_a, filename ='a.mdf', size =5 MB)
===
create external table bed(id int)with(location='/bed/',data_source=lake,file_format=plain)
---
create external table bed
(
    id int
) with (location = '/bed/', data_source = lake, file_format = plain)
===
create table bed(id int)with(system_versioning=on(history_table=dbo.bed_old,data_consistency_check=on))
---
create table bed
(
    id int
) with (system_versioning = on (history_table = dbo.bed_old, data_consistency_check = on))
===
create index by_name on bed(name,id)with(online=on(wait_at_low_priority(max_duration=5 minutes,abort_after_wait=self)),fillfactor=80)
---
create index by_name on bed (name, id) with (online = on (wait_at_low_priority (max_duration = 5 minutes, abort_after_wait = self)),fillfactor = 80)
===
create login solo from windows with default_database=garden,default_language=korean
---
create login solo from windows with default_database =garden, default_language =korean
===
truncate table bed with(partitions(2,4 to 6))
---
truncate table bed with (partitions (2,4 to 6))
`);

layouts('Texts without blanks', { dialect: 'oracle' }, `
alter table bed drop(width,height)
---
alter table bed
    drop (width, height)
===
alter table bed split partition p at(5) into(partition a,partition b)
---
alter table bed
    split partition p at (5) into (partition a,partition b)
===
create materialized view log on bed with rowid,sequence(id,width)
---
create materialized view log on bed with rowid, sequence (id, width)
===
grant create session,create table to solo,other
---
grant create session, create table to solo,other
===
revoke gardener,digger from solo
---
revoke gardener,digger from solo
===
create cluster beds(id number,width number)
---
create cluster beds(id number,width number)
`);

layouts('Texts without blanks', { dialect: 'sqlite' }, `
create table bed(id integer primary key,name text collate nocase unique)without rowid,strict
---
create table bed
(
    id   integer primary key,
    name text collate nocase unique
) without rowid, strict
`);

layouts('Texts without blanks', { dialect: 'derby' }, `
create table bed(id int generated always as identity(start with 1,increment by 1),name varchar(20))
---
create table bed
(
    id   int generated always as identity (start with 1, increment by 1),
    name varchar(20)
)
`);

layouts('Blanks inside the parentheses', { dialect: 'oracle' }, `
create table bed( id number generated always as identity ( start with 1 increment by 1 ), width number check ( width > 5 ), primary key ( id ) )
---
create table bed
(
    id    number generated always as identity ( start with 1 increment by 1 ),
    width number check ( width > 5 ),
    primary key (id)
)
===
alter table bed add constraint wide check ( width > 5 )
---
alter table bed
    add constraint wide check ( width > 5 )
`);

layouts('Blanks inside the parentheses', { dialect: 'h2' }, `
create table bed( id int generated always as identity ( start with 1 ), width int check ( width > 5 ), unique ( id, width ) )
---
create table bed
(
    id    int generated always as identity ( start with 1 ),
    width int check (width > 5),
    unique (id, width)
)
===
alter table bed add constraint wide check ( width > 5 )
---
alter table bed
    add constraint wide check (width > 5)
`);

layouts('Blanks inside the parentheses', { dialect: 'sqlserver' }, `
create table bed( id int identity ( 1, 1 ), width int check ( width > 5 ), area as ( width * height ) )
---
create table bed
(
    id    int identity ( 1, 1 ),
    width int check ( width > 5 ),
    area  as (width * height)
)
`);
