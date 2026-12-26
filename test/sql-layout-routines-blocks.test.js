'use strict';

// Statements in the blocks of MySQL and SQL Server: transactions, WHEN, long statements and those that share a line.

const assert = require('node:assert/strict');
const test = require('node:test');
const { layout } = require('../src/db/sql-layout');
const { layouts } = require('./helpers/sql-layout-cases');

layouts('MySQL: START TRANSACTION and COMMIT within a block', { dialect: 'mysql' }, `
create procedure rain() begin
start transaction;
set n = 1;

set n = 2;

commit;

set n = 3;

rollback;
end
---
create procedure rain()
begin
    start transaction;
    set n = 1;

    set n = 2;
    commit;

    set n = 3;

    rollback;
end
`);

layouts('MySQL: where the statements behind WHEN stand', { dialect: 'mysql' }, `
create procedure rain() begin
case kind when 1 then start transaction;
set n = 1;
commit;
set n = 2;
when 2 then set n = 1; start transaction; set n = 2; commit; set n = 3;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then start transaction;
        set n = 1;
        commit;
        set n = 2;
        when 2 then set n = 1;
        start transaction; set n = 2; commit; set n = 3;
        end case;
end
===
create procedure rain() begin
case kind when 1 then if n = 1 then
set n = 2;
elseif n = 2
and m = 1 then
set n = 3;
end if;
set m = 1;
when 2 then if n = 1
and m = 1 then
set n = 2;
end if;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then if n = 1 then
            set n = 2;
                    elseif n = 2
                        and m = 1 then
                        set n = 3;
                    end if;
                    set m = 1;
        when 2 then if n = 1
            and m = 1 then
            set n = 2;
        end if;
        end case;
end
===
create procedure rain() begin
case kind when 1 then while n < 5
and m = 1 do
set n = n + 1;
end while;
set m = 1;
else while n < 5 do
set n = n + 1;
end while;
start transaction;
set n = 1;
commit;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then while n < 5
            and m = 1
                        do
                            set n = n + 1;
                        end while;
                    set m = 1;
        else while n < 5
            do
                set n = n + 1;
            end while;
        start transaction;
        set n = 1;
        commit;
        end case;
end
===
create procedure rain() begin
case kind when 1 then set n = m
+ 1;
set m = 1;
when 2 then set n = 1,
m = 2;
set n = grow(
1);
when 3 then fetch beds
into n;
set m = 1;
when 4 then return n
+ 1;
set m = 1;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then set n = m
            + 1;
                    set m = 1;
        when 2 then set n = 1,
                        m = 2;
                    set n = grow(
                            1);
        when 3 then fetch beds
                        into n;
                    set m = 1;
        when 4 then return n
            + 1;
                    set m = 1;
        end case;
end
===
create procedure rain() begin
case kind when 1 then if plant_number = 10 then insert into plant_log (kind, bed) values (plant_number, name_of_the_bed); end if;
when 100000 then set plant_number = concat(name_of_the_plant, name_of_the_garden, name_of_the_bed, number_1);
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then if plant_number = 10 then
            insert into plant_log (kind, bed) values (plant_number, name_of_the_bed);
        end if;
        when 100000 then set plant_number = concat(name_of_the_plant, name_of_the_garden, name_of_the_bed, number_1);
        end case;
end
`);

layouts('MySQL: what begins a branch of IF shares its line or not', { dialect: 'mysql' }, `
create procedure rain() begin
if n = 1 then
call grow(1); set n = 2; set n = 3;
elseif n = 2 then
prepare q from t; execute q;
else
set n = 1; call grow(1);
end if;
call grow(1); set n = 2;
end
---
create procedure rain()
begin
    if n = 1 then
        call grow(1);
        set n = 2; set n = 3;
    elseif n = 2 then
        prepare q from t;
        execute q;
    else
        set n = 1; call grow(1);
    end if;
    call grow(1); set n = 2;
end
`);

