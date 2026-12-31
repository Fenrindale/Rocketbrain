'use strict';

// The statements of the Create and Modify window for PostgreSQL. The first two tests hold what DataGrip 2026.3 wrote on 2026-12-31 for the same changes; a server
// runs them in postgresql-table-model.integration.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { postgresqlChanges, postgresqlViewChanges, postgresqlModel } = require('../src/db/postgresql-table-model');

const COLUMN = { comment: '', type: 'integer', notNull: false, expression: '', generated: '', storage: '', collation: '', counted: false, start: '', min: '', max: '', step: '', cache: '', cycled: false };
const PART = { comment: '', deferrable: false, deferred: false, notEnforced: false, notValidated: false }, KEY = { ...PART, primary: false, columns: [], include: [], period: false, nullsNotDistinct: false, options: '', tablespace: '' };
const LINK = { ...PART, schema: '', table: '', columns: [], onDelete: 'no action', onUpdate: 'no action', match: 'simple', period: false, setColumns: [] };
const INDEX = { comment: '', unique: false, nullsNotDistinct: false, columns: [], include: [], where: '', method: 'btree', tablespace: '', options: '' };
const TABLE = { name: 'book', comment: '', persistence: 'permanent', partitionExpression: '', partitionKey: '', options: '', access: 'heap', tablespace: '', owner: 'me' };
const book = () => ({ family: 'postgresql', dialect: 'postgresql', table: { ...TABLE }, triggers: [],
  columns: [{ ...COLUMN, id: 'c1', name: 'id', type: 'bigint', notNull: true, counted: true, generated: 'always', sequence: 'public.book_id_seq', start: '1', min: '1', max: '9223372036854775807', step: '1', cache: '1' }, { ...COLUMN, id: 'c2', name: 'shelf_id' },
    { ...COLUMN, id: 'c3', name: 'title', type: 'text', notNull: true }, { ...COLUMN, id: 'c4', name: 'price', type: 'numeric(10,2)' }],
  keys: [{ ...KEY, id: 'k0', name: 'book_pkey', primary: true, columns: [{ column: 'c1', order: '' }], index: 'book_pkey' }], foreignKeys: [{ ...LINK, id: 'f0', name: 'book_shelf', schema: 'public', table: 'shelf', columns: [{ column: 'c2', target: 'id' }] }],
  indexes: [{ ...INDEX, id: 'i0', name: 'book_title', columns: [{ column: 'c3', order: '' }] }], checks: [] });
const changed = (change, options = {}) => { const before = book(), after = book(); change(after); return postgresqlChanges(before, after, { schema: 'public', ...options }); };

test('a changed table is written as DataGrip writes it', () => {
  assert.deepEqual(changed(({ columns: [, , , price] }) => Object.assign(price, { name: 'cost', type: 'numeric(12, 3)', notNull: true, expression: '0', comment: 'what it costs' })), ['alter table book\n    rename column price to cost;', "comment on column book.cost is 'what it costs';",
    'alter table book\n    alter column cost type numeric(12, 3) using cost::numeric(12, 3);', 'alter table book\n    alter column cost set not null;', 'alter table book\n    alter column cost set default 0;']);
  assert.deepEqual(changed(({ table }) => Object.assign(table, { name: 'books', comment: 'all of them' })), ['alter table book\n    rename to books;', "comment on table books is 'all of them';"]);
  assert.deepEqual(changed(model => { model.columns[2].name = 'heading'; model.columns.pop(); model.keys = []; model.foreignKeys = []; model.indexes = []; }), ['alter table book\n    rename column title to heading;', 'alter table book\n    drop column price;', 'drop index book_title;',
    'alter table book\n    drop constraint book_pkey;', 'alter table book\n    drop constraint book_shelf;']);
  assert.deepEqual(changed(({ keys: [key] }) => { key.name = 'book_id'; }), ['alter table book\n    rename constraint book_pkey to book_id;']);
  assert.deepEqual(changed(({ keys: [key] }) => Object.assign(key, { name: 'book_id', deferrable: true })), ['alter table book\n    drop constraint book_pkey;', 'alter table book\n    add constraint book_id\n        primary key (id) deferrable;']);
  assert.deepEqual(changed(({ foreignKeys: [link] }) => Object.assign(link, { name: 'to_shelf', comment: 'where' })), ['alter table book\n    rename constraint book_shelf to to_shelf;', "comment on constraint to_shelf on book is 'where';"]);
  assert.deepEqual(changed(({ indexes: [index] }) => Object.assign(index, { name: 'by_title', unique: true, comment: 'quick' })), ['drop index book_title;', 'create unique index by_title\n    on book (title);', "comment on index by_title is 'quick';"]);
  // The parts of the window as they begin.
  assert.deepEqual(changed(model => { model.keys.push({ ...KEY, id: 'n1', name: 'book_pk' }); model.foreignKeys.push({ ...LINK, id: 'n2', name: 'book___fk' }); model.indexes.push({ ...INDEX, id: 'n3', name: 'book__index' }); }), ['create index book__index\n    on book ();',
    'alter table book\n    add constraint book_pk\n        unique ();', 'alter table book\n    add constraint book___fk\n        foreign key () references ??? ();']);
  assert.deepEqual(changed(model => { model.columns.push({ ...COLUMN, id: 'n1', name: 'column_name' }); }), ['alter table book\n    add column_name integer;']);
});

