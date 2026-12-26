'use strict';

// The layout of the routines and the blocks of PostgreSQL.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('The head of a routine and its options', { dialect: 'postgresql' }, `
create or replace procedure tidy(p_id int, inout p_name text default 'a') language plpgsql security definer set search_path = garden, pg_temp as $$ begin null; end $$
---
create or replace procedure tidy(p_id int, inout p_name text default 'a')
    language plpgsql
    security definer set search_path = garden, pg_temp as
$$
begin
    null;
end
$$
===
create function f(
  a int, -- first
  b text -- last
) returns int as $$ select 1; $$ language sql immutable strict
---
create function f(
    a int, -- first
    b text -- last
) returns int as
$$
select 1;
$$ language sql immutable
                strict
===
create function total(p numeric) returns numeric language sql return p * 2
---
create function total(p numeric) returns numeric
    language sql
return p * 2
===
create function top() returns int language sql return (select max(id) from plant where height > 1)
---
create function top() returns int
    language sql
return (select max(id)
        from plant
        where height > 1)
===
create function both() returns int language sql begin atomic select 1; select 2; end
---
create function both() returns int
    language sql
begin
    atomic select 1; select 2;
end
===
create function part() returns trigger as 'begin return new; end' language plpgsql
---
create function part() returns trigger as
'begin return new; end' language plpgsql
===
create trigger plant_check after insert or update of height on plant referencing new table as fresh for each statement when (pg_trigger_depth() = 0) execute function plant_check()
---
create trigger plant_check
    after insert or update of height
    on plant
    referencing new table as fresh
    for each statement
    when (pg_trigger_depth() = 0)
execute function plant_check()
`);

layouts('Declarations of PL/pgSQL', { dialect: 'postgresql' }, `
do $$ declare
n int := 1;
long_name constant numeric(10,2) := 5;
row_of plant%rowtype;
cur cursor (p int) for select id from plant where id = p;
c cursor (q int, r text) for select 1;
alias_of alias for $1;
begin null; end $$
---
do
$$
    declare
        n                  int            := 1;
        long_name constant numeric(10, 2) := 5;
        row_of             plant%rowtype;
        cur cursor       (p int) for select id
                                     from plant
                                     where id = p;
        c cursor         (q int, r text) for select 1;
        alias_of alias for $1;
    begin
        null;
    end
$$
===
do $$ declare
x int;
y constant int := 1;

zz text; b int := 2;
begin null; end $$
---
do
$$
    declare
        x          int;
        y constant int         := 1;
        zz         text; b int := 2;
    begin
        null;
    end
$$
===
do $$ <<outer>> declare n int; begin <<inner>> declare m int; begin n := m; end; end $$
---
do
$$
    <<outer>> declare
        n int;
    begin
        <<inner>> declare
            m int;
        begin
            n := m;
        end;
    end
$$
`);

layouts('Statements of PL/pgSQL', { dialect: 'postgresql' }, `
do $$ begin perform f(1), g(2); perform a,
b from plant where id = 1 and height > 2; perform
f(1); end $$
---
do
$$
    begin
        perform f(1), g(2);
        perform a, b
        from plant
        where id = 1
          and height > 2;
        perform
            f(1);
    end
$$
===
do $$ declare n int; begin open cur for execute 'select 1' using n; open cur (1); fetch next from cur into n; close cur; get diagnostics n = row_count; raise exception 'no % and %', n, 1 using errcode = 'P0001', hint = 'none'; end $$
---
do
$$
    declare
        n int;
    begin
        open cur for execute 'select 1' using n; open cur (1); fetch next from cur into n; close cur;
        get diagnostics n = row_count; raise exception 'no % and %', n, 1 using errcode = 'P0001', hint = 'none';
    end
$$
===
do $$ begin return query select id from plant where height > 1; return query execute 'select 1' using a; return next; end $$
---
do
$$
    begin
        return query select id from plant where height > 1; return query execute 'select 1' using a; return next;
    end
