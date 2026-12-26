'use strict';

// The layout of CREATE, ALTER and DROP.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('CREATE TABLE has its types and constraints in columns', { dialect: 'postgresql' }, `
create table plant (id int primary key, name varchar(40) not null default 'x', bed int references bed (id), check (id > 0), constraint uq_name unique (name, bed))
---
create table plant
(
    id   int primary key,
    name varchar(40) not null default 'x',
    bed  int references bed (id),
    check (id > 0),
    constraint uq_name unique (name, bed)
)
===
create temporary table if not exists plant (id int)
---
create temporary table if not exists plant
(
    id int
)
===
create table tall as select id from plant where height > 3
---
create table tall as
select id
from plant
where height > 3
`);

layouts('CREATE TABLE of MySQL', { dialect: 'mysql' }, `
create table plant (id int unsigned not null auto_increment, name varchar(40) comment 'its name', primary key (id), key ix_name (name(20)), constraint fk_bed foreign key (id) references bed (id) on delete cascade)
---
create table plant
(
    id   int unsigned not null auto_increment,
    name varchar(40) comment 'its name',
    primary key (id),
    key ix_name (name(20)),
    constraint fk_bed foreign key (id) references bed (id) on delete cascade
)
`);

layouts('ALTER TABLE', { dialect: 'postgresql' }, `
alter table plant add height int not null, add column kind varchar(10), drop column old
---
alter table plant
    add height      int not null,
    add column kind varchar(10),
    drop column old
===
alter table plant add constraint pk_plant primary key (id)
---
alter table plant
    add constraint pk_plant primary key (id)
===
alter table plant rename to plants
---
alter table plant
    rename to plants
`);

layouts('Views, indexes and the rest', { dialect: 'postgresql' }, `
create view tall as select id, name from plant where height > 3
---
create view tall as
select id, name
from plant
where height > 3
===
create or replace view tall (id) as select id from plant with check option
---
create or replace view tall (id) as
select id
from plant
with check option
===
create unique index ix_name on plant (name, id desc) where height > 3
---
create unique index ix_name on plant (name, id desc) where height > 3
===
drop table if exists plant, bed cascade
---
drop table if exists plant, bed cascade
===
create sequence s start with 5
---
create sequence s start with 5
===
truncate table plant
---
truncate table plant
===
comment on table plant is 'what grows'
---
comment on table plant is 'what grows'
`);

layouts('ALTER TABLE of SQL Server', { dialect: 'sqlserver' }, `
alter table plant add height int, kind varchar(10) not null
---
alter table plant
    add height int, kind varchar(10) not null
===
alter table plant drop constraint pk_plant
---
alter table plant
    drop constraint pk_plant
===
exec sp_help 'plant'
---
exec sp_help 'plant'
===
create type ids as table (id int primary key, name varchar(20))
---
create type ids as table
(
    id   int primary key,
    name varchar(20)
)
`);

layouts('the options of a table stand below the first one', { dialect: 'mysql', options: {  } }, `
create table shelf (id int) engine = innodb default charset = utf8mb4 collate = utf8mb4_bin
---
create table shelf
(
    id int
) engine = innodb
  default charset = utf8mb4
  collate = utf8mb4_bin
===
create table shelf (id int) comment = 'x' engine = innodb
---
create table shelf
(
    id int
) comment = 'x' engine = innodb
===
create table shelf (id int, kind enum('wood','iron') not null)
---
create table shelf
(
    id   int,
    kind enum ('wood','iron') not null
)
`);