test('a new table is written as DataGrip writes it', () => {
  const pen = more => ({ family: 'postgresql', dialect: 'postgresql', table: { ...TABLE, name: 'pen', comment: 'to write with', access: '', owner: '' }, columns: [{ ...COLUMN, id: 'n1', name: 'id', notNull: true, ...more }], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] });
  assert.deepEqual(postgresqlChanges(undefined, pen()), ['create table pen\n(\n    id integer not null\n);', "comment on table pen is 'to write with';"]);
  assert.equal(postgresqlChanges(undefined, pen({ counted: true }))[0], 'create table pen\n(\n    id serial\n);');
  assert.equal(postgresqlChanges(undefined, pen({ type: 'bigint', counted: true, generated: 'always' }), { prefix: 'depot.', schema: 'depot' })[0], 'create table depot.pen\n(\n    id bigint generated always as identity\n);');
  // What a counter does by itself is not said again, and a type that is no whole number cannot be a serial.
  assert.equal(postgresqlChanges(undefined, pen({ counted: true, step: '2' }))[0], 'create table pen\n(\n    id integer generated by default as identity (increment by 2)\n);');
  const temporary = pen(); temporary.table.persistence = 'temporary'; assert.match(postgresqlChanges(undefined, temporary, { prefix: 'depot.', schema: 'depot' })[0], /^create temporary table pen\n/u);
});

test('statements for one table stand in one transaction, and nothing is written without a change', () => {
  assert.deepEqual(changed(() => {}, { run: true }), []);
  assert.deepEqual(changed(({ table }) => { table.comment = 'x'; }, { run: true }), ['begin;', "comment on table book is 'x';", 'commit;']);
});

test('what is dropped goes in an order the server takes', () => {
  // The only column of an index takes it along. An index with another column is made anew, before the column goes.
  assert.deepEqual(changed(model => { model.columns = model.columns.filter(({ id }) => id !== 'c3'); model.indexes = []; }), ['alter table book\n    drop column title;']);
  const before = book(), after = book(); before.indexes[0].columns.push({ column: 'c4', order: 'desc' }); after.columns.pop();
  assert.deepEqual(postgresqlChanges(before, after), ['drop index book_title;', 'alter table book\n    drop column price;', 'create index book_title\n    on book (title);']);
  // A name that another column gives away, and one that moves on in a circle of two.
  assert.deepEqual(changed(({ columns }) => { columns[1].name = 'title'; columns[2].name = 'heading'; }), ['alter table book\n    rename column title to heading;', 'alter table book\n    rename column shelf_id to title;']);
  assert.deepEqual(changed(model => { model.columns.pop(); model.columns[2].name = 'price'; }), ['alter table book\n    drop column price;', 'alter table book\n    rename column title to price;']);
  // A foreign key to the table itself goes before the key it refers to.
  const own = book(), rest = book(); own.foreignKeys.push({ ...LINK, id: 'f1', name: 'inside', schema: 'public', table: 'book', columns: [{ column: 'c2', target: 'id' }] }); rest.keys = [];
  assert.deepEqual(postgresqlChanges(own, rest), ['alter table book\n    drop constraint inside;', 'alter table book\n    drop constraint book_pkey;']);
});

test('columns that count, are computed or are stored otherwise', () => {
  const lines = change => changed(change).map(sql => sql.replace(/^alter table book\n {4}alter column /u, ''));
  assert.deepEqual(lines(({ columns: [id] }) => Object.assign(id, { counted: false, generated: '' })), ['id drop identity;']);
  assert.deepEqual(lines(({ columns: [id] }) => Object.assign(id, { generated: 'by default', step: '5', cycled: true })), ['id set generated by default;', 'id set increment by 5 set cycle;']);
  assert.deepEqual(lines(({ columns: [, shelf] }) => Object.assign(shelf, { counted: true, generated: 'always', notNull: true })), ['shelf_id set not null;', 'shelf_id add generated always as identity;']);
  assert.deepEqual(lines(({ columns: [, shelf] }) => Object.assign(shelf, { counted: true, notNull: true })), ['shelf_id set not null;', 'create sequence book_shelf_id_seq as integer;', "shelf_id set default nextval('book_shelf_id_seq');", 'alter sequence book_shelf_id_seq owned by book.shelf_id;']);
  assert.throws(() => lines(({ columns: [, , title] }) => { title.counted = true; }), /needs the type smallint, integer or bigint, and title has text/u);
  assert.throws(() => lines(({ columns: [, , , price] }) => Object.assign(price, { generated: 'stored', expression: '1' })), /cannot make price a stored column/u);
  assert.deepEqual(lines(({ columns: [, , title] }) => Object.assign(title, { storage: 'external', collation: '"C"' })), ['title type text collate "C" using title::text;', 'title set storage external;']);
});

