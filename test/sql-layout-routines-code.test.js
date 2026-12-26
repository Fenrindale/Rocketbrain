'use strict';

// More of the routines of PostgreSQL and Oracle: texts as they stand in migrations and packages, and what the settings of the tab Code make of them.

const assert = require('node:assert/strict');
const test = require('node:test');
const { layout } = require('../src/db/sql-layout');
const { layouts } = require('./helpers/sql-layout-cases');

layouts('Commas at both ends of the lines of parameters', { dialect: 'postgresql' }, `
create function crop(a int,
 b int
, c int) returns int language sql return 1
---
create function crop(a int,
                     b int
    , c int) returns int
    language sql
return 1
===
create function crop(
 a int
,
 b int
) returns int language sql return 1
---
create function crop(
    a int
    ,
    b int
) returns int
    language sql
return 1
===
create function crop(a int
, b int
,
 c int) returns int language sql return 1
---
create function crop(a int
, b int
,
    c int) returns int
    language sql
return 1
===
create function crop(
 a int
, b int,
 c int
, d int) returns int language sql return 1
---
create function crop(
    a int
, b int,
    c int
, d int) returns int
    language sql
return 1
===
create function crop(a int
, b
 int
, c int default
 1) returns int language sql return 1
---
create function crop(a int
, b
        int
, c int default
        1) returns int
    language sql
return 1
`);

layouts('A line for each parameter, whatever stands beside the commas', { dialect: 'postgresql', options: { ROUTINE_ARG_WRAP: 1 } }, `
create function crop(a int,
 b int
, c int) returns int language sql return 1
---
create function crop(a int,
                     b int,
                     c int) returns int
    language sql
return 1
===
create function crop(a int
,
 b int, c int
) returns int language sql return 1
---
create function crop(a int,
                     b int,
                     c int
) returns int
    language sql
return 1
===
create function crop(a int
, b int
,
 c int) returns int language sql return 1
---
create function crop(a int
, b int
, c int) returns int
    language sql
return 1
`);

layouts('Types and lone commas in the parameters of Oracle', { dialect: 'oracle' }, `
create or replace procedure sow(
 p_bed
 bed.id%type
,
 p_seed
 number
) is begin null; end;
---
create or replace procedure sow(
    p_bed
        bed.id%type
    ,
    p_seed
        number
) is
begin
    null;
end;
===
create or replace procedure sow(p_bed
 in number
, p_seed
 in
 number) is begin null; end;
---
create or replace procedure sow(p_bed
    in number
, p_seed
        in
        number) is
begin
    null;
end;
===
create or replace procedure sow(p_bed in
 number
, p_seed number
, p_note varchar2) is begin null; end;
---
create or replace procedure sow(p_bed in
    number
, p_seed number
, p_note varchar2) is
begin
    null;
end;
`);

layouts('A query in the first DECLARE of PostgreSQL', { dialect: 'postgresql' }, `
do $$ declare
 beds int := (select count(*) from bed);
 many boolean := exists (select 1 from bed where size > 3);
 begin null; end $$
---
do
$$
    declare
        beds int     := (select count(*)
                         from bed);
        many boolean := exists (select 1
                                from bed
                                where size > 3);
    begin
        null;
    end
$$
===
do $$ declare beds int := coalesce((select max(width) from bed), 1); begin null; end $$
---
do
$$
    declare
        beds int := coalesce((select max(width)
                              from bed), 1);
    begin
        null;
    end
$$
===
do $$ begin declare beds int := (select count(*) from bed); begin null; end; end $$
---
do
$$
    begin
        declare
            beds int := (select count(*) from bed);
        begin
            null;
        end;
    end
$$
`);

layouts('Values behind := and DEFAULT in one column', { dialect: 'oracle', options: { IMP_DECLARE_ALIGN_DEFAULT: true } }, `
declare
 beds number := 1;
 seeds number(10, 2) default 20;
 note varchar2(20);
 c_most constant pls_integer := 3;
begin
 null;
end;
---
declare
    beds            number      :=        1;
    seeds           number(10, 2) default 20;
    note            varchar2(20);
    c_most constant pls_integer :=        3;
begin
    null;
end;
`);

