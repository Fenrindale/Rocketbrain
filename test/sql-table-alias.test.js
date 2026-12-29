'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareTableAlias } = require('../src/db/sql-table-alias');

const known = new Set(['crate', 'box', 'big', 'lamps']);
const isTable = ({ table }) => known.has(table.toLowerCase());
const apply = (text, edits) => [...edits].sort((a, b) => b.start - a.start).reduce((out, edit) => out.slice(0, edit.start) + edit.text + out.slice(edit.end), text);

// The text after Table alias..., the alias, and the text of each place the in-place rename follows.
function alias(text, at, options = { isTable }) {
  const prepared = prepareTableAlias(text, at, options);
  if (!prepared) return null;
  const out = apply(text, prepared.edits);
  return { out, alias: prepared.alias, places: prepared.names.map(([start, end]) => out.slice(start, end)), primary: out.slice(...prepared.names[prepared.primary]) };
}

test('the alias is the first letter of the table, written after it in its FROM', () => {
  assert.deepEqual(alias('select id, label from crate\n;\n', 23), { out: 'select id, label from crate c\n;\n', alias: 'c', places: ['c'], primary: 'c' });
  assert.equal(alias('select id from main.crate;\n', 21).out, 'select id from main.crate c;\n');
  assert.equal(alias('select id from Lamps;\n', 16).out, 'select id from Lamps l;\n');
});

test('the qualifiers that name the table name the alias, and the rename follows all of them', () => {
  const text = 'select crate.id, crate.label from crate where crate.id > 1 order by crate.label;\n';
  const result = alias(text, text.indexOf('from crate') + 6);
  assert.equal(result.out, 'select c.id, c.label from crate c where c.id > 1 order by c.label;\n');
  assert.deepEqual(result.places, ['c', 'c', 'c', 'c', 'c']);
  const schema = 'select main.crate.id from main.crate;\n';
  assert.equal(alias(schema, schema.lastIndexOf('crate') + 1).out, 'select c.id from main.crate c;\n');
});

test('an alias that another table of the statement has gets a number', () => {
  const text = 'select big.x, box.id from big b, box;\n';
  assert.deepEqual(alias(text, text.lastIndexOf('box') + 1), { out: 'select big.x, b2.id from big b, box b2;\n', alias: 'b2', places: ['b2', 'b2'], primary: 'b2' });
  // Only names count, not first letters; a table named like the alias counts too (my decision: DataGrip was not seen with one).
  assert.equal(alias('select * from box, big;\n', 15).out, 'select * from box b, big;\n');
  assert.equal(alias('select * from box, b;\n', 15).out, 'select * from box b2, b;\n');
});

test('in a join only the qualifiers of the chosen table change', () => {
  const text = 'select id from crate join box on box.id = crate.id;\n';
  assert.equal(alias(text, text.indexOf('crate') + 1).out, 'select id from crate c join box on box.id = c.id;\n');
  assert.equal(alias(text, text.indexOf('box') + 1).out, 'select id from crate join box b on b.id = crate.id;\n');
});

test('a query inside keeps its own table of the same name, and its own table gets the alias alone', () => {
  const text = 'select * from crate where id in (select crate.id from crate) and crate.id > 0;\n';
  assert.equal(alias(text, text.indexOf('from crate') + 6).out, 'select * from crate c where id in (select crate.id from crate) and c.id > 0;\n');
  assert.equal(alias(text, text.lastIndexOf('from crate') + 6).out, 'select * from crate where id in (select c.id from crate c) and crate.id > 0;\n');
});

test('nothing is offered where DataGrip offered nothing', () => {
  // A table that has an alias, a column, a table the data source does not know, a CTE, and statements that are not queries.
  assert.equal(alias('select c.id from crate c;\n', 18), null);
  assert.equal(alias('select id, label from crate;\n', 8), null);
  assert.equal(alias('select lot.name from lot;\n', 22), null);
  assert.equal(alias('with crate as (select 1) select * from crate;\n', 42), null);
  assert.equal(alias('delete from crate;\n', 14), null);
  assert.equal(alias('select * from crate, crate;\n', 16), null);
  assert.equal(prepareTableAlias('select * from crate;\n', 16), null);
  assert.equal(prepareTableAlias('select * from crate;\n', 16, { isTable: () => false }), null);
});

