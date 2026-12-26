'use strict';

// The layout of the routines, packages and blocks of Oracle.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('A package and its body', { dialect: 'oracle' }, `
create or replace package garden_api authid definer accessible by (package reports) as max_rows constant pls_integer := 10; type t_ids is table of number index by pls_integer; cursor tall(p number) return plant%rowtype; e_none exception; pragma exception_init(e_none, -20001); procedure grow(p_id number, p_by number default 1); function top return number result_cache; end garden_api;
---
create or replace package garden_api authid definer accessible by (package reports) as
    max_rows constant pls_integer := 10;
    type t_ids is table of number index by pls_integer;
    cursor tall(p number) return plant%rowtype;
    e_none exception;
    pragma exception_init (e_none, -20001);
    procedure grow(p_id number, p_by number default 1);
    function top return number result_cache;
end garden_api;
===
create or replace package body garden_api as cached number; cursor tall(p number) return plant%rowtype is select * from plant where height > p; procedure grow(p_id number, p_by number default 1) is n number; begin update plant set height = height + p_by where id = p_id; n := sql%rowcount; end grow; function top return number result_cache is begin return cached; end; begin cached := 0; exception when others then cached := null; end garden_api;
---
create or replace package body garden_api as
    cached number;
    cursor tall(p number) return plant%rowtype is select *
                                                  from plant
                                                  where height > p;
    procedure grow(p_id number, p_by number default 1) is
        n number;
    begin
        update plant set height = height + p_by where id = p_id; n := sql%rowcount;
    end grow;
    function top return number result_cache is
    begin
        return cached;
    end;
begin
    cached := 0; exception when others then cached := null;
end garden_api;
===
create editionable package body p is

procedure a is begin null; end;


procedure b is begin null; end;

end;
---
create editionable package body p is

    procedure a is
    begin
        null;
    end;


    procedure b is
    begin
        null;
    end;

end;
`);

layouts('Types', { dialect: 'oracle' }, `
create type address_t as object (street varchar2(40), zip varchar2(5), member function line return varchar2, static function make(p varchar2) return address_t, map member function rank return number, constructor function address_t(p number) return self as result) not final
---
create type address_t as object
(
    street varchar2(40),
    zip    varchar2(5),
    member function line return varchar2,
    static function make(p varchar2) return address_t,
    map member function rank return number,
    constructor function address_t(p number) return self as result
) not final
===
create or replace type body address_t as member function line return varchar2 is begin return street || zip; end; map member function rank return number is begin return 1; end; end;
---
create or replace type body address_t as
    member function line return varchar2 is
    begin
        return street || zip;
    end;
    map member function rank return number is
    begin
        return 1;
    end;
end;
===
create type ids_t as table of number(9)
---
create type ids_t as table of number(9)
===
create type home_t under address_t (rooms number, overriding member function line return varchar2)
---
create type home_t under address_t
(
    rooms number,
    overriding member function line return varchar2
)
`);

layouts('Triggers', { dialect: 'oracle' }, `
create or replace trigger plant_log before insert or update of height on plant referencing new as fresh for each row when (fresh.height > 1) declare n number; begin :fresh.height := 1; if updating('height') then null; end if; end;
---
create or replace trigger plant_log
    before insert or update of height
    on plant
    referencing new as fresh
    for each row
    when (fresh.height > 1)
declare
    n number;
begin
    :fresh.height := 1; if updating ('height') then null; end if;
end;
===
create or replace trigger plant_all for insert on plant compound trigger n number := 0; before statement is begin n := 1; end before statement; after each row is begin n := n + 1; end after each row; end plant_all;
---
create or replace trigger plant_all
    for insert
    on plant compound trigger n number := 0;
before statement is
begin
    n := 1;
end before statement; after each row is
begin
    n := n + 1;
end after each row; end plant_all;
===
create trigger plant_old before update on plant referencing old as "o" for each row begin :"o".height := 1; n := :"o".height; end;
---
create trigger plant_old
    before update
    on plant
    referencing old as "o"
    for each row
begin
    :"o".height := 1; n := :"o".height;
end;
===
create trigger on_start after startup on database begin null; end;
---
create trigger on_start
    after startup
    on database
begin
    null;
