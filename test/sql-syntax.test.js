'use strict';

// The reader of whole SQL scripts (src/db/syntax), on which the SQL inspections stand.

const assert = require('node:assert/strict');
const test = require('node:test');
const { Node, childrenOf, parseScript, walk } = require('../src/db/syntax');

const read = (text, dialect, options) => parseScript(text, { dialect, ...options }).statements;
const part = (text, node) => text.slice(node.start, node.end);
const kindsIn = tree => { const found = new Set(); walk(tree, node => { found.add(node.kind); }); return found; };
/** Every node lies in its parent, beside the others and not over them, and knows the parent. */
function assertWhole(text, statements) {
  for (const { tree, start, end } of statements) if (tree) { assert.ok(tree.start >= start && tree.end <= end, text.slice(start, end)); walk(tree, node => { let last = node.start; assert.ok(node.start <= node.end, node.kind); for (const child of childrenOf(node)) { assert.equal(child.parent, node); assert.ok(child.start >= last && child.end <= node.end, `${child.kind} in ${node.kind}: ${part(text, node)}`); last = child.end; } }); }
}

/** What users write each day: one statement on each line. */
const EVERY_DAY = {
  sqlite: `create table t (id integer primary key autoincrement, name text not null unique collate nocase, n real default 0, boss integer references t (id) on delete cascade, made text default current_timestamp, check (n >= 0)) strict
select id, ifnull(n, 0) as a from t where name glob 'a*' and n is not null group by a order by a limit 5 offset 2
insert into t (name) values ('a'), ('b') on conflict (name) do update set n = n + excluded.n where n > 0 returning id, name
insert or ignore into t (name) select name from t where rowid = 1
with recursive up (id, boss) as (select id, boss from t union all select t.id, t.boss from t join up on t.id = up.boss) select * from up
create trigger kept after update of n on t for each row when new.n <> old.n begin insert into log (what) values (old.n || new.n); delete from t where id = new.id; end
create virtual table words using fts5(title, body)
pragma foreign_keys = on
update t set n = o.n from other o where o.id = t.id`,
  mysql: `create table t (id int unsigned not null auto_increment primary key, kind enum('a', 'b') default 'a', at timestamp default current_timestamp on update current_timestamp, key by_kind (kind), constraint up foreign key (boss) references t (id) on delete set null) engine = InnoDB default charset = utf8mb4 comment 'x'
select sql_calc_found_rows id, if(n > 1, 'x', 'y') as f from t force index (by_kind) where name regexp '^a' having f = 'x' limit 10, 5
select group_concat(distinct name order by name separator ', ') from t group by kind with rollup
insert into t (name, n) values ('a', 1) on duplicate key update n = values(n) + n
insert into t set name = 'a', n = default
replace into t (id) values (1)
update t a join t b on b.id = a.boss set a.n = b.n, a.name = 'x' where b.n > 1
delete a from t a left join log l on l.t_id = a.id where l.id is null
select @n := @n + 1 as n from t, (select @n := 0) init
select date_add(at, interval 1 day), json_unquote(data->'$.a'), data->>'$.b' from t where at < now() - interval 30 day
alter table t add column x int after id, drop index by_kind, modify name varchar(20) not null, change n m int
show create table t
call fill(1, @out)`,
  mariadb: `insert into t (name) values ('a') returning id
create or replace table t (id int primary key)
delete from t where id = 1 returning id
alter table t add column if not exists x int`,
  postgresql: `create table t (id serial primary key, data jsonb, tags text[], at timestamptz default now(), n numeric(10, 2) generated always as (1 + 1) stored, exclude using gist (at with =))
select id, data->>'name', tags[1], '1'::int, array[1, 2] from t where data @> '{}' and 'x' = any (tags) and at > now() - interval '1 day'
select distinct on (boss) boss, id from t order by boss, at desc nulls last
select count(*) filter (where n > 1), sum(n) over w from t window w as (partition by boss order by at rows between 1 preceding and current row)
select t.id, l.what from t left join lateral (select what from log where log.t_id = t.id limit 1) l on true
insert into t (id, n) values (1, 2) on conflict (id) do update set n = excluded.n where t.n is distinct from excluded.n returning *
with gone as (delete from t where n = 0 returning id) insert into log (t_id) select id from gone
select x.a from (values (1, 'a'), (2, 'b')) as x (a, b), generate_series(1, 3) with ordinality as g(n, o)
update t set (n, at) = (select 1, now()) from log where log.t_id = t.id
delete from t using log where log.t_id = t.id
select * from t for update skip locked
create index concurrently if not exists by_name on t using btree (lower(name) desc, n) include (id) where n > 1
create type mood as enum ('sad', 'ok')
create table part_1 partition of part for values from ('2026-01-01') to ('2027-01-01')
alter table t alter column n type bigint using n::bigint, alter column n set not null, add constraint positive check (n > 0)
comment on table t is 'x'
do $$ begin perform 1; end $$
select a.id from only (t) a join only (app.u) on true
copy t from stdin`,
  sqlserver: `create table dbo.t (id int identity(1, 1) primary key, name nvarchar(50) not null, total as (n * 2) persisted, made datetime2 default sysdatetime())
select top (10) with ties id, [odd name], n'x' as y from dbo.t with (nolock) where name like N'a[bc]%' order by made desc
select t.id, x.what from dbo.t t outer apply (select top 1 what from log l where l.t_id = t.id order by l.id desc) x
select p.a, p.b from (select boss, name, n from t) s pivot (sum(n) for name in ([a], [b])) p
insert into t (name) output inserted.id into @new (id) values ('a')
update t set n += 1 output deleted.n from t join log l on l.t_id = t.id
merge t as target using @new as source on target.id = source.id when matched and source.n > 1 then update set n = source.n when not matched by target then insert (n) values (source.n) when not matched by source then delete output $action;
select id from t order by id offset 10 rows fetch next 5 rows only option (recompile)
declare @i int = 1, @s nvarchar(max)
exec dbo.fill @name = N'x', @id = @new output
select name into #copy from t
select cast(n as decimal(10, 2)), convert(varchar(10), made, 120), try_cast(name as int), iif(n > 1, 1, 0) from t`,
  oracle: `create table t (id number generated always as identity primary key, name varchar2(50 char) not null, made date default sysdate)
select id, nvl(n, 0) day from t where rownum <= 10 and made > sysdate - 7 order by n desc nulls last
select level, lpad(' ', 2 * level) || name from t start with boss is null connect by nocycle prior id = boss order siblings by name
select a.name from t a, t b where a.boss = b.id (+)
select listagg(name, ', ') within group (order by name), max(n) keep (dense_rank first order by made) from t
merge into t d using (select 1 id from dual) s on (d.id = s.id) when matched then update set d.name = 'x' where d.n > 0 when not matched then insert (name) values ('y')
insert all when n > 1 then into t (n) values (n) else into log (id) values (1) select n from t
select date '2026-01-01' from dual minus select sysdate from dual
update t set (id, n) = (select 1, 2 from dual) where rowid = 'x'
create sequence counted start with 1`,
  h2: `create table t (id int auto_increment primary key, name varchar(20) not null, at timestamp with time zone)
merge into t (id, name) key (id) values (1, 'a')
select id from t where name ilike 'a%' qualify row_number() over (partition by name order by id) = 1 limit 3
create alias twice for "org.example.Numbers.twice"
alter table t alter column name rename to title`,
  generic: `select a, count(*) from t left outer join u on t.id = u.id group by a having count(*) > 1 order by 1
insert into t (a) values (1)
update t set a = a + 1 where b between 1 and 2
delete from t where a in (select a from u)
create view v as select a from t`
};
test('the statements of every day have a tree in their dialect', () => {
  for (const [dialect, list] of Object.entries(EVERY_DAY)) {
    for (const text of list.split('\n')) { const [statement, ...more] = read(text, dialect); assert.ok(statement.tree, `${dialect}: ${text}`); assert.equal(more.length, 0, text); assert.equal(kindsIn(statement.tree).has('unknown'), text.includes('virtual table'), text); }
    const text = list.replaceAll(/;?\n/gu, ';\n'), statements = read(text, dialect); assert.equal(statements.length, list.split('\n').length, dialect); assertWhole(text, statements);
  }
});

