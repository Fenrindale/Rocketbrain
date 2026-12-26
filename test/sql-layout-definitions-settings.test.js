'use strict';

// Definitions with other settings than the usual ones: what the settings of a new table do to views, queries, types and options, and which constraints they move.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('A query behind a new table follows the settings of a view', { dialect: 'postgresql', options: { VIEW_WRAP_AS: true } }, `
create table old_bed as select id, name from bed where width > 3
---
create table old_bed
as
select id, name
from bed
where width > 3
===
create view wide_bed as select id from bed
---
create view wide_bed
as
select id
from bed
`);

layouts('A query behind a new table goes one step to the right', { dialect: 'mysql', options: { VIEW_INDENT_QUERY: true } }, `
create table old_bed as select id, name from bed where width > 3
---
create table old_bed as
    select id, name
    from bed
    where width > 3
===
create view wide_bed as select id, name from bed where width > 3
---
create view wide_bed as
    select id, name
    from bed
    where width > 3
`);

layouts('A query behind a new table stands beside AS', { dialect: 'sqlite', options: { VIEW_WRAP_QUERY: false } }, `
create table old_bed as select id, name from bed where width > 3
---
create table old_bed as select id, name
                        from bed
                        where width > 3
`);

layouts('A constraint with a name begins a line behind its name, too', { dialect: 'postgresql', options: { CONSTRAINT_WRAP_2: true } }, `
create table bed (id int constraint bed_pk primary key, plot_id int constraint bed_plot_fk references plot (id) on delete set null, constraint bed_uq unique (plot_id))
---
create table bed
(
    id      int
        constraint bed_pk
            primary key,
    plot_id int
        constraint bed_plot_fk references plot (id) on delete set null,
    constraint bed_uq
        unique (plot_id)
)
===
create domain width as int constraint width_ck check (value > 0)
---
create domain width as int constraint width_ck
    check (value > 0)
===
alter table bed add constraint bed_uq unique (name)
---
alter table bed
    add constraint bed_uq
        unique (name)
`);

layouts('A reference with an action begins a line, one without a name and an action does not', { dialect: 'postgresql', options: { CONSTRAINT_WRAP_3: true } }, `
create table seed (id int, bed_id int references bed (id) on delete cascade, plot_id int references plot (id), owner_id int constraint seed_owner_fk references owner (id))
---
create table seed
(
    id       int,
    bed_id   int
        references bed (id) on delete cascade,
    plot_id  int references plot (id),
    owner_id int
        constraint seed_owner_fk
            references owner (id)
)
`);

layouts('The actions of a reference begin a line, and ON UPDATE of a column does not', { dialect: 'mysql', options: { CONSTRAINT_WRAP_4: true } }, `
create table seed (id int, changed_at timestamp default current_timestamp on update current_timestamp, bed_id int, constraint seed_bed_fk foreign key (bed_id) references bed (id) on delete cascade)
---
create table seed
(
    id         int,
    changed_at timestamp default current_timestamp on update current_timestamp,
    bed_id     int,
    constraint seed_bed_fk foreign key (bed_id) references bed (id)
        on delete cascade
)
`);

layouts('Constraints without a line of their own', { dialect: 'sqlserver', options: { CONSTRAINT_WRAP_1: false } }, `
create table bed (id int not null constraint bed_pk primary key, width int not null constraint bed_width_ck check (width > 0), constraint bed_uq unique (width))
---
create table bed
(
    id    int not null constraint bed_pk primary key,
    width int not null constraint bed_width_ck check (width > 0),
    constraint bed_uq unique (width)
)
`);

layouts('Every changed element of a table has a line of its own', { dialect: 'oracle', options: { TABLE_ALTER_ITEM_WRAP: 1 } }, `
alter table bed add (width number(5) not null, note varchar2(80))
---
alter table bed
    add (
        width number(5) not null,
        note varchar2(80))
===
alter table bed modify (note varchar2(200))
---
alter table bed
    modify (
        note varchar2(200))
`);

layouts('Every changed element of a table has a line of its own, partitions too', { dialect: 'mysql', options: { TABLE_ALTER_ITEM_WRAP: 1 } }, `
alter table sale reorganize partition late into (partition p2030 values less than (2031), partition late values less than maxvalue)
---
alter table sale
    reorganize partition late into (
        partition p2030 values less than (2031),
        partition late values less than maxvalue)
`);

layouts('The changes stand on the line of the table and their elements below', { dialect: 'postgresql', options: { TABLE_ALTER_INSTRUCTION_WRAP: 0, TABLE_ALTER_ITEM_WRAP: 1 } }, `
alter table bed set (fillfactor = 80, autovacuum_enabled = false)
---
alter table bed set (fillfactor = 80,
    autovacuum_enabled = false)
