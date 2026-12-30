'use strict';

// Find Usages of routines, triggers, indexes and schemas (src/db/sql-object-usages.js, docs/desktop-05480-object-usages.md).

const assert = require('node:assert/strict');
const test = require('node:test');
const { catalogLookup, isLocal, sqlReferences, usageTarget, usagesIn } = require('../src/db/sql-usages');
const { objectLookup } = require('../src/db/sql-object-usages');

const columns = (...names) => names.map(name => ({ name }));
const inventory = { dialect: 'mysql', database: 'inventory', tables: [
  { name: 'authors', columns: columns('id', 'name'), indexes: [{ name: 'PRIMARY', primaryKey: true }] },
  { name: 'entries', columns: columns('id', 'author_id', 'note'), indexes: [{ name: 'PRIMARY', primaryKey: true }, { name: 'note' }, { name: 'by_author' }] },
  { name: 'loans', columns: columns('id', 'note'), indexes: [{ name: 'note' }] }],
  views: [{ name: 'open_entries', columns: columns('id') }], routines: [{ name: 'author_name', type: 'FUNCTION' }, { name: 'add_entry', type: 'PROCEDURE' }, { name: 'both', type: 'PROCEDURE' }, { name: 'both', type: 'FUNCTION' }],
  triggers: [{ name: 'entries_bi', table: 'entries' }] };
const archive = { dialect: 'mysql', database: 'archive', tables: [{ name: 'entries', columns: columns('id'), indexes: [] }], views: [], routines: [{ name: 'add_entry', type: 'PROCEDURE' }], triggers: [] };
const lookups = { inventory: catalogLookup(inventory), archive: catalogLookup(archive) };
const optionsOf = home => ({ dialect: 'mysql', lookup: Object.assign(parts => lookups[parts.length > 1 ? parts.at(-2).value : home]?.(parts), { has: () => true }), objects: objectLookup([inventory, archive], home) });
const options = optionsOf('inventory');
const at = (text, needle, offset = 0, occurrence = 1) => { let index = -1; for (let n = occurrence; n > 0; n--) index = text.indexOf(needle, index + 1); assert.ok(index >= 0, needle); return index + offset; };
/** The places of the name under a caret: its kind, then 'line:text' of each. */
const usesOf = (text, needle, offset = 1, occurrence = 1, own = options) => { const target = usageTarget(text, at(text, needle, offset, occurrence), own); return target && [target.kind, target.name, ...usagesIn(text, target, own).map(item => `${text.slice(0, item.start).split('\n').length}:${text.slice(item.start, item.end)}`)]; };

test('a function is found where it is called, dropped and shown, and a procedure of its name is another one', () => {
  const text = [
    'select author_name(id), upper(note) from entries where inventory.author_name(author_id) = 1;',
    'create function author_name(which int) returns text return (select name from authors where id = which);',
    'drop function if exists author_name;',
    'insert into entries (note) values (`author_name`(3));',
    'select both(1); call both(); call both;',
    'show create procedure inventory.both;',
    'select author_name from entries;'
  ].join('\n');
  assert.deepEqual(usesOf(text, 'author_name(id)'), ['function', 'author_name', '1:author_name', '1:author_name', '3:author_name', '4:`author_name`']);
  assert.deepEqual(usesOf(text, 'function author_name', 11), usesOf(text, 'author_name(id)'), 'also from the statement that makes it');
  assert.deepEqual(usesOf(text, 'select both', 8), ['function', 'both', '5:both']);
  assert.deepEqual(usesOf(text, 'call both', 6), ['procedure', 'both', '5:both', '5:both', '6:both']);
  assert.equal(usesOf(text, 'upper'), undefined);
  assert.equal(usageTarget(text, at(text, 'select author_name from', 8), options), undefined, 'a column that nobody has is no function');
});

test('a call in the body of a routine and in a statement that the tree does not know is found', () => {
  const text = ['create procedure add_two()', 'begin', '  call add_entry(1, 2); call inventory.add_entry(3, 4);', '  if author_name(1) is null then set @a = author_name(2); end if;', 'end;', 'call archive.add_entry(1, 2);'].join('\n');
  assert.deepEqual(usesOf(text, 'add_entry(1'), ['procedure', 'add_entry', '3:add_entry', '3:add_entry']);
  assert.deepEqual(usesOf(text, 'author_name(1)'), ['function', 'author_name', '4:author_name', '4:author_name']);
  assert.deepEqual(usesOf(text, 'archive.add_entry', 9), ['procedure', 'add_entry', '6:add_entry']);
  assert.deepEqual(usesOf(text, 'add_entry(1', 1, 1, optionsOf('archive')), ['procedure', 'add_entry', '3:add_entry', '6:add_entry'], 'a name alone belongs to the schema of its session');
});

