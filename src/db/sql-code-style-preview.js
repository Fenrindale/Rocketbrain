'use strict';

// The preview of Editor > Code Style > SQL (desktop/workbench/rocketbrainSqlCodeStylePage.ts): a sample for each tab, laid out by the formatter itself with the settings of the page as they stand there.
// The samples are our own. Each has the parts that the rows of its tab are about.

const { layout } = require('./sql-layout');
const { cleanStyle } = require('./sql-code-style');
const { dialectOf } = require('./syntax');
const { SQL_DIALECTS } = require('./sql-dialect-mappings');

const QUERIES = `with recent as (select customer_id, max(placed) as last_day from orders group by customer_id), big as (select id from orders where total > 1000)
select c.id, c.full_name as name, count(*) as orders, -- all of them
  sum(o.total) as spent, r.last_day, -- the newest one
  coalesce(c.city, 'none') as city, c.phone, c.mail
from customer c join orders o on o.customer_id = c.id left join recent r on r.customer_id = c.id
where c.active = 1 and (o.total > 100 or c.kind = 'gold') and o.id in (select id from big)
group by c.id, c.full_name having count(*) > 2 order by spent desc, c.id asc, name;
insert into tray (id, label, price) values (1, 'small', 2.5), (20, 'medium size', 12.75), (300, 'large', 100);
insert into orders (id, customer_id, placed, total, paid, shipped, note, street_and_number, city, postal_code, first_phone_number, mail)
select id, customer_id, placed, total, paid, shipped, note, street, city, code, phone, mail from old_orders;
update tray set label = 'flat', price_of_one = price * 2 where id = 1 or id = 20;
select distinct label from tray union all select name from box;
select *, t.id * 2 as twice from tray t, box b, (select id from shelf where place = 'left' order by id) s where t.id = b.id and exists(select 1 from lamp where lamp.id = b.id)
  and b.height = (select max(height) from box where place = b.place and color = b.color and material = b.material and price < 100);
insert into tray (id, label, price) values (1, 'tin', 2), (2, 'tin', 2), (3, 'wood', 3), (4, 'tin', 2), (5, 'tin', 1), (6, 'wood', 3), (7, 'tin', 2), (8, 'tin', 2), (9, 'porcelain', 9), (10, 'tin', 1), (11, 'tin', 2), (12, 'something between all of these', 4), (13, 'wood', 3);
with low as (select 1 as place), high as (select 9 as place) select * from low;
select distinct o.customer_id, o.street_and_number, o.city, o.postal_code, o.first_phone_number, o.second_phone_number, o.mail
from (select o.*, c.mail from orders o join customer c on c.id = o.customer_id and c.active = 1 and c.city = o.city and c.postal_code = o.postal_code and c.kind = 'gold') o
order by o.street_and_number desc,
  o.city asc, o.mail;`;
const DDL = `create table orders (id int not null, customer_id int not null, placed date default current_date not null, total decimal(9, 2) default 0, note varchar(200),
  constraint orders_pk primary key (id), constraint orders_customer_fk foreign key (customer_id) references customer (id) on delete cascade, check (total >= 0));
create table tray (id int constraint tray_pk primary key, label varchar(40));
alter table orders add paid int default 0 not null, add shipped date;
alter table orders add constraint orders_box_fk foreign key (box_id) references box (id) on delete set null on update cascade;
create index orders_placed_index on orders (placed, customer_id);
create view open_orders as select id, total from orders where paid = 0;`;
const EXPRESSIONS = `select a+b*2, (a + b)*(a-b), price>=10 and not sold, round(price*1.1,2), coalesce(label,name,'none'),
  case when total>1000 then 'large' when total>100 then 'medium' else 'small' end as size_name, case when total>1000 then 'a large one, which is not usual' when total>=2 then 'one of the others' else 'none' end,
  case kind when 1 then 'box' when 2 then 'tray, or something else that holds a number of boxes' else 'nothing of these, which is not usual' end as kind_name
from orders where (a,b) in ((1,2),(3,4)) and first_long_column_name + second_long_column_name + third_long_column_name + fourth_long_column_name
  + fifth_long_column_name + sixth_long_column_name > 100;`;