`);

layouts('Elements beside each other stay so where the text has them so', { dialect: 'mysql', options: { TABLE_ALTER_ITEM_WRAP: 2 } }, `
alter table sale add partition (partition p1
values less than (5), partition p2
values less than (6))
---
alter table sale
    add partition (partition p1
                       values less than (5), partition p2
                       values less than (6))
`);

layouts('A short table is one line', { dialect: 'h2', options: { TABLE_COLLAPSE: true } }, `
create table tag (id int, name varchar(20))
---
create table tag (id int, name varchar(20))
===
create table old_tag (id int, name varchar(20)) as select id, name from csvread('tag.csv')
---
create table old_tag
(id int, name varchar(20)) as select id, name
                              from csvread('tag.csv')
`);

layouts('A short table is one line, and its options stand one step to the right', { dialect: 'oracle', options: { TABLE_COLLAPSE: true } }, `
create table note (id number, body clob) lob (body) store as securefile note_body (tablespace lobs)
---
create table note
(id number, body clob) lob (body) store as securefile note_body
    (tablespace lobs)
`);

layouts('A short table is one line where the parentheses stand elsewhere, too', { dialect: 'postgresql', options: { TABLE_COLLAPSE: true, TABLE_OPENING: 1 } }, `
create table tag (
id int, name varchar(20))
---
create table tag (
                     id int, name varchar(20)
                 )
`);

layouts('The parenthesis of a new type', { dialect: 'postgresql', options: { TABLE_OPENING: 4 } }, `
create type size as (width int, height int)
---
create type size as
(
    width  int,
    height int
)
===
create table size (width int, height int)
---
create table size
    (
        width  int,
        height int
    )
`);

layouts('The query of a table in parentheses has them as a table does', { dialect: 'hsqldb', options: { TABLE_OPENING: 1, TABLE_CLOSING: 4 } }, `
create table old_bed as (select id, name from bed) with data
---
create table old_bed as (
                            select id, name
                            from bed
                        ) with data
`);

layouts('The names of a view where breaks are not kept', { dialect: 'postgresql', options: {"common.KEEP_LINE_BREAKS":false } }, `
create view wide_bed (id,
name) as select id, name from bed
---
create view wide_bed (id, name) as
select id, name
from bed
`);

layouts('TABLESPACE begins a line wherever it stands', { dialect: 'oracle', options: { POST_OPT_WRAP_1: true } }, `
create table bed (id number primary key) nologging tablespace garden
---
create table bed
(
    id number primary key
) nologging
    tablespace garden
===
create table bed (id number primary key, name varchar2(10)) organization index including name overflow tablespace garden
---
create table bed
(
    id   number primary key,
    name varchar2(10)
) organization index including name overflow
    tablespace garden
===
create table bed (id number, photo blob) lob (photo) store as (tablespace garden) tablespace garden
---
create table bed
(
    id    number,
    photo blob
) lob (photo) store as
(
    tablespace
    garden
) tablespace garden
`);

layouts('A closing parenthesis without a place of its own stands below an indented opening one', { dialect: 'mysql', options: { TABLE_OPENING: 4, TABLE_CLOSING: 0 } }, `
create table bed (
  id int,
  width int
) engine = innodb
  charset = utf8mb4
---
create table bed
    (
        id    int,
        width int
    ) engine = innodb
      charset = utf8mb4
===
create table bed (
  id int,
  width int) engine = innodb
  charset = utf8mb4
---
create table bed
    (
        id    int,
        width int) engine = innodb
                   charset = utf8mb4
`);

layouts('At the beginning of the line it means that of the opening parenthesis', { dialect: 'postgresql', options: { TABLE_OPENING: 4, TABLE_CLOSING: 3 } }, `
create table bed (id int not null, width int)
---
create table bed
    (
        id    int not null,
        width int
    )
`);

layouts('Elements that are not aligned are counted from the opening parenthesis', { dialect: 'postgresql', options: { TABLE_OPENING: 4, TABLE_CONTENT: 2 } }, `
create table bed (id int not null, width int, primary key (id))
---
create table bed
    (
        id    int not null,
        width int,
        primary key (id)
    )
`);

layouts('Elements that stay where they are, too', { dialect: 'sqlserver', options: { TABLE_OPENING: 4, TABLE_CONTENT: 0, TABLE_CLOSING: 0 } }, `
create table bed (
  id int not null,
  width int
)
---
create table bed
    (
        id    int not null,
        width int
    )
===
create table bed (id int not null, width int)
---
create table bed
    (id    int not null,
     width int)
`);