test('a statement that is not understood has no tree, and the ones beside it have theirs', () => {
  for (const dialect of ['mysql', 'postgresql', 'sqlite', 'sqlserver', 'oracle', 'h2', 'generic']) {
    const text = 'select 1; select from where 1; select a b c from t; select (1; select 2 from t', trees = read(text, dialect).map(({ tree }) => Boolean(tree));
    assert.deepEqual(trees, [true, false, false, false, true], dialect);
  }
  assert.equal(read("select 'never closed", 'mysql').length, 0); assert.equal(parseScript("select 'never closed", { dialect: 'mysql' }).open, true);
});

test('a dialect does not take what only another one writes', () => {
  const only = [['postgresql', 'select a::int[] from t'], ['mysql', 'select 1 from t limit 1, 2'], ['sqlserver', 'select [a b] from [t]'], ['oracle', 'select a from t where a = b (+)'], ['sqlserver', 'select top 3 a from t']];
  for (const [dialect, text] of only) for (const other of ['mysql', 'postgresql', 'oracle', 'sqlserver']) assert.equal(Boolean(read(text, other)[0].tree), other === dialect, `${other}: ${text}`);
  // "x" is a text in MySQL, unless the server is told that it is a name.
  const kind = options => read('select "x"', 'mysql', options)[0].tree.body.items[0].expression.kind; assert.deepEqual([kind(), kind({ ansiQuotes: true })], ['string', 'name']);
});

test('operators bind as the servers bind them', () => {
  const shape = (text, dialect) => { const show = node => node.kind === 'binary' ? `(${show(node.left)} ${node.operator} ${show(node.right)})` : node.kind === 'not' ? `(NOT ${show(node.value)})` : node.kind === 'unary' ? `(${node.operator}${show(node.value)})` : node.kind === 'cast' ? `(${show(node.value)}::)` : part(text, node); return show(read(text, dialect)[0].tree.body.items[0].expression); };
  assert.equal(shape('select a or b and not c = 1 + 2 * 3', 'postgresql'), '(a OR (b AND (NOT (c = (1 + (2 * 3))))))'); assert.equal(shape('select a - b - c || d', 'oracle'), '(((a - b) - c) || d)'); assert.equal(shape('select -a::int + b', 'postgresql'), '((-(a::)) + b)');
  // In MySQL || is OR.
  assert.equal(shape('select a || b and c', 'mysql'), '(a || (b AND c))');
});

