'use strict';

// The statements for a definition that was changed in its tab (docs/desktop-05700-edit-definitions.md). The expected ones of the first tests are those that DataGrip 2026.3 wrote for the same changes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { objectMigration, editedStatements, nameBehind, restoring } = require('../src/db/object-migration');
const { definitionOf } = require('../src/db/postgresql-definitions');
const { namesOf } = require('../src/db/tree-objects');

const names = { label: namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'public' }).label };
const postgresql = (kind, name, text, more) => ({ dialect: 'postgresql', kind, schema: 'public', name, text, names, prefix: '', ...more });
const plan = (base, ...changes) => { let draft = base.text; for (const [from, to] of changes) { assert.ok(draft.includes(from), from); draft = draft.replace(from, () => to); } return objectMigration(base, draft); };
const written = (...values) => plan(...values).statements;

const adding = postgresql('function', 'add_up', 'create function add_up(state integer, next integer) returns integer\n    language sql\nas\n$$select state + next$$;\n\nalter function add_up(integer, integer) owner to keeper;\n\n');
const told = { ...adding, text: adding.text.replace('\nalter', "\ncomment on function add_up(integer, integer) is 'Adds; both';\n\nalter") };

test('a function whose arguments and result stay is replaced, and only that is written', () => {
  assert.deepEqual(written(adding, ['state + next', 'state - next']), ['create or replace function add_up(state integer, next integer) returns integer\n    language sql\nas\n$$select state - next$$;']);
  assert.deepEqual(written(adding, ['    language sql', '    stable\n    language sql'], ['next integer)', 'next integer default 1)']).length, 1);
  assert.deepEqual(written(adding), []); assert.deepEqual(written(adding, ['returns integer\n    language', 'RETURNS integer -- as before\n language']), [], 'blanks and comments between the words are not kept by the server');
  assert.equal(written(adding, ['$$select state + next$$', '$$select state  + next$$']).length, 1, 'those of the body are');
  const clear = postgresql('procedure', 'clear', 'create procedure clear(IN wanted integer, INOUT left_over integer)\n    language plpgsql\nas\n$$begin left_over := 1; end$$;\n\n');
  assert.deepEqual(written(clear, [':= 1', ':= 2']), ['create or replace procedure clear(IN wanted integer, INOUT left_over integer)\n    language plpgsql\nas\n$$begin left_over := 2; end$$;']);
});

test('other arguments and another result need a new function, with the owner of the one before', () => {
  assert.deepEqual(written(adding, ['returns integer', 'returns bigint']), ['drop function add_up(integer, integer);', 'create function add_up(state integer, next integer) returns bigint\n    language sql\nas\n$$select state + next$$;', 'alter function add_up(integer, integer) owner to keeper;']);
  assert.deepEqual(written(adding, ['next integer)', 'next integer, third integer default 0)']), ['drop function add_up(integer, integer);', 'create function add_up(state integer, next integer, third integer default 0) returns integer\n    language sql\nas\n$$select state + next$$;',
    'alter function add_up(integer, integer, integer) owner to keeper;']);
  assert.equal(written(adding, ['state integer', 'first integer'], ['state +', 'first +'])[0], 'drop function add_up(integer, integer);');
  const loose = { ...adding, text: adding.text.replace('next integer)', 'next integer DEFAULT 1)') }; assert.equal(written(loose, [' DEFAULT 1', '']).length, 3, 'the server does not take a default away'); assert.equal(written(loose, ['DEFAULT 1', 'DEFAULT 2']).length, 1);
  // The comment follows, and so do the types of several words and the arguments that only come back.
  assert.deepEqual(written(told, ['next integer)', 'next double precision, out seen timestamp with time zone, variadic more numeric(4, 1)[])']).filter(text => !/^create/u.test(text)),
    ['drop function add_up(integer, integer);', "comment on function add_up(integer, double precision, numeric(4, 1)[]) is 'Adds; both';", 'alter function add_up(integer, double precision, out timestamp with time zone, numeric(4, 1)[]) owner to keeper;']);
});

