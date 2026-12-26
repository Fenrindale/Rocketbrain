'use strict';

// Capitals and quotes: the only settings that change more than white space.

const assert = require('node:assert/strict');
const test = require('node:test');
const { layoutOf, layouts } = require('./helpers/sql-layout-cases');

layouts('Keywords in capitals, names as titles, types in capitals', { dialect: 'postgresql', options: { KEYWORD_CASE: 2, IDENTIFIER_CASE: 5, TYPE_CASE: 2 }, isWorded: true }, `
select id, name as n from plant where id = 1
---
SELECT Id, Name AS N
FROM Plant
WHERE Id = 1
===
create table plant (id int not null, name varchar(10) default 'x')
---
CREATE TABLE Plant
(
    Id   INT NOT NULL,
    Name VARCHAR(10) DEFAULT 'x'
)
===
grant select, insert on plant to gardener
---
GRANT SELECT, INSERT ON Plant TO Gardener
===
comment on column plant.kind is 'x'
---
COMMENT ON COLUMN Plant.Kind IS 'x'
===
alter function garden.grow(int, text) owner to gardener
---
ALTER FUNCTION Garden.Grow(INT, TEXT) OWNER TO Gardener
===
copy plant (id, name) from stdin
---
COPY Plant (Id, Name) FROM STDIN
===
truncate table plant
---
TRUNCATE TABLE Plant
===
insert into plant (id) values (1) on conflict on constraint plant_pk do nothing
---
INSERT INTO Plant (Id)
VALUES (1)
ON CONFLICT ON CONSTRAINT Plant_Pk DO NOTHING
===
insert into plant (id) values (default)
---
INSERT INTO Plant (Id)
VALUES (default)
===
analyze plant
---
ANALYZE Plant
`);

layouts('The keywords alone never change a name', { dialect: 'postgresql', options: { KEYWORD_CASE: 2 }, isWorded: true }, `
grant select on plant to gardener
---
GRANT SELECT ON plant TO gardener
===
create schema garden
---
CREATE SCHEMA garden
===
drop role gardener
---
DROP ROLE gardener
===
select "Id" from "Plant"
---
SELECT "Id"
FROM "Plant"
===
comment on table plant is 'x'
---
COMMENT ON TABLE plant IS 'x'
===
select a from t foo bar baz where a = 1 and b = 2
---
SELECT a
FROM t foo bar baz
WHERE a = 1 AND b = 2
`);

layouts('Built-in functions', { dialect: 'postgresql', options: { BUILT_IN_CASE: 2 }, isWorded: true }, `
select now(), max(id), coalesce(id, 1), grow(id) from plant
---
select NOW(), MAX(id), COALESCE(id, 1), grow(id)
from plant
===
update plant set id = default
---
update plant
set id = default
`);

layouts('Types and pseudo columns of Oracle', { dialect: 'oracle', options: { KEYWORD_CASE: 5, IDENTIFIER_CASE: 5, TYPE_CASE: 2, BUILT_IN_CASE: 2 }, isWorded: true }, `
create table plant (a rowid, b clob, c number(5), d boolean)
---
Create Table Plant
(
    A ROWID,
    B CLOB,
    C NUMBER(5),
    D Boolean
)
===
create function f (a varchar2) return boolean is l_b pls_integer; begin return true; end;
---
Create Function F(A VARCHAR2) Return BOOLEAN Is
    L_B PLS_INTEGER;
Begin
    Return True;
End;
===
select rownum, rowid, sysdate from plant where rownum < 5
---
Select ROWNUM, Rowid, SYSDATE
From Plant
Where ROWNUM < 5
`);

layouts('Quotes around the names', { dialect: 'postgresql', options: { QUOTE_IDENTIFIER: 2 }, isWorded: true }, `
select id, p.name as n from plant p
---
select "id", "p"."name" as "n"
from "plant" "p"
===
insert into plant (id) values (1)
---
insert into "plant" ("id")
values (1)
`);

layouts('Brackets around the names', { dialect: 'sqlserver', options: { QUOTE_IDENTIFIER: 2 }, isWorded: true }, `
select id, p.name as n from dbo.plant p
---
select [id], [p].[name] as [n]
from [dbo].[plant] [p]
`);