layouts('MySQL: a statement that is alone too long for its line, and one that is not', { dialect: 'mysql' }, `
create procedure rain() begin
if n = 1 then if n = 1 then if n = 1 then if n = 1 then if n = 1 then if n = 1 then if n = 1 then if n = 1 then if n = 1 then
set height_now = height_before + coalesce(rain_in_litres, 0) + coalesce(sun, 1);
set height_now = height_before + rain_in_litres + sun_in_hours_of_the_day + 1;
end if; end if; end if; end if; end if; end if; end if; end if; end if;
end
---
create procedure rain()
begin
    if n = 1 then
        if n = 1 then
            if n = 1 then
                if n = 1 then
                    if n = 1 then
                        if n = 1 then
                            if n = 1 then
                                if n = 1 then
                                    if n = 1 then
                                        set height_now = height_before + coalesce(rain_in_litres, 0) + coalesce(sun, 1);
                                        set height_now = height_before + rain_in_litres + sun_in_hours_of_the_day + 1;
                                    end if;
                                end if;
                            end if;
                        end if;
                    end if;
                end if;
            end if;
        end if;
    end if;
end
`);

layouts('MySQL: a change that is too long for its place has a line for each clause, and only the next layout more', { dialect: 'mysql', isUnstable: true }, `
create procedure rain() begin
if n = 1 then
update plant set height = coalesce(height, 0) + 1, name = concat(name, 'x') where id = plant_id and bed = 12345;
update plant set height = coalesce(height, 0) + 1, name = concat(name, 'x') where id = plant_id and bed = 123456789;
update plant set height = coalesce(height, 0) + 1, name = concat(name, 'x') where id = plant_id and bed = 123456789012345;
end if;
end
---
create procedure rain()
begin
    if n = 1 then
        update plant set height = coalesce(height, 0) + 1, name = concat(name, 'x') where id = plant_id and bed = 12345;
        update plant
        set height = coalesce(height, 0) + 1, name = concat(name, 'x')
        where id = plant_id and bed = 123456789;
        update plant
        set height = coalesce(height, 0) + 1, name = concat(name, 'x')
        where id = plant_id and bed = 123456789012345;
    end if;
end
`);

layouts('SQL Server: a change that is too long for its place has a line for each clause, and only the next layout more', { dialect: 'sqlserver', isUnstable: true }, `
create procedure rain as
begin
update plant set height = coalesce(height, 0) + 1, name = concat(name, 'x') where id = @plant_id and bed = 1234;
update plant set height = coalesce(height, 0) + 1, name = concat(name, 'x') where id = @plant_id and bed = 1234567890123;
end
---
create procedure rain as
begin
    update plant set height = coalesce(height, 0) + 1, name = concat(name, 'x') where id = @plant_id and bed = 1234;
    update plant
    set height = coalesce(height, 0) + 1, name = concat(name, 'x')
    where id = @plant_id and bed = 1234567890123;
end
`);

layouts('SQL Server: transactions, and semicolons that begin a line', { dialect: 'sqlserver' }, `
create procedure rain as
begin
begin tran

set @n = 1

commit

set @n = 2
end
---
create procedure rain as
begin
    begin tran
        set @n = 1
    commit

    set @n = 2
end
===
create procedure rain as
begin
set @n = 1
;with beds as (select 1 as id) select id from beds;
set @a+=1;
set @a = 1
;throw 50000, 'no', 1;
end
---
create procedure rain as
begin
    set @n = 1;with beds as (select 1 as id) select id from beds;
    set @a+=1;
    set @a = 1;throw 50000, 'no', 1;
end
===
create procedure rain as
begin
if @n = 1
set @n = 2

if @n = 2 begin
set @n = 3
end
/* one */ set @n = 4;
end
---
create procedure rain as
begin
    if @n = 1
        set @n = 2

    if @n = 2
        begin
            set @n = 3
        end
/* one */ set @n = 4;
end
===
alter trigger tr on plant after insert as
begin
set nocount on;
if @@rowcount = 0 return;
end
---
alter trigger tr on plant after insert as
    begin
        set nocount on;
        if @@rowcount = 0 return;
    end
`);

layouts('A dump of MySQL: a statement between the signs for a version', { dialect: 'mysql' }, `
/*!50003 set n = 1 */;/*!50003 set n = 2 */;
---
/*!50003 set n = 1 */;
/*!50003 set n = 2 */;
===
-- one
-- two
/*!50003 set n = 1 */;
---
-- one
-- two
/*!50003 set n = 1 */;
===
/*!50003
set n = 1
*/
;
/*!50003
create procedure rain()
begin
set n = 1;
end
*/;
/*!50003
create table bed (id int)
*/;
/*!50003
select 1
from bed
*/;
---
/*!50003
    set n = 1
    */
;
/*!50003
create procedure rain()
begin
    set n = 1;
end
    */;
/*!50003
    create table bed
(
    id int
)
    */;
/*!50003
select 1
from bed
*/;
`);

