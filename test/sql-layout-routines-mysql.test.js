'use strict';

// The layout of the routines of MySQL and MariaDB, and of the triggers of H2.

const { layouts } = require('./helpers/sql-layout-cases');

layouts('MySQL: the head of a procedure and a function', { dialect: 'mysql' }, `
create procedure water(in p_id int, out p_done varchar(10), inout p_sum decimal(10, 2)) comment 'by hand' begin set p_done = 'x'; end
---
create procedure water(in p_id int, out p_done varchar(10), inout p_sum decimal(10, 2))
    comment 'by hand'
begin
    set p_done = 'x';
end
===
create procedure water(
p_id int,
p_done varchar(10)
)
begin
select id from plant where id = p_id;
end
---
create procedure water(
    p_id int,
    p_done varchar(10)
)
begin
    select id from plant where id = p_id;
end
===
create function height_of(p_id int) returns int deterministic reads sql data return 1
---
create function height_of(p_id int) returns int
    deterministic reads sql data
    return 1
===
create function height_of(p_id int) returns varchar(10) charset utf8mb4 begin declare h int default 0; select height into h from plant where id = p_id; return h; end
---
create function height_of(p_id int) returns varchar(10) charset utf8mb4
begin
    declare h int default 0; select height into h from plant where id = p_id; return h;
end
===
create definer = gardener@localhost procedure water() comment 'x' select id from plant
---
create
    definer = gardener@localhost procedure water() comment 'x'
select id
from plant
===
create procedure water() set @a = 1
---
create procedure water()
    set @a = 1
===
create procedure water() call grow(1, 2)
---
create procedure water() call grow(1, 2)
===
alter procedure water comment 'by hand' sql security invoker
---
alter procedure water comment 'by hand' sql security invoker
`);

layouts('MySQL: statements that shared a line share it still, unless one of them has several', { dialect: 'mysql' }, `
create procedure p() begin set a = 1; set b = 2; set c = 3; end
---
create procedure p()
begin
    set a = 1; set b = 2; set c = 3;
end
===
create procedure p()
begin
set a = 1; set b = 2;




set c = 3;
end
---
create procedure p()
begin
    set a = 1; set b = 2;


    set c = 3;
end
===
create procedure p() begin set a = 1; while a < 3 do set a = a + 1; end while; set b = 2; set c = 3; end
---
create procedure p()
begin
    set a = 1;
    while a < 3
        do
            set a = a + 1;
        end while;
    set b = 2; set c = 3;
end
===
create procedure p() begin declare a, b int default 1; declare c varchar(10); declare continue handler for not found set b = 0; set a = 1; end
---
create procedure p()
begin
    declare a, b int default 1; declare c varchar(10); declare continue handler for not found set b = 0; set a = 1;
end
===
create procedure p() begin start transaction; update plant set height = 1 where id = 2; commit; end
---
create procedure p()
begin
    start transaction; update plant set height = 1 where id = 2; commit;
end
===
create procedure p() begin set a = 1; select id from plant join bed on plant.bed = bed.id; set b = 2; end
---
create procedure p()
begin
    set a = 1;
    select id
    from plant
             join bed on plant.bed = bed.id;
    set b = 2;
end
===
create procedure p() begin set a = 1 ; set b = 2;; end
---
create procedure p()
begin
    set a = 1 ; set b = 2;;
end
`);

layouts('MySQL: IF is on one line as long as it fits and nothing in it has several', { dialect: 'mysql' }, `
create procedure p() begin if a = 1 then set b = 1; else set b = 2; end if; end
---
create procedure p()
begin
    if a = 1 then set b = 1; else set b = 2; end if;
end
===
create procedure p() begin if a = 1 then set b = 1; elseif a = 2 then
set b = 2; else set b = 3; end if; end
---
create procedure p()
begin
    if a = 1 then
        set b = 1;
    elseif a = 2 then
        set b = 2;
    else
        set b = 3;
    end if;
end
===
create procedure p() begin if a = 1 then if b = 2 then set c = 1; end if; else while c < 1 do set c = 2; end while; end if; end
---
create procedure p()
begin
    if a = 1 then
        if b = 2 then set c = 1; end if;
    else
        while c < 1
            do
                set c = 2;
            end while;
    end if;
end
===
create procedure p() begin if (select count(*) from plant where bed = 1 and height > 3) > 0 then set c = 1; end if; end
---
create procedure p()
begin
    if (select count(*) from plant where bed = 1 and height > 3) > 0 then set c = 1; end if;
end
===
create procedure p() begin if a = 1 then create temporary table tall (id int); drop table tall; end if; end
---
create procedure p()
begin
    if a = 1 then create temporary table tall
                  (
                      id int
                  );
        drop table tall;
    end if;
end
===
create procedure p() begin if a = 1 then begin set b = 1; end; end if; end
---
create procedure p()
begin
    if a = 1 then
        begin
            set b = 1;
        end;
    end if;
end
`);

