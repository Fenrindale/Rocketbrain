'use strict';

// What Alt+Enter offers in SQL (src/db/sql-intentions.js) and what each action writes. Recordings of the original: docs/desktop-02990-sql-intentions.md.

const assert = require('node:assert/strict');
const test = require('node:test');
const { applyIntention, sqlIntentions } = require('../src/db/sql-intentions');

const table = (name, ...columns) => ({ name, columns: columns.map(column => ({ name: column })) });
const catalog = { database: 'shop', views: [], tables: [table('people', 'id', 'name', 'age', 'city'), table('orders', 'id', 'person_id', 'total', 'city'), table('order_items', 'order_id', 'group', 'price')] };
// The caret is where the | stands.
function at(marked, options = {}) {
  const caret = marked.indexOf('|'), text = marked.slice(0, caret) + marked.slice(caret + 1);
  return { text, list: sqlIntentions(text, caret, { dialect: 'mysql', catalog, ...options }) };
}
test('Store table relation is there for a condition that no foreign key says yet', () => {
  const key = (name, ...columns) => ({ name, schema: 'shop', columns: columns.map((column, at) => ({ name: column, primaryKey: at === 0 })), foreignKeys: [] }), tables = [key('shelf', 'id', 'label'), { ...key('loan', 'nr', 'shelf_id', 'days'), foreignKeys: [{ columns: ['days'], referencedTable: 'shelf', referencedColumns: ['label'] }] }];
  const own = { database: 'shop', views: [], tables }, of = (marked, relations = tables) => at(marked, { catalog: own, ...(relations && { relations }) }).list.filter(item => item.title === 'Store table relation').map(item => item.relation);
  const relation = { schema: 'shop', table: 'loan', from: ['shelf_id'], targetSchema: 'shop', target: 'shelf', to: ['id'] };
  // The key of a table is what is referred to, on whichever side it stands.
  assert.deepEqual(of('select * from loan l join shelf s on l.shelf_id |= s.id;'), [relation]); assert.deepEqual(of('select * from loan l join shelf s on s.id |= l.shelf_id;'), [relation]);
  assert.deepEqual(of('select * from loan, shelf where shelf_i|d = id;'), [relation]);
  for (const marked of ['select * from loan l join shelf s on l.days |= s.label;', 'select * from loan l join shelf s on s.label |= l.days;', 'select * from loan l where l.nr |= l.days;', 'select * from loan l join shelf s on l.shelf_id |= 4;',
    'select * from loan l join shelf s on l.shelf_id |> s.id;', 'with shelf as (select 1 id) select * from loan l join shelf s on l.shelf_id |= s.id;', 'select * from loan l join nobody n on l.shelf_id |= n.id;']) assert.deepEqual(of(marked), [], marked);
  // Without a data source there is nowhere to store it.
  assert.deepEqual(of('select * from loan l join shelf s on l.shelf_id |= s.id;', null), []);
  assert.deepEqual(of('select * from loan one join loan other on one.shelf_id |= other.nr;'), [{ ...relation, target: 'loan', to: ['nr'] }]);
});

const titles = (marked, options) => at(marked, options).list.map(item => item.title);
function write(title, marked, options) {
  const { text, list } = at(marked, options), item = list.find(candidate => candidate.title === title);
  assert.ok(item, `${title}: ${marked}\n${list.map(candidate => candidate.title).join('\n')}`);
  return applyIntention(text, item);
}
const cases = (title, pairs, options) => { for (const [before, after] of pairs) assert.equal(write(title, before, options), after, before); };

test('the rows come in the recorded order', () => {
  assert.deepEqual(titles('select na|me from people where id = 1;'), ['Qualify identifier', 'Quote identifier', 'Run query in console', 'Convert to subquery']);
  assert.deepEqual(titles('select p.na|me from people p where p.id = 1;'), ['Quote identifier', 'Unqualify identifier', 'Run query in console', 'Convert to subquery']);
  assert.deepEqual(titles('select * from people;|'), []);
  assert.deepEqual(titles('-- no|te\nselect 1;'), []);
  assert.deepEqual(titles('|'), []);
});

test('names get and lose their table, their schema and their quotation marks', () => {
  cases('Qualify identifier', [['select na|me from people;', 'select people.name from people;'], ['select na|me from people p;', 'select p.name from people p;']]);
  const { list } = at('select ci|ty from people p, orders;');
  assert.deepEqual(list.find(item => item.title === 'Qualify identifier').choices.map(choice => choice.label), ['p', 'orders']);
  cases('Unqualify identifier', [['select p.na|me from people p;', 'select name from people p;']]);
  cases('Quote identifier', [['select na|me from people;', 'select `name` from people;']]);
  cases('Quote identifier', [['select na|me from people;', 'select "name" from people;']], { dialect: 'sqlite' });
  cases('Quote identifier', [['select na|me from people;', 'select "NAME" from people;']], { dialect: 'oracle' });
  cases('Unquote identifier', [['select `na|me` from people;', 'select name from people;']]);
  assert.equal(titles('select `gr|oup` from order_items;').includes('Unquote identifier'), false);
});

