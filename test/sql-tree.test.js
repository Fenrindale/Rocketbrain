'use strict';

// The syntax tree of a SQL script (src/db/sql-tree.js): what the actions of Alt+Enter stand on.

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseSql, walk } = require('../src/db/sql-tree');

const first = (text, options = { dialect: 'mysql' }) => parseSql(text, options).statements[0].tree;
const kinds = tree => { const found = []; walk(tree, node => { found.push(node.kind); }); return found; };
const part = (text, node) => text.slice(node.start, node.end);

test('a query is split into its clauses, and each part knows where it stands and what holds it', () => {
  const text = 'with t (a) as (select 1) select distinct p.name n, count(*) from people p left join t on t.a = p.id where p.id > 1 group by p.name having count(*) > 1 order by n limit 3';
  const query = first(text), select = query.body;
  assert.equal(query.kind, 'query');
  assert.equal(part(text, query.with.items[0]), 't (a) as (select 1)');
  assert.deepEqual(select.items.map(item => part(text, item)), ['p.name n', 'count(*)']);
  assert.equal(select.items[0].alias.value, 'n');
  const [join] = select.from.items;
  assert.equal(join.kind, 'join');
  assert.deepEqual([join.left.alias.value, part(text, join.on)], ['p', 't.a = p.id']);
  assert.equal(part(text, select.where), 'p.id > 1');
  assert.equal(part(text, query.order.items[0]), 'n');
  walk(query, node => { if (node !== query) assert.ok(node.parent, node.kind); });
});

test('operators bind as the server binds them', () => {
  const text = 'select a or b and not c = 1 + 2 * 3 between 4 and 5', expression = first(text).body.items[0].expression;
  assert.equal(expression.upper, 'OR');
  assert.deepEqual([part(text, expression.left), expression.right.upper, expression.right.right.kind], ['a', 'AND', 'not']);
  const sum = first('select 1 + 2 * 3').body.items[0].expression;
  assert.deepEqual([sum.operator, sum.right.operator], ['+', '*']);
});

test('the statements of other kinds are known too', () => {
  const insert = first('insert into people (id, name) values (1, \'a\'), (2, \'b\') on duplicate key update name = \'c\'');
  assert.deepEqual([insert.kind, insert.columns.length, insert.rows.length, Boolean(insert.tail)], ['insert', 2, 2, true]);
  const update = first('update people p set p.age = 3, name = null where id in (1, 2) order by id limit 1');
  assert.deepEqual([update.kind, update.sets.length, update.where.kind, update.where.items.length], ['update', 2, 'in', 2]);
  assert.equal(first('delete from people where id is not null').where.kind, 'is');
  assert.deepEqual(first('create table t (id int primary key, name varchar(20) not null, constraint c unique (name))').columns.map(column => column.value ?? column.name?.value), ['id', 'name']);
  assert.ok(kinds(first('select case when a then 1 else 2 end, exists(select 1), date_add(d, interval 1 day), f(x, y) over (partition by z) from t')).includes('interval'));
});

test('strings, comments and names of each database are read as it reads them', () => {
  const { statements, comments } = parseSql("select 'it''s', 'a;b' -- one; two\n; # three\nselect `a``b`, \"x\" /* four; */;", { dialect: 'mysql' });
  assert.equal(statements.length, 2);
  assert.equal(comments.length, 3);
  assert.deepEqual(statements[1].tokens.filter(token => token.kind === 'name' || token.kind === 'string').map(token => token.kind), ['name', 'string']);
  assert.equal(parseSql('select "x"', { dialect: 'mysql', ansiQuotes: true }).statements[0].tokens[1].kind, 'name');
  assert.equal(parseSql('select [a b], "c" from t', { dialect: 'mssql' }).statements[0].tokens[1].kind, 'name');
  assert.equal(parseSql("select $$a;b$$, 'c'::text", { dialect: 'postgresql' }).statements.length, 1);
  assert.equal(parseSql('select * from t where a = #{id} and b = ? and c = :d', { dialect: 'mysql' }).statements[0].tokens.filter(token => token.kind === 'parameter').length, 3);
});

test('what it does not know has no tree, and an open string or a huge script does not stop it', () => {
  for (const text of ['select from where', 'frobnicate t', 'select (1', 'select 1 2 3', 'update t where a = 1']) assert.equal(first(text), null, text);
  assert.equal(parseSql("select 'open", { dialect: 'mysql' }).open, true);
  const deep = '('.repeat(5000) + '1' + ')'.repeat(5000);
  assert.equal(first(`select ${deep}`), null);
  const started = performance.now();
  assert.equal(parseSql('select id, name from people where id = 1;\n'.repeat(4000), { dialect: 'mysql' }).statements.length >= 0, true);
  assert.ok(performance.now() - started < 2000);
});