layouts('MySQL: loops, labels, CASE and handlers', { dialect: 'mysql' }, `
create procedure p() begin l: loop set a = a - 1; if a < 0 then leave l; end if; end loop l; end
---
create procedure p()
begin
    l:
    loop
        set a = a - 1; if a < 0 then leave l; end if;
    end loop l;
end
===
create procedure p() begin repeat set a = 1; until a = 1 end repeat; end
---
create procedure p()
begin
    repeat
        set a = 1;
    until a = 1 end repeat;
end
===
create procedure p() begin l: while a < 3 do iterate l; end while l; end
---
create procedure p()
begin
    l:
    while a < 3
        do
            iterate l;
        end while l;
end
===
create procedure p() begin case a when 1 then set b = 1; when 2 then set b = 2; set c = 3; else set b = 4; end case; end
---
create procedure p()
begin
    case a when 1 then set b = 1; when 2 then set b = 2; set c = 3; else set b = 4; end case;
end
===
create procedure p() begin case a
when 1 then set b = 1;
when 2 then set b = 2; set c = 3;
else set b = 4; end case; end
---
create procedure p()
begin
    case a
        when 1 then set b = 1;
        when 2 then set b = 2; set c = 3;
        else set b = 4; end case;
end
===
create procedure p() begin declare c cursor for select id from plant where bed = 1; open c; fetch c into v; close c; end
---
create procedure p()
begin
    declare c cursor for select id from plant where bed = 1; open c; fetch c into v; close c;
end
===
create procedure p() begin declare exit handler for sqlexception, 1062, sqlstate '42S02' begin rollback; end; end
---
create procedure p()
begin
    declare exit handler for sqlexception, 1062, sqlstate '42S02' begin
        rollback;
    end;
end
===
create procedure p() begin signal sqlstate '45000' set message_text = 'dry', mysql_errno = 1; end
---
create procedure p()
begin
    signal sqlstate '45000' set message_text = 'dry', mysql_errno = 1;
end
`);

layouts('MySQL: triggers and events', { dialect: 'mysql' }, `
create trigger dry before update on plant for each row set new.height = 1
---
create trigger dry
    before update
    on plant
    for each row set new.height = 1
===
create trigger dry before update on plant for each row begin if new.height is null then set new.height = 1; end if; end
---
create trigger dry
    before update
    on plant
    for each row
begin
    if new.height is null then set new.height = 1; end if;
end
===
create trigger dry after insert on plant for each row follows wet insert into log (id) values (new.id)
---
create trigger dry
    after insert
    on plant
    for each row follows wet insert into log (id)
                             values (new.id)
===
create event rain on schedule every 1 day starts now() ends now() + interval 1 year on completion preserve comment 'x' do update plant set height = 1
---
create event rain on schedule every 1 day starts now() ends now() + interval 1 year on completion preserve comment 'x' do update plant
                                                                                                                          set height = 1
===
create event rain on schedule at current_timestamp + interval 1 hour do begin delete from log where id = 1; end
---
create event rain on schedule at current_timestamp + interval 1 hour do begin
    delete from log where id = 1;
end
===
alter event rain on schedule every 2 hour disable
---
alter event rain on schedule every 2 hour disable
===
alter event rain on schedule every 2 hour do begin delete from log where id = 1; end
---
alter event rain on schedule every 2 hour do begin
    delete from log where id = 1;
end
`);

layouts('A dump of MySQL keeps the signs around what only some versions read', { dialect: 'mysql' }, `
/*!50003 CREATE*/ /*!50020 DEFINER=\`root\`@\`localhost\`*/ /*!50003 PROCEDURE \`p\`()
BEGIN
SELECT 1;
END */;;
---
/*!50003 CREATE*/ /*!50020
    DEFINER = \`root\`@\`localhost\`*/ /*!50003 PROCEDURE \`p\`()
BEGIN
    SELECT 1;
END */;;
===
/*!50003 CREATE*/ /*!50017 DEFINER=\`root\`@\`localhost\`*/ /*!50003 TRIGGER \`dry\` BEFORE INSERT ON \`plant\` FOR EACH ROW SET NEW.height = 1 */;;
---
/*!50003 CREATE */ /*!50017 DEFINER =\`root\`@\`localhost\`*/ /*!50003 TRIGGER \`dry\`
    BEFORE INSERT
    ON \`plant\`
    FOR EACH ROW SET NEW.height = 1 */;;
===
/*!50003 SET @saved = 1 */ ;
---
/*!50003 SET @saved = 1 */;
`);