const ROUTINES = {
  mysql: `delimiter $$
create procedure fill(in p_name varchar(50), out p_id int)
begin
  declare n, m int default 0;
  declare cur cursor for select name from t;
  declare continue handler for not found set n = 1;
  insert into t (name) values (p_name);
  set p_id = last_insert_id();
  if n > 1 then signal sqlstate '45000' set message_text = 'x'; elseif n = 0 then set m = 1; else leave_it: begin end; end if;
  open cur;
  names: loop fetch cur into m; if n then leave names; end if; iterate names; end loop;
  while n > 0 do set n = n - 1; end while;
  repeat set n = n + 1; until n > 3 end repeat;
  case n when 1 then select 1; else select 2; end case;
  close cur;
end$$
create trigger kept before insert on t for each row set new.n = 1$$
delimiter ;
select 1;`,
  postgresql: `create or replace function touch(p_id int, p_by numeric default 1) returns numeric language plpgsql as $$
<<main>>
declare old_n numeric; row t%rowtype; c cursor (k int) for select id from t where id = k;
begin
  select n into strict old_n from t where id = p_id for update;
  if not found then raise exception 'no row %', p_id using errcode = 'P0002'; elsif old_n > 1 then null; else return 0; end if;
  for row in select * from t loop perform touch(row.id); continue when row.id = 1; end loop;
  for i in reverse 10 .. 1 by 2 loop exit; end loop;
  foreach p_by in array array[1, 2] loop raise notice '%', p_by; end loop;
  execute format('select %s', 1) into old_n using p_id;
  get diagnostics old_n = row_count;
  begin update t set n = 1; exception when unique_violation or others then raise; end;
  return query select 1;
  return old_n;
end $$;
select 1;`,
  sqlserver: `create procedure dbo.fill @name nvarchar(50), @id int = null output as
begin
  set nocount on
  declare @n int = 1, @new table (id int, name nvarchar(50))
  begin try
    begin transaction
    insert into dbo.t (name) values (@name)
    if @n > 1 print 'x' else begin set @n += 1 end
    commit
  end try
  begin catch
    if @@trancount > 0 rollback;
    throw
  end catch
  while @n < 3 begin set @n = @n + 1 if @n = 2 continue break end
  declare cur cursor local fast_forward for select name from t
  open cur fetch next from cur into @name close cur deallocate cur
  again: goto again
  raiserror('x', 16, 1)
  return 0
end
go
select 1`,
  oracle: `create or replace package body kit as
  calls number := 0;
  function total(p_boss in number) return number is s number; begin select sum(n) into s from t where boss = p_boss; return nvl(s, 0); exception when no_data_found then return 0; end total;
  procedure fill(p_name in varchar2, p_id out number) is
    l_row t%rowtype; l_name t.name%type; cursor names is select id, name from t; type t_ids is table of t.id%type index by pls_integer; ids t_ids; e exception;
  begin
    insert into t (name) values (p_name) returning id into p_id;
    for r in names loop if r.name = l_name then l_name := l_name || r.id; end if; exit when names%rowcount > 3; end loop;
    select id bulk collect into ids from t;
    forall i in 1 .. ids.count update t set n = 1 where id = ids(i);
    execute immediate 'delete from t where id = :1' using p_id;
    <<here>> case when p_id = 1 then raise e; else goto here; end case;
    commit;
  exception when e or dup_val_on_index then raise_application_error(-20001, sqlerrm); when others then rollback; raise;
  end fill;
end kit;
/
select 1 from dual;`
};
test('routines are read to their last statement', () => {
  const kinds = { mysql: 'block declare cursor-definition handler if branch loop case-statement open fetch close leave iterate assign create-trigger', postgresql: 'block variable-definition cursor-definition into raise loop perform execute-string diagnostics handler return null-statement', sqlserver: 'block declare table-definition try transaction loop goto label open fetch close deallocate raise return print', oracle: 'package create-routine cursor-definition type-definition exception-definition loop execute-string goto label case-statement handler raise' };
  for (const [dialect, text] of Object.entries(ROUTINES)) {
    const statements = read(text, dialect), trees = statements.map(({ tree }) => tree); assertWhole(text, statements); assert.equal(trees.at(-1).kind, 'query', dialect); const found = new Set(); for (const tree of trees) { assert.ok(tree, dialect); for (const kind of kindsIn(tree)) found.add(kind); }
    for (const tree of trees) walk(tree, node => { assert.ok(node.kind !== 'unknown', part(text, node)); }); for (const kind of kinds[dialect].split(' ')) assert.ok(found.has(kind), `${dialect}: ${kind}`);
  }
});

test('in a routine only the statement that is not understood is left out', () => {
  const text = 'create function f() returns int language plpgsql as $$ begin update t set a = 1; some new words here; delete from t; end $$; select 1;', [routine, query] = read(text, 'postgresql'), { body } = routine.tree.body;
  assert.deepEqual(body.map(node => node.kind), ['update', 'unknown', 'delete']); assert.equal(part(text, body[1]).trim(), 'some new words here'); assert.equal(query.tree.kind, 'query');
});