layouts('Grave accents around the names', { dialect: 'mysql', options: { QUOTE_IDENTIFIER: 2 }, isWorded: true }, `
select id, p.name as n from plant p
---
select \`id\`, \`p\`.\`name\` as \`n\`
from \`plant\` \`p\`
`);

layouts('Names without quotes where they need none', { dialect: 'postgresql', options: { QUOTE_IDENTIFIER: 1 }, isWorded: true }, `
select "id", "Name", "order" from "plant"
---
select id, "Name", "order"
from plant
`);

// Decided by ourselves: the original writes the variables of SQL Server and MySQL in other capitals, but not where they are declared.
test('Variables have the capitals of the other names, and words of which nothing is known keep theirs', () => {
  const settings = { dialect: 'sqlserver', options: { KEYWORD_CASE: 2, IDENTIFIER_CASE: 5 }, isWorded: true };
  assert.equal(layoutOf('insert into @rows (id) values (@first)', settings), 'INSERT INTO @Rows (Id)\nVALUES (@First)');
  assert.equal(layoutOf('grant select on dbo.plant to gardener', settings), 'GRANT SELECT ON Dbo.Plant TO Gardener');
});

test('A guess is never put into quotes', () => {
  assert.equal(layoutOf('grant select on plant to gardener', { dialect: 'postgresql', options: { QUOTE_IDENTIFIER: 2 }, isWorded: true }), 'grant select on plant to gardener');
  assert.equal(layoutOf('select id from (delete from plant output deleted.id) as p', { dialect: 'sqlserver', options: { QUOTE_IDENTIFIER: 2 }, isWorded: true }).includes('[delete]'), false);
});

test('AS comes and goes also in a statement that is not finished', () => {
  const of = (text, choice, dialect = 'postgresql') => layoutOf(text, { dialect, options: { SELECT_USE_AS_WORD: choice }, isWorded: true, isBroken: true });
  assert.equal(of('select 1 x union;\nselect a  b from plant;', 1), 'select 1 as x\nunion;\nselect a as b\nfrom plant;'); assert.equal(of('select 1 as x union', 2), 'select 1 x\nunion');
  assert.equal(of('replace plant', 1, 'mysql'), 'replace plant');
});

layouts('A word with a dollar sign of SQL Server is no name', { dialect: 'sqlserver', options: { IDENTIFIER_CASE: 2 }, isWorded: true }, `
merge into plant using bed on plant.id = bed.id when matched then delete output $action, inserted.id;
---
merge into PLANT
using BED
on PLANT.ID = BED.ID
when matched then delete output $action, INSERTED.ID;
`);

layouts('A name that gets quotes keeps its letters', { dialect: 'postgresql', options: { IDENTIFIER_CASE: 2, QUOTE_IDENTIFIER: 2 }, isWorded: true }, `
insert into Plant (Id, name) values (1, 'x')
---
insert into "Plant" ("Id", "name")
values (1, 'x')
===
select p.Id, "Bed" from Garden.plant p
---
select "p"."Id", "Bed"
from "Garden"."plant" "p"
`);

layouts('A name that loses its quotes is written like the others', { dialect: 'sqlserver', options: { IDENTIFIER_CASE: 2, QUOTED_IDENTIFIER_CASE: 1, QUOTE_IDENTIFIER: 1 }, isWorded: true }, `
select [Id], [the name], bed from Plant
---
select ID, [the name], BED
from PLANT
`);