layouts('IF on one line and ELSE beside the statement before it', { dialect: 'postgresql', options: { IMP_IF_THEN_WRAP_ELSE: false } }, `
do $$ begin if a then b := 1; else b := 2; end if; end $$
---
do
$$
    begin
        if a then b := 1; else b := 2; end if;
    end
$$
===
do $$ begin
 if a then
 b := 1;
 elsif c then
 b := 3;
 else
 b := 2;
 end if;
 end $$
---
do
$$
    begin
        if a then
            b := 1;
        elsif c then
            b := 3;
        else
            b := 2;
        end if;
    end
$$
`);

layouts('Dense text', { dialect: 'oracle' }, `
begin a:=1;b:=2; if a=1 then b:=3; end if; end;
---
begin
    a := 1; b := 2; if a = 1 then b := 3; end if;
end;
===
begin if a=1 then b:=3;c:=4; end if; loop exit when a>3; a:=a+1; end loop; end;
---
begin
    if a = 1 then b := 3;c := 4; end if;
    loop
        exit when a > 3; a := a + 1;
    end loop;
end;
===
begin case a when 1 then b:=1; when 2 then b:=2; else null; end case; end;
---
begin
    case a when 1 then b := 1; when 2 then b := 2; else null; end case;
end;
`);

layouts('Names of statements that are calls', { dialect: 'oracle' }, `
begin add(1); if b then add(2); end if; end;
---
begin
    add(1); if b then add(2); end if;
end;
===
begin if updating('SIZE') then null; end if; end;
---
begin
    if updating('SIZE') then null; end if;
end;
===
create or replace trigger bed_bu before update on bed for each row begin if updating('SIZE') or updating then null; end if; end;
---
create or replace trigger bed_bu
    before update
    on bed
    for each row
begin
    if updating ('SIZE') or updating then null; end if;
end;
===
begin open_bed; commit_all(1); return_seed(2); end;
---
begin
    open_bed; commit_all(1); return_seed(2);
end;
`);

layouts('Labels', { dialect: 'oracle' }, `
begin <<row_loop>>
 for i in 1 .. 2 loop null; end loop row_loop; end;
---
begin
    <<row_loop>>
    for i in 1 .. 2
        loop
            null;
        end loop row_loop;
end;
===
begin
 <<again>>
 sow(1);
 if a then goto again; end if;
end;
---
begin
    <<again>>
        sow(1);
    if a then goto again; end if;
end;
`);

layouts('INTO behind the columns of RETURNING', { dialect: 'oracle' }, `
begin insert into bed (size) values (1) returning id
 into l_id; end;
---
begin
    insert into bed (size)
    values (1)
    returning id
        into l_id;
end;
===
begin insert into bed (size) values (1) returning id, width
 into l_id, l_width; end;
---
begin
    insert into bed (size)
    values (1)
    returning id, width
    into l_id, l_width;
end;
===
begin insert into bed (size) values (1) returning id -- the new one
 into l_id; end;
---
begin
    insert into bed (size)
    values (1)
    returning id -- the new one
    into l_id;
end;
===
begin
 delete from bed where width = 0
 returning id, -- first
 width -- last
 into l_id, l_size;
end;
---
begin
    delete
    from bed
    where width = 0
    returning id, -- first
        width -- last
    into l_id, l_size;
end;
===
begin insert into bed (size) values (1) returning id -- all
 bulk collect into l_ids; end;
---
begin
    insert into bed (size)
    values (1)
    returning id -- all
        bulk collect into l_ids;
end;
`);

layouts('Rows of a record', { dialect: 'oracle' }, `
begin insert into bed values l_bed; insert into bed values l_beds(i); end;
---
begin
    insert into bed values l_bed; insert into bed values l_beds(i);
end;
===
begin
 forall i in 1 .. l_beds.count
 insert into bed values l_beds(i);
end;
---
begin
    forall i in 1 .. l_beds.count
        insert into bed values l_beds(i);
end;
===
begin forall i in 1 .. l_beds.count save exceptions update bed set size = l_sizes(i) where id = l_ids(i); end;
---
begin
    forall i in 1 .. l_beds.count save exceptions update bed set size = l_sizes(i) where id = l_ids(i);
end;
===
begin update bed set row = l_bed where id = l_bed.id; end;
---
begin
    update bed set row = l_bed where id = l_bed.id;
end;
`);