layouts('MySQL: a transaction behind the first statement of WHEN', { dialect: 'mysql' }, `
create procedure rain() begin
case kind when 1 then case bed when 1 then set n = 1; end case;
start transaction;
set n = 2;
commit;
when 2 then while n < 5 do set n = n + 1; end while;
start transaction;
set n = 2;
commit;
set m = 1;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then case bed when 1 then set n = 1; end case;
        start transaction;
        set n = 2;
        commit;
        when 2 then while n < 5
                        do
                            set n = n + 1;
                        end while;
        start transaction;
        set n = 2;
        commit;
                    set m = 1;
        end case;
end
`);

layouts('MySQL: INTO OUTFILE', { dialect: 'mysql' }, `
select name
into outfile '/tmp/plant.csv'
fields terminated by ','
lines terminated by ';'
from plant;
---
select name
into outfile '/tmp/plant.csv'
    fields terminated by ','
    lines terminated by ';'
from plant;
===
create procedure rain() begin
select name from plant into outfile '/tmp/plant.csv' fields terminated by ','
lines terminated by ';';
select count(*)
into n
from plant;
end
---
create procedure rain()
begin
    select name
    from plant
    into outfile '/tmp/plant.csv' fields terminated by ','
        lines terminated by ';';
    select count(*)
    into n
    from plant;
end
`);

layouts('MySQL: how much place there is in the one statement behind WHEN', { dialect: 'mysql' }, `
create procedure rain() begin
case kind when 1 then loop
if plant_number is not null and bed_number is not null then set plant_name = concat(first_name, ' ', bed_name); end if;
end loop;
when 2 then loop
if plant_number is not null and bed_number is not null then set plant_name = concat(first_name, ' ', bed_name); end if;
end loop;
set n = 1;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then loop
            if plant_number is not null and bed_number is not null then
                set plant_name = concat(first_name, ' ', bed_name);
            end if;
        end loop;
        when 2 then loop
                        if plant_number is not null and bed_number is not null then
                            set plant_name = concat(first_name, ' ', bed_name);
                        end if;
                    end loop;
                    set n = 1;
        end case;
end
===
create procedure rain() begin
case kind when 1 then begin
if plant_number is not null and bed_number is not null then set plant_name = concat(first_name, ' ', bed_name); end if;
end;
end case;
end
---
create procedure rain()
begin
    case kind
        when 1 then begin
            if plant_number is not null and bed_number is not null then
                set plant_name = concat(first_name, ' ', bed_name);
            end if;
        end;
        end case;
end
`);

layouts('MySQL: the label behind END counts from the loop', { dialect: 'mysql' }, `
create procedure rain() begin
day: while n < 5 do
set n = n + 1;
end while
day;
night: loop
set n=1;
end loop
night;
end
---
create procedure rain()
begin
    day:
    while n < 5
        do
            set n = n + 1;
        end while
        day;
    night:
    loop
        set n = 1;
    end loop
        night;
end
`);

layouts('MySQL: a statement behind a transaction, where one of several lines stands before it', { dialect: 'mysql' }, `
create procedure rain() begin
if n = 1 then
set n=2;
end if;
start transaction;
delete from bed;
commit; call flower(1);
set n=3;
end
---
create procedure rain()
begin
    if n = 1 then
        set n = 2;
    end if;
    start transaction;
    delete from bed;
    commit;
    call flower(1);
    set n = 3;
end
===
create procedure rain() begin
if n = 1 then
set n=2;
end if;
set n=4;
start transaction;
delete from bed;
commit; call flower(1);
set n=3;
end
---
create procedure rain()
begin
    if n = 1 then
        set n = 2;
    end if;
    set n = 4;
    start transaction;
    delete from bed;
    commit; call flower(1);
    set n = 3;
end
===
create procedure rain() begin
if n = 1 then
call flower(1);
start transaction;
delete from bed;
commit; set n=3;
end if;
end
---
create procedure rain()
begin
    if n = 1 then
        call flower(1);
        start transaction;
        delete from bed;
        commit; set n = 3;
    end if;
end
`);