test('The words of routines are keywords also where they stand like names', () => {
  const of = (text, dialect) => layoutOf(text, { dialect, options: { KEYWORD_CASE: 2 }, isWorded: true });
  assert.equal(of("do $$ begin perform grow(1); raise notice 'x' using detail = 'y'; raise too_dry; exception when others then null; when too_wet then null; end $$", 'postgresql').replace(/\s+/g, ' '),
    "DO $$ BEGIN PERFORM grow(1); RAISE NOTICE 'x' USING DETAIL = 'y'; RAISE too_dry; EXCEPTION WHEN OTHERS THEN NULL; WHEN too_wet THEN NULL; END $$");
  assert.match(of('create procedure p() begin declare exit handler for not found, sqlexception set done = 1; end', 'mysql'), /HANDLER FOR NOT FOUND, SQLEXCEPTION SET done = 1/);
  assert.match(of('begin if beds%isopen then exit when beds%notfound; end if; end;', 'oracle'), /beds%ISOPEN THEN\s+EXIT WHEN beds%NOTFOUND;/);
  assert.match(of('create or replace trigger t before insert or update on bed for each row begin if inserting or updating(\'id\') then :new.id := 1; end if; end;', 'oracle'), /IF INSERTING OR UPDATING \('id'\) THEN\s+:new\.id := 1;/);
  assert.match(of("select * from openrowset(bulk 'a.txt', single_blob) a", 'sqlserver'), /OPENROWSET\(BULK 'a.txt', SINGLE_BLOB\)/);
});

test('A way of an index, a storage engine and the parameters of a routine that is only named are no keywords', () => {
  const of = (text, dialect, options) => layoutOf(text, { dialect, options, isWorded: true });
  assert.equal(of('create index plant_name on plant using btree (name)', 'postgresql', { KEYWORD_CASE: 2 }), 'CREATE INDEX plant_name ON plant USING btree (name)');
  assert.match(of('create table bed (id int) engine = InnoDB', 'mysql', { IDENTIFIER_CASE: 2 }), /engine = InnoDB$/);
  const text = "comment on function garden.grow(speed text, bed int) is 'x'";
  assert.equal(of(text, 'postgresql', { IDENTIFIER_CASE: 2 }), "comment on function GARDEN.GROW(speed text, bed int) is 'x'");
  assert.equal(of(text, 'postgresql', { TYPE_CASE: 2 }), "comment on function garden.grow(speed TEXT, bed INT) is 'x'");
});

test('Built-in types and types of the user: TRIGGER and SETOF of PostgreSQL, TABLE of SQL Server, rows of Oracle, the type that is made', () => {
  const of = (text, dialect, options = { TYPE_CASE: 2 }) => layoutOf(text, { dialect, options, isWorded: true }).replace(/\s+/g, ' ');
  assert.match(of('create function f(a anyelement) returns setof record as $$ select 1 $$ language sql', 'postgresql'), /f\(a ANYELEMENT\) returns SETOF RECORD as/);
  assert.match(of('declare @t table (id int)', 'sqlserver'), /@t TABLE \( id INT \)/);
  assert.match(of('create type beds as table of number', 'oracle'), /as TABLE OF NUMBER/);
  assert.match(of("create type garden.kind as enum ('dry')", 'postgresql', { CUSTOM_TYPE_CASE: 2, IDENTIFIER_CASE: 1 }), /create type garden\.KIND as enum/);
  assert.match(of('select a::garden.kind from bed', 'postgresql', { CUSTOM_TYPE_CASE: 2, IDENTIFIER_CASE: 1 }), /a::garden\.KIND/);
  assert.match(of('create event e on schedule at current_timestamp + interval 1 hour do select 1', 'mysql', { BUILT_IN_CASE: 2 }), /at CURRENT_TIMESTAMP \+/);
});

test('A variable has the capitals of the other names wherever it stands', () => {
  const of = (text, dialect, options = { IDENTIFIER_CASE: 2 }) => layoutOf(text, { dialect, options, isWorded: true }).replace(/\s+/g, ' ');
  assert.equal(of('create procedure p @bed int as begin set @bed = @bed + @@rowcount; end', 'sqlserver'), 'create procedure P @BED int as begin set @BED = @BED + @@rowcount; end');
  assert.equal(of('while @@fetch_status = 0 set @bed = 1', 'sqlserver', { BUILT_IN_CASE: 2 }), 'while @@FETCH_STATUS = 0 set @bed = 1');
  assert.equal(of("select @bed, @'odd one', :bed from plant", 'mysql'), "select @BED, @'odd one', :bed from PLANT");
  assert.match(of('create or replace trigger t before insert on bed for each row begin :new.id := :old.id; end;', 'oracle'), /:NEW\.ID := :OLD\.ID;/);
});