test('the rights of others go with the new function, and the owner comes last', () => {
  const base = { ...adding, rights: [['EXECUTE', 'Reader', true], ['EXECUTE', 'clerk', false]] };
  assert.deepEqual(written(base, ['returns integer', 'returns bigint']).slice(2), ['revoke all on function add_up(integer, integer) from public;', 'grant execute on function add_up(integer, integer) to "Reader" with grant option;', 'grant execute on function add_up(integer, integer) to clerk;', 'alter function add_up(integer, integer) owner to keeper;']);
  assert.deepEqual(written({ ...adding, rights: [['EXECUTE', null, false], ['EXECUTE', 'clerk', false]] }, ['returns integer', 'returns bigint']).slice(2, -1), ['grant execute on function add_up(integer, integer) to clerk;']);
  assert.equal(written(base, ['state +', '1 +']).length, 1, 'a function that is replaced keeps them');
  assert.equal(written(adding, ['returns integer', 'returns bigint'], ['alter function add_up(integer, integer) owner to keeper;', '']).at(-1), 'alter function add_up(integer, integer) owner to keeper;');
});

test('another name is a rename, and what else changed follows under the new one', () => {
  assert.deepEqual(plan(adding, ['add_up(state', 'sum_up(state']), { statements: ['alter function add_up(integer, integer) rename to sum_up;'], preview: 'alter function add_up(integer, integer) rename to sum_up;', name: 'sum_up' });
  assert.deepEqual(written(told, ['add_up(state', '"Sum"(state'], ['Adds; both', 'Sums'], ['state +', '1 +']), ['alter function add_up(integer, integer) rename to "Sum";', 'create or replace function "Sum"(state integer, next integer) returns integer\n    language sql\nas\n$$select 1 + next$$;', "comment on function \"Sum\"(integer, integer) is 'Sums';"]);
  assert.deepEqual(written(adding, ['add_up(state', 'sum_up(state'], ['returns integer', 'returns bigint']).map(text => text.split('\n')[0]), ['drop function add_up(integer, integer);', 'create function sum_up(state integer, next integer) returns bigint', 'alter function sum_up(integer, integer) owner to keeper;']);
});

test('comments and the owner are changed by themselves', () => {
  assert.deepEqual(written(adding, ['\n\nalter', "\n\ncomment on function add_up(integer, integer) is 'New';\n\nalter"]), ["comment on function add_up(integer, integer) is 'New';"]);
  assert.deepEqual(written(told, ['Adds; both', 'Adds']), ["comment on function add_up(integer, integer) is 'Adds';"]);
  assert.deepEqual(written(told, ["comment on function add_up(integer, integer) is 'Adds; both';", '']), ['comment on function add_up(integer, integer) is null;']);
  assert.deepEqual(written(adding, ['owner to keeper', 'owner to clerk']), ['alter function add_up(integer, integer) owner to clerk;']);
  assert.deepEqual(written(adding, ['alter function add_up(integer, integer) owner to keeper;', '']), [], 'an object always has an owner');
});

test('the schema is written where the session means another one', () => {
  const base = { ...told, schema: 'other', prefix: 'other.' };
  assert.deepEqual(written(base, ['state +', '1 +'], ['Adds; both', 'x']), ['create or replace function other.add_up(state integer, next integer) returns integer\n    language sql\nas\n$$select 1 + next$$;', "comment on function other.add_up(integer, integer) is 'x';"]);
  assert.deepEqual(written(base, ['add_up(state', 'other.add_up(state'], ['returns integer', 'returns bigint']).map(text => text.split('\n')[0]), ['drop function other.add_up(integer, integer);', 'create function other.add_up(state integer, next integer) returns bigint', "comment on function other.add_up(integer, integer) is 'Adds; both';", 'alter function other.add_up(integer, integer) owner to keeper;']);
  assert.throws(() => plan(base, ['add_up(state', 'public.add_up(state']), /Keep this function in the schema other/u);
});

