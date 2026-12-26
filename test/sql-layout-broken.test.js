'use strict';

// Statements that are still being typed or have a fault, and what nobody knows.

const assert = require('node:assert/strict');
const test = require('node:test');
const { layout } = require('../src/db/sql-layout');
const { layoutOf, layouts } = require('./helpers/sql-layout-cases');

layouts('What is still being typed', { dialect: 'postgresql' }, `
select a, from t where b = 1
---
select a,
from t
where b = 1
===
select a from t where
---
select a
from t
where
===
select a from t where a = 1 and
---
select a
from t
where a = 1 and
===
select a from t order by
---
select a
from t
order by
===
select a from t join
---
select a
from t
         join
===
insert into plant (id, name) values (1,
---
insert into plant (id, name)
values (1,
===
insert into plant (id, name) values
---
insert into plant (id, name)
values
===
update plant set
---
update plant
set
===
update plant set id = 1, where id = 2
---
update plant
set id = 1,
    where id = 2
===
delete from plant where
---
delete
from plant
where
===
select a from t where b in (select c from u where
---
select a
from t
where b in (select c from u where
`);

layouts('A word too many', { dialect: 'postgresql' }, `
select a from t foo bar baz where a = 1 and b = 2
---
select a
from t foo bar baz
where a = 1 and b = 2
===
select a b c, d from t where a = 1
---
select a b c, d
from t
where a = 1
===
select a from t where a = 1 b = 2 order by a
---
select a
from t
where a = 1 b = 2
order by a
`);

layouts('Words that nobody knows', { dialect: 'postgresql' }, `
water   the   plants
---
water   the   plants
===
water   the
plants
---
water   the
plants
===
select 1; water   the plants; select a from t
---
select 1;
water   the plants;
select a
from t
`);

layouts('A parenthesis without its end: nothing in it begins a line', { dialect: 'postgresql' }, `
select f(a, b from t
---
select f(a, b from t
===
select sum(a from t group by b
---
select sum(a from t group by b
===
select a from t where b in (1, 2 order by a
---
select a
from t
where b in (1, 2 order by a
===
insert into t (a, b values (1, 2)
---
insert into t (a, b values (1, 2)
`);

layouts('A routine that was taken out of its package', { dialect: 'oracle' }, `
procedure note(p_text varchar2) is
  begin
  null;
  end note;
---
procedure note(p_text varchar2) is
begin
    null;
end note;
===
function area return number is
  begin
  return 1;
  end area;
---
function area return number is
begin
    return 1;
end area;
===
member function area return number is
  begin
  return 1;
  end area;
---
member function area return number is
begin
    return 1;
end area;
===
  procedure note(p_text varchar2) is
  begin
  null;
  end note;
end;
---
procedure note(p_text varchar2) is
begin
    null;
end note;
end;
===
select 1 from dual;
  procedure note(p_text varchar2) is
  begin
  null;
  end note;
---
select 1
from dual;
procedure note(p_text varchar2) is
begin
    null;
end note;
`);

test('Every beginning of a statement is laid out without a change of its letters', () => {
  const texts = { postgresql: "insert into plant (id, name) values (1, 'oak') on conflict (id) do update set name = excluded.name", mysql: 'update plant p join bed b on p.bed = b.id set p.name = b.name where b.id in (select id from bed)', oracle: 'begin if a = 1 then update plant set id = 2; end if; end;', sqlserver: 'merge into plant p using bed b on p.bed = b.id when matched then update set p.name = b.name;' };
  for (const [dialect, text] of Object.entries(texts)) for (let size = 1; size <= text.length; size++) { const own = text.slice(0, size); if ((own.match(/'/g)?.length ?? 0) % 2) continue; layoutOf(own, { dialect, isUnstable: true, isBroken: true }); }
});

test('One statement with a fault does not change the layout of the others', () => {
  for (const fault of ['selec 1 from', 'select a, from t where', 'update plant set', 'insert into plant (', 'water the plants']) { const { text } = layout(`select   1;\n${fault};\nselect   a from t`, { dialect: 'postgresql' }); assert.ok(text.startsWith('select 1;\n'), text); assert.ok(text.endsWith(';\nselect a\nfrom t'), text); }
});

test('What is nested deeper than the reader goes stays as it is, and costs no time', () => {
  const nests = { sqlserver: `${'begin try '.repeat(3000)}select   1${' end try begin catch select 2 end catch'.repeat(3000)}`, postgresql: `select   ${'('.repeat(3000)}`, mysql: `select   ${'case when a then '.repeat(3000)}` };
  for (const [dialect, text] of Object.entries(nests)) { const started = process.hrtime.bigint(), done = layout(text, { dialect }); assert.ok(Number(process.hrtime.bigint() - started) / 1e6 < 5000); assert.equal(done.text, text); assert.equal(done.skipped.length, 1); }
});
layouts('An unknown first word: everything stays up to a word that begins a statement', { dialect: 'postgresql' }, `
selct  id,name from  plant where size=5 and( bed in(1,2) );
---
selct  id,name from  plant where size=5 and( bed in(1,2) );
===
selct id,
    name
  from plant
 where size = 5;
---
selct id,
    name
  from plant
 where size = 5;
===
xyz plant select id, name from bed where id = 1
---
xyz plant
select id, name
from bed
where id = 1
===
xyz plant delete from bed where id = 1 and name = 'x'
---
xyz plant
delete
from bed
where id = 1
  and name = 'x'
===
insrt into plant (id, name) values (1, 'oak'), (2, 'fir')
---
insrt into plant (id, name)
values (1, 'oak'),
       (2, 'fir')
===
from plant select id
---
from plant
select id
===
select id from plant;

delet from plant where id = 1;
select 2
---
select id
from plant;

delet from plant where id = 1;
select 2
===
xyz plant set size = 1 where id = 2
---
xyz plant
set size = 1 where id = 2
`);

layouts('The words of other dialects begin no statement', { dialect: 'mysql' }, `
insrt into plant(id, name) values(1, 'oak')
---
insrt into plant(id, name) values(1, 'oak')
===
xyz plant with old as (select 1) select * from old
---
xyz plant with old as (select 1)
select *
from old
===
xyz plant replace into bed (id) values (1)
---
xyz plant
replace into bed (id)
values (1)
`);

layouts('Behind a finished statement a clause begins a line only where it may still come', { dialect: 'postgresql' }, `
delete from plant where size = 1 from bed
---
delete
from plant
where size = 1 from bed
===
select id from plant where size = 1 where bed = 2
---
select id
from plant
where size = 1 where bed = 2
===
select id from plant order by size where bed = 2
---
select id
from plant
order by size where bed = 2
===
insert into plant (id) values (1) where size = 5
---
insert into plant (id)
values (1) where size = 5
===
call grow(1) from plant where size = 5
---
call grow(1) from plant where size = 5
===
values (1, 2) from plant where size = 5
---
values (1, 2) from plant
where size = 5
===
select id from plant union select id from bed order
---
select id
from plant
union
select id
from bed
order
`);

layouts('A query in parentheses behind UNION, which SQLite does not know, is still a query', { dialect: 'sqlite' }, `
select id from plant where exists ((select 1 from bed where size = 5 limit 1))
---
select id
from plant
where exists ((select 1 from bed where size = 5 limit 1))
===
select id from plant where bed in ((select id from bed where size = 5))
---
select id
from plant
where bed in ((select id from bed where size = 5))
`);