$$
===
do $$ begin if a then b := 1; end if; if a then
b := 1; elsif c then b := 2; else b := 3; end if; case a when 1 then b := 1; else b := 2; end case; end $$
---
do
$$
    begin
        if a then b := 1; end if;
        if a then
            b := 1;
        elsif c then
            b := 2;
        else
            b := 3;
        end if;
        case a when 1 then b := 1; else b := 2; end case;
    end
$$
===
do $$ begin <<rows>> foreach n in array list loop continue rows when n = 1; exit; end loop rows; while n > 0 loop n := n - 1; end loop; for i in reverse 10..1 by 2 loop null; end loop; end $$
---
do
$$
    begin
        <<rows>>
        foreach n in array list
            loop
                continue rows when n = 1; exit;
            end loop rows;
        while n > 0
            loop
                n := n - 1;
            end loop;
        for i in reverse 10..1 by 2
            loop
                null;
            end loop;
    end
$$
===
do $$ begin insert into plant (id) values (1) returning id into n; exception when unique_violation then raise notice 'twice'; when others then null; raise; end $$
---
do
$$
    begin
        insert into plant (id) values (1) returning id into n;
    exception
        when unique_violation then raise notice 'twice'; when others then null; raise;
    end
$$
===
do $$ begin
n
:=
current_date;
n
:=
old_value;
end $$
---
do
$$
    begin
        n
            :=
                        current_date;
        n
            :=
                old_value;
    end
$$
`);

layouts('Comments in PL/pgSQL', { dialect: 'postgresql' }, `
do $$
begin -- first
  -- second
  n := 1; -- behind

  -- before
  /* and one more */
  n := 2;
  -- last
end $$
---
do
$$
    begin -- first
        -- second
        n := 1;
        -- behind

        -- before
        /* and one more */
        n := 2;
        -- last
    end
$$
===
do $$ declare -- all of them
  n int; -- one
  -- two
  m int;
begin if a then -- yes
    n := 1;
  else
    -- no
    n := 2;
  end if; end $$
---
do
$$
    declare -- all of them
        n int; -- one
        -- two
        m int;
    begin
        if a then -- yes
            n := 1;
        else
            -- no
            n := 2;
        end if;
    end
$$
`);

layouts('What Wrap opening $$ and its neighbours do', { dialect: 'postgresql', options: { ROUTINE_AS_WRAP: true, ROUTINE_PG_L_QUOTE_WRAP_BEFORE: false, ROUTINE_PG_R_QUOTE_WRAP_AFTER: true } }, `
create function f() returns int language plpgsql as $$ begin return 1; end $$
---
create function f() returns int
    language plpgsql
as $$
begin
    return 1;
end
$$
===
create function f() returns int as $$ begin return 1; end $$ language plpgsql
---
create function f() returns int
as $$
begin
    return 1;
end
$$
    language plpgsql
`);

layouts('The content beside $$', { dialect: 'postgresql', options: { ROUTINE_PG_L_QUOTE_WRAP_AFTER: false, ROUTINE_PG_R_QUOTE_WRAP_BEFORE: false } }, `
create function f() returns int language plpgsql as $$ begin return 1; end $$
---
create function f() returns int
    language plpgsql as
$$ begin
    return 1;
end $$
===
do $$ begin null; end $$
---
do
$$ begin
    null;
end $$
===
do $$
begin null; end $$
---
do
$$
    begin
        null;
    end $$
`);

layouts('Variables on one line where they fit', { dialect: 'postgresql', options: { IMP_DECLARE_EL_WRAP: 2 } }, `
do $$ declare
a int;
longer text := 'x';
begin null; end $$
---
do
$$
    declare
        a int; longer text := 'x';
    begin
        null;
    end
$$
`);

layouts('A line for each variable, and no columns', { dialect: 'postgresql', options: { IMP_DECLARE_EL_WRAP: 1, IMP_DECLARE_ALIGN_TYPE: false, IMP_DECLARE_ALIGN_EQ: false } }, `
do $$ declare a int := 1; longer text := 'x'; begin null; end $$
---
do
$$
    declare
        a int := 1;
        longer text := 'x';
    begin
        null;
    end