layouts('A line for each clause of INSERT where its parentheses move', { dialect: 'postgresql', options: { INSERT_OPENING: 3 } }, `
do $$ begin insert into bed (id, size) values (1, 2); update bed set size = 1; end $$
---
do
$$
    begin
        insert into bed
        (id, size)
        values
            (1, 2);
        update bed set size = 1;
    end
$$
`);

layouts('A line for each clause of INSERT with a line for each column', { dialect: 'oracle', options: { INSERT_EL_WRAP: 1 } }, `
begin insert into bed (id, size_m) values (1, 2); insert into bed (id) values (1); end;
---
begin
    insert into bed (id,
                     size_m)
    values (1,
            2);
    insert into bed (id) values (1);
end;
`);

layouts('Queries in parentheses whose content moves', { dialect: 'oracle', options: { SUBQUERY_CONTENT: 2 } }, `
begin if exists (select 1 from bed) then null; end if; update bed set size = (select 1 from dual); end;
---
begin
    if exists (
        select 1
        from bed) then
        null;
    end if;
    update bed
    set size = (
        select 1
        from dual);
end;
===
begin insert into bed select id from old_bed; end;
---
begin
    insert into bed select id from old_bed;
end;
`);

layouts('The body beside its quotes', { dialect: 'postgresql', options: { ROUTINE_PG_R_QUOTE_WRAP_BEFORE: false } }, `
create function crop() returns int as $$ begin return 1; end $$ language plpgsql
---
create function crop() returns int as
$$
begin
    return 1;
end $$ language plpgsql
===
create function crop() returns int as $$ begin return 1; end;$$ language plpgsql
---
create function crop() returns int as
$$
begin
    return 1;
end;$$ language plpgsql
===
create function crop() returns int as $$ begin return 1; end; -- done
$$ language plpgsql
---
create function crop() returns int as
$$
begin
    return 1;
end; -- done
$$ language plpgsql
===
create function crop() returns bigint as $$ select count(*)$$ language sql
---
create function crop() returns bigint as
$$
select count(*)$$ language sql
`);

layouts('The body behind its quotes', { dialect: 'postgresql', options: { ROUTINE_PG_L_QUOTE_WRAP_AFTER: false } }, `
create function crop() returns int as $$ begin return 1; end $$ language plpgsql
---
create function crop() returns int as
$$ begin
    return 1;
end
$$ language plpgsql
===
do $$ begin null; end $$
---
do
$$ begin
    null;
end
$$
`);

layouts('Comments before a block', { dialect: 'postgresql' }, `
do $$
-- first
-- second
begin
 null;
end $$
---
do
$$
-- first
-- second
    begin
        null;
    end
$$
===
create function crop() returns int as $$
-- first
-- second
begin
 return 1;
end $$ language plpgsql
---
create function crop() returns int as
$$
    -- first
-- second
begin
    return 1;
end
$$ language plpgsql
===
do $$
/* first */
declare
 a int;
begin
 null;
end $$
---
do
$$
/* first */
    declare
        a int;
    begin
        null;
    end
$$
`);

layouts('Comments beside statements', { dialect: 'oracle' }, `
begin
 a := 1; -- one
 b := 2; -- two
 -- three
 c := 3;
end;
---
begin
    a := 1; -- one
    b := 2;
    -- two
    -- three
    c := 3;
end;
===
begin
 if a then -- why
 b := 1;
 else -- why not
 b := 2;
 end if; -- done
end;
---
begin
    if a then -- why
        b := 1;
    else -- why not
        b := 2;
    end if; -- done
end;
===
begin
 loop -- again
 exit when a; -- enough
 end loop; -- done
end; -- all
---
begin
    loop
        -- again
        exit when a; -- enough
    end loop; -- done
end; -- all
===
declare
 a number; -- one
 b_long varchar2(20); -- two
 /* three */
 c date;
begin
 null;
end;
---
declare
    a      number; -- one
    b_long varchar2(20); -- two
    /* three */
    c      date;
begin
    null;
end;
`);

layouts('Loops on one line', { dialect: 'oracle', options: { IMP_LOOP_COLLAPSE: true } }, `
begin for i in 1 .. 2 loop sow(i); end loop; while a loop a := f(a);b := 1; end loop; loop exit; end loop; end;
---
begin
    for i in 1 .. 2 loop sow(i); end loop; while a loop a := f(a); b := 1; end loop; loop exit; end loop;
end;
`);

