'use strict';

// The hints inside a statement: the columns of an INSERT, the arguments of the user's own routines and the cardinality of a JOIN. The expected texts of the joins were seen in the original.
const test = require('node:test');
const assert = require('node:assert/strict');
const { sqlHints } = require('../src/db/sql-hints');
const { SqlModel } = require('../src/inspections/sql/model');

const column = (name, { key = false, nullable = !key } = {}) => ({ name, type: 'int', primaryKey: key, nullable });
const link = (referencedTable, ...pairs) => ({ name: `to_${referencedTable}`, referencedSchema: 'public', referencedTable, columns: pairs.map(([name, referencedColumn]) => ({ name, referencedColumn })) });
const catalogOf = (dialect = 'postgresql', more = {}) => ({ database: 'public', dialect, complete: true, coverage: { tables: 'loaded', columns: 'loaded', foreignKeys: 'loaded' }, views: [{ name: 'cheap', kind: 'view', columns: [column('id'), column('title')] }], triggers: [],
  routines: [{ name: 'price_of', type: 'FUNCTION', parameters: ['book_id', 'rate'] }, { name: 'set_price', type: 'PROCEDURE', parameters: ['book_id', 'price'] }, { name: 'two', type: 'FUNCTION', parameters: ['a'] }, { name: 'two', type: 'FUNCTION', parameters: ['b', 'c'] },
    { name: 'twin', type: 'FUNCTION', parameters: ['x'] }, { name: 'twin', type: 'PROCEDURE', parameters: ['y'] }, { name: 'bare', type: 'FUNCTION', parameters: ['', 'second'] }, { name: 'untold', type: 'FUNCTION' }],
  tables: [{ name: 'shelf', columns: [column('id', { key: true }), column('label')], foreignKeys: [], uniqueKeys: [['id']] }, { name: 'book', columns: [column('id', { key: true }), column('shelf_id'), column('title'), column('code')], foreignKeys: [link('shelf', ['shelf_id', 'id'])], uniqueKeys: [['id'], ['title', 'code']] },
    { name: 'cover', columns: [column('book_id', { nullable: false }), column('ink')], foreignKeys: [link('book', ['book_id', 'id'])], uniqueKeys: [['book_id']] }, { name: 'page', columns: [column('book_id', { nullable: false }), column('nr'), column('book_title'), column('book_code')],
      foreignKeys: [link('book', ['book_id', 'id']), link('book', ['book_title', 'title'], ['book_code', 'code'])], uniqueKeys: [] }].map(table => ({ kind: 'table', indexes: [], ...table })), ...more });
/** The text with its hints in ⟨ ⟩, so that a case reads like the editor. */
function shown(sql, options = {}) {
  const { dialect = 'postgresql', catalog = catalogOf(dialect), ...rest } = options; let text = sql; for (const { offset, label } of sqlHints(new SqlModel(sql, { dialect, catalog }), rest).toReversed()) text = `${text.slice(0, offset)}⟨${label}⟩${text.slice(offset)}`; return text;
}
const same = (sql, options) => assert.equal(shown(sql, options), sql);