test('scripts are cut where the dialect cuts them', () => {
  const texts = (text, dialect) => read(text, dialect).map(({ start, end }) => text.slice(start, end));
  assert.deepEqual(texts('delimiter //\nselect 1; // select 2 //\ndelimiter ;\nselect 3;', 'mysql').map(text => text.replace(/;\s*$/u, '')), ['select 1', 'select 2', 'select 3']);
  assert.deepEqual(texts('select 1\nselect 2\ngo\nselect 3', 'sqlserver'), ['select 1', 'select 2', 'select 3']);
  assert.deepEqual(texts("select $a$ ; $a$; select 'x;y' -- ;\n; select 2", 'postgresql'), ['select $a$ ; $a$', "select 'x;y'", 'select 2']);
  assert.equal(read('begin null; end;\n/\nselect 1 from dual;', 'oracle').length, 2);
});

test('operators stand where their own dialect puts them', () => {
  const shape = (text, dialect) => { const show = node => node.kind === 'binary' ? `(${show(node.left)} ${node.operator} ${show(node.right)})` : node.kind === 'like' || node.kind === 'in' || node.kind === 'between' ? `[${childrenOf(node).map(show).join(' ')}]` : node.kind === 'unary' ? `(${node.operator}${show(node.value)})` : part(text, node); return show(read(text, dialect)[0].tree.body.items[0].expression); };
  // || binds closer than * in SQLite, and as + in the others. & | ^ stand beside + in SQL Server.
  assert.deepEqual([shape('select a * b || c', 'sqlite'), shape('select a * b || c', 'oracle')], ['(a * (b || c))', '((a * b) || c)']); assert.equal(shape('select a | b + c & d', 'sqlserver'), '(((a | b) + c) & d)');
  assert.deepEqual([shape('select a < b = c', 'sqlite'), shape('select a = b < c', 'sqlite')], ['((a < b) = c)', '(a = (b < c))']);
  // PostgreSQL compares behind LIKE, the others beside it.
  assert.equal(shape("select a like 'x' = b", 'postgresql'), "([a 'x'] = b)");
  // 'x' SIMILAR in SUBSTRING is no operator, and END is a name where nothing is open.
  assert.ok(read("select substring(a similar 'x' escape '#') from t", 'postgresql')[0].tree); for (const dialect of ['mysql', 'sqlite', 'oracle']) assert.equal(read('select t.end, case when end > 1 then end end from t', dialect)[0].tree?.kind, 'query', dialect);
});

test('two queries that are joined are a union, and SET is another kind', () => {
  const [{ tree }] = read('select 1 union all select 2 except select 3', 'postgresql'); assert.deepEqual([tree.body.kind, tree.body.left.kind], ['union', 'union']); assert.equal(read('set x = 1', 'mysql')[0].tree.kind, 'set');
});

test('types that a script makes', () => {
  const found = (text, dialect) => read(text, dialect).map(({ tree }) => tree), names = list => list.map(item => item.name.value);
  const [object, list, body] = found('create type address as object (street varchar2(40), zip number, member function line return varchar2);\n/\ncreate type addresses as table of address;\n/\ncreate type body address as member function line return varchar2 is begin return street; end; end;\n/\n', 'oracle');
  assert.deepEqual([object.kind, object.what, names(object.fields), list.what, list.of.name, body.isBody], ['create-type', 'OBJECT', ['street', 'zip'], 'TABLE', 'ADDRESS', true]);
  const [pair, mood, domain] = found("create type pair as (a int, b text); create type mood as enum ('sad', 'ok'); create domain short as varchar(5) not null default 'x' check (length(value) > 1);", 'postgresql');
  assert.deepEqual([names(pair.fields), mood.what, domain.what, domain.base.name, domain.notNull, domain.value.kind, domain.checks.length], [['a', 'b'], 'ENUM', 'DOMAIN', 'VARCHAR', true, 'string', 1]);
  const [table] = found('create type dbo.ids as table (id int not null primary key, n int)', 'sqlserver'); assert.deepEqual([table.what, names(table.table.columns)], ['TABLE', ['id', 'n']]);
  const [block] = found('declare type t_rec is record (id number, name varchar2(9) := 1); type t_list is table of t_rec index by pls_integer; type t_cur is ref cursor return t%rowtype; subtype small is number(3); type t_few is varray(3) of small; begin null; end;', 'oracle'), types = block.declarations;
  assert.deepEqual(types.map(({ kind, name, what }) => [kind, name.value, what]), [['type-definition', 't_rec', 'RECORD'], ['type-definition', 't_list', 'TABLE'], ['type-definition', 't_cur', 'REF CURSOR'], ['type-definition', 'small', 'SUBTYPE'], ['type-definition', 't_few', 'VARRAY']]);
  assert.deepEqual([names(types[0].fields), types[1].of.name, types[3].base.name, types[4].of.name], [['id', 'name'], 'T_REC', 'NUMBER', 'SMALL']);
});

test('a compound trigger has a block for each time', () => {
  const text = 'create or replace trigger kept for insert on t compound trigger n number := 0; before each row is begin n := n + 1; end before each row; after statement is begin delete from u where a = n; end after statement; end kept;\n/\nselect 1 from dual;', statements = read(text, 'oracle'); assertWhole(text, statements);
  const blocks = []; walk(statements[0].tree, node => { if (node.kind === 'block' && node.timing) blocks.push([node.kind, node.timing]); }); assert.deepEqual(blocks.map(([kind]) => kind), ['block', 'block']); assert.match(String(blocks[0][1]), /before each row/iu); assert.equal(statements[1].tree.kind, 'query');
});