layouts('Cursors with parameters', { dialect: 'postgresql' }, `
do $$ declare c cursor (p_id int, p_size int) for select id from bed where id = p_id; begin open c(1, 2); open c(p_id := 1, p_size := 2); close c; end $$
---
do
$$
    declare
        c cursor (p_id int, p_size int) for select id
                                            from bed
                                            where id = p_id;
    begin
        open c(1, 2); open c(p_id := 1, p_size := 2); close c;
    end
$$
===
do $$ declare c scroll cursor for select id, size from bed for update; r record; begin for r in c loop update bed set size = 1 where current of c; end loop; end $$
---
do
$$
    declare
        c scroll cursor for select id, size
                            from bed for update; r record;
    begin
        for r in c
            loop
                update bed set size = 1 where current of c;
            end loop;
    end
$$
`);

layouts('Cursors with parameters in Oracle', { dialect: 'oracle' }, `
declare cursor c(p_id number, p_size number default 1) is select id from bed where id = p_id; r c%rowtype; begin open c(1, 2); fetch c into r; close c; end;
---
declare
    cursor c(p_id number, p_size number default 1) is select id
                                                      from bed
                                                      where id = p_id; r c%rowtype;
begin
    open c(1, 2); fetch c into r; close c;
end;
===
declare
 cursor c return bed%rowtype;
 cursor d(p_id
 number) is
 select id from bed;
begin null; end;
---
declare
    cursor c return bed%rowtype;
    cursor d(p_id
        number) is
        select id
        from bed;
begin
    null;
end;
`);

layouts('A query of a routine is measured like a statement', { dialect: 'postgresql' }, `
create function crop() returns setof bed as $$ select id, size, note, owner from bed where size > 1 order by id $$ language sql
---
create function crop() returns setof bed as
$$
select id, size, note, owner
from bed
where size > 1
order by id
$$ language sql
===
create function crop(p_id int) returns setof bed as $$ begin return query select id, size from bed where id = p_id; end $$ language plpgsql
---
create function crop(p_id int) returns setof bed as
$$
begin
    return query select id, size from bed where id = p_id;
end
$$ language plpgsql
`);

layouts('Text of a routine without its language', { dialect: 'postgresql' }, `
create function crop() returns int as $$ declare a int; begin return a; end $$
---
create function crop() returns int as
$$
declare
    a int;
begin
    return a;
end
$$
===
create function crop() returns int as $$ <<one>> begin return 1; end $$
---
create function crop() returns int as
$$
<<one>>
begin
    return 1;
end
$$
===
create function crop() returns int as $$ select 1 $$
---
create function crop() returns int as
$$ select 1 $$
`);

layouts('A function whose name is a word of PostgreSQL', { dialect: 'postgresql' }, `
do $$ begin perform is(a, 1); a := is(b, 'x'); end $$
---
do
$$
    begin
        perform is(a, 1); a := is(b, 'x');
    end
$$
`);

layouts('Dynamic statements', { dialect: 'oracle' }, `
begin execute immediate 'select a from t where b = :1' into l_a using l_b; execute immediate l_text using in 1, out l_b returning into l_c; end;
---
begin
    execute immediate 'select a from t where b = :1' into l_a using l_b;
    execute immediate l_text using in 1, out l_b returning into l_c;
end;
===
begin open c for l_text using l_a; open c for select id from bed; end;
---
begin
    open c for l_text using l_a; open c for select id from bed;
end;
`);

layouts('Pragmas', { dialect: 'oracle' }, `
create or replace procedure sow is pragma autonomous_transaction; e_busy exception; pragma exception_init(e_busy, -54); begin null; end;
---
create or replace procedure sow is
    pragma autonomous_transaction;
    e_busy exception;
    pragma exception_init (e_busy, -54);
begin
    null;
end;
`);

layouts('Exceptions of a short block', { dialect: 'oracle' }, `
begin sow; exception when no_data_found then null; when others then rollback; raise; end;
---
begin
    sow;
exception
    when no_data_found then null; when others then rollback; raise;
end;
===
begin begin sow; exception when no_data_found or too_many_rows then null; end; end;
---
begin
    begin
        sow;
    exception
        when no_data_found or too_many_rows then null;
    end;
end;
===
create or replace function crop return number is begin return 1; exception when others then return 0; end;
---
create or replace function crop return number is
begin
    return 1;
exception
    when others then return 0;
end;
`);