const cheap = postgresql('view', 'cheap_books', "create view cheap_books(id, title) as\nSELECT id,\n       title\nFROM book\nWHERE price < 10::numeric;\n\ncomment on column cheap_books.title is 'Its name';\n\nalter table cheap_books\n    owner to keeper;\n\n", { columns: ['id', 'title'] });

test('a view keeps its columns and takes more behind them; with fewer or others it is made again', () => {
  assert.deepEqual(written(cheap, ['< 10', '< 12']), ['create or replace view cheap_books(id, title) as\nSELECT id,\n       title\nFROM book\nWHERE price < 12::numeric;']);
  assert.deepEqual(written(cheap, ['title) as', 'title, price) as'], ['title\nFROM', 'title,\n       price\nFROM']).length, 1);
  assert.deepEqual(written(cheap, ['id, title) as', 'id) as'], ['id,\n       title', 'id']), ['drop view cheap_books;', 'create view cheap_books(id) as\nSELECT id\nFROM book\nWHERE price < 10::numeric;', 'alter table cheap_books\n    owner to keeper;'], 'without the comment on the column that is gone');
  assert.deepEqual(written(cheap, ['id, title) as', 'id, name) as']).map(text => text.split('\n')[0]), ['drop view cheap_books;', 'create view cheap_books(id, name) as', 'alter table cheap_books']);
  assert.deepEqual(written(cheap, ['owner to keeper', 'owner to clerk']), ['alter table cheap_books\n    owner to clerk;']);
  assert.deepEqual(plan(cheap, ['view cheap_books', 'view cheap']), { statements: ['alter table cheap_books\n    rename to cheap;'], preview: 'alter table cheap_books\n    rename to cheap;', name: 'cheap' });
});

test('a view that is made again gets its triggers, rules and rights back', () => {
  const guard = { oid: '9', schema: 'public', table: 'cheap_books', name: 'guard', when: 69, isConstraint: false, enabled: 'D', columns: null, old: null, new: null, from: null, call: ['public', 'check'], comment: 'Watches', text: 'CREATE TRIGGER guard INSTEAD OF INSERT ON cheap_books FOR EACH ROW EXECUTE FUNCTION "check"()' };
  const base = { ...cheap, triggers: [guard], rules: ['CREATE RULE kept AS\n    ON DELETE TO cheap_books DO INSTEAD NOTHING;'], rights: [['INSERT', 'clerk', false], ['SELECT', 'clerk', false], ['SELECT', null, false]], columnRights: [['UPDATE', 'clerk', true, 'id'], ['UPDATE', 'clerk', false, 'title']] };
  assert.deepEqual(written(base, ['id, title) as', 'id) as'], ['id,\n       title', 'id']).slice(2), ['grant insert, select on cheap_books to clerk;', 'grant select on cheap_books to public;', 'grant update (id) on cheap_books to clerk with grant option;',
    'create trigger guard\n    instead of insert\n    on cheap_books\n    for each row\nexecute procedure "check"();', "comment on trigger guard on cheap_books is 'Watches';", 'alter table cheap_books disable trigger guard;', 'CREATE RULE kept AS\n    ON DELETE TO cheap_books DO INSTEAD NOTHING;', 'alter table cheap_books\n    owner to keeper;']);
  assert.throws(() => plan(base, ['cheap_books(id, title)', 'cheap(id)']), /Rename the view first/u);
  assert.deepEqual(written({ ...base, rules: undefined, prefix: 'public.' }, ['cheap_books(id, title)', 'cheap(id)']).filter(text => /trigger|^drop|^create view/u.test(text)).map(text => text.replaceAll('\n    ', ' ').split('\n')[0]),
    ['drop view public.cheap_books;', 'create view public.cheap(id) as', 'create trigger guard instead of insert on public.cheap for each row', "comment on trigger guard on public.cheap is 'Watches';", 'alter table public.cheap disable trigger guard;']);
});

