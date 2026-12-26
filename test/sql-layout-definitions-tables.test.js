'use strict';

// The layout of CREATE TABLE in every dialect, and the settings of its columns, constraints and options.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('A column with its type, what it may be and its default', { dialect: 'postgresql' }, `
create table plant (id bigserial primary key, bed_id bigint not null references bed(id) on delete cascade, name varchar(80) not null default 'x', note text, tags text[] not null default '{}'::text[], height numeric(6,2) default 1.5 check (height > 0))
---
create table plant
(
    id     bigserial primary key,
    bed_id bigint      not null references bed (id) on delete cascade,
    name   varchar(80) not null default 'x',
    note   text,
    tags   text[]      not null default '{}'::text[],
    height numeric(6, 2)        default 1.5 check (height > 0)
)
===
create table bed (id int not null not null, name text null)
---
create table bed
(
    id   int  not null not null,
    name text null
)
===
create table plant (id int, kind text constraint kind_known check (kind in ('tree', 'herb')) not null, constraint plant_name unique (id, kind))
---
create table plant
(
    id   int,
    kind text
        constraint kind_known check (kind in ('tree', 'herb')) not null,
    constraint plant_name unique (id, kind)
)
===
create table plant (
  -- who it is
  id int, -- a number

  name text /* as people say it */
)
---
create table plant
(
    -- who it is
    id   int, -- a number

    name text /* as people say it */
)
`);

layouts('Options and partitions of PostgreSQL stand behind the parenthesis', { dialect: 'postgresql' }, `
create table log (id int generated always as identity (start with 10 increment by 5), at timestamptz not null)
partition by range (at)
---
create table log
(
    id int generated always as identity (start with 10 increment by 5),
    at timestamptz not null
)
    partition by range (at)
===
create table log_2021 partition of log
  for values from ('2021-01-01') to ('2022-01-01')
---
create table log_2021 partition of log
    for values from ('2021-01-01') to ('2022-01-01')
===
create table log_2022 partition of log
  for values from
  ('2022-01-01') to
  ('2023-01-01')
---
create table log_2022 partition of log
    for values from
        ('2022-01-01') to
        ('2023-01-01')
===
create unlogged table fast (a int) with (fillfactor=70, autovacuum_enabled=false) tablespace space1
---
create unlogged table fast
(
    a int
) with (fillfactor = 70, autovacuum_enabled = false)
  tablespace space1
===
create table copy (like bed including all)
---
create table copy
(
    like bed including all
)
===
create temporary table tmp on commit drop as select 1 as a
---
create temporary table tmp on commit drop as
select 1 as a
===
create foreign table far (a int, b text options (column_name 'bb')) server srv options (schema_name 'public', table_name 'x')
---
create foreign table far (a int, b text options (column_name 'bb')) server srv options (schema_name 'public', table_name 'x')
===
create table stay (room int, during tsrange, exclude using gist (room with =, during with &&) where (room > 0))
---
create table stay
(
    room   int,
    during tsrange,
    exclude using gist (room with =, during with &&) where (room > 0)
)
`);

layouts('Options, keys and partitions of MySQL', { dialect: 'mysql' }, `
create table \`bed\` (\`id\` int(11) unsigned not null auto_increment, \`kind\` enum('tree','herb') character set latin1 collate latin1_bin not null default 'tree', \`made\` datetime(6) default current_timestamp(6) on update current_timestamp(6) comment 'when', primary key (\`id\`), unique key \`uq_kind\`(\`kind\`), key \`ix_made\` (\`made\`, \`kind\`(4) desc) using btree) engine=InnoDB auto_increment=5 default charset=utf8mb4 comment='beds'
---
create table \`bed\`
(
    \`id\`   int(11) unsigned                                             not null auto_increment,
    \`kind\` enum ('tree','herb') character set latin1 collate latin1_bin not null default 'tree',
    \`made\` datetime(6)                                                           default current_timestamp(6) on update current_timestamp(6) comment 'when',
    primary key (\`id\`),
    unique key \`uq_kind\` (\`kind\`),
    key \`ix_made\` (\`made\`, \`kind\`(4) desc) using btree
) engine = InnoDB
  auto_increment = 5
  default charset = utf8mb4 comment ='beds'
===
create table sale (id int, sold date not null) partition by range (year(sold)) (partition p0 values less than (2020) engine = innodb, partition p1 values less than maxvalue)
---
create table sale
(
    id   int,
    sold date not null
) partition by range (year(sold)) (partition p0 values less than (2020) engine = innodb, partition p1 values less than maxvalue)
===
create table sale (id int)
partition by range (id)
(partition p0 values less than (5),
 partition p1 values less than maxvalue)
---
create table sale
(
    id int
)
    partition by range (id)
        (partition p0 values less than (5),
        partition p1 values less than maxvalue)
===
create table sale (id int, k int) partition by hash(k) partitions 4
---
create table sale
(
    id int,
    k  int
) partition by hash (k) partitions 4
===
create table copy like bed
---
create table copy like bed
===
create table t (b int invisible, id int invisible default 5, name varchar(20))
---
create table t
(
    b    int invisible,
    id   int invisible default 5,
    name varchar(20)
)
`);