end;
`);

layouts('Declarations of a routine and of a block', { dialect: 'oracle' }, `
create procedure p is
n number;
longer constant varchar2(10) := 'x';
type t is record (a number, b date);
r t;
cursor c (p number) is select id from plant where id = p;
pragma autonomous_transaction;
procedure inner(p number) is begin null; end;
begin null; end;
---
create procedure p is
    n               number;
    longer constant varchar2(10) := 'x';
    type t is record (a number, b date);
    r               t;
    cursor c (p number) is select id
                           from plant
                           where id = p;
    pragma autonomous_transaction;
    procedure inner(p number) is
    begin
        null;
    end;
begin
    null;
end;
===
declare
x int;
longer int := 1; z int := 2;
y constant number := 2;
begin null; end;
---
declare
    x          int;
    longer     int    := 1; z int := 2;
    y constant number := 2;
begin
    null;
end;
===
declare type t is table of plant%rowtype; subtype s is number(3); r sys_refcursor; begin null; end;
---
declare type t is table of plant%rowtype; subtype s is number(3);
    r sys_refcursor;
begin
    null;
end;
`);

layouts('Statements of PL/SQL', { dialect: 'oracle' }, `
begin select id bulk collect into ids from plant; forall i in 1..ids.count save exceptions update plant set height = 1 where id = ids(i); execute immediate 'x' into n using a, out b returning into c; end;
---
begin
    select id bulk collect into ids from plant;
    forall i in 1..ids.count save exceptions update plant set height = 1 where id = ids(i);
    execute immediate 'x' into n using a, out b returning into c;
end;
===
begin update plant set height = 1 where id = 2 returning height into n; delete from plant where id = 1 returning id bulk collect into ids; end;
---
begin
    update plant set height = 1 where id = 2 returning height into n;
    delete from plant where id = 1 returning id bulk collect into ids;
end;
===
begin <<rows>> for r in (select id from plant where height > 1) loop exit rows when r.id = 1; continue; end loop rows; <<lone>> null; goto lone; while a loop null; end loop; loop exit; end loop; end;
---
begin
    <<rows>>
    for r in (select id from plant where height > 1)
        loop
            exit rows when r.id = 1; continue;
        end loop rows;
    <<lone>> null; goto lone;
    while a
        loop
            null;
        end loop;
    loop
        exit;
    end loop;
end;
===
begin open c for 'select 1' using a; fetch c bulk collect into ids limit 10; close c; pipe row(r); raise e_none; pragma inline(f, 'YES'); return; end;
---
begin
    open c for 'select 1' using a; fetch c bulk collect into ids limit 10; close c; pipe row (r); raise e_none;
    pragma inline (f, 'YES'); return;
end;
===
begin case when a then b := 1; else b := 2; end case; case a
when 1 then
b := 1; c := 2;
else b := 3;
end case; end;
---
begin
    case when a then b := 1; else b := 2; end case;
    case a
        when 1 then b := 1; c := 2;
        else b := 3;
        end case;
end;
===
begin
n
:=
sysdate;
n
:=
old_value;
n
:=
new t(1);
end;
---
begin
    n
        :=
                    sysdate;
    n
        :=
            old_value;
    n
        :=
                    new t(1);
end;
===
begin null;
<<again>>
merge into plant p using fresh f on (p.id = f.id) when matched then update set height = 1; <<once>> merge into plant p using fresh f on (p.id = f.id) when matched then update set height = 1; end;
---
begin
    null;
    <<again>>
        merge into plant p
    using fresh f
    on (p.id = f.id)
    when matched then
        update set height = 1;
    <<once>> merge into plant p
    using fresh f
    on (p.id = f.id)
    when matched then
        update set height = 1;
end;
`);

layouts('Comments in PL/SQL', { dialect: 'oracle' }, `
create procedure p(
a number -- first
, b number /* second */
, c number) is -- of all
n number; -- the count
-- of rows
begin
/* start */
n := 1; -- one

-- two
n := 2;
end;
---
create procedure p(
    a number -- first
, b number /* second */
, c number) is -- of all
    n number; -- the count
-- of rows
begin
    /* start */
    n := 1;
    -- one

-- two
    n := 2;
end;
===
create package p as
-- the first
procedure a;

/* the second */
procedure b;
-- the end
end;
---
create package p as
    -- the first
    procedure a;

/* the second */
    procedure b;
-- the end
end;
===
begin if a then -- yes
null;
else /* no */ null; end if; for i in 1..2 loop -- twice
null; end loop; end;
---
begin
    if a then -- yes
        null;
    else /* no */
        null;
    end if;
    for i in 1..2
        loop
            -- twice
            null;
        end loop;