test('the text of a view as it is read stands for itself', () => {
  const item = { name: 'Cheap', schema: 'public', source: ' SELECT id,\n    title AS "Title"\n   FROM book\n  WHERE price < 10::numeric\n  ORDER BY id;', options: ['security_barrier=true', 'check_option=local'], owner: 'keeper', comment: "It's", columns: [['id', 'No', '7'], ['Title', null, null]] };
  const { text, at } = definitionOf('views', item, { heading: true });
  assert.equal(text, `create view "Cheap"(id, "Title") with (security_barrier=true) as\nSELECT id,\n       title AS "Title"\nFROM book\nWHERE price < 10::numeric\nORDER BY id\nwith local check option;\n\ncomment on view "Cheap" is 'It''s';\n\ncomment on column "Cheap".id is 'No';\n\nalter table "Cheap"\n    alter column id set default 7;\n\nalter table "Cheap"\n    owner to keeper;\n\n`);
  assert.equal(text.slice(at, at + 7), '"Cheap"');
  const base = postgresql('view', 'Cheap', text, { columns: ['id', 'Title'] }); assert.deepEqual(written(base), []);
  assert.deepEqual(written(base, ['id, "Title") with', 'id) with'], [',\n       title AS "Title"', '']).slice(2), [`comment on view "Cheap" is 'It''s';`, `comment on column "Cheap".id is 'No';`, 'alter table "Cheap"\n    alter column id set default 7;', 'alter table "Cheap"\n    owner to keeper;']);
  const odd = " SELECT 'one\n    two'::text AS a\n   FROM book;"; assert.match(definitionOf('views', { ...item, source: odd, options: null }, {}).text, /SELECT 'one\n {4}two'::text AS a\n {3}FROM book;/u);
});

test('a text that is no longer the definition of this object is refused', () => {
  for (const [change, message] of [[['create function', 'create aggregate'], /Keep one CREATE FUNCTION/u], [['$$;', '$$; delete from book;'], /Only COMMENT, ALTER, GRANT and REVOKE statements/u], [['$$;', '; '], /not closed/u], [['next integer)', 'next integer'], /not closed|Keep one/u], [[adding.text, ''], /Keep one CREATE FUNCTION/u]]) assert.throws(() => plan(adding, change), message);
  assert.throws(() => plan(cheap, ['create view', 'create temp view']), /Keep one CREATE VIEW/u); assert.throws(() => plan(cheap, ['create view', 'create materialized view']), /Keep one CREATE VIEW/u);
  assert.throws(() => objectMigration(adding, `${adding.text}${' '.repeat(262144)}`), /256 KiB/u);
});

test('the statements of the window can be changed there, but not its transaction', () => {
  assert.deepEqual(editedStatements(adding, 'drop function add_up(integer, integer);\r\n\r\ncreate function add_up() returns int language sql as $$select 1; select 2$$'), ['drop function add_up(integer, integer);', 'create function add_up() returns int language sql as $$select 1; select 2$$;']);
  assert.throws(() => editedStatements(adding, 'commit; drop table book;'), /transaction/u); assert.throws(() => editedStatements(adding, ' -- nothing'), /no statement/u);
  assert.equal(nameBehind(adding, ['alter function add_up(integer, integer) rename to "Sum";', 'create or replace function "Sum"() returns int language sql as $$select 1$$;']), 'Sum');
  assert.equal(nameBehind(adding, ['drop function add_up(integer, integer);']), 'add_up'); assert.equal(nameBehind(cheap, ['alter table cheap_books rename to cheap;', 'alter table cheap rename column id to no;', 'alter table book rename to books;', 'create trigger x instead of insert on cheap execute function f();']), 'cheap');
});