test('a star becomes the columns of its tables', () => {
  cases('Expand column list', [
    ['select |* from people;', 'select id, name, age, city from people;'],
    ['select oi.|* from order_items oi;', 'select oi.order_id, oi.`group`, oi.price from order_items oi;'],
    ['select |* from people p join orders o on p.id = o.person_id;', 'select p.id,\n       name,\n       age,\n       p.city,\n       o.id,\n       person_id,\n       total,\n       o.city from people p join orders o on p.id = o.person_id;'],
    ['with t as (select id, age + 1 as older from people) select |* from t;', 'with t as (select id, age + 1 as older from people) select id, older from t;'],
  ]);
  assert.equal(titles('select |* from elsewhere;').includes('Expand column list'), false);
  // A table that the script makes is known before the database knows it.
  cases('Expand column list', [['create table notes (id int, line text);\nselect |* from notes;', 'create table notes (id int, line text);\nselect id, line from notes;']], { catalog: undefined });
});

test('queries move into and out of other queries', () => {
  cases('Convert to subquery', [['select id from peo|ple;', 'select *\nfrom (select id from people) pi;'],
    ["select id -- a\nfrom peo|ple\nwhere name = 'x\ny';", "select *\nfrom (select id -- a\n      from people\n      where name = 'x\ny') pi;"]]);
  cases('Extract subquery as CTE', [
    ['select * from (sel|ect id from people) t;', 'with t as (select id from people)\nselect * from t;'],
    ['select name from people where id in (sel|ect person_id from orders);', 'with opi as (select person_id from orders)\nselect name from people where id in (select * from opi);'],
  ]);
  assert.equal(titles('select * from people where exists(sel|ect 1 from orders where person_id = people.id);').includes('Extract subquery as CTE'), false, 'it needs a column of the query around it');
  cases('Inline CTE', [['with t as (select id from people) select * from |t;', 'select * from (select id from people) t;']]);
  assert.equal(titles('with t| as (select id from people) select a.id from t a join t b on a.id = b.id;').includes('Inline CTE'), false, 'used twice');
});

test('table aliases come and go in the whole query', () => {
  cases('Introduce table alias', [['select people.name from peo|ple where people.id = 1;', 'select p.name from people p where p.id = 1;'], ['select * from people p, peo|ple;', 'select * from people p, people p2;']]);
  cases('Inline table alias', [['select p.name from people |p where p.id = 1;', 'select name from people where id = 1;'], ['select p.city from people |p, orders;', 'select people.city from people, orders;']]);
});

test('joins are written in each of the three ways', () => {
  cases('Replace ON with USING', [['select * from people p join orders o o|n p.id = o.id and p.city = o.city;', 'select * from people p join orders o using (id, city);']]);
  cases('Replace ON with NATURAL JOIN', [['select * from people p join orders o o|n p.id = o.id and p.city = o.city;', 'select * from people p natural join orders o;']]);
  cases('Replace USING with ON', [['select * from people p join orders o us|ing (id);', 'select * from people p join orders o on p.id = o.id;']]);
  cases('Replace NATURAL JOIN with ON clause', [['select * from people p nat|ural join orders o;', 'select * from people p join orders o on p.id = o.id and p.city = o.city;']]);
  cases('Replace NATURAL JOIN with USING clause', [['select * from people nat|ural join orders;', 'select * from people join orders using (id, city);']]);
  assert.equal(titles('select * from people p join orders o o|n p.id = o.id;').includes('Replace ON with NATURAL JOIN'), false, 'both tables have a city');
  assert.equal(titles('select * from people p join orders o o|n p.id > o.id;').includes('Replace ON with USING'), false);
});

test('conditions change their form and keep their meaning', () => {
  cases('Replace BETWEEN expression with comparisons', [['select 1 from people where age bet|ween 3 and 5;', 'select 1 from people where age >= 3 and age <= 5;']]);
  cases('Replace comparison with BETWEEN expression', [['select 1 from people where age >|= 3 and age <= 5;', 'select 1 from people where age between 3 and 5;']]);
  cases('Replace IN expression with equality checks', [["select 1 from people where city i|n ('a', 'b') and id = 1;", "select 1 from people where (city = 'a' or city = 'b') and id = 1;"],
    ["select 1 from people where city not i|n ('a', 'b');", "select 1 from people where city <> 'a' and city <> 'b';"]]);
  cases('Replace equality checks with IN expression', [["select 1 from people where city =| 'a' or city = 'b';", "select 1 from people where city in ('a', 'b');"]]);
  cases("Flip '>'", [['select 1 from people where age >| 3;', 'select 1 from people where 3 < age;']]);
  cases("Flip '='", [['select 1 from people where age =| 3;', 'select 1 from people where 3 = age;']]);
  cases("Flip '-' (may change semantics)", [['select age -| 3 from people;', 'select 3 - age from people;']]);
});