layouts('Several variables on one line behind a value of several lines', { dialect: 'oracle' }, `
declare
 beds int := count_of(1,
 2); seeds int := 3;
begin
 null;
end;
---
declare
    beds int := count_of(1,
                         2); seeds int := 3;
begin
    null;
end;
===
declare
 beds int := (select 1
 from bed); seeds varchar2(10) := 'a';
 today date;
begin
 null;
end;
---
declare
    beds int := (select 1
                 from bed); seeds varchar2(10) := 'a';
    today date;
begin
    null;
end;
===
declare
 beds varchar2(
 20); seeds varchar2(10) := 'a';
 today date;
begin
 null;
end;
---
declare
    beds  varchar2(20); seeds varchar2(10) := 'a';
    today date;
begin
    null;
end;
===
declare
 beds int; seeds varchar2(10);
 today date := sysdate;
begin
 null;
end;
---
declare
    beds  int; seeds varchar2(10);
    today date := sysdate;
begin
    null;
end;
`);

layouts('The first variable beside DECLARE with a line for each variable', { dialect: 'oracle', options: { IMP_DECLARE_CONTENT_WRAP: false, IMP_DECLARE_EL_WRAP: 1 } }, `
declare
 beds int := 1;
 seeds varchar2(10);
begin
 null;
end;
---
declare beds  int := 1;
        seeds varchar2(10);
begin
    null;
end;
===
declare
 type t is table of int;
 beds int;
 seeds t;
begin
 null;
end;
---
declare
    type t is table of int; beds  int;
                            seeds t;
begin
    null;
end;
`);

layouts('The first variable beside DECLARE where all fit', { dialect: 'postgresql', options: { IMP_DECLARE_CONTENT_WRAP: false, IMP_DECLARE_EL_WRAP: 2 } }, `
do $$ declare
 beds int := 1;
 seeds text;
begin
 null;
end $$;
---
do
$$
    declare beds int := 1; seeds text;
    begin
        null;
    end
$$;
`);

layouts('Parameters below an opening parenthesis on its own line', { dialect: 'postgresql', options: { ROUTINE_ARG_OPENING: 3, ROUTINE_ARG_CONTENT: 4 } }, `
create function sow(bed int, seeds text) returns int as $$ begin return 1; end $$ language plpgsql;
---
create function sow
(
    bed int, seeds text) returns int as
$$
begin
    return 1;
end
$$ language plpgsql;
===
create function sow(bed int) returns int as $$ begin return 1; end $$ language plpgsql;
---
create function sow
(
    bed int) returns int as
$$
begin
    return 1;
end
$$ language plpgsql;
`);

layouts('The closing parenthesis below one parameter', { dialect: 'postgresql', options: { ROUTINE_ARG_COMMA: 2, ROUTINE_ARG_CLOSING: 6 } }, `
create function sow(bed int) returns int as $$ begin return 1; end $$ language plpgsql;
---
create function sow(bed int
                    ) returns int as
$$
begin
    return 1;
end
$$ language plpgsql;
===
create function sow() returns int as $$ begin return 1; end $$ language plpgsql;
---
create function sow(
) returns int as
$$
begin
    return 1;
end
$$ language plpgsql;
`);

layouts('Room for the commas only where they begin a line', { dialect: 'postgresql', options: { ROUTINE_ARG_COMMA: 1, ROUTINE_ARG_CONTENT: 1 } }, `
create function sow(bed int, seeds text) returns int as $$ begin return 1; end $$ language plpgsql;
---
create function sow(bed int, seeds text) returns int as
$$
begin
    return 1;
end
$$ language plpgsql;
===
create function sow(bed int
 , seeds text) returns int as $$ begin return 1; end $$ language plpgsql;
---
create function sow( bed int
                   , seeds text) returns int as
$$
begin
    return 1;
end
$$ language plpgsql;
`);