const CASE = `Create Table Customer_Order (Id Int Not Null, "Name" Varchar(40), Placed Date, Kind Order_Kind);
Select O.Id, Upper(O.Name) As Label, Count(*) As Number_Of_Rows From Customer_Order As O Where O.Placed >= Date '2026-01-01' Group By O.Id, O.Name;`;
const WRAPPING = `select id,
  name, city
from customer
where active = 1 and
      kind = 'gold';
-- a comment at the first column
  -- and one that is not there
select 1,
-- and one of them within a statement
  2;
/* a comment of several
   lines */
select id, name from customer where active = 1;`;
const TABS = `create table tray (id int, label varchar(40));
select t.id from tray t join box b on b.id = t.id join shelf s on s.id = b.id where t.id in (select id from lamp where watt > 40);`;
const CODE = {
  mysql: `create procedure tidy(in most int, out done int) begin declare found int default 0;
declare label varchar(40) default 'none';


select count(*) into found from orders;
if found > most then delete from orders where paid = 1;
set done = 1; elseif found = 0 then set done = 0; else set done = 2; end if;
while found > 0 do set found = found - 1; end while; end;
create procedure rest(a int, first_long_parameter_name varchar(40), second_long_parameter_name varchar(40), a_date date, third int) begin
if a = 1 then set a = 2; end if; select a; end;`,
  postgresql: `create function tidy(most int, label text default 'none') returns int as $$ declare found int := 0;
long_name text := label;
begin select count(*) into found from orders;


if found > most then delete from orders where paid;
return 1; elsif found = 0 then return 0; else return 2; end if;
for i in 1..10 loop found := found + i; end loop; if found = 7 then return 0; end if; return found; end; $$ language plpgsql immutable;
create function rest(a int, first_long_parameter_name varchar(40), second_long_parameter_name varchar(40), a_date date, third int) returns int as $$ select a $$ language sql;
select tidy(1);`,
  oracle: `create or replace procedure tidy(most in number, done out number) as found number := 0;
long_name varchar2(40) := 'none';
begin select count(*) into found from orders;


if found > most then delete from orders where paid = 1;
done := 1; elsif found = 0 then done := 0; else done := 2; end if;
for i in 1..10 loop found := found + i; end loop; while found > 0 loop found := found - 1; end loop; if found = 0 then return; end if; end;
/
create procedure rest(a number, first_long_parameter_name varchar2, second_long_parameter_name varchar2, a_date date, third number) is begin null; end;
/`,
  sqlserver: `create procedure tidy @most int, @done int output as begin declare @found int = 0, @label varchar(40) = 'none';
select @found = count(*) from orders;


if @found > @most begin delete from orders where paid = 1;
set @done = 1; end else set @done = 2;
while @found > 0 begin set @found = @found - 1; end end
go
select 1;`,
};
CODE.mariadb = CODE.generic = CODE.mysql; CODE.duckdb = CODE.postgresql;
const SAMPLES = { 'Case': CASE, 'Queries': QUERIES, 'DDL': DDL, 'Expressions': EXPRESSIONS, 'Tabs and Indents': TABS, 'Wrapping': WRAPPING };

// Schemas with their tables, the options behind a function and those of a table: what the other dialects do not have.
const OF_POSTGRES = `
create schema garden create table bed (id int)



create table plant (id int, bed_id int) create view oaks as select id from plant;
create function one() returns int as $$ select 1 $$ language sql immutable strict cost 10;`, OF_ORACLE = `
create table shelf (id int) tablespace garden pctfree 10 nologging;
create table lamp (id int)
tablespace garden pctfree 10 nologging;`;

/** The sample of a tab: { text, words: where its keywords stand }. style: what the page has staged. */
function previewOf({ tab, dialect, style, indent } = {}) {
  const grammar = dialectOf(SQL_DIALECTS.find(({ name }) => name === dialect)?.id ?? dialect), sample = tab === 'Code' ? CODE[grammar] ?? CODE.generic : (SAMPLES[tab] ?? QUERIES) + (tab !== 'DDL' ? '' : grammar === 'postgresql' ? OF_POSTGRES : grammar === 'oracle' ? OF_ORACLE : ''), options = cleanStyle(style), whole = value => Number.isSafeInteger(value) && value > 0 && value <= 32 ? value : 4;
  const lay = more => layout(sample, { dialect: tab === 'Code' && grammar === 'generic' ? 'mysql' : grammar, options: { ...options, ...more }, indent: { size: whole(indent?.size), tabSize: whole(indent?.tabSize), useTabs: indent?.useTabs === true } }).text, text = lay();
  // The formatter knows which words are keywords: those that a case for keywords changes.
  const [lower, upper] = [1, 2].map(KEYWORD_CASE => lay({ KEYWORD_CASE, BUILT_IN_CASE: 0, TYPE_CASE: 3 })), words = [];
  if (lower.length === text.length && upper.length === text.length) for (const match of text.matchAll(/[\p{L}_][\p{L}\p{N}_$]*/gu)) { const from = match.index, to = from + match[0].length; if (lower.slice(from, to) !== upper.slice(from, to)) words.push([from, to]); }
  return { text, words };
}

module.exports = { previewOf };