layouts('MySQL: comments between the statements of a block', { dialect: 'mysql' }, `
create procedure p() begin -- one
set a = 1; -- two
set b = 2; end
---
create procedure p()
begin -- one
    set a = 1; -- two
    set b = 2;
end
===
create procedure p()
begin
-- one
    set a = 1;
    -- two
    set b = 2;
/* three */
end
---
create procedure p()
begin
    -- one
    set a = 1;
    -- two
    set b = 2;
/* three */
end
===
create procedure p() begin if a = 1 then -- one
set b = 1; -- two
else -- three
set b = 2; end if; end
---
create procedure p()
begin
    if a = 1 then -- one
        set b = 1; -- two
    else -- three
        set b = 2;
    end if;
end
===
create procedure p() begin set a = 1 -- one
; set b = 2; end
---
create procedure p()
begin
    set a = 1 -- one
    ; set b = 2;
end
===
create procedure p() begin while a < 1 do -- one
set a = 2; end while; end
---
create procedure p()
begin
    while a < 1
        do
            -- one
            set a = 2;
        end while;
end
===
create procedure p() begin set a = 1; -- one
-- two
set b = 2; end
---
create procedure p()
begin
    set a = 1;
    -- one
-- two
    set b = 2;
end
===
create procedure p() begin set a =/* one */1; end
---
create procedure p()
begin
    set a =/* one */1;
end
`);

layouts('MariaDB: FOR over numbers, packages and types of columns', { dialect: 'mariadb' }, `
create procedure p() begin for i in 1..3 do set s = s + i; end for; end
---
create procedure p()
begin
    for i in 1..3
        do
            set s = s + i;
        end for;
end
===
create procedure p() begin declare h type of plant.height; declare r row type of plant; set h = r.height; end
---
create procedure p()
begin
    declare h type of plant.height; declare r row type of plant; set h = r.height;
end
===
create or replace procedure p(a int default 1) begin if a = 1 then set b = 1; end if; end
---
create or replace procedure p(a int default 1)
begin
    if a = 1 then set b = 1; end if;
end
===
create procedure if not exists p() begin execute immediate 'select 1' using a; end
---
create procedure if not exists p()
begin
    execute immediate 'select 1' using a;
end
`);

layouts('Settings: statements on lines of their own', { dialect: 'mysql', options: { IMP_COMMON_WRAP_EVERY_STATEMENT: true } }, `
create procedure p() begin set a = 1; set b = 2; if a = 1 then set c = 1; set d = 2; end if; if a = 2 then set c = 1; end if; end
---
create procedure p()
begin
    set a = 1;
    set b = 2;
    if a = 1 then
        set c = 1;
        set d = 2;
    end if;
    if a = 2 then set c = 1; end if;
end
===
create trigger dry before update on plant for each row begin set new.height = 1; set new.bed = 2; end
---
create trigger dry
    before update
    on plant
    for each row
begin
    set new.height = 1;
    set new.bed = 2;
end
`);

layouts('Settings: no blank lines in code', { dialect: 'mysql', options: { IMP_COMMON_KEEP_BLANK_LINES_IN_CODE: 0 } }, `
create procedure p()
begin
    set a = 1;


    set b = 2; set c = 3;

    if a = 1 then
        set b = 1;

        set b = 2;
    end if;
end
---
create procedure p()
begin
    set a = 1;
    set b = 2; set c = 3;
    if a = 1 then
        set b = 1;
        set b = 2;
    end if;
end
`);

layouts('Settings: THEN on a line of its own, its statements and END IF', { dialect: 'mysql', options: { IMP_IF_THEN_WRAP_THEN: true, IMP_IF_THEN_INDENT_THEN_ELSE: true, IMP_IF_THEN_INDENT_END: true } }, `
create procedure p() begin if a = 1 then set b = 1; elseif a = 2 then
set b = 2; else set b = 3; end if; end
---
create procedure p()
begin
    if a = 1
        then
            set b = 1;
        elseif a = 2
            then
                set b = 2;
        else
            set b = 3;
        end if;
end
`);

