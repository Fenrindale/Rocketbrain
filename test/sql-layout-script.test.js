'use strict';

// What stands between the statements of a script, comments, and the parts that stay as they are.

const assert = require('node:assert/strict');
const test = require('node:test');
const { layout } = require('../src/db/sql-layout');
const { layoutOf, layouts } = require('./helpers/sql-layout-cases');

layouts('Between the statements', { dialect: 'postgresql' }, `
select 1;select 2;





select 3
---
select 1;
select 2;



select 3
===
select 1
;

;select 2
---
select 1
;
;
select 2
===
select 1; -- one
select 2
---
select 1; -- one
select 2
===
select 1;
-- one
-- two
select 2
---
select 1;
-- one
-- two
select 2
===
-- one
select 1 /* two */ ; /* three */
---
-- one
select 1 /* two */ ; /* three */
===
/* one */ select a, b from t; /* two */

/* three */
select 2
---
/* one */ select a, b
          from t;
/* two */

/* three */
select 2
`);

layouts('GO and lines with a slash', { dialect: 'sqlserver' }, `
select 1
go
select 2
go
---
select 1
go
select 2
go
===
create view v as select 1 as a
go




select 2
---
create view v as
select 1 as a
go



select 2
`);

layouts('A slash ends a block', { dialect: 'oracle' }, `
begin null; end;
/
select 1 from dual;
---
begin
    null;
end;
/
select 1
from dual;
===
create or replace view v as select 1 as a from dual;
/
select 2 from dual
---
create or replace view v as
select 1 as a
from dual;
/
select 2
from dual
`);

layouts('Settings: a semicolon with a line of its own', { dialect: 'postgresql', options: { SCRIPT_STMT_SEMICOLON_WRAP: 1 } }, `
select 1; select 2;
---
select 1
;
select 2
;
===
select 1

;select 2
---
select 1

;
select 2
`);

layouts('Settings: a semicolon behind its statement', { dialect: 'postgresql', options: { SCRIPT_STMT_SEMICOLON_WRAP: 2 } }, `
select 1
;
select 2

;
---
select 1;
select 2;
`);

layouts('Settings: a blank line between the statements', { dialect: 'postgresql', options: { SCRIPT_STMT_FOLLOWS_BLANK_LINE: 1 } }, `
select 1;select 2;
select 3
---
select 1;

select 2;

select 3
===
select 1;
-- one
select 2
---
select 1;
-- one
select 2
`);

layouts('Comments stay where they are', { dialect: 'postgresql' }, `
select a, -- one
b from t -- two
where a = 1 -- three
and b = 2
---
select a, -- one
       b
from t -- two
where a = 1 -- three
  and b = 2
===
select /* one */ a from /* two */ t where /* three */ a = 1
---
select /* one */ a
from /* two */ t
where /* three */ a = 1
===
insert into plant -- one
(id, -- two
name) -- three
values (1, -- four
'oak') -- five
, (2, 'fir')
---
insert into plant -- one
(id, -- two
 name) -- three
values (1, -- four
        'oak') -- five
     , (2, 'fir')
===
update plant -- one
set id = 1, -- two
name = 'oak' -- three
where id = 2
---
update plant -- one
set id   = 1,    -- two
    name = 'oak' -- three
where id = 2
===
delete from plant -- one
where id = 1 /* two */
---
delete
from plant -- one
where id = 1 /* two */
`);

layouts('Between @formatter:off and @formatter:on nothing changes', { dialect: 'postgresql' }, `
select   1;
-- @formatter:off
select   2;
select   3   ;
-- @formatter:on
select   4
---
select 1;
-- @formatter:off
select   2;
select   3   ;
-- @formatter:on
select 4
===
select   a,
-- @formatter:off
b   ,   c,
-- @formatter:on
d   from t
---
select a,
-- @formatter:off
b   ,   c,
-- @formatter:on
       d
from t
===
/* @formatter:off */
select   1;
---
/* @formatter:off */
select   1;
`);

layouts('Settings: Disable formatting', { dialect: 'postgresql', options: { DISABLE_FORMATTING: true } }, `
select   1 ;




select 2   from t
---
select   1 ;




select 2   from t
`);

layouts('Parameters', { dialect: 'postgresql' }, `
select a from t where a = ? and b = :name and c = $1
---
select a
from t
where a = ?
  and b = :name
  and c = $1
===
insert into plant (id, name) values (?, :name)
---
insert into plant (id, name)
values (?, :name)
`);

layouts('A name of the text around it', { dialect: 'mysql' }, `
select a from \${table} where b = \${value}
---
select a
from \${table}
where b = \${value}
`);

layouts('The semicolon of MERGE is a part of the statement', { dialect: 'sqlserver', options: { SCRIPT_STMT_SEMICOLON_WRAP: 1 } }, `
merge into t using u on a = b when matched then delete;
---
merge into t
using u
on a = b
when matched then delete;
===
merge into t using u on a = b when matched then delete
;
---
merge into t
using u
on a = b
when matched then delete
    ;
`);

layouts('The lines for another delimiter', { dialect: 'mysql' }, `
select 2;




delimiter //




select 3 //
delimiter ;
---
select 2;


delimiter //


select 3 //
delimiter ;
`);

layouts('A question mark that touches a sign can be a part of an operator', { dialect: 'postgresql' }, `
select a from t where c=? and d= ? and e =? and f = ?
---
select a
from t
where c=?
  and d = ?
  and e =?
  and f = ?
===
update t set a=? where b=?
---
update t
set a=?
where b=?
`);