end;
`);

layouts('Parameters behind their parenthesis', { dialect: 'oracle', options: { ROUTINE_ARG_CONTENT: 3, ROUTINE_ARG_CLOSING: 3, ROUTINE_ARG_WRAP: 1, ROUTINE_ARG_COMMA: 1, ROUTINE_ARG_ALIGN_TYPES: true } }, `
create procedure p(a in number, longer in out varchar2, c out date) is begin null; end;
---
create procedure p(
                    a in          number
                  , longer in out varchar2
                  , c out         date
) is
begin
    null;
end;
===
create procedure p(a number) is begin null; end;
---
create procedure p(
                    a number
) is
begin
    null;
end;
`);

layouts('The breaks between parameters stay also without those of the text', { dialect: 'oracle', options: { 'common.KEEP_LINE_BREAKS': false } }, `
create procedure p(
a number,
b number
) is n number;
begin n := a +
b; end;
---
create procedure p(
    a number,
    b number
) is
    n number;
begin
    n := a + b;
end;
`);

layouts('The opening parenthesis of the parameters stays where it is', { dialect: 'oracle', options: { ROUTINE_ARG_OPENING: 0 } }, `
create procedure p
(a number,
b number) is begin null; end;
---
create procedure p
(a number,
 b number) is
begin
    null;
end;
`);

layouts('CASE with WHEN beside it', { dialect: 'oracle', options: { EXPR_CASE_WHEN_WRAP: false } }, `
begin
case when a then null; when b then null; else null;
end case; end;
---
begin
    case when a then null;
         when b then null;
         else null;
        end case;
end;
`);

layouts('CASE with THEN on a line of its own', { dialect: 'oracle', options: { EXPR_CASE_THEN_WRAP: true, EXPR_CASE_WHEN_INDENT: false, EXPR_CASE_END: 1 } }, `
begin
case a
when 1 then
null;
else null;
end case; end;
---
begin
    case a
    when 1
        then null;
    else null;
    end case;
end;
`);

layouts('CASE is never short', { dialect: 'oracle', options: { EXPR_CASE_COLLAPSE: false, EXPR_CASE_END: 2 } }, `
begin case a when 1 then null; else null; end case; end;
---
begin
    case a
        when 1 then null;
        else null;
        end case;
end;
`);

layouts('A line for every statement', { dialect: 'oracle', options: { IMP_COMMON_WRAP_EVERY_STATEMENT: true } }, `
begin a := 1; <<l>> b := 2; for i in 1..2 loop a := 1; b := 2; end loop; case a when 1 then b := 1; c := 2; else null; end case; exception when others then null; raise; end;
---
begin
    a := 1;
    <<l>> b := 2;
    for i in 1..2
        loop
            a := 1;
            b := 2;
        end loop;
    case a
        when 1 then b := 1;
                    c := 2;
        else null; end case;
exception
    when others then null;
    raise;
end;
`);

layouts('AS on a line of its own', { dialect: 'oracle', options: { ROUTINE_AS_WRAP: true } }, `
create function f(a number) return number deterministic is begin return a; end;
---
create function f(a number) return number deterministic is
begin
    return a;
end;
`);

layouts('The last block of a package body and its EXCEPTION', { dialect: 'oracle' }, `
create package body garden_api is n number; begin n := 1; exception when others then n := null; end;
---
create package body garden_api is
    n number;
begin
    n := 1; exception when others then n := null;
end;
===
create package body garden_api is n number;
begin
n := 1;
n := n + 1;
exception
when no_data_found then n := 0;
when others then
raise;
end garden_api;
---
create package body garden_api is
    n number;
begin
    n := 1;
    n := n + 1;
    exception
        when no_data_found then n := 0;
        when others then
            raise;
end garden_api;
===
create package body garden_api is procedure water is begin null; end; begin water; exception when others then null; end garden_api;
---
create package body garden_api is
    procedure water is
    begin
        null;
    end;
begin
    water; exception when others then null;
end garden_api;
`);

layouts('Places in collections, and several variables in one line', { dialect: 'oracle' }, `
begin m('a')(1).x := 2; select b into m(1)(2) from bed; end;
---
begin
    m('a')(1).x := 2; select b into m(1)(2) from bed;
end;
===
declare l_id number; l_rows t_lines := t_lines(); begin null; end;
---
declare
    l_id number; l_rows t_lines := t_lines();
begin
    null;
end;
===
create procedure water is l_sql varchar2(100) := 'x';
l_id number; l_rows t_lines := t_lines(); begin null; end;
---
create procedure water is
    l_sql varchar2(100)          := 'x';
    l_id  number; l_rows t_lines := t_lines();
begin
    null;
