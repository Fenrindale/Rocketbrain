'use strict';

// What of a text is changed for the new name of a table, a view, a column or a routine, and how a changed definition is carried over to what the server gives after the rename
// (docs/desktop-05800-rename-usages.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { renameHits, carried, replaced, UnreadSql } = require('../src/db/rename-texts');
const { catalogLookup } = require('../src/db/sql-usages');
const { objectLookup } = require('../src/db/sql-object-usages');
const { writeName } = require('../src/db/sql-names');

const KEYS = { table: ({ schema, name }) => `table:${schema}\0${name}`, view: ({ schema, name }) => `table:${schema}\0${name}`, column: ({ schema, table, name }) => `column:${schema}\0${table}\0${name}`, procedure: ({ schema, name }) => `procedure:${schema}\0${name}`, function: ({ schema, name }) => `function:${schema}\0${name}` };
const target = item => ({ schema: 'inventory', ...item, key: KEYS[item.kind]({ schema: 'inventory', ...item }) });
function read(dialect) {
  const catalog = { dialect, database: 'inventory', tables: [{ name: 'shelf', columns: ['id', 'label'] }, { name: 'book', columns: ['id', 'shelf_id', 'label'] }, { name: 'crate', columns: ['id'] }], views: [{ name: 'shelf_labels', columns: ['id', 'label'] }] };
  return { dialect, lookup: catalogLookup(catalog), objects: objectLookup([catalog, { dialect, database: 'inventory', routines: [{ name: 'shelf_name', type: 'function' }, { name: 'count_shelves', type: 'procedure' }] }], 'inventory') };
}
function hits(text, item, name, { dialect = 'postgresql', ...more } = {}) { return renameHits(text, target(item), name, { options: read(dialect), label: value => writeName(value, dialect), ...more }); }
const changed = (text, item, name, more) => replaced(text, hits(text, item, name, more).filter(hit => hit.replacement !== undefined));
const shelf = { kind: 'table', name: 'shelf' };

test('the names of a table change where they mean it, also with its schema and in quotes', () => {
  assert.equal(changed('select shelf.id, s.label from shelf join shelf s on s.id = shelf.id;', shelf, 'rack'), 'select rack.id, s.label from rack join shelf s on s.id = rack.id;'.replace('join shelf', 'join rack'));
  assert.equal(changed('select * from inventory.shelf;', shelf, 'rack'), 'select * from inventory.rack;');
  assert.equal(changed('update `inventory`.`shelf` set label = 1;', shelf, 'rack', { dialect: 'mysql' }), 'update `inventory`.rack set label = 1;');
  assert.equal(changed('select * from shelf;', shelf, 'Rack 2'), 'select * from "Rack 2";');
});

test('a name that means something else stays', () => {
  for (const text of ['with shelf as (select 1 as id) select id from shelf;', 'select shelf.id from book shelf;', 'select * from other.shelf;', 'select id as shelf from book;'])
    assert.deepEqual(hits(text, shelf, 'rack'), [], text);
});

test('a column changes with and without its table, and not that of another table', () => {
  const label = { kind: 'column', table: 'shelf', name: 'label' };
  assert.equal(changed('select s.label, b.label from shelf s join book b on b.shelf_id = s.id where s.label is not null;', label, 'title'), 'select s.title, b.label from shelf s join book b on b.shelf_id = s.id where s.title is not null;');
  assert.equal(changed('insert into shelf (id, label) values (1, 2);', label, 'title'), 'insert into shelf (id, title) values (1, 2);');
  // A star has no name in it.
  assert.deepEqual(hits('select * from shelf;', label, 'title'), []);
});

test('the text of a routine between dollar signs is read as the statements around it', () => {
  const text = "create function shelf_name(wanted integer) returns setof shelf\n    language sql\nas\n$$ select label from shelf where id = wanted /* the shelf */ $$;\n";
  assert.equal(changed(text, shelf, 'rack', { comments: true }), text.replace('setof shelf', 'setof rack').replace('from shelf', 'from rack'));
  assert.deepEqual(hits(text, shelf, 'rack', { comments: true }).map(({ type, start }) => [type, text.slice(start, start + 5)]), [['code', 'shelf'], ['code', 'shelf'], ['comment', 'shelf']]);
});