$$
`);

layouts('Variables beside DECLARE', { dialect: 'postgresql', options: { IMP_DECLARE_CONTENT_WRAP: false } }, `
do $$ declare a int;
longer text := 'x';
begin null; end $$
---
do
$$
    declare a      int;
            longer text := 'x';
    begin
        null;
    end
$$
`);

layouts('Loops as the settings want them', { dialect: 'postgresql', options: { IMP_LOOP_LOOP_WRAP: false } }, `
do $$ begin for i in 1..3 loop n := i; m := 1; end loop; end $$
---
do
$$
    begin
        for i in 1..3 loop
            n := i; m := 1;
        end loop;
    end
$$
`);

layouts('LOOP below FOR and END LOOP to the right', { dialect: 'postgresql', options: { IMP_LOOP_LOOP_INDENT: false, IMP_LOOP_END_INDENT: true } }, `
do $$ begin for i in 1..3 loop n := i; end loop; loop exit; end loop; end $$
---
do
$$
    begin
        for i in 1..3
        loop
            n := i;
            end loop;
        loop
            exit;
            end loop;
    end
$$
`);

layouts('Short loops on one line', { dialect: 'postgresql', options: { IMP_LOOP_COLLAPSE: true } }, `
do $$ begin for i in 1..3 loop n := i; end loop; loop exit; end loop; for r in select id from plant
loop
null; end loop; end $$
---
do
$$
    begin
        for i in 1..3 loop n := i; end loop; loop exit; end loop;
        for r in select id from plant
            loop
                null;
            end loop;
    end
$$
`);

layouts('A line for every statement', { dialect: 'postgresql', options: { IMP_COMMON_WRAP_EVERY_STATEMENT: true } }, `
do $$ begin a := 1; b := 2; if a then b := 1; end if; if a then b := 1; c := 2; end if; end $$
---
do
$$
    begin
        a := 1;
        b := 2;
        if a then b := 1; end if;
        if a then
            b := 1;
            c := 2;
        end if;
    end
$$
`);

layouts('No blank lines in code', { dialect: 'postgresql', options: { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: 0 } }, `
create function f() returns int language plpgsql as $$

begin


a := 1;

if a then

b := 1;

end if;


return 1;

end $$
---
create function f() returns int
    language plpgsql as
$$
begin
    a := 1;
    if a then
        b := 1;
    end if;
    return 1;
end
$$
`);

layouts('Up to three blank lines in code', { dialect: 'postgresql', options: { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: 3 } }, `
do $$ begin


a := 1;





b := 1; end $$
---
do
$$
    begin


        a := 1;



        b := 1;
    end
$$
`);

layouts('IF with each of its settings', { dialect: 'postgresql', options: { IMP_IF_THEN_WRAP_THEN: true, IMP_IF_THEN_INDENT_THEN_ELSE: true, IMP_IF_THEN_INDENT_END: true, IMP_IF_THEN_COLLAPSE: false } }, `
do $$ begin if a then b := 1; else b := 2; end if; end $$
---
do
$$
    begin
        if a
            then
                b := 1;
            else
                b := 2;
            end if;
    end
$$
`);

layouts('The body BEGIN ATOMIC', { dialect: 'postgresql' }, `
create function water(p int) returns int begin atomic select height from plant where id = p; end;
---
create function water(p int) returns int
begin
    atomic select height from plant where id = p;
end;
===
create function water(p int) returns int begin atomic select height
from plant where id = p; end;
---
create function water(p int) returns int
begin
    atomic
    select height
    from plant
    where id = p;
end;
===
create function water(p int) returns int begin atomic select height from plant where id = p; select 2; end;
---
create function water(p int) returns int
begin
    atomic select height from plant where id = p; select 2;
end;
===
create function water(p int) returns int begin atomic select plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx from plant where id = p; end;
---
create function water(p int) returns int
begin
    atomic
    select plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx,
           plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
    from plant
    where id = p;