const mysqlNames = { label: namesOf({ family: 'mysql', dialect: 'mysql', current: 'books' }).label }, mysql = (kind, name, text, more) => ({ dialect: 'mysql', kind, schema: 'books', name, text, names: mysqlNames, settings: { sql_mode: 'STRICT_TRANS_TABLES' }, ...more });

test('MySQL replaces a view, and drops and makes a routine or a trigger', () => {
  const view = mysql('view', 'cheap', 'create definer = me@`127.0.0.1` view cheap as\nselect id\nfrom book;\n\n');
  assert.deepEqual(written(view, ['select id', 'select id, title']), ['create or replace definer = me@`127.0.0.1` view cheap as\nselect id, title\nfrom book;']);
  assert.deepEqual(plan(view, ['view cheap', 'view `low price`']), { statements: ['rename table cheap to `low price`;'], preview: 'rename table cheap to `low price`;', name: 'low price' });
  assert.deepEqual(written(view, ['view cheap', 'view low'], ['select id', 'select 1']).length, 2); assert.deepEqual(written(view, ['me@`127.0.0.1`', 'me@`%`']).length, 1); assert.deepEqual(written(view, ['\nselect', ' select']), []);
  const body = 'create\n    definer = me@`127.0.0.1` procedure clear_books(IN wanted int, OUT left_over int)\nbegin\n  delete from book where id = wanted;\n  select count(*) into left_over from book;\nend;\n\n', clear = mysql('procedure', 'clear_books', body, { rights: [['execute', 'clerk@`%`', true]] });
  assert.deepEqual(written(clear, ['id = wanted', 'id > wanted']), ['drop procedure clear_books;', body.trim().replace('id = wanted', 'id > wanted'), 'grant execute on procedure clear_books to clerk@`%` with grant option;']);
  assert.deepEqual(written(clear, ['clear_books(', 'empty_books(']).filter(text => !/^create/u.test(text)), ['drop procedure clear_books;', 'grant execute on procedure empty_books to clerk@`%` with grant option;']);
  assert.deepEqual(written(clear), []); assert.throws(() => plan(clear, ['end;', 'end; select 1;']), /Only GRANT and REVOKE/u);
  assert.throws(() => plan(clear, ['procedure clear_books', 'procedure other.clear_books']), /Keep this procedure in the schema books/u);
});

test('a trigger of MySQL keeps its place before the others', () => {
  const text = 'create definer = me@`127.0.0.1` trigger book_guard\n    before insert\n    on book\n    for each row\n    set new.price = 1;\n\n', guard = mysql('trigger', 'book_guard', text, { next: 'later', original: 'CREATE DEFINER=`me`@`127.0.0.1` TRIGGER `book_guard` BEFORE INSERT ON `book` FOR EACH ROW set new.price = 1' });
  assert.deepEqual(written(guard, ['= 1', '= 2']), ['drop trigger book_guard;', 'create definer = me@`127.0.0.1` trigger book_guard\n    before insert\n    on book\n    for each row\n    precedes later\n    set new.price = 2;']);
  assert.match(written(guard, ['before insert', 'before update'])[1], /for each row\n {4}set/u, 'not where it runs at another time'); assert.match(written(guard, ['for each row', 'for each row follows first'])[1], /for each row follows first\n {4}set/u);
  assert.match(written({ ...guard, next: undefined }, ['= 1', '= 2'])[1], /for each row\n {4}set/u);
  assert.match(written(guard, ['create definer', 'create or  replace definer'], ['= 1', '= 2'])[1], /^create definer = me@`127\.0\.0\.1` trigger book_guard\n {4}before insert\n {4}on book\n {4}for each row\n {4}precedes later\n {4}set new\.price = 2;$/u);
  assert.deepEqual(restoring(guard), ['CREATE DEFINER=`me`@`127.0.0.1` TRIGGER `book_guard` BEFORE INSERT ON `book` FOR EACH ROW\n    precedes later set new.price = 1;']);
});