layouts('SQL Server: a statement behind a transaction, where one of several lines stands before it', { dialect: 'sqlserver' }, `
create procedure rain as
begin
while @n = 1
set @n=2
begin tran
delete from bed
commit set @n=3
set @n=4
end
---
create procedure rain as
begin
    while @n = 1
        set @n = 2
    begin tran
        delete from bed
    commit
    set @n = 3
    set @n = 4
end
`);

layouts('MySQL: a statement of many short parts has several lines although it fits', { dialect: 'mysql' }, `
create procedure rain() begin
insert into bed (id, name, kind) values (f(1), f(2), f(3), f(4), f(5), 'a bed for roses, for tulips and for the others');
insert into bed (id, name, kind) values (f(1), f(2), f(3), f(4), f(5), 'a bed for roses, tulips and others');
end
---
create procedure rain()
begin
    insert into bed (id, name, kind)
    values (f(1), f(2), f(3), f(4), f(5), 'a bed for roses, for tulips and for the others');
    insert into bed (id, name, kind) values (f(1), f(2), f(3), f(4), f(5), 'a bed for roses, tulips and others');
end
===
create procedure rain() begin
select id, name, kind, bed_height, bed_width, colour, price_paid, owner_name from bed;
select id, name, kind, bed_height, bed_width, bed_colour, price_paid from bed where id = 1;
end
---
create procedure rain()
begin
    select id,
           name,
           kind,
           bed_height,
           bed_width,
           colour,
           price_paid,
           owner_name
    from bed;
    select id, name, kind, bed_height, bed_width, bed_colour, price_paid from bed where id = 1;
end
`);

layouts('MySQL: blank lines within a statement fall away before a condition, a value and the query of a cursor', { dialect: 'mysql' }, `
create procedure rain() begin
declare c cursor for

select id

from bed;
if

n = 1

then

set n =

n + 1;

end if;
case n
when 1 then set m=1;

end case;
end
---
create procedure rain()
begin
    declare c cursor for
        select id

        from bed;
    if
        n = 1
    then

        set n =
                n + 1;

    end if;
    case n
        when 1 then set m = 1;

        end case;
end
===
create function rain(n int)

returns int

deterministic
return n
---
create function rain(n int)
    returns int

    deterministic
    return n
===
create trigger rain before insert on bed for each row

set n=1
---
create trigger rain
    before insert
    on bed
    for each row
    set n = 1
`);

layouts('SQL Server: blank lines behind a condition fall away, but not behind a comment', { dialect: 'sqlserver' }, `
create procedure rain
@n int,

@m int as
begin
if @n = 1

set @n=2

else

set @n=3
while @n < 5 -- days

set @n=4
exec flower

@a = 1,

@b = 2
end
---
create procedure rain @n int,
                      @m int as
begin
    if @n = 1
        set @n = 2

    else

        set @n = 3
    while @n < 5 -- days

        set @n = 4
    exec flower
         @a = 1,
         @b = 2
end
===
declare

@n int,

@m int
---
declare

    @n int,
    @m int
===
create function rain(@n int)

returns int

as
begin
declare

@m int,

@k int
return 1
end
---
create function rain(@n int)
    returns int
as
begin
    declare
        @m int,

        @k int
    return 1
end
`);