test('names, labels and values that only one dialect writes', () => {
  const tree = (text, dialect) => { const [statement, ...more] = read(text, dialect); assert.equal(more.length, 0, text); assert.ok(statement.tree, `${dialect}: ${text}`); assert.ok(!kindsIn(statement.tree).has('unknown'), `${dialect}: ${text}`); return statement.tree; };
  for (const [dialect, text] of [['mysql', 'select @a.b.c'], ['mysql', 'alter table t rename u'], ['mysql', "create function f returns integer soname 'f.so'"], ['sqlserver', 'create table t (a int, b as (a * 2) * 1.1)'], ['h2', 'create table t (a int, b int as a * 2)'], ['oracle', 'select rows_of(1)(2) from dual'],
    ['oracle', 'select * from a partition by (d) right join b on a.x = b.x'], ['oracle', 'select * from b left join a partition by (d) on a.x = b.x'], ['oracle', "insert into t (a) values (1) log errors into e ('x') reject limit 5"], ['sqlserver', "with xmlnamespaces ('x' as n) select 1 as a"], ['postgresql', 'select f(variadic a) from t']]) tree(text, dialect);
  // INTO stands behind SELECT or behind FROM in PL/pgSQL, and CASE takes several values.
  const text = 'create function f() returns int language plpgsql as $$ declare x int; y int; begin select into x, y t.a, t.b from t; select a, b from t into x, y; case x when 1, 2 then y := 1; else null; end case; end $$', routine = tree(text, 'postgresql'), into = []; walk(routine, node => { if (node.kind === 'into') into.push(node.targets.length); }); assert.deepEqual(into, [2, 2]);
  const alias = tree('create function f(a int) returns int language plpgsql as $$ declare b alias for a; c alias for $1; begin return b; end $$', 'postgresql').body.declarations; assert.deepEqual(alias.map(({ kind, value }) => [kind, value.kind]), [['alias-definition', 'name'], ['alias-definition', 'parameter']]);
});

test('rare forms of daily statements have a tree', () => {
  for (const [dialect, texts] of Object.entries({
    postgresql: ['with recursive r as (select 1 as id) search breadth first by id set a cycle id set b to 1 default 0 using c select id, a, b, c from r', 'update t set tags[1:2] = null, lines[1].amount = 2', "select normalize('a', nfc), 'b' is nfkc normalized", 'select a[2:array_length(a, 1)], a[1:n - 1], a[1:b.c] from t', 'alter table if exists t rename to u'],
    oracle: ['select xmlelement("a", n) from t', "select chr(65 using nchar_cs), translate('a' using nchar_cs) from dual", 'with function f return number is begin return 1; end; procedure p is begin null; end; q as (select 1 as a from dual) select f, a from q', 'create trigger tr after logon on database begin null; end;', 'create trigger tr before drop on app.schema begin null; end;', 'call grow(1) into :x'],
    sqlserver: ['create trigger tr on database for drop_table as select 1', 'create trigger tr on all server for logon as select 1', 'drop trigger tr on database', 'select identity(int, 1, 1) as id into u from t', 'alter table t add constraint c check (a > 0), default 1 for a, b datetime2 not null, period for system_time (b, d)', 'insert into t (a) select a from (delete from u output deleted.a where b = 1) as d (a) where a > 5'],
    mysql: ["drop user if exists 'solo'@'%', 'other'", "drop role solo@localhost", "select get_format(date, 'eur')", 'select timestampdiff(month, a, b) from t'], h2: ["select date_trunc('month', d), convert(a, int) from t", "create trigger tr before insert on t for each row call \"app.Trigger\"", 'call 1 + 2', 'alter table t add constraint c foreign key (a) references u (b) on delete cascade nocheck']
  })) for (const text of texts) { const list = read(text, dialect); assert.equal(list.length, 1, text); assert.ok(list[0].tree, `${dialect}: ${text}`); }
  const names = tree => { const found = []; walk(tree, node => { if (node.kind === 'cte') found.push(...(node.made ?? []).map(({ value }) => value)); }); return found; }; assert.deepEqual(names(read('with recursive r as (select 1 as id) search breadth first by id set a cycle id set b to 1 default 0 using c select 1 from r', 'postgresql')[0].tree), ['a', 'b', 'c']);
});

test('what a template or a client puts into a text is one word with the letters beside it', () => {
  const placeholders = (text, dialect) => { const { tokens, statements } = parseScript(text, { dialect }); assert.ok(statements.every(({ tree }) => tree), `${dialect}: ${text}`); return tokens.filter(({ kind }) => kind === 'parameter').map(({ value }) => value); };
  for (const dialect of ['mysql', 'postgresql', 'oracle', 'sqlserver', 'sqlite']) assert.deepEqual(placeholders('select a_${x}, ${y}_b from ${s}.t_${z}_1 where b = ${v}${w}', dialect), ['a_${x}', '${y}_b', '${s}', 't_${z}_1', '${v}${w}']);
  // In MySQL a comment begins with #.
  for (const dialect of ['postgresql', 'oracle', 'sqlserver', 'sqlite']) assert.deepEqual(placeholders('select #{a} from #{t}', dialect), ['#{a}', '#{t}']);
  assert.deepEqual(placeholders('select a from $(db).dbo.t where b = $(value)', 'sqlserver'), ['$(db)', '$(value)']); assert.deepEqual(placeholders('select f$(1) from t$', 'oracle'), []);
});