test('keys, foreign keys and indexes say all their words', () => {
  const [index, key, link] = changed(model => {
    model.indexes.push({ ...INDEX, id: 'n1', name: 'found', unique: true, nullsNotDistinct: true, columns: [{ column: 'c3', order: 'desc nulls last', opclass: 'text_pattern_ops', collate: '"C"' }, { text: 'lower(title)', order: '' }, { text: 'price + 1', order: '' }], include: [{ column: 'c2' }], where: 'price > 0', options: 'fillfactor=70', tablespace: 'fast' });
    model.keys.push({ ...KEY, id: 'n2', name: 'one', columns: [{ column: 'c2' }, { column: 'c3' }], include: [{ column: 'c4' }], nullsNotDistinct: true, options: 'fillfactor=80', tablespace: 'fast', deferrable: true, deferred: true });
    model.foreignKeys.push({ ...LINK, id: 'n3', name: 'far', schema: 'Other', table: 'shelf', columns: [{ column: 'c2', target: 'id' }], match: 'full', onUpdate: 'cascade', onDelete: 'set null', setColumns: ['c2'], notValidated: true });
  });
  assert.equal(index, 'create unique index found\n    on book (title collate "C" text_pattern_ops desc nulls last, lower(title) asc, (price + 1) asc)\n    include (shelf_id)\n    nulls not distinct\n    with (fillfactor = 70)\n    tablespace fast\n    where price > 0;');
  assert.equal(key, 'alter table book\n    add constraint one\n        unique nulls not distinct (shelf_id, title) include (price) with (fillfactor = 80) using index tablespace fast deferrable initially deferred;');
  assert.equal(link, 'alter table book\n    add constraint far\n        foreign key (shelf_id) references "Other".shelf (id)\n            match full on update cascade on delete set null (shelf_id)\n            not valid;');
});

test('a view that keeps its query is changed as it stands', () => {
  const view = { name: 'cheap', materialized: false, comment: '', owner: 'me', source: 'SELECT id FROM book', columns: [{ name: 'id' }], checkOption: '', options: '' }, to = change => postgresqlViewChanges(view, { ...view, ...change });
  assert.deepEqual(to({}), []); assert.deepEqual(to({ name: 'low', comment: 'x', owner: 'you' }), ['alter table cheap\n    rename to low;', "comment on view low is 'x';", 'alter view low\n    owner to you;']);
  assert.deepEqual(to({ source: 'select 1 as id;' }), ['create or replace view cheap(id) as\nselect 1 as id;']); assert.deepEqual(to({ checkOption: 'local' }), ['alter view cheap\n    set (check_option = local);']);
  assert.deepEqual(postgresqlViewChanges(undefined, { ...view, owner: '', source: 'select * from my_table', name: 'view_name' }), ['create view view_name as\nselect * from my_table;']);
  assert.deepEqual(postgresqlViewChanges(undefined, { ...view, materialized: true, owner: '', source: 'select * from my_table', name: 'materialized_view_name' }), ['create materialized view materialized_view_name as\nselect * from my_table;']);
});

test('the words of the server become those of the window', () => {
  const table = ['1', 'r', 'u', null, 'heap', null, 'me', 'fillfactor=70', null, null], row = (num, name, type, more = []) => { const cells = [num, name, type, 'false', null, null, '', '', null, null, null, null, null, null, null, null, null]; for (const [at, value] of more) cells[at] = value; return cells; };
  const { columns, table: read } = postgresqlModel({ name: 'book', table, constraints: [], indexes: [], columns: [row('1', 'a', 'character varying(30)[]'), row('3', 'b', 'timestamp(3) without time zone'), row('4', 'c', '"character varying"'), row('5', 'd', 'character(2)', [[5, "nextval('d_seq'::regclass)"], [10, 'public.d_seq'], [11, '1']])] });
  assert.deepEqual(columns.map(({ id, type, counted }) => [id, type, counted]), [['c1', 'varchar(30)[]', false], ['c3', 'timestamp(3)', false], ['c4', '"character varying"', false], ['c5', 'char(2)', true]]);
  assert.deepEqual([read.persistence, read.options, read.owner], ['unlogged', 'fillfactor=70', 'me']);
});
