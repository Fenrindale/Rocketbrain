'use strict';

// Statements that neither ask for rows nor change them.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('SET, COPY and the like', { dialect: 'postgresql' }, `
set search_path = garden, public
---
set search_path = garden, public
===
set local search_path to garden
---
set local search_path to garden
===
copy plant (id, name) from '/tmp/plant.csv' with (format csv, header true)
---
copy plant (id, name) from '/tmp/plant.csv' with (format csv, header true)
===
copy (select id, name from plant where id > 5) to stdout with csv header
---
copy (select id, name
      from plant
      where id > 5) to stdout with csv header
===
truncate table plant, bed restart identity cascade
---
truncate table plant, bed restart identity cascade
===
call grow(1, 'oak')
---
call grow(1, 'oak')
===
explain (analyze, buffers) select id from plant where id = 1
---
explain (analyze, buffers)
select id
from plant
where id = 1
===
prepare q (int) as select * from plant where id = $1
---
prepare q (int) as select *
                   from plant
                   where id = $1
===
execute q (1)
---
execute q (1)
===
begin; savepoint sp; rollback to savepoint sp; commit
---
begin;
savepoint sp;
rollback to savepoint sp;
commit
`);

layouts('LOAD DATA, SET and TABLE of MySQL', { dialect: 'mysql' }, `
load data local infile '/tmp/plant.csv' into table plant fields terminated by ',' enclosed by '"' lines terminated by ';' ignore 1 lines (id, name)
---
load data local infile '/tmp/plant.csv' into table plant fields terminated by ',' enclosed by '"' lines terminated by ';' ignore 1 lines (id, name)
===
set @a = 1, @b = 'x'
---
set @a = 1, @b = 'x'
===
set names utf8mb4
---
set names utf8mb4
===
table plant order by id limit 1
---
table plant order by id limit 1
===
table
plant
---
table
    plant
===
call grow(1,
2)
---
call grow(1,
          2)
`);

layouts('SET with line breaks', { dialect: 'h2' }, `
set
x
=
1
---
set
    x
        =
        1
===
set x =
1
---
set x =
    1
`);

layouts('SET, EXEC and PRINT of SQL Server', { dialect: 'sqlserver' }, `
set @a = 1
---
set @a = 1
===
exec grow 1, @b = 2
---
exec grow 1, @b = 2
===
exec @r = grow 1
---
exec @r = grow 1
===
print 'x'
---
print 'x'
===
dbcc checkident ('plant', reseed, 0)
---
dbcc checkident ('plant', reseed, 0)
===
set identity_insert plant on
---
set identity_insert plant on
`);

layouts('CALL with a variable for the answer', { dialect: 'oracle' }, `
call grow(1) into :x
---
call grow(1) into :x
`);

layouts('DROP USER', { dialect: 'mysql' }, `
drop user if exists 'solo'@'%'
---
drop user if exists 'solo'@'%'
`);
layouts('The blanks in COPY and VACUUM', { dialect: 'postgresql' }, `
copy plant(id,name) from 'x' with(format csv,header true)
---
copy plant (id, name) from 'x' with (format csv,header true)
===
copy(select id from plant) to 'x'(format csv, header)
---
copy (select id
      from plant) to 'x'(format csv, header)
===
vacuum(full,analyze) plant(id,name)
---
vacuum (full, analyze) plant (id, name)
===
analyze plant(id)
---
analyze plant (id)
===
execute p(1,2)
---
execute p(1,2)
===
import foreign schema s limit to(plant) from server x into y
---
import foreign schema s limit to (plant) from server x into y
`);
layouts('Commands of H2', { dialect: 'h2' }, `
runscript from 'plant.sql' compression zip
---
runscript from 'plant.sql' compression zip
===
script nodata
to 'plant.sql'
---
script nodata
    to 'plant.sql'
===
help select
---
help select
`);