test('INSERT shows the column of each value and of each expression, in every dialect', () => {
  for (const dialect of ['postgresql', 'sqlite', 'sqlserver', 'oracle', 'h2', 'hsqldb', 'duckdb', 'firebird', 'derby', 'mysql']) {
    assert.equal(shown('insert into shelf (id, label) values (1, f(2, 3)), (2, null)', { dialect }), 'insert into shelf (id, label) values (⟨id:⟩1, ⟨label:⟩f(2, 3)), (⟨id:⟩2, ⟨label:⟩null)', dialect);
    assert.equal(shown('insert into shelf (id, label) select id, title from book', { dialect }), 'insert into shelf (id, label) select id, ⟨label:⟩title from book', dialect);
  }
  assert.equal(shown('insert into shelf values (1, 2)'), 'insert into shelf values (⟨id:⟩1, ⟨label:⟩2)');
  assert.equal(shown('insert into shelf select b.id, b.title as label from book b'), 'insert into shelf select b.id, ⟨label:⟩b.title as label from book b');
});
test('an INSERT that does not fit, or whose table is not known, has no hints', () => {
  for (const sql of ['insert into shelf (id, label) values (1)', 'insert into shelf values (1, 2, 3)', 'insert into lost values (1, 2)', 'insert into shelf (id, label) select * from book', 'insert into shelf (id, label) select id from book', 'insert into shelf default values']) same(sql);
  // The statement before one that is not finished keeps its hints.
  assert.equal(shown('insert into shelf (id) values (1); insert into shelf (id) val'), 'insert into shelf (id) values (⟨id:⟩1); insert into shelf (id) val');
});
test('the arguments of own routines have their names, those of the server and named ones do not', () => {
  assert.equal(shown('select price_of(b.id, 2) from book b'), 'select price_of(⟨book_id:⟩b.id, ⟨rate:⟩2) from book b');
  assert.equal(shown('call set_price(1, 2)'), 'call set_price(⟨book_id:⟩1, ⟨price:⟩2)'); assert.equal(shown('select two(1, 2), two(1)'), 'select two(⟨b:⟩1, ⟨c:⟩2), two(1)');
  assert.equal(shown('select twin(1); call twin(1)'), 'select twin(⟨x:⟩1); call twin(⟨y:⟩1)'); assert.equal(shown('select bare(1, 2)'), 'select bare(1, ⟨second:⟩2)');
  for (const sql of ['select price_of(book_id => 1, rate => 2)', 'select round(1.5, 1), coalesce(1, 2), untold(1)', 'select price_of(1, 2, 3)', 'select price_of()']) same(sql);
  assert.equal(shown('create function half(whole int) returns int language sql as $$ select 1 $$; select half(4);'), 'create function half(whole int) returns int language sql as $$ select 1 $$; select half(⟨whole:⟩4);');
});
test('a JOIN over a foreign key shows how many rows of each side it brings together', () => {
  for (const [join, hint] of [['book b join shelf s ON s.id = shelf_id', '1..n<->1'], ['book b left join shelf s ON s.id = b.shelf_id', '1..n<->0..1'], ['book b right join shelf s ON s.id = b.shelf_id', '0..n<->1'], ['book b full join shelf s ON s.id = b.shelf_id', '0..n<->0..1'],
    ['shelf s left join book b ON b.shelf_id = s.id', '1<->0..n'], ['book b left join cover c ON c.book_id = b.id', '1<->0..1'], ['page p left join book b ON b.id = p.book_id', '1..n<->1'], ['page p full join book b ON b.id = p.book_id', '0..n<->1'], ['cover c left join book b ON b.id = c.book_id', '1<->1'],
    ['page p join book b ON p.book_title = b.title and b.code = p.book_code', '1..n<->1'], ['public.book join public.shelf ON shelf.id = book.shelf_id', '1..n<->1']])
    assert.equal(shown(`select 1 from ${join}`), `select 1 from ${join.replace('ON', `⟨${hint}:⟩ON`)}`);
  assert.equal(shown('select 1 from shelf s join book b on b.shelf_id = s.id join page p on p.book_id = b.id'), 'select 1 from shelf s join book b ⟨1<->1..n:⟩on b.shelf_id = s.id join page p ⟨1<->1..n:⟩on p.book_id = b.id');
});
test('a JOIN that is more or less than a foreign key shows nothing', () => {
  for (const join of ['book b join shelf s on s.id = b.shelf_id and s.label = 1', 'book b join shelf s on (s.id = b.shelf_id)', 'book b join shelf s on s.id = b.shelf_id or true', 'book b join shelf s on s.id > b.shelf_id', 'page p join book b on p.book_title = b.title', 'book b join shelf s on s.id = b.id', 'cover c join page p using (book_id)',
    'book b natural join shelf s', 'book b, shelf s where s.id = b.shelf_id', 'book b join (select id from shelf) s on s.id = b.shelf_id', 'book b join cheap c on c.id = b.id', 'book b cross join shelf s', 'book b join shelf s on s.id = b.id and b.id = s.id']) same(`select 1 from ${join}`);
  // A side that is told by nobody, an equation that names a third table, and keys that were not read.
  same('select 1 from book b join page p on p.book_id = b.id join shelf s on s.id = b.shelf_id and p.nr = s.id', { kinds: ['LEFT'] }); const blind = catalogOf(); for (const table of blind.tables) delete table.uniqueKeys;
  same('select 1 from page p join book b on b.id = p.book_id', { catalog: blind }); same('select 1 from page p join book b on b.id = p.book_id', { catalog: catalogOf('postgresql', { coverage: { tables: 'loaded', columns: 'loaded' } }) });
});
test('only the wanted kinds and the part that is asked for have hints', () => {
  const sql = 'insert into shelf (id) values (1);\ninsert into shelf (id) select price_of(1, 2);'; assert.equal(shown(sql, { kinds: ['values'] }), sql.replace('(1);', '(⟨id:⟩1);')); assert.equal(shown(sql, { kinds: ['select'] }), sql.replace('select ', 'select ⟨id:⟩'));
  assert.equal(shown(sql, { from: 36 }), sql.replace('select price_of(1, 2)', 'select ⟨id:⟩price_of(⟨book_id:⟩1, ⟨rate:⟩2)')); assert.equal(shown(sql, { to: 34 }), sql.replace('(1);', '(⟨id:⟩1);'));
  // A long script keeps its hints where it is looked at.
  const long = Array.from({ length: 900 }, (_, at) => `insert into shelf (id) values (${at});`).join('\n'), from = long.indexOf('(880)'); assert.deepEqual(sqlHints(new SqlModel(long, { dialect: 'postgresql', catalog: catalogOf() }), { from, to: from + 20 }).map(hint => hint.offset), [from + 1]);
});