layouts('Variables of sqlcmd and of templates', { dialect: 'sqlserver' }, `
select a from $(db).dbo.t where b = $(v)
---
select a
from $(db).dbo.t
where b = $(v)
===
select a from \${s}.t where b = \${v} and c = #{id}
---
select a
from \${s}.t
where b = \${v}
  and c = #{id}
===
insert into #{t} (a, b) values (#{a}, #{b})
---
insert into #{t} (a, b)
values (#{a}, #{b})
`);

layouts('A name that a template puts together is one word', { dialect: 'postgresql' }, `
select a from t_\${year} where b = 1
---
select a
from t_\${year}
where b = 1
===
select a from \${prefix}_t where b = 1
---
select a
from \${prefix}_t
where b = 1
`);

layouts('What SQL*Plus gets stays as it is written', { dialect: 'oracle' }, `
prompt a  b
select 1 from dual;
---
prompt a  b
select 1
from dual;
===
spool   x.txt
select 1 from dual;
---
spool   x.txt
select 1
from dual;
===
exec   grow(1,2)
select 1 from dual;
---
exec   grow(1,2)
select 1
from dual;
===
rem  a   b
select 1 from dual;
---
rem  a   b
select 1
from dual;
===
show   errors
---
show   errors
`);

test('A number behind GO stays on its line', () => {
  assert.equal(layoutOf('select   1\ngo 5\nselect 2', { dialect: 'sqlserver' }), 'select 1\ngo 5\nselect 2');
});

test('A comment of every kind at every place stays between the same words, and the layout of the layout is the same', () => {
  const texts = { postgresql: 'insert into plant (id, name) values (1, 2), (3, 4) on conflict (id) do update set name = 5 returning id', mysql: 'update plant p join bed b on p.bed = b.id set p.name = 1, p.seen = 2 where b.id = 3', oracle: 'delete from plant where id = 1 and name in (2, 3)', sqlserver: 'merge into plant p using bed b on p.bed = b.id when matched then update set p.name = b.name;' };
  for (const [dialect, text] of Object.entries(texts)) {
    const words = text.match(/[\w.]+|[^\s\w]/g); for (let at = 0; at <= words.length; at++) for (const comment of ['/* one */', '-- one\n', '\n-- one\n', '\n/* one */\n', '/* one\n  two */']) {
      const before = words.slice(0, at).join(''), own = layoutOf([...words.slice(0, at), comment, ...words.slice(at)].join(' '), { dialect, isUnstable: true }); assert.equal(own.slice(0, own.indexOf(comment.trim())).replace(/\s/g, ''), before, own);
    }
  }
});

test('A chosen part changes only the white space that touches it', () => {
  const text = 'insert into plant (id,name)   values (1,2);\nupdate   plant   set   id  =  1;\ndelete   from plant'; const from = text.indexOf('update'), to = text.indexOf(';\ndelete');
  const done = layout(text, { dialect: 'postgresql', from, to }); assert.equal(done.text, 'insert into plant (id,name)   values (1,2);\nupdate plant\nset id = 1;\ndelete   from plant'); for (const edit of done.edits) assert.ok(edit.start >= from && edit.end <= to);
  for (let start = 0; start < text.length; start += 3) for (let end = start + 1; end <= text.length; end += 5) { const { text: own, edits } = layout(text, { dialect: 'postgresql', from: start, to: end }); assert.equal(own.replace(/\s/g, ''), text.replace(/\s/g, '')); for (const edit of edits) assert.ok(edit.end >= start && edit.start <= end, `${start}-${end}: ${JSON.stringify(edit)}`); }
});

// Decided by ourselves: the original writes some words of these lines in capitals and breaks the line of PROMPT before FROM.
test('Lines for the program that sends the script stay as they are, also with a setting for capitals', () => {
  const options = { KEYWORD_CASE: 2, IDENTIFIER_CASE: 5 };
  assert.equal(layoutOf('prompt select  a from b\nselect 1 from t;', { dialect: 'oracle', options, isWorded: true }), 'prompt select  a from b\nSELECT 1\nFROM T;');
  assert.equal(layoutOf(':setvar a   from\nselect 1', { dialect: 'sqlserver', options, isWorded: true }), ':setvar a   from\nSELECT 1');
  assert.equal(layoutOf('.print   select from\nselect 1;', { dialect: 'sqlite', options, isWorded: true }), '.print   select from\nSELECT 1;');
});

test('What a template puts into a name stays beside it', () => {
  for (const dialect of ['mysql', 'oracle', 'sqlserver', 'postgresql', 'sqlite', 'h2']) assert.equal(layoutOf('select a_${x} from ${s}.t_${y}_z where b in (${c},${d}${e})', { dialect }).replace(/\s+/g, ' '), 'select a_${x} from ${s}.t_${y}_z where b in (${c}, ${d}${e})');
});

test('The rows behind COPY … FROM STDIN; stay as they are', () => {
  const rows = "1\tO'Neil\t\\N\n\n2\t  a  b ;\t\n\\."; assert.equal(layoutOf(`COPY  plant(id,name)  FROM  STDIN;\n${rows}\n\n\n\n\n\nselect  1;`, { dialect: 'postgresql' }), `COPY plant (id, name) FROM STDIN;\n${rows}\n\n\nselect 1;`);
  assert.equal(layoutOf(`copy plant from stdin;\r\n1\t\ta\r\n\\.\r\nselect  1;`, { dialect: 'postgresql' }), `copy plant from stdin;\r\n1\t\ta\r\n\\.\r\nselect 1;`);
});
