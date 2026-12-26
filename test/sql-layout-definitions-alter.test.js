'use strict';

// The layout of ALTER TABLE in every dialect, and its settings.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('The changes of a table stand below it', { dialect: 'mysql' }, `
alter table bed add column height int not null default 0 after width, add index ix_height (height), drop column size, modify name varchar(80) not null
---
alter table bed
    add column height int not null default 0 after width,
    add index ix_height (height),
    drop column size,
    modify name varchar(80) not null
===
alter table bed change column name title varchar(100) not null
---
alter table bed
    change column name title varchar(100) not null
===
alter table bed convert to character set utf8mb4 collate utf8mb4_unicode_ci
---
alter table bed
    convert to character set utf8mb4 collate utf8mb4_unicode_ci
===
alter table bed rename to beds
---
alter table bed rename to beds
===
alter table sale add partition (partition p3 values less than (2030))
---
alter table sale
    add partition (partition p3 values less than (2030))
`);

layouts('ALTER TABLE of PostgreSQL', { dialect: 'postgresql' }, `
alter table bed add constraint bed_uq unique (name), add constraint bed_ck check (width > 0) not valid
---
alter table bed
    add constraint bed_uq unique (name),
    add constraint bed_ck check (width > 0) not valid
===
alter table bed alter column width set not null, alter column width set default 2
---
alter table bed
    alter column width set not null,
    alter column width set default 2
===
alter table only log attach partition log_2021 for values from (1) to (2)
---
alter table only log attach partition log_2021 for values from (1) to (2)
===
alter table bed add a int, attach partition b default
---
alter table bed
    add a int, attach partition b default
===
alter table bed rename a to b, add c int
---
alter table bed
    rename a to b, add c int
===
alter table bed add constraint c foreign key (a, b) references other (a, b) on delete set null on update cascade deferrable initially deferred
---
alter table bed
    add constraint c foreign key (a, b) references other (a, b) on delete set null on update cascade deferrable initially deferred
===
alter table bed set (fillfactor = 70)
---
alter table bed
    set (fillfactor = 70)
`);

layouts('ALTER TABLE of SQL Server', { dialect: 'sqlserver' }, `
ALTER TABLE [dbo].[Plant] WITH CHECK ADD CONSTRAINT [FK_Plant_Bed] FOREIGN KEY([BedId]) REFERENCES [dbo].[Bed] ([Id]) ON DELETE CASCADE
---
ALTER TABLE [dbo].[Plant]
    WITH CHECK ADD CONSTRAINT [FK_Plant_Bed] FOREIGN KEY ([BedId]) REFERENCES [dbo].[Bed] ([Id]) ON DELETE CASCADE
===
ALTER TABLE [dbo].[Plant] CHECK CONSTRAINT [FK_Plant_Bed]
---
ALTER TABLE [dbo].[Plant]
    CHECK CONSTRAINT [FK_Plant_Bed]
===
alter table bed drop constraint df_bed_made, column made
---
alter table bed
    drop constraint df_bed_made, column made
===
alter table bed set (lock_escalation = auto)
---
alter table bed
    set (lock_escalation = auto)
`);

layouts('ALTER TABLE of Oracle', { dialect: 'oracle' }, `
alter table plant add (depth number, colour varchar2(20))
---
alter table plant
    add (depth number, colour varchar2(20))
===
alter table plant add(depth number,colour varchar2(20))
---
alter table plant
    add(depth number,colour varchar2(20))
===
alter table plant modify (name varchar2(100), height number(6))
---
alter table plant
    modify (name varchar2(100), height number(6))
===
alter table plant drop (depth, colour)
---
alter table plant
    drop (depth, colour)
===
alter table plant enable constraint plant_fk
---
alter table plant
    enable constraint plant_fk
`);

layouts('A database that takes one change at a time leaves the others on the line', { dialect: 'h2' }, `
alter table plant add a int, b varchar(5)
---
alter table plant
    add a int, b varchar(5)
===
alter table plant drop column a, b
---
alter table plant
    drop column a, b
===
create table plant (a int, b int check a > 2)
---
create table plant
(
    a int,
    b int check a > 2
)
===
create linked table far ('org.h2.Driver', 'jdbc:h2:mem:x', 'sa', '', 'plant')
---
create linked table far
(
    'org.h2.Driver',
    'jdbc:h2:mem:x',
    'sa',
    '',
    'plant'
)
===
create alias twice as 'int twice(int a) { return a * 2; }'
---
create alias twice as
'int twice(int a) { return a * 2; }'
`);

layouts('The settings of ALTER TABLE: every element on a line, and nothing in columns', { dialect: 'mysql', options: { TABLE_ALTER_INSTRUCTION_WRAP: 0 } }, `
alter table bed add column height int not null, drop column size
---
alter table bed add column height int not null, drop column size
`);

layouts('The settings of ALTER TABLE: the elements stand below the word', { dialect: 'mysql', options: { TABLE_ALTER_ITEM_WRAP: 1 } }, `
alter table bed add column height int not null, drop column size
---
alter table bed
    add column
        height int not null,
    drop column size
`);

layouts('The settings of ALTER TABLE: no indent', { dialect: 'postgresql', options: { TABLE_ALTER_INSTRUCTION_INDENT: false } }, `
alter table bed add column height int not null, drop column size
---
alter table bed
add column height int not null,
drop column size
`);

layouts('In added columns NOT NULL has a column, and DEFAULT only where it stands before it', { dialect: 'mysql' }, `
alter table bed add column id int default 1, add column name varchar(20) not null default 'x'
---
alter table bed
    add column id   int default 1,
    add column name varchar(20) not null default 'x'
===
alter table bed add column id int not null default 1, add column name varchar(20) default 'x' not null, add column size int not null default 5
---
alter table bed
    add column id   int                     not null default 1,
    add column name varchar(20) default 'x' not null,
    add column size int                     not null default 5
===
alter table bed add column id int default 1 not null, add column name varchar(20) default 'x' not null
---
alter table bed
    add column id   int         default 1   not null,
    add column name varchar(20) default 'x' not null
`);

layouts('Without lines of their own the instructions stand below the first one where the text has a break', { dialect: 'postgresql', options: { TABLE_ALTER_INSTRUCTION_WRAP: 0 } }, `
alter table bed add a int,
add b int
---
alter table bed add a int,
                add b int
===
alter table bed add constraint c
primary key (a)
---
alter table bed add constraint c
    primary key (a)
===
alter table bed
add a int, drop column b
---
alter table bed
    add a int, drop column b
`);