test('the schema reaches the question about the table, and the caret may stand at either end of the name', () => {
  const asked = [];
  const result = prepareTableAlias('select * from main.crate;\n', 25 - 1, { isTable: name => { asked.push(name); return true; } });
  assert.deepEqual(asked, [{ schema: 'main', table: 'crate' }]);
  assert.equal(result.alias, 'c');
  assert.equal(alias('select * from crate;\n', 14).out, 'select * from crate c;\n');
  assert.equal(alias('select * from crate;\n', 19).out, 'select * from crate c;\n');
});

test('the statement around the caret is the only one changed', () => {
  const text = 'select crate.id from crate;\nselect crate.id from crate;\n';
  assert.equal(alias(text, text.lastIndexOf('crate') + 1).out, 'select crate.id from crate;\nselect c.id from crate c;\n');
});

test('only a SELECT source inside a write accepts Table alias; its qualifiers stay within that SELECT', () => {
  const here = sql => alias(sql.replace('|', ''), sql.indexOf('|'))?.out;
  for (const sql of ['insert into cr|ate(id) select id from box', 'update cr|ate set label = ?', 'delete from cr|ate where id = ?',
    'with q as (select id from box) delete from cr|ate where id in (select id from q)', 'select id from ma|in.crate',
    'update crate set id = (select id from bo|x b)', 'select cr|ate.id from crate'])
    assert.equal(here(sql), undefined, sql);
  assert.equal(here('insert into crate(id) select crate.id from cr|ate;'), 'insert into crate(id) select c.id from crate c;');
  assert.equal(here('delete from crate where crate.id in (select crate.id from cr|ate);'),
    'delete from crate where crate.id in (select c.id from crate c);');
  assert.equal(here('update crate as b set id = (select box.id from b|ox where box.id = b.id);'),
    'update crate as b set id = (select b2.id from box b2 where b2.id = b.id);');
  assert.equal(here('insert into crate(id) select box.id from b|ox union all select box.id from box;'),
    'insert into crate(id) select b.id from box b union all select box.id from box;');
  assert.equal(here("update crate set label = (select 'box.id' from bo|x /* box.id */ where box.id = crate.id)"),
    "update crate set label = (select 'box.id' from box b /* box.id */ where b.id = crate.id)");
});

test('alias edits follow correlated references, preserve comments and ignore local names in sibling scopes', () => {
  const marked = sql => alias(sql.replace('|', ''), sql.indexOf('|'), { isTable, dialect: 'sqlite', database: 'main' })?.out;
  assert.equal(marked('select main.crate.id from cr|ate where exists (select 1 from box where box.id = crate.id)'),
    'select c.id from crate c where exists (select 1 from box where box.id = c.id)');
  assert.equal(marked('select main./* keep */crate.id from main.cr|ate'), undefined);
  assert.equal(marked('with q as (select crate.id from cr|ate) update crate set label = crate.label;'),
    'with q as (select c.id from crate c) update crate set label = crate.label;');
  assert.equal(marked('select crate.*, crate.id from cr|ate where exists (select crate.id from box as crate)'),
    'select c.*, c.id from crate c where exists (select crate.id from box as crate)');
});

test('fold alias references like the database, keeping a quoted name distinct in a sibling relation', () => {
  const sql = 'select crate.id, "CRATE".id from crate, "CRATE"';
  const postgresql = alias(sql, sql.indexOf('from crate') + 6, { isTable, dialect: 'postgresql' });
  assert.equal(postgresql.out, 'select c.id, "CRATE".id from crate c, "CRATE"');
  assert.equal(alias(sql, sql.indexOf('from crate') + 6, { isTable, dialect: 'h2' }), null);
});