test('an index is found by its table, in the hints of a query and in ALTER and DROP', () => {
  const text = [
    'select * from entries force index (note, by_author) where note = 1;',
    'select * from entries e join loans use index for join (note) on loans.id = e.id;',
    'drop index note on entries;', 'alter table loans drop index note;', 'alter table entries rename index by_author to by_writer, add index extra (note);',
    'create index note on entries (note);', 'alter table entries drop primary key;'
  ].join('\n');
  assert.deepEqual(usesOf(text, '(note, by_author', 2), ['index', 'note', '1:note', '3:note']);
  assert.deepEqual(usesOf(text, 'drop index note;', 12), ['index', 'note', '2:note', '4:note']);
  assert.deepEqual(usesOf(text, 'by_author'), ['index', 'by_author', '1:by_author', '5:by_author']);
  // The name of the index is not taken for the column of the same name.
  assert.deepEqual(usesOf(text, 'where note', 7), ['column', 'note', '1:*', '1:note', '2:*', '5:note', '6:note']);
});

test('a trigger is found in DROP and in the order of another trigger', () => {
  const text = 'drop trigger entries_bi;\ndrop trigger if exists inventory.entries_bi;\ncreate trigger second before insert on entries for each row follows entries_bi set new.note = 1;\ncreate trigger entries_bi before insert on entries for each row set new.note = 1;';
  assert.deepEqual(usesOf(text, 'entries_bi'), ['trigger', 'entries_bi', '1:entries_bi', '2:entries_bi', '3:entries_bi']);
});

test('a schema is found before the names of its objects', () => {
  const text = ['use inventory;', 'select inventory.entries.note, e.note from inventory.entries e, inventory.loans;', 'call inventory.add_entry(1, 2);', 'select inventory.author_name(1);', 'drop trigger inventory.entries_bi;',
    'drop table inventory.unknown;', 'select e.note from entries e;', 'create schema if not exists inventory;', 'insert into archive.entries (id) values (1);'].join('\n');
  assert.deepEqual(usesOf(text, 'inventory'), ['schema', 'inventory', '1:inventory', '2:inventory', '2:inventory', '2:inventory', '3:inventory', '4:inventory', '5:inventory', '6:inventory']);
  assert.deepEqual(usesOf(text, 'archive'), ['schema', 'archive', '9:archive']);
});

test('the table and the columns behind REFERENCES of a new table are read', () => {
  const text = 'create table copies (id int, author_id int, foreign key (author_id) references authors (id) on delete cascade, constraint c foreign key (id) references inventory.entries(id));';
  assert.deepEqual(usesOf(text, 'authors'), ['table', 'authors', '1:authors']);
  assert.deepEqual(usesOf(text, 'authors (id', 10), ['column', 'id', '1:id']);
  assert.deepEqual(usesOf(text, 'inventory'), ['schema', 'inventory', '1:inventory']);
});

test('without the other objects nothing of this is read, and what belongs to a data source is not local', () => {
  const text = 'call add_entry(1, 2); drop index note on entries;';
  const { objects: _objects, ...plain } = options;
  assert.deepEqual(sqlReferences(text, plain).map(item => item.what.kind), ['column', 'table']);
  assert.deepEqual(sqlReferences(text, options).map(item => [item.what.kind, item.access]), [['procedure', null], ['index', null], ['table', 'read']]);
  assert.deepEqual(['schema', 'procedure', 'function', 'trigger', 'index', 'source', 'table', 'alias', 'query'].map(kind => isLocal({ kind })), [false, false, false, false, false, false, false, true, true]);
});

test('SQLite names an index without its table', () => {
  const catalog = { dialect: 'sqlite', tables: [{ name: 'shelf', columns: columns('id', 'size'), indexes: [{ name: 'shelf_size' }] }], views: [], triggers: [{ name: 'shelf_ai', table: 'shelf' }] };
  const own = { dialect: 'sqlite', lookup: catalogLookup(catalog), objects: objectLookup([catalog], 'main') };
  const text = 'drop index shelf_size;\ndrop index if exists main.shelf_size;\ncreate index shelf_size on shelf (size);\ndrop trigger shelf_ai;';
  assert.deepEqual(usesOf(text, 'shelf_size', 1, 1, own), ['index', 'shelf_size', '1:shelf_size', '2:shelf_size']);
  assert.deepEqual(usesOf(text, 'main', 1, 1, own), ['schema', 'main', '2:main']);
  assert.deepEqual(usesOf(text, 'shelf_ai', 1, 1, own), ['trigger', 'shelf_ai', '4:shelf_ai']);
});
