'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { renameUsages, definitionUsages } = require('../src/db/sqlite-rename-usages');

const data = {
  database: 'main', dialect: 'sqlite',
  tables: ['crate', 'box'].map(name => ({ name, columns: [{ name: 'id' }, { name: 'title' }] })),
  views: [{ name: 'labels', columns: [{ name: 'title' }] }]
};
const table = { kind: 'table', schema: 'main', name: 'crate' };
const column = { kind: 'column', schema: 'main', name: 'title', table: 'crate', tableKind: 'table' };
function changed(text, target = table, name = 'stock', comments = false) {
  const edits = renameUsages(text, data, target, name, comments);
  for (const { start, end, replacement } of edits.toReversed()) if (replacement !== undefined) text = text.slice(0, start) + replacement + text.slice(end);
  return text;
}

test('a table rename includes its qualifiers and leaves other sources, aliases, local names and values alone', () => {
  const text = `select crate.title, crate.* from main.crate where title <> 'crate';
select crate.title from box as crate;
select c.id from crate c join box b on b.id=c.id;
select * from other.crate;
with crate as (select id from box) select id from crate;
-- crate.title`;
  assert.equal(changed(text), `select stock.title, stock.* from main.stock where title <> 'crate';
select crate.title from box as crate;
select c.id from stock c join box b on b.id=c.id;
select * from other.crate;
with crate as (select id from box) select id from crate;
-- crate.title`);
});

test('a column rename follows proven reads and writes, including a different table in the subquery', () => {
  const text = `update crate set title = (select title from box where id = crate.id) where title = 'x';
insert into crate (title) select title from box;
delete from crate where crate.title is null;
select c.title, b.title from crate as c join box b on c.id=b.id;
select title from labels;`;
  assert.equal(changed(text, column, 'caption'), `update crate set caption = (select title from box where id = crate.id) where caption = 'x';
insert into crate (caption) select title from box;
delete from crate where crate.caption is null;
select c.caption, b.title from crate as c join box b on c.id=b.id;
select title from labels;`);
});

test('preserve quoted identifiers and quote a new keyword, bracket or double quote safely', () => {
  assert.equal(changed('select "crate".id from [crate];', table, 'order'), 'select "order".id from [order];');
  assert.equal(changed('select `title`, [title], "title" from crate;', column, 'a]"`b'),
    'select `a]"``b`, "a]""`b", "a]""`b" from crate;');
  assert.equal(changed('select title from Crate;', column, 'join'), 'select "join" from Crate;');
});

test('optional words in comments and strings use identifier boundaries and stay unchanged after Refactor', () => {
  const text = "select 'crate other_crate crate2 crate$crate crate', id from crate; -- Crate.title\r\n/* crate */";
  const hits = renameUsages(text, data, table, "Bob's", true);
  assert.deepEqual(hits.map(hit => hit.type), ['string', 'string', 'code', 'comment', 'comment']);
  assert.ok(hits.every(hit => Object.hasOwn(hit, 'replacement') === (hit.type === 'code')));
  assert.equal(changed(text, table, "Bob's", true), text.replace('from crate', `from "Bob's"`));
  assert.equal(changed('select * from crate /* crate */', table, 'stock*/ --', true), 'select * from "stock*/ --" /* crate */');
  assert.deepEqual(renameUsages(text, data, table, 'stock').map(hit => hit.type), ['code']);
});

test('a source rename preserves output aliases, existing column bindings and SQLite non-ASCII case distinctions', () => {
  const sql = 'select id as title, crate.title from crate order by title;';
  assert.equal(changed(sql, column, 'label'), 'select id as title, crate.label from crate order by title;');
  assert.throws(() => changed('select id as label, title from crate order by title', column, 'label'), /ambiguous/);
  const catalog = { ...data, tables: [...data.tables, { name: 'other', columns: [{ name: 'label' }] }] };
  assert.throws(() => renameUsages('select label, title from crate, other', catalog, column, 'label'), /ambiguous/);
  const items = ['Äpfel', 'äpfel'].map(name => ({ name, columns: [{ name: 'id' }] }));
  assert.equal(renameUsages('select * from ÄPFEL, äpfel', { ...data, tables: items }, { ...table, name: 'Äpfel' }, 'fruit').length, 1);
});

test('refuse to bind a renamed identifier to a CTE, alias or second column, even if it was unambiguous before', () => {
  assert.throws(() => changed('with stock as (select id from box) select * from crate'), /ambiguous|meaning/i);
  assert.throws(() => changed('select crate.id from crate join box stock on crate.id=stock.id'), /ambiguous|meaning/i);
  assert.throws(() => changed('select title from crate', column, 'id'), /already/i);
  assert.throws(() => changed('select id from crate', table, 'BOX'), /already/i);
  assert.throws(() => changed('select * from crate', table, 'labels'), /already/i);
});

test('never guess at an incomplete statement, a script that switches connections, or a target outside main', () => {
  for (const sql of ['select * from crate where (', "select * from crate where title='abc", "attach 'remote' as db; select * from crate", 'select 1;'.repeat(30000)])
    assert.throws(() => changed(sql), /limit|complete|unsupported/i);
  assert.throws(() => changed('select * from crate', { ...table, schema: 'other' }), /main/i);
});

test('loaded SQLite definitions identify the subject, UPDATE OF, OLD and NEW, and the relations inside the body', () => {
  const text = `create trigger log after update of title on crate
    begin update box set title = new.title where title = old.title;
    update crate set title = 'title' where id = new.id; end;`;
  const hits = definitionUsages(text, data, column, 'trigger', true);
  assert.deepEqual(hits.map(hit => text.slice(hit.start - 4, hit.end)), [' of title', 'new.title', 'old.title', 'set title', " = 'title"]);
  assert.ok(hits.every(item => !Object.hasOwn(item, 'replacement')));
  assert.deepEqual(definitionUsages(text, data, table, 'trigger').map(hit => hit.start), [text.indexOf('crate'), text.lastIndexOf('crate')]);
  const view = 'create view labels as select crate.title, b.title from crate join box b on b.id = crate.id;';
  assert.equal(definitionUsages(view, data, column, 'view').length, 1);
  assert.equal(definitionUsages(view, data, table, 'view').length, 3);
  assert.deepEqual(definitionUsages('create view labels as select crate.title from box crate;', data, table, 'view'), []);
  assert.throws(() => definitionUsages('create view labels as select * from', data, column, 'view'), /definition/);
});
