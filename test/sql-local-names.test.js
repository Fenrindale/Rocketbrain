'use strict';

// Names that only one statement knows (src/db/sql-local-names.js), in the SQL of every database.

const assert = require('node:assert/strict');
const test = require('node:test');
const { localName, renameLocal } = require('../src/db/sql-local-names');

/** "|" is the caret. */
function renamed(text, next, options) {
  const caret = text.indexOf('|'), plain = text.replace('|', '');
  return renameLocal(plain, caret, next, options).sort((a, b) => b.start - a.start).reduce((now, edit) => now.slice(0, edit.start) + edit.text + now.slice(edit.end), plain);
}

test('a query in WITH is renamed with every place that reads it', () => {
  assert.equal(renamed('with first as (select id from crate) select fi|rst.id from first where first.id > 0;', 'two'), 'with two as (select id from crate) select two.id from two where two.id > 0;');
  assert.equal(renamed('with f|irst as (select id from crate), b as (select * from first) select b.id from b join first f on f.id = b.id', 'two', { dialect: 'sqlite' }), 'with two as (select id from crate), b as (select * from two) select b.id from b join two f on f.id = b.id');
  assert.equal(renamed('with recursive t| as (select 1 as n union all select t.n + 1 from t where t.n < 3) select * from t', 'r'), 'with recursive r as (select 1 as n union all select r.n + 1 from r where r.n < 3) select * from r');
});

test('an alias is renamed where it means the same table', () => {
  assert.equal(renamed('select a.id, b.name from crate a join box b on a|.id = b.id where exists (select 1 from crate a where a.id = b.id)', 'c', { dialect: 'postgresql' }), 'select c.id, b.name from crate c join box b on c.id = b.id where exists (select 1 from crate a where a.id = b.id)');
  assert.equal(renamed('select a|.id from crate a; select a.id from box a', 'q'), 'select q.id from crate q; select a.id from box a');
  assert.equal(renamed('update crate c| set c.name = 1 where c.id = 2', 'd'), 'update crate d set d.name = 1 where d.id = 2');
  assert.equal(renamed('insert into t (a) select a|.id from crate a', 'c'), 'insert into t (a) select c.id from crate c');
});

test('a name that needs quotes gets those of its database', () => {
  assert.equal(renamed('select x.* from (select id from crate) |x order by x.id', 'order', { dialect: 'postgresql' }), 'select "order".* from (select id from crate) "order" order by "order".id');
  assert.equal(renamed('select "A".id from crate |"A"', 'b c', { dialect: 'postgresql' }), 'select "b c".id from crate "b c"');
  assert.equal(renamed('select a.id from crate a|', 'b c', { dialect: 'mysql' }), 'select `b c`.id from crate `b c`');
  assert.equal(localName('select "A".id from crate "A"', 8, { dialect: 'postgresql' }).name, 'A');
});

test('what is no local name, what is taken and what is not complete is said', () => {
  for (const [text, next, wrong] of [['select na|me from crate', 'x', /alias of a table/u], ['select cr|ate.id from crate', 'x', /alias of a table/u], ['select a.id from crate |a join box b on a.id = b.id', 'B', /already names/u],
    ['select a.id from crate a| where (', 'x', /Complete this statement/u], ['select a.id from crate a|', '', /missing/u]]) assert.throws(() => renamed(text, next), wrong, text);
  assert.equal(renamed('select a.id from crate |a', 'a'), 'select a.id from crate a');
});