end;
`);

layouts('Definitions in a block', { dialect: 'postgresql' }, `
do $$ begin if a then create table bed (id int); end if; create table bed (id int, name text); create index on bed (id); end $$;
---
do
$$
    begin
        if a then create table bed
                  (
                      id int
                  );
        end if;
        create table bed
        (
            id   int,
            name text
        );
        create index on bed (id);
    end
$$;
===
do $$ begin if a then create type colour as enum ('red'); end if; end $$;
---
do
$$
    begin
        if a then create type colour as enum ('red');
        end if;
    end
$$;
===
do $$ begin execute 1; drop table bed; create table bed (id int); alter table bed add x int; end $$;
---
do
$$
    begin
        execute 1; drop table bed;
        create table bed
        (
            id int
        );
        alter table bed
            add x int;
    end
$$;
`);

layouts('Long parameters begin below their parenthesis', { dialect: 'postgresql', options: { ROUTINE_ARG_CONTENT: 2 } }, `
create function water(a int, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int) returns int language sql as 'x';
---
create function water(a int, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int) returns int
    language sql as
'x';
===
create function water(a int, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int) returns int language sql as 'x';
---
create function water(
    a int, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int) returns int
    language sql as
'x';
===
create function water(a int, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx numeric(10,2)) returns int language sql as 'x';
---
create function water(a int, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx numeric(10, 2)) returns int
    language sql as
'x';
===
create function water(a int, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx numeric(10,2)) returns int language sql as 'x';
---
create function water(
    a int, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx numeric(10, 2)) returns int
    language sql as
'x';
===
create function water(plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int) returns int language sql as 'x';
---
create function water(
    plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int) returns int
    language sql as
'x';
`);

layouts('The parenthesis of the parameters as it is', { dialect: 'postgresql', options: { ROUTINE_ARG_OPENING: 0 } }, `
create function water (a int) returns int language sql as 'x';
---
create function water (a int) returns int
    language sql as
'x';
===
create function water(a int) returns int language sql as 'x';
---
create function water(a int) returns int
    language sql as
'x';
===
create function water
(a int, b int) returns int language sql as 'x';
---
create function water
    (a int, b int) returns int
    language sql as
'x';
===
create function water
(a int,
b int) returns int language sql as 'x';
---
create function water
(a int,
 b int) returns int
    language sql as
'x';
===
create function water

() returns int language sql as 'x';
---
create function water

    () returns int
    language sql as
'x';
`);

layouts('A break inside one variable gives the others no lines', { dialect: 'postgresql', options: { IMP_DECLARE_EL_WRAP: 2 } }, `
do $$ declare a int; b int; c cursor for select id from bed join plant on x = y; begin null; end $$;
---
do
$$
    declare
        a int; b int; c cursor for select id
                                   from bed
                                            join plant on x = y;
    begin
        null;
    end
$$;
===
do $$ declare a int; b int;
c cursor for select id from bed join plant on x = y; begin null; end $$;
---
do
$$
    declare
        a int; b int; c cursor for select id
                                   from bed
                                            join plant on x = y;
    begin
        null;
    end
$$;
===
do $$ declare plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int; plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int; c cursor for select id from bed; begin null; end $$;
---
do
$$
    declare
        plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int;
        plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx int;
        c cursor for select id
                     from bed;
    begin
        null;
    end
$$;
`);

layouts('LOOP begins a line behind a head of several lines', { dialect: 'postgresql', options: { IMP_LOOP_LOOP_WRAP: false } }, `
do $$ begin for r in select id
from plant loop null; end loop; for r in select id from plant loop null; end loop; foreach a in array f(1,
2) loop null; end loop; end $$;
---
do
$$
    begin
        for r in select id
                 from plant
            loop
                null;
            end loop;
        for r in select id from plant loop
            null;
        end loop;
        foreach a in array f(1,
                             2)
            loop
                null;
            end loop;
    end
$$;
`);