layouts('A dump of MySQL with parts for some versions only', { dialect: 'mysql' }, `
CREATE DATABASE /*!32312 IF NOT EXISTS*/ \`garden\` /*!40100 DEFAULT CHARACTER SET utf8mb4 */;
---
CREATE DATABASE /*!32312 IF NOT EXISTS */ \`garden\` /*!40100 DEFAULT CHARACTER SET utf8mb4 */;
===
/*!50001 CREATE TABLE \`tall\` (\`id\` tinyint NOT NULL, \`name\` tinyint NOT NULL) ENGINE=MyISAM */;
---
/*!50001 CREATE TABLE \`tall\`
(
    \`id\`   tinyint NOT NULL,
    \`name\` tinyint NOT NULL
) ENGINE = MyISAM */;
===
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=\`solo\`@\`localhost\` SQL SECURITY DEFINER */
/*!50001 VIEW \`tall\` AS select \`plant\`.\`id\` AS \`id\` from \`plant\` */;
---
/*!50001 CREATE ALGORITHM = UNDEFINED */ /*!50013 DEFINER =\`solo\`@\`localhost\` SQL SECURITY DEFINER */ /*!50001 VIEW \`tall\` AS
select \`plant\`.\`id\` AS \`id\`
from \`plant\`
        */;
`);

layouts('A table of SQL Server', { dialect: 'sqlserver' }, `
CREATE TABLE [dbo].[Bed]([Id] [int] IDENTITY(1,1) NOT NULL, [Name] [nvarchar](80) NOT NULL, [Width] [decimal](6, 2) NULL, [Made] [datetime] NOT NULL CONSTRAINT [DF_Bed_Made] DEFAULT (getdate()), CONSTRAINT [PK_Bed] PRIMARY KEY CLUSTERED ([Id] ASC) WITH (PAD_INDEX = OFF, IGNORE_DUP_KEY = OFF) ON [PRIMARY]) ON [PRIMARY]
---
CREATE TABLE [dbo].[Bed]
(
    [Id]    [int] IDENTITY (1,1) NOT NULL,
    [Name]  [nvarchar](80)       NOT NULL,
    [Width] [decimal](6, 2)      NULL,
    [Made]  [datetime]           NOT NULL
        CONSTRAINT [DF_Bed_Made] DEFAULT (getdate()),
    CONSTRAINT [PK_Bed] PRIMARY KEY CLUSTERED ([Id] ASC) WITH (PAD_INDEX = OFF, IGNORE_DUP_KEY = OFF) ON [PRIMARY]
) ON [PRIMARY]
===
create table #tmp (id int primary key, name varchar(20) collate Latin1_General_CI_AS not null default '')
---
create table #tmp
(
    id   int primary key,
    name varchar(20) collate Latin1_General_CI_AS not null default ''
)
===
create table season (id int primary key, since datetime2 generated always as row start not null, until datetime2 generated always as row end not null, period for system_time (since, until)) with (system_versioning = on)
---
create table season
(
    id    int primary key,
    since datetime2 generated always as row start not null,
    until datetime2 generated always as row end   not null,
    period for system_time (since, until)
) with (system_versioning = on)
`);