test('a trigger of MySQL changes with its table, and NEW and OLD with a column of it', () => {
  const text = "create definer = root@localhost trigger shelf_added\n    after insert\n    on shelf\n    for each row\nbegin\n    update book set label = concat(NEW.label, 'label') where shelf_id = NEW.id;\nend;";
  const of = { dialect: 'mysql', table: { schema: 'inventory', name: 'shelf' } };
  assert.equal(changed(text, shelf, 'rack', of), text.replace('on shelf', 'on rack'));
  assert.equal(changed(text, { kind: 'column', table: 'shelf', name: 'label' }, 'title', of), text.replace('NEW.label', 'NEW.title'));
  // The rows of a trigger of another table are not those of this one.
  assert.deepEqual(hits(text, { kind: 'column', table: 'shelf', name: 'label' }, 'title', { ...of, table: { schema: 'inventory', name: 'book' } }).filter(hit => /NEW\.$/u.test(text.slice(0, hit.start))), []);
});

test('the calls of a routine change', () => {
  assert.equal(changed('select shelf_name(1), inventory.shelf_name(2);', { kind: 'function', name: 'shelf_name' }, 'rack_name', { dialect: 'mysql' }), 'select rack_name(1), inventory.rack_name(2);');
  assert.equal(changed('call count_shelves();', { kind: 'procedure', name: 'count_shelves' }, 'count_racks', { dialect: 'mysql' }), 'call count_racks();');
});

test('nothing of a text changes where the new name already stands for something else', () => {
  const found = hits('with rack as (select 1 as id) select shelf.id from shelf join rack on rack.id = shelf.id;', shelf, 'rack');
  assert.ok(found.length > 0); assert.ok(found.every(hit => hit.type === 'kept' && hit.replacement === undefined && /already stands for something else/u.test(hit.note)));
});

test('the words of comments and strings are only listed, and code only where it is asked for', () => {
  const text = "-- the shelf of the list\nselect label from shelf where label = 'shelf';\n";
  assert.deepEqual(hits(text, shelf, 'rack', { comments: true }).map(({ type }) => type), ['comment', 'code', 'string']);
  assert.deepEqual(hits(text, shelf, 'rack', { code: false, comments: true }).map(({ type }) => type), ['comment', 'string']);
  assert.deepEqual(hits(text, shelf, 'rack').map(({ type }) => type), ['code']);
  assert.throws(() => hits("select 'shelf from shelf;", shelf, 'rack'), UnreadSql);
});

test('a changed definition is carried over to what the server gives after the rename', () => {
  const from = 'shelf', to = 'rack', dialect = 'postgresql', text = 'create function f() returns setof shelf\nas\n$$ select * from shelf $$;', edits = hits(text, shelf, to);
  // The server did nothing: every place is changed.
  assert.equal(carried(text, edits, text, { dialect, from, to }), text.replaceAll('shelf', 'rack'));
  // It wrote the type itself, and the text between the dollar signs is what is left.
  assert.equal(carried(text, edits, text.replace('setof shelf', 'setof   rack'), { dialect, from, to }), text.replace('setof shelf', 'setof   rack').replace('from shelf', 'from rack'));
  // Nothing is left to do.
  const whole = text.replaceAll('shelf', 'rack'); assert.equal(carried('select * from shelf;', hits('select * from shelf;', shelf, to), 'select * from rack;', { dialect, from, to }), 'select * from rack;');
  // Somebody else has changed it: nobody knows where the places are now.
  assert.equal(carried(text, edits, `${whole} -- more\nselect 1;`, { dialect, from, to }), undefined);
  assert.equal(carried(text, edits, text.replace('setof shelf', 'setof crate'), { dialect, from, to }), undefined);
});

test('an edit that was left out stays with the old name after the rename', () => {
  const text = 'select shelf.id from shelf;', [first, second] = hits(text, shelf, 'rack');
  assert.equal(carried(text, [second], text, { dialect: 'postgresql', from: 'shelf', to: 'rack' }), 'select shelf.id from rack;');
  assert.equal(carried(text, [first], text, { dialect: 'postgresql', from: 'shelf', to: 'rack' }), 'select rack.id from shelf;');
});