layouts('Settings: IF never on one line, ELSE and the statements beside the words before them', { dialect: 'mysql', options: { IMP_IF_THEN_COLLAPSE: false, IMP_IF_THEN_WRAP_ELSE: false, IMP_IF_THEN_WRAP_INNER: false } }, `
create procedure p() begin if a = 1 then set b = 1; elseif a = 2 then set b = 2; else set b = 3; end if; end
---
create procedure p()
begin
    if a = 1 then set b = 1;
    elseif a = 2 then set b = 2; else set b = 3;
    end if;
end
`);

layouts('Settings: loops on one line', { dialect: 'mysql', options: { IMP_LOOP_COLLAPSE: true } }, `
create procedure p() begin while a < 3 do set a = a + 1; end while; l: loop leave l; end loop l; end
---
create procedure p()
begin
    while a < 3 do set a = a + 1; end while; l: loop leave l; end loop l;
end
`);

layouts('Settings: DO behind the condition', { dialect: 'mysql', options: { IMP_LOOP_LOOP_WRAP: false } }, `
create procedure p() begin while a < 3 do set a = a + 1; end while; end
---
create procedure p()
begin
    while a < 3 do
        set a = a + 1;
    end while;
end
`);

layouts('Settings: DO below WHILE, END to the right', { dialect: 'mysql', options: { IMP_LOOP_LOOP_INDENT: false, IMP_LOOP_END_INDENT: true } }, `
create procedure p() begin while a < 3 do set a = a + 1; end while; l: loop leave l; end loop l; repeat set a = 1; until a = 1 end repeat; end
---
create procedure p()
begin
    while a < 3
    do
        set a = a + 1;
        end while;
    l:
    loop
        leave l;
        end loop l;
    repeat
        set a = 1;
        until a = 1 end repeat;
end
`);

layouts('Settings: breaks of the text are not kept, but for those between statements', { dialect: 'mysql', options: { 'common.KEEP_LINE_BREAKS': false } }, `
create procedure p()
begin
    set a =
        1;
    if a = 1 then
        set b = 1;
    end if;
    if a = 1 then -- one
        set b = 1;
    end if;
end
---
create procedure p()
begin
    set a = 1;
    if a = 1 then set b = 1; end if;
    if a = 1 then -- one
        set b = 1;
    end if;
end
`);

layouts('H2: triggers call a class', { dialect: 'h2' }, `
create trigger dry before insert, update on plant for each row call 'org.garden.Dry'
---
create trigger dry
    before insert, update
    on plant
    for each row
call 'org.garden.Dry'
===
create trigger dry after delete on plant for each row queue 10 nowait call 'org.garden.Dry'
---
create trigger dry
    after delete
    on plant
    for each row queue 10 nowait
call 'org.garden.Dry'
===
create trigger dry before insert on plant for each row as $$ x $$
---
create trigger dry
    before insert
    on plant
    for each row as $$ x $$
`);

// DataGrip does not know these and leaves most of their lines as they are. This is our own way.
layouts('MariaDB: everything in a package has a line', { dialect: 'mariadb' }, `
create or replace package garden as procedure water(p_id int); function height_of(p_id int) returns int; end
---
create or replace package garden as
    procedure water(p_id int);
    function height_of(p_id int) returns int;
end
===
create package body garden declare n int default 1; procedure water(p_id int) begin set n = p_id; set n = 2; end; -- one

set n = 3; end
---
create package body garden
    declare n int default 1;
    procedure water(p_id int)
    begin
        set n = p_id; set n = 2;
    end; -- one

    set n = 3;
end
`);

layouts('MySQL: behind the long line of an event its statement has a line for each clause and no more', { dialect: 'mysql' }, `
/*!50106 CREATE*/ /*!50117 DEFINER=\`root\`@\`localhost\`*/ /*!50106 EVENT \`rain\` ON SCHEDULE EVERY 1 DAY STARTS '2026-01-01 00:00:00' ON COMPLETION NOT PRESERVE ENABLE DO DELETE FROM log WHERE id = 1 */ ;;
---
/*!50106 CREATE */ /*!50117 DEFINER =\`root\`@\`localhost\`*/ /*!50106 EVENT \`rain\` ON SCHEDULE EVERY 1 DAY STARTS '2026-01-01 00:00:00' ON COMPLETION NOT PRESERVE ENABLE DO DELETE
                                                                                                                                                                          FROM log
                                                                                                                                                                          WHERE id = 1 */;;
===
create event rain on schedule every 1 day starts '2026-01-01 00:00:00' on completion not preserve enable comment 'watering' do call grow(1, 2)
---
create event rain on schedule every 1 day starts '2026-01-01 00:00:00' on completion not preserve enable comment 'watering' do call grow(1, 2)
`);