layouts('A table of Oracle', { dialect: 'oracle' }, `
create table plant (id number generated always as identity primary key, bed_id number not null references bed (id) on delete cascade, name varchar2(80 char) default 'x' not null) tablespace users
---
create table plant
(
    id     number generated always as identity primary key,
    bed_id number                        not null references bed (id) on delete cascade,
    name   varchar2(80 char) default 'x' not null
) tablespace users
===
create table sale (id number, sold date) partition by range (sold) (partition p1 values less than (date '2021-01-01'), partition p2 values less than (maxvalue) tablespace fast)
---
create table sale
(
    id   number,
    sold date
) partition by range (sold)
(
    partition p1 values less than (date '2021-01-01'),
    partition p2 values less than (maxvalue) tablespace fast
)
===
create table plant (id number) storage (initial 64K next 1M minextents 1)
---
create table plant
(
    id number
) storage
(
    initial
    64K
    next
    1M
    minextents
    1
)
===
create global temporary table tmp (id number, name varchar2(20)) on commit preserve rows
---
create global temporary table tmp
(
    id   number,
    name varchar2(20)
) on commit preserve rows
===
alter session set nls_date_format='YYYY-MM-DD'
---
alter session set nls_date_format='YYYY-MM-DD'
`);

layouts('Tables of SQLite', { dialect: 'sqlite' }, `
create table plant (id integer primary key autoincrement, name text not null collate nocase, bed_id references bed(id)) strict
---
create table plant
(
    id   integer primary key autoincrement,
    name text not null collate nocase,
    bed_id references bed (id)
) strict
===
create virtual table note using fts5(title, body)
---
create virtual table note using fts5
(
    title,
    body
)
===
create table plant (id integer, name text, primary key (id, name)) without rowid
---
create table plant
(
    id   integer,
    name text,
    primary key (id, name)
) without rowid
`);

layouts('The settings of the columns: all of them beside the name', { dialect: 'postgresql', options: { TABLE_TYPES_ALIGN: false } }, `
create table plant (id int primary key, bed_id bigint not null default 5, name text default 'x')
---
create table plant
(
    id int primary key,
    bed_id bigint not null default 5,
    name text              default 'x'
)
`);

layouts('The settings of the columns: the defaults stand beside the type', { dialect: 'postgresql', options: { TABLE_DEFAULTS_ALIGN: false } }, `
create table plant (id int primary key, bed_id bigint default 5 not null, name text not null default 'x')
---
create table plant
(
    id     int primary key,
    bed_id bigint default 5 not null,
    name   text             not null default 'x'
)
`);

layouts('The settings of the columns: NOT NULL stands beside the type', { dialect: 'postgresql', options: { TABLE_NULLABILITIES_ALIGN: false } }, `
create table plant (id int primary key, bed_id bigint default 5 not null, name text not null default 'x')
---
create table plant
(
    id     int primary key,
    bed_id bigint        default 5 not null,
    name   text not null default 'x'
)
`);

layouts('The settings of a constraint: its name, its columns, the other table and what happens there on lines of their own', { dialect: 'postgresql', options: { CONSTRAINT_WRAP_1: true, CONSTRAINT_WRAP_2: true, CONSTRAINT_WRAP_3: true, CONSTRAINT_WRAP_4: true } }, `
create table plant (id int, bed_id int, constraint plant_bed foreign key (bed_id) references bed (id) on delete cascade on update set null deferrable, constraint plant_id check (id > 0))
---
create table plant
(
    id     int,
    bed_id int,
    constraint plant_bed
        foreign key (bed_id)
            references bed (id)
            on delete cascade
            on update set null
            deferrable,
    constraint plant_id
        check (id > 0)
)
`);