test('grouping, ordering and the list of columns follow each other', () => {
  cases('Replace DISTINCT with GROUP BY', [['select dis|tinct city, name from people;', 'select city, name from people\ngroup by city, name;']]);
  // A star stands for the columns of its tables. Where they are not known nothing is offered.
  cases('Replace DISTINCT with GROUP BY', [['select dis|tinct * from people;', 'select * from people\ngroup by id, name, age, city;'], ['select dis|tinct p.*, o.total from people p join orders o on o.person_id = p.id order by 1;', 'select p.*, o.total from people p join orders o on o.person_id = p.id\ngroup by p.id, p.name, p.age, p.city, o.total\norder by 1;']]);
  for (const marked of ['select dis|tinct * from nobody;', 'select dis|tinct * from people p, nobody n;']) assert.equal(titles(marked).includes('Replace DISTINCT with GROUP BY'), false, marked);
  cases('Replace GROUP BY with DISTINCT', [['select city from people gro|up by city;', 'select distinct city from people;']]);
  cases("Add 'city' column to SELECT list", [['select count(*) from people group by ci|ty;', 'select city, count(*) from people group by city;']]);
  cases('Replace column name with an ordinal number', [['select id, name from people order by na|me;', 'select id, name from people order by 2;']]);
  cases('Replace column number with a name', [['select id, name from people order by 2|;', 'select id, name from people order by name;']]);
});

test('INSERT statements are split, joined and narrowed', () => {
  cases('Split INSERT statement', [["insert into people (id, name) val|ues (1, 'a'), (2, 'b');", "insert into people (id, name)\nvalues (1, 'a');\ninsert into people (id, name)\nvalues (2, 'b');"]]);
  cases('Merge successive INSERT statements', [["ins|ert into people (id) values (1);\ninsert into people (id) values (2);\ninsert into orders (id) values (3);", "insert into people (id)\nvalues (1),\n       (2);\ninsert into orders (id) values (3);"]]);
  cases('Remove column from INSERT statement', [["insert into people (id, na|me, age) values (1, 'a', 2), (3, 'b', 4);", 'insert into people (id, age) values (1, 2), (3, 4);']]);
  assert.equal(titles('insert into people (i|d) values (1);').includes('Remove column from INSERT statement'), false);
});

test('a string is cut where the caret stands', () => {
  // The caret stays between the halves, where the next expression is typed.
  cases('Split string literal', [["select 'ab|cd';", "select CONCAT('ab', , 'cd');"]]);
  cases('Split string literal', [["select 'ab|cd';", "select 'ab' ||  || 'cd';"]], { dialect: 'postgresql' });
});

test('the previews are queries over the same rows and change nothing', () => {
  const run = (title, marked) => at(marked).list.find(item => item.title === title)?.run;
  assert.equal(run('Preview update', "up|date people set name = 'x', age = age + 1 where id = 1;"), "select id, name, 'x' as `new name`, age, age + 1 as `new age`, city from people where id = 1");
  assert.equal(run('Preview delete', 'delete from peo|ple where id = 1;'), 'select people.id, people.name, people.age, people.city from people where id = 1');
  assert.equal(run('Preview update', 'update people p, orders o set p.age = 3 wh|ere p.id = o.id;'), undefined);
  for (const title of ['Preview update', 'Preview delete']) assert.equal(titles('select na|me from people;').includes(title), false);
});

test('every offer leaves a script that can be read again', () => {
  const { parseSql } = require('../src/db/sql-tree');
  const scripts = ['select distinct p.id, name from people p join orders o on p.id = o.id and p.city = o.city where age between 1 and 2 and p.city in (\'a\', \'b\') order by name;',
    'with t as (select id from people where id = 3) select a.id, (select max(total) from orders) m from (select id from t) a natural join people group by a.id, 2;',
    "insert into people (id, name) values (1, 'a'), (2, concat('b', 'c'));\ninsert into people (id, name) values (3, 'd');", 'update people set age = age + 1 where id = 2;'];
  let offers = 0;
  for (const text of scripts) for (let caret = 0; caret <= text.length; caret++) for (const item of sqlIntentions(text, caret, { dialect: 'mysql', catalog })) {
    if (item.title === 'Split string literal') continue;
    for (const edits of item.choices?.map(choice => choice.edits) ?? [item.edits]) {
      const next = applyIntention(text, { ...item, edits }); offers++;
      for (const statement of parseSql(next, { dialect: 'mysql' }).statements) assert.ok(statement.tree, `${item.title} at ${caret}: ${next}`);
    }
    if (item.run) assert.ok(parseSql(item.run, { dialect: 'mysql' }).statements[0].tree, item.run);
  }
  assert.ok(offers > 500);
});