layouts('A short list of parameters with a break in it does not go over the edge', { dialect: 'postgresql' }, `
create or replace procedure the_garden_behind_the_house.sow_everything_that_is_left_of_the_seeds(bed int, seeds text default 'all', depth int
) language plpgsql as $$ begin null; end $$;
---
create or replace procedure the_garden_behind_the_house.sow_everything_that_is_left_of_the_seeds(bed int,
                                                                                                 seeds text default 'all',
                                                                                                 depth int
)
    language plpgsql as
$$
begin
    null;
end
$$;
===
create or replace procedure the_garden_behind_the_house.sow_everything_that_is_left_of_the_seeds(bed int, seeds text default 'all', depth int) language plpgsql as $$ begin null; end $$;
---
create or replace procedure the_garden_behind_the_house.sow_everything_that_is_left_of_the_seeds(bed int, seeds text default 'all', depth int)
    language plpgsql as
$$
begin
    null;
end
$$;
`);

layouts('Functions of a query of Oracle', { dialect: 'oracle' }, `
with function area(w number) return number is
 h number;
begin
 return w * h;
end;
select area(1) from dual;
---
with function area(w number) return number is
    h number;
begin
    return w * h;
end;
select area(1)
from dual;
===
with
 function area(w number) return number is begin return w; end;
 procedure dry is begin null; end;
 beds as (select 1 id from dual), seeds as (select 2 id from dual)
select area(id) from beds;
---
with
    function area(w number) return number is
    begin
        return w;
    end;
    procedure dry is
    begin
        null;
    end; beds as (select 1 id from dual),
         seeds as (select 2 id from dual)
select area(id)
from beds;
===
create view areas as with function area return number is begin return 1; end; select area from dual;
---
create view areas as
with function area return number is
begin
    return 1;
end;
select area
from dual;
`);

layouts('A variable behind a cursor of several lines', { dialect: 'oracle' }, `
declare
 x number; cursor beds is select id from bed; seeds varchar2(10);
 depth int;
begin null; end;
---
declare
    x number; cursor beds is select id
                             from bed; seeds varchar2(10);
    depth int;
begin
    null;
end;
===
declare
 x number; cursor beds is select id
 from bed; seeds varchar2(10);
 depth int;
begin null; end;
---
declare
    x number; cursor beds is select id
                             from bed; seeds varchar2(10);
    depth int;
begin
    null;
end;
===
declare
 x number; type t_beds is table of int; seeds varchar2(10);
 depth int;
begin null; end;
---
declare
    x     number; type t_beds is table of int; seeds varchar2(10);
    depth int;
begin
    null;
end;
`);

layouts('The first parameter stays behind its parenthesis, however long it is', { dialect: 'postgresql' }, `
create procedure the_garden_behind_the_house.sow_everything_that_is_left_of_the_seeds(the_number_of_the_bed_in_the_garden int, seeds text) language plpgsql as $$ begin null; end $$;
---
create procedure the_garden_behind_the_house.sow_everything_that_is_left_of_the_seeds(the_number_of_the_bed_in_the_garden int, seeds text)
    language plpgsql as
$$
begin
    null;
end
$$;
===
create procedure the_garden_behind_the_house.sow_everything_that_is_left_of_the_seeds(bed int, -- the number of the bed in the garden
 seeds text default 'all', -- or some
 depth int) language plpgsql as $$ begin null; end $$;
---
create procedure the_garden_behind_the_house.sow_everything_that_is_left_of_the_seeds(bed int, -- the number of the bed in the garden
                                                                                      seeds text default 'all', -- or some
                                                                                      depth int)
    language plpgsql as
$$
begin
    null;
end
$$;
===
create procedure sow(bed int -- the bed
 , seeds text, -- or all
 depth int) language plpgsql as $$ begin null; end $$;
---
create procedure sow(bed int -- the bed
    , seeds text, -- or all
                     depth int)
    language plpgsql as
$$
begin
    null;
end
$$;
`);