layouts('The settings of the options behind the parenthesis', { dialect: 'postgresql', options: { POST_OPT_WRAP_1: true, POST_OPT_WRAP_2: false } }, `
create table fast (a int) with (fillfactor = 70) tablespace space1
---
create table fast
(
    a int
)
    with (fillfactor = 70) tablespace space1
`);

layouts('The settings of the options behind the parenthesis, without an indent', { dialect: 'mysql', options: { POST_OPT_WRAP_1: true, POST_OPT_INDENT: false } }, `
create table fast (a int) engine = innodb default charset = utf8mb4
---
create table fast
(
    a int
)
engine = innodb
default charset = utf8mb4
`);

layouts('A short table stays on one line where the setting asks for it', { dialect: 'postgresql', options: { TABLE_COLLAPSE: true } }, `
create table pair (a int, b text)
---
create table pair (a int, b text)
===
create table bed (id bigint not null, name character varying(80) not null, width numeric(6, 2) default 1.5 not null, made timestamp not null)
---
create table bed
(
    id    bigint                    not null,
    name  character varying(80)     not null,
    width numeric(6, 2) default 1.5 not null,
    made  timestamp                 not null
)
`);

layouts('A constraint that is broken by hand', { dialect: 'postgresql' }, `
create table bed (width int check
(width > 0
and width < 9), height int check (height > 0
and height < 9))
---
create table bed
(
    width  int check
        (width > 0
            and width < 9),
    height int check (height > 0
        and height < 9)
)
===
create table bed (width int, constraint wide check
(width > 0
and width < 9))
---
create table bed
(
    width int,
    constraint wide check
        (width > 0
            and width < 9)
)
===
create table bed (id int primary key with (fillfactor=70), code int unique nulls not distinct)
---
create table bed
(
    id   int primary key with (fillfactor=70),
    code int unique nulls not distinct
)
===
create table plant (bed_id int, constraint plant_bed foreign key (bed_id)
references bed (id)
on delete cascade)
---
create table plant
(
    bed_id int,
    constraint plant_bed foreign key (bed_id)
        references bed (id)
        on delete cascade
)
`);

layouts('No empty line stays in a list of names or before the options', { dialect: 'postgresql' }, `
create table bed (id int,

code int, primary key (id,

code))

with (fillfactor = 70)
---
create table bed
(
    id   int,

    code int,
    primary key (id,
                 code)
)
    with (fillfactor = 70)
`);

layouts('Behind a table that may collapse the query goes on behind AS', { dialect: 'postgresql', options: { TABLE_COLLAPSE: true } }, `
create table tall as select id, name from plant where height > 3
---
create table tall as select id, name
                     from plant
                     where height > 3
===
create table tall as
select id from plant
---
create table tall as
select id
from plant
`);

layouts('A short table with options stays on its line', { dialect: 'mysql', options: { TABLE_COLLAPSE: true } }, `
create table bed (id int) engine = innodb auto_increment = 5
---
create table bed (id int) engine = innodb auto_increment = 5
`);

layouts('A long table has its lines also where short ones collapse', { dialect: 'postgresql', options: { TABLE_COLLAPSE: true } }, `
create table bed (first_name_of_the_gardener int, second_name_of_the_gardener int, colour_of_all_the_leaves int, colour_of_all_the_flowers int, season int)
---
create table bed
(
    first_name_of_the_gardener  int,
    second_name_of_the_gardener int,
    colour_of_all_the_leaves    int,
    colour_of_all_the_flowers   int,
    season                      int
)
`);

layouts('A constraint in the first element stands below that element', { dialect: 'postgresql', options: { TABLE_CONTENT: 1 } }, `
create table bed (id int constraint bed_key primary key, name text constraint named not null)
---
create table bed
(id   int
     constraint bed_key primary key,
 name text
     constraint named not null
)
`);