test('a name that is still being typed takes no word of the statement', () => {
  for (const dialect of ['sqlite', 'mysql', 'postgresql', 'oracle', 'sqlserver', 'h2']) {
    for (const text of ['select t. from t', 'select id, t.\nfrom t where t.id = 1', 'select id from t where t. and id = 1', 'update t set a = t. where id = 1', 'select id from t join u on t. left join v on v.id = t.id']) assert.ok(!read(text, dialect)[0].tree, `${dialect}: ${text}`);
    // Without a space the word is the name.
    assert.ok(read('select t.left from t', dialect)[0].tree);
  }
});

test('of a function of PostgreSQL that returns a record some columns may lack their type', () => {
  const [{ tree }] = read('select * from f() t (a int, b, c text)', 'postgresql'), found = []; walk(tree, node => { if (node.kind === 'column-definition') found.push([node.name.value, Boolean(node.type)]); }); assert.deepEqual(found, [['a', true], ['b', false], ['c', true]]);
});

test('PostgreSQL looks into a body between $$, not into one in simple quotes', () => {
  const body = text => read(text, 'postgresql')[0].tree.body.kind; assert.equal(body('create function f() returns int language sql as $$ select 1 $$'), 'block'); assert.equal(body("create function f() returns int language sql as 'select 1'"), 'unknown');
});

test('a body in another language is no SQL', () => {
  const [routine, query] = read("create function f(a int) returns int language plpython3u as $$ return a if a else 1 $$; select 1;", 'postgresql'); assert.equal(routine.tree.isExternal, true); assert.ok(!kindsIn(routine.tree).has('unknown')); assert.equal(query.tree.kind, 'query');
});

test('a broken CASE of SQL Server does not take the statements behind it', () => {
  const kinds = read('create procedure p as begin select case when 1 = 1 then end from t end\ngo\nselect 2', 'sqlserver').map(({ tree }) => tree?.kind); assert.equal(kinds.at(-1), 'query');
});

test('an index holds what the dialect lets it hold', () => {
  const dialects = ['sqlite', 'oracle', 'postgresql', 'mysql', 'mariadb', 'sqlserver', 'h2'], taken = item => dialects.filter(dialect => read(`create index i on t (a, ${item})`, dialect)[0].tree);
  assert.deepEqual([taken('b desc'), taken('a + b'), taken('lower(b)'), taken('(a + b)')], [dialects, ['sqlite', 'oracle'], ['sqlite', 'oracle', 'postgresql'], ['sqlite', 'oracle', 'postgresql', 'mysql']]);
});

test('the parts of ALTER TABLE', () => {
  const actions = (text, dialect) => read(text, dialect)[0].tree.actions.map(({ word, what, name, to, ifExists }) => [word, what, name?.value, to?.value ?? to?.parts?.at(-1).value, Boolean(ifExists)]);
  assert.deepEqual(actions('alter table t drop column if exists a, drop b, alter column c set not null', 'postgresql'), [['DROP', 'COLUMN', 'a', undefined, true], ['DROP', 'COLUMN', 'b', undefined, false], ['ALTER', 'COLUMN', 'c', undefined, false]]);
  assert.deepEqual(actions('alter table t rename column a to b, rename u', 'mysql'), [['RENAME', 'COLUMN', 'a', 'b', false], ['RENAME', 'TABLE', undefined, 'u', false]]); assert.deepEqual(actions('alter table t drop column if exists a, b', 'sqlserver'), [['DROP', 'COLUMN', 'a', undefined, true], ['DROP', 'COLUMN', 'b', undefined, false]]);
});

test('damaged texts are read without an error', () => {
  // Always the same numbers, so a failure can be repeated.
  let seed = 11; const next = most => { seed = seed * 48271 % 2147483647; return seed % most; }, signs = ['(', ')', ';', "'", '"', '$$', ',', ' end ', ' begin ', ' select ', '--', '/*', '*/', '`', '[', ' as ', ' from ', '\n', ' case ', '@', '.', '\u{1F600}'];
  for (const [dialect, list] of Object.entries({ ...ROUTINES })) for (const source of [list, EVERY_DAY[dialect].replaceAll('\n', ';\n')]) for (let turn = 0; turn < 60; turn++) {
    let text = source; for (let change = next(4); change >= 0; change--) { const at = next(text.length), to = at + next(12); text = text.slice(0, at) + (next(2) ? signs[next(signs.length)] : '') + text.slice(next(2) ? to : at); } assertWhole(text, read(text, dialect));
  }
});