layouts('A long statement in a CASE that is written on one line', { dialect: 'oracle' }, `
begin case p_kind when 'BED' then put('the bed ' || p_number || ' has ' || count_of(p_number) || ' plants in it, and ' || weeds_of(p_number) || ' weeds'); when 'POT' then put(p_number); end case; end;
---
begin
    case p_kind
        when 'BED' then put('the bed ' || p_number || ' has ' || count_of(p_number) || ' plants in it, and ' ||
                            weeds_of(p_number) || ' weeds');
        when 'POT' then put(p_number); end case;
end;
===
begin case when p_kind = 'BED' then insert into bed_history (bed_number, seeds, sown_on, sown_by) values (p_number, p_seeds, sysdate, coalesce(p_user, user)); else null; end case; end;
---
begin
    case
        when p_kind = 'BED' then insert into bed_history (bed_number, seeds, sown_on, sown_by)
                                 values (p_number, p_seeds, sysdate, coalesce(p_user, user));
        else null; end case;
end;
`);

layouts('A type on the line below its name', { dialect: 'oracle' }, `
declare
 beds int; seeds
 varchar2(20) := 'a'; plants
 int;
 today date;
begin null; end;
---
declare
    beds  int; seeds
          varchar2(20) := 'a'; plants
          int;
    today date;
begin
    null;
end;
`);

layouts('A type below its name without a column of types', { dialect: 'oracle', options: { IMP_DECLARE_ALIGN_TYPE: false } }, `
create procedure p is
 beds int; seeds
 varchar2(20) := 'a';
 today
 date;
begin null; end;
---
create procedure p is
    beds int; seeds
        varchar2(20) := 'a';
    today
        date;
begin
    null;
end;
`);

layouts('A comment before the first routine of a package on its line', { dialect: 'oracle' }, `
create package body garden as /* the beds */ procedure dig(p_bed number) is l_depth number; begin null; end; /* the pots */ procedure fill is begin null; end; end garden;
---
create package body garden as
    /* the beds */ procedure dig(p_bed number) is
        l_depth number;
    begin
        null;
    end; /* the pots */
    procedure fill is
    begin
        null;
    end;
end garden;
===
create type body plant is
/* its age */ member function age return number is begin return 1; end;
end;
---
create type body plant is
    /* its age */ member function age return number is
    begin
        return 1;
    end;
end;
`);

test('Chosen statements stand where those before them do', () => {
  // The chosen part stands between « and ».
  const cases = [
    ['begin\n  a := 1;\n«      b:=2;»\n  c := 3;\nend;', 'begin\n  a := 1;\n  b := 2;\n  c := 3;\nend;'],
    ['begin\n   if a then\n     b := 1;\n«  c:=2; d:=3;»\n   end if;\nend;', 'begin\n   if a then\n     b := 1;\n     c := 2; d := 3;\n   end if;\nend;'],
    ['begin\n  null;\nexception\n   when no_data_found then\n     a := 1;\n« b:=2;»\nend;', 'begin\n  null;\nexception\n   when no_data_found then\n     a := 1;\n     b := 2;\nend;']
  ];
  for (const [marked, own] of cases) for (const dialect of ['oracle', 'postgresql']) {
    const isBody = dialect === 'postgresql', from = marked.indexOf('«'), to = marked.indexOf('»') - 1, dressed = text => isBody ? `do $$ ${text.slice(0, -1)} $$;` : text, shift = isBody ? 6 : 0;
    assert.equal(layout(dressed(marked.replace(/[«»]/gu, '')), { dialect, from: from + shift, to: to + shift }).text, dressed(own));
  }
});

test('A package of 5,000 lines and IF in IF 3,000 times are laid out at once', () => {
  const one = index => `  procedure sow_${index}(p_bed in number, p_note varchar2 default null) is\n    l_count number := 0;\n  begin\n    for r in (select id from bed where size_m > p_bed) loop\n      l_count := l_count + r.id; -- one more\n    end loop;\n    if l_count > 3 then update bed set note = p_note where id = p_bed; else null; end if;\n  exception when others then rollback; raise;\n  end sow_${index};\n`;
  const text = `create or replace package body garden is\n${Array.from({ length: 560 }, (_, index) => one(index)).join('')}end garden;`, deep = `begin\n${'if a then\n'.repeat(3000)}null;\n${'end if;\n'.repeat(3000)}end;`;
  layout(text.slice(0, 3000), { dialect: 'oracle' }); for (const item of [text, deep]) { const start = performance.now(), done = layout(item, { dialect: 'oracle' }); assert.deepEqual(done.skipped, []); assert.ok(performance.now() - start < 5000); assert.equal(done.text.replace(/\s+/gu, ''), item.replace(/\s+/gu, '')); }
});