// Asked from the original: what the first statement of a block has, the others get, and a column is only one of the chosen lines. The chosen part stands between « and ».
const RANGES = [
  ['mysql', 'create procedure rain()\nbegin\n  set n = 1;\nset m=1;\n«set k=1;»\nend', 'create procedure rain()\nbegin\n  set n = 1;\nset m=1;\n  set k = 1;\nend'],
  ['mysql', 'create procedure rain()\nbegin\n  declare n int;\n\n«-- one\nset n=1; set m=2;»\n  set k=1;\nend', 'create procedure rain()\nbegin\n  declare n int;\n\n-- one\n  set n = 1; set m = 2;\n  set k=1;\nend'],
  ['mysql', 'create procedure rain()\nbegin set n=1;\n«set m=2;»\nend', 'create procedure rain()\nbegin set n=1;\nset m = 2;\nend'],
  ['mysql', 'create procedure rain()\nbegin\n   if n = 1 then\n«set n=2;»\nset m=1;\nend if;\nend', 'create procedure rain()\nbegin\n   if n = 1 then\n       set n = 2;\nset m=1;\nend if;\nend'],
  ['mysql', 'create procedure rain()\nbegin\n  if n = 1 then set m=1;\n«if m=2 then\nset n=1;\nend if;»\nend if;\nend', 'create procedure rain()\nbegin\n  if n = 1 then set m=1;\n  if m = 2 then\n      set n = 1;\n  end if;\nend if;\nend'],
  ['mysql', 'create procedure rain()\nbegin\n  while n < 5 do\n«set n=n+1;»\nend while;\n  while n < 5 do\n    set n = 1;\n    set m = 2;\n  end while;\nend', 'create procedure rain()\nbegin\n  while n < 5 do\n          set n = n + 1;\nend while;\n  while n < 5 do\n    set n = 1;\n    set m = 2;\n  end while;\nend'],
  ['mysql', 'create procedure rain()\nbegin\n  while n < 5\n  do\n    set n = 1;\n«end while;»\nend', 'create procedure rain()\nbegin\n  while n < 5\n  do\n    set n = 1;\n      end while;\nend'],
  ['mysql', 'create procedure rain()\nbegin\n  case kind\n    when 1 then set n = 1;\n«when 2 then set m=1;»\n  end case;\nend', 'create procedure rain()\nbegin\n  case kind\n    when 1 then set n = 1;\n    when 2 then set m = 1;\n  end case;\nend'],
  ['mysql', 'create procedure rain()\nbegin\n    update plant\n    set height       = 1,\n«            bed = 2,»\n        name_of_bed  = \'x\'\n    where id = 3;\nend', 'create procedure rain()\nbegin\n    update plant\n    set height       = 1,\n        bed = 2,\n        name_of_bed  = \'x\'\n    where id = 3;\nend'],
  ['sqlserver', 'create procedure rain as\nbegin\n\tif @n = 1\n\t\tbegin\n«set @n=2;»\n\t\tend\nend', 'create procedure rain as\nbegin\n\tif @n = 1\n\t\tbegin\n            set @n = 2;\n\t\tend\nend'],
  ['sqlserver', 'create procedure rain as\nbegin\n  begin tran\n  set @n = 1\n«commit»\nend', 'create procedure rain as\nbegin\n  begin tran\n  set @n = 1\n  commit\nend'],
  ['sqlserver', 'create procedure rain as\n  set @n = 1;\nset @m = 1;\n«select id\nfrom plant\nwhere bed=1;»', 'create procedure rain as\n  set @n = 1;\nset @m = 1;\nselect id\nfrom plant\nwhere bed = 1;'],
  ['sqlserver', 'create table bed\n(\n    id     int,\n«  kind int,»\n    height decimal(5, 2)\n)', 'create table bed\n(\n    id     int,\n    kind int,\n    height decimal(5, 2)\n)'],
  ['mysql', '  select 1;\nselect 2;\n«select id from plant where bed=1;\ncreate procedure rain()\nbegin\nset n=1;\nend;»\n    select 3;', '  select 1;\nselect 2;\n  select id\n  from plant\n  where bed = 1;\n  create procedure rain()\n  begin\n      set n = 1;\n  end;\n    select 3;'],
  ['mysql', '  -- plants\nselect 1;\n«select 2;»', '  -- plants\nselect 1;\n  select 2;'],
  ['sqlserver', '  set @n = 1;\ngo\nset @n = 1;\n«set @n=2;»', '  set @n = 1;\ngo\nset @n = 1;\nset @n = 2;'],
  ['sqlserver', 'set @n = 1;\ngo\n   set @n = 1;\n«select id\nfrom plant;»', 'set @n = 1;\ngo\n   set @n = 1;\n   select id\n   from plant;'],
  ['oracle', '\tselect 1 from dual;\n/\n«begin\nn := 1;\nend;»\n/', '\tselect 1 from dual;\n/\n    begin\n        n := 1;\n    end;\n/']
];
test('A chosen range: a statement goes on in the column of the first one of its block, and the lines around it do not change', () => {
  for (const [dialect, marked, expected] of RANGES) { const from = marked.indexOf('«'), to = marked.indexOf('»') - 1; assert.equal(layout(marked.replace(/[«»]/gu, ''), { dialect, from, to }).text, expected); }
});