test('large texts are read in time', () => {
  const started = performance.now(), many = Array.from({ length: 2000 }, (_, at) => `select c.id, count(*) as n from customer c join orders o on o.customer_id = c.id where c.id = ${at} and o.state in ('a', 'b') group by c.id order by n desc;`).join('\n');
  assert.equal(read(many, 'postgresql').filter(({ tree }) => tree).length, 2000); assert.ok(read(`insert into t (a, b) values ${Array.from({ length: 12_000 }, (_, at) => `(${at}, 'x')`).join(', ')};`, 'mysql')[0].tree);
  // Nobody writes these; they may stay without a tree, but must not hold up the editor.
  for (const text of [`select ${'('.repeat(30_000)}1${')'.repeat(30_000)}`, `select ${'case when a then '.repeat(5000)}`, `select ${'1 + '.repeat(20_000)}1`, `select ${'(select '.repeat(5000)}`]) read(text, 'mysql');
  read(`select id from t ${'join u '.repeat(5000)}`, 'postgresql');
  // Usually about 200 ms; the bound is wide for a busy machine.
  assert.ok(performance.now() - started < 5000);
});

test('Node is what the trees are made of', () => { const [{ tree }] = read('select 1', 'mysql'); assert.ok(tree instanceof Node); });

test('A DELETE whose FROM stands on the next line begins a statement although no semicolon stands before it', () => {
  for (const dialect of ['mysql', 'postgresql', 'oracle', 'sqlserver', 'sqlite']) {
    const text = 'select 1\ndelete\nfrom shelf\nwhere id = 2;', statements = read(text, dialect); assert.deepEqual(statements.map(({ start, end }) => text.slice(start, end)), ['select 1', 'delete\nfrom shelf\nwhere id = 2'], dialect); assert.equal(statements[1].tree.kind, 'delete');
  }
  // PostgreSQL allows a column with this name.
  assert.equal(read('select id,\n       delete\nfrom shelf', 'postgresql').length, 1);
});

test('definitions of SQL Server go on in a line that begins with WITH, SET or a granted right', () => {
  for (const text of ["create login gardener\nwith password = 'x', check_policy = off", 'alter database garden\nset recovery simple', 'grant\nselect,\ninsert\non shelf to gardener', 'alter index ix_name on shelf\nrebuild\nwith (fillfactor = 80)', 'create statistics st on shelf (name)\nwith fullscan']) {
    const statements = read(`${text}\nselect 1`, 'sqlserver'); assert.deepEqual(statements.map(({ start, end }) => `${text}\nselect 1`.slice(start, end)), [text, 'select 1']); assert.equal(statements[0].tree.kind, 'other');
  }
  // These begin a statement of their own.
  for (const [first, second] of [['create synonym s for shelf', 'with q as (select 1 as a) select a from q'], ['alter login gardener disable', 'set nocount on'], ['create user u for login l', 'insert into shelf (id) values (1)']]) assert.equal(read(`${first}\n${second}`, 'sqlserver').length, 2, second);
});

test('what stands between the columns of an index and its WHERE, and rare changes of tables', () => {
  const [{ tree }] = read('create unique index ix on shelf (name) include (id) nulls not distinct with (fillfactor = 70) tablespace fast where id > 5', 'postgresql'); assert.equal(tree.where?.kind, 'binary');
  assert.equal(read('alter table shelf drop unused columns', 'oracle')[0].tree.actions[0].word, 'OTHER'); assert.equal(read('alter table shelf add column height integer default 0 before name', 'hsqldb')[0].tree.actions[0].column.kind, 'column-definition');
});

test('the statements that a schema is made with are read one by one, and stay a plain statement where one of them is not understood', () => {
  const text = 'create schema garden create table bed (id int) create view v as select id from bed grant select on v to solo';
  for (const dialect of ['postgresql', 'oracle', 'sqlserver', 'hsqldb']) { const statements = read(text, dialect); assert.equal(statements.length, 1, dialect); assert.equal(statements[0].tree.kind, 'create-schema'); assert.deepEqual(statements[0].tree.elements.map(({ kind }) => kind), ['create-table', 'create-view', 'other'], dialect); }
  assert.equal(read('create schema garden authorization solo', 'postgresql')[0].tree.kind, 'other');
  // SQL Server knows only tables, views and privileges in it.
  assert.deepEqual(read('create schema garden create table bed (id int) create index by_id on bed (id)', 'sqlserver').map(({ tree }) => tree.kind), ['create-schema', 'create-index']);
  assert.deepEqual(read('create schema garden grant create table, create view to solo create view v as select 1 a', 'sqlserver')[0].tree.elements.map(({ kind }) => kind), ['other', 'create-view']);
});

test('definitions that only one database knows', () => {
  const [{ tree: drop }] = read('drop index ix_a on bed, ix_b on plant', 'sqlserver'); assert.deepEqual([drop.targets[0], drop.on, ...drop.more].map(({ parts }) => parts.length), [1, 1, 1, 1]);
  assert.equal(read('rename user solo to other', 'mysql')[0].tree.kind, 'other'); assert.equal(read('rename column bed.size to width', 'derby')[0].tree.kind, 'other');
  assert.equal(read('create spatial index ix on bed (place) using geometry_grid with (bounding_box = (0, 0, 1, 1))', 'sqlserver')[0].tree.items.length, 1);
  const words = (text, dialect) => read(text, dialect)[0].tree.columns[0].constraints.map(({ word }) => word);
  assert.deepEqual(words("create foreign table far (a int options (column_name 'x') not null) server srv", 'postgresql'), ['OTHER', 'NOT NULL']);
  assert.deepEqual(words('create table bed (a int unique nulls not distinct with (fillfactor = 70) not null)', 'postgresql'), ['UNIQUE', 'NOT NULL']);
  assert.deepEqual(words('create table bed (a int check a > 2 not null)', 'h2'), ['CHECK', 'NOT NULL']);
});