end;
===
declare procedure tell is cursor c is select id, name from plant; begin null; end; begin tell; end;
---
declare procedure tell is
    cursor c is select id, name
                from plant;
begin
    null;
end;
begin
    tell;
end;
===
declare
procedure tell is
cursor c is select id,
name from plant; begin null; end; begin tell; end;
---
declare
    procedure tell is
        cursor c is select id,
                           name
                    from plant;
    begin
        null;
    end;
begin
    tell;
end;
`);

layouts('How long parameters may be before they are cut', { dialect: 'oracle', options: { ROUTINE_ARG_WRAP: 2 } }, `
create procedure water(p_id number, p_name varchar2, plant_xxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(p_id number, p_name varchar2, plant_xxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(p_id number, p_name varchar2, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(p_id number,
                       p_name varchar2,
                       plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
`);

layouts('Long parameters begin below their parenthesis', { dialect: 'oracle', options: { ROUTINE_ARG_CONTENT: 2 } }, `
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
===
create procedure water(plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is
begin
    null;
end;
`);

layouts('A long parameter alone stands one step to the right', { dialect: 'oracle', options: { ROUTINE_ARG_CONTENT: 4, ROUTINE_ARG_CLOSING: 4 } }, `
create procedure water(p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
                          p_id number, plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number
                      ) is
begin
    null;
end;
===
create procedure water(plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number) is begin null; end;
---
create procedure water(
    plant_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx number
                      ) is
begin
    null;
end;
`);

layouts('Commas that begin the lines of parameters', { dialect: 'oracle', options: { ROUTINE_ARG_CONTENT: 2, ROUTINE_ARG_CLOSING: 2, ROUTINE_ARG_COMMA: 1, ROUTINE_ARG_WRAP: 1 } }, `
create procedure water(p_id number, p_by number default 1) is begin null; end;
---
create procedure water(
    p_id number
,   p_by number default 1
) is
begin
    null;
end;
===
create procedure water(p_id number,
p_by number default 1) is begin null; end;
---
create procedure water(
    p_id number
,   p_by number default 1
) is
begin
    null;
end;
`);

layouts('A parenthesis one step below the name', { dialect: 'oracle', options: { ROUTINE_ARG_OPENING: 4 } }, `
create procedure water(p_id number, p_by number) is begin null; end;
---
create procedure water
    (p_id number, p_by number) is
begin
    null;
end;
===
create function height_of

(p_id number) return number is begin null; end;
---
create function height_of
    (p_id number) return number is
begin
    null;
end;
`);

layouts('AS of a package and of a type on a line of its own', { dialect: 'oracle', options: { ROUTINE_AS_WRAP: true } }, `
create package garden_api authid definer as n number; end;
---
create package garden_api authid definer
as
    n number;
end;
===
create package body garden_api is n number; procedure water is begin null; end; end;
---
create package body garden_api
is
    n number;
    procedure water is
    begin
        null;
    end;
end;
===
create type body address_t as member function line return number is begin return 1; end; end;
---
create type body address_t
as
    member function line return number is
    begin
        return 1;
    end;
end;
===
create type address_t as object (street varchar2(40));
---
create type address_t as object
(
    street varchar2(40)
);
`);

layouts('LOOP begins a line behind a head of several lines', { dialect: 'oracle', options: { IMP_LOOP_LOOP_WRAP: false } }, `
begin for r in (select id from plant) loop null; end loop; end;
---
begin
    for r in (select id from plant) loop
        null;
    end loop;
end;
===
begin for r in (select id
from plant) loop null; end loop; while a = 1
and b = 2 loop null; end loop; end;
---
begin
    for r in (select id
              from plant)
        loop
            null;
        end loop;
    while a = 1
        and b = 2
        loop
            null;
        end loop;
end;
===
begin <<beds>>
for r in 1..2 loop null; end loop; end;
---
begin
    <<beds>>
    for r in 1..2 loop
        null;
    end loop;
end;
`);

layouts('Statements of a branch keep their lines', { dialect: 'oracle', options: { 'common.KEEP_LINE_BREAKS': false } }, `
begin case i when 1 then water(1);
when 2 then water(2);
exit; else null; end case; end;
---
begin
    case i
        when 1 then water(1);
        when 2 then water(2);
                    exit;
        else null; end case;
end;
===
begin case i when 1 then water(1);
when 2 then water(2); exit; else null; end case; end;
---
begin
    case i when 1 then water(1); when 2 then water(2); exit; else null; end case;
end;
`);