test('ALTER TABLE with the words of MariaDB and MySQL before and behind the table', () => {
  const changes = (text, dialect) => { const [{ tree }] = read(text, dialect); return [tree.kind, text.slice(tree.target?.start, tree.target?.end), ...tree.actions?.map(({ word }) => word) ?? []]; };
  assert.deepEqual(changes('alter online table bed add column width int, drop column size', 'mariadb'), ['alter-table', 'bed', 'ADD', 'DROP']);
  assert.deepEqual(changes('alter online ignore table bed add column width int', 'mariadb'), ['alter-table', 'bed', 'ADD']);
  assert.deepEqual(changes('alter ignore table bed add unique (name)', 'mysql'), ['alter-table', 'bed', 'ADD']);
  assert.deepEqual(changes('alter table bed wait 5 add column width int', 'mariadb'), ['alter-table', 'bed', 'ADD']);
  assert.deepEqual(changes('alter table bed nowait drop column width', 'mariadb'), ['alter-table', 'bed', 'DROP']);
  assert.deepEqual(changes('alter table bed rename to wait', 'mariadb'), ['alter-table', 'bed', 'RENAME']);
});

test('the rows behind COPY … FROM STDIN; are one piece up to their end, and no statements', () => {
  const rows = "1\tO'Neil; select\n2\t\\N\n\\.", text = `copy plant (id, name) from stdin;\n${rows}\n\nselect 1;`, { tokens, statements, open } = parseScript(text, { dialect: 'postgresql' });
  assert.deepEqual([statements.length, open, statements.every(({ tree }) => tree)], [2, false, true]); assert.deepEqual(tokens.filter(({ isData }) => isData).map(({ kind, start, end }) => [kind, text.slice(start, end)]), [['end', rows]]);
  // Without rows, from a file, and in another dialect there are none.
  for (const [other, dialect] of [['copy plant from stdin;\n\nselect 1;', 'postgresql'], ["copy plant from 'x';\nselect 1;", 'postgresql'], ['select 1 from stdin;\nselect 1;', 'postgresql'], ['select 1 from stdin;\nselect 1;', 'mysql']]) { const own = parseScript(other, { dialect }); assert.equal(own.statements.length, 2, other); assert.ok(!own.tokens.some(({ isData }) => isData), other); }
});

test('a list whose first element is a query is a list', () => {
  for (const dialect of ['mysql', 'postgresql', 'sqlite', 'sqlserver', 'oracle', 'h2']) {
    const of = text => read(`select 1 from t where a in ${text}`, dialect)[0].tree.body.where; assert.deepEqual([of('((select 1 from u), 2)').items.length, of('((select 1 from u) + 1)').items.length, of('(select 1 from u)').query.kind], [2, 1, 'subquery'], dialect);
  }
});

test('an UPDATE of SQL Server that cannot be read keeps its SET, but not a second one', () => {
  const parts = text => parseScript(text, { dialect: 'sqlserver' }).statements.map(({ start, end }) => text.slice(start, end));
  assert.deepEqual(parts('update plant\nset height = 1\nwhere;'), ['update plant\nset height = 1\nwhere']); assert.deepEqual(parts('update plant\nset height =\nset nocount on'), ['update plant\nset height =', 'set nocount on']);
});

test('the log of a materialized view of Oracle is no view, and a view may be called LOG', () => {
  const kinds = text => read(text, 'oracle').map(({ tree }) => tree.kind);
  assert.deepEqual(kinds('create materialized view log on bed with rowid, sequence (id, width) including new values'), ['other']); assert.deepEqual(kinds('create materialized view log as select id from bed'), ['create-view']);
});

test('COLLATE behind a default belongs to the column in SQLite', () => {
  const [{ tree }] = read("create table bed (id integer, name text not null default 'x' collate nocase)", 'sqlite'), { constraints } = tree.columns[1];
  assert.deepEqual(constraints.map(({ word }) => word), ['NOT NULL', 'DEFAULT', 'COLLATE']); assert.equal(constraints[1].value.kind, 'string');
});

test('an index hint ends at the comma before the next table', () => {
  const [{ tree }] = read('select p.id from plant p use index (by_kind), use index (by_bed), bed b where p.bed_id = b.id', 'mysql');
  assert.deepEqual(tree.body.from.items.map(({ alias, parts }) => alias?.name ?? alias?.value ?? parts.at(-1).name), ['p', 'b']);
});

test('the fields of an interval stand behind an expression of Oracle', () => {
  const text = 'select (last_day - first_day) day (3) to second (2) as d, (last_day - first_day) year to month from plant', [{ tree }] = read(text, 'oracle'), [first, second] = tree.body.items;
  assert.equal(first.expression.kind, 'interval'); assert.equal(part(text, first.expression), '(last_day - first_day) day (3) to second (2)'); assert.equal(first.alias.value, 'd'); assert.equal(part(text, second.expression), '(last_day - first_day) year to month');
});

test('what a client puts in braces is as long as these', () => {
  const text = "select {fn concat('a', 'b')}, {d '2026-01-01'} from bed", { items } = read(text, 'postgresql')[0].tree.body; assert.deepEqual(items.map(({ expression }) => part(text, expression)), ["{fn concat('a', 'b')}", "{d '2026-01-01'}"]);
});
