'use strict';

// Which names Search Everywhere finds for what is typed (docs/desktop-05750-database-search.md, _local/qa-0575/observed.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const { nameMatcher, byRank } = require('../src/db/name-match');

const objects = [['book'], ['shelf'], ['cheap_books'], ['shelf_name'], ['clear_shelf'], ['books_of'], ['book_check'], ['box_shape'], ['stock_a']].map(([name]) => ({ name, places: ['shop', 'public'] }));
const found = (term, list = objects) => { const match = nameMatcher(term); return byRank(list.flatMap(item => { const own = match(item.name, item.places); return own ? [{ ...item, ...own }] : []; })); };
const names = (term, list) => found(term, list).map(item => item.name);
const shown = (term, name) => { const own = nameMatcher(term)(name); return own && [own.rank, own.marks.map(([start, end]) => name.slice(start, end)).join('|')]; };

test('the beginnings of the words of a name find it, whatever their case', () => {
  for (const term of ['sn', 'shn', 'sname', 'SN', 'shelf nam', 'shelfname']) assert.deepEqual(names(term), ['shelf_name'], term);
  for (const term of ['cb', 'chbo', 'chebooks']) assert.deepEqual(names(term), ['cheap_books'], term);
  assert.deepEqual(names('name'), ['shelf_name']); assert.deepEqual(shown('sn', 'shelf_name'), [2, 's|n']); assert.deepEqual(shown('sname', 'shelf_name'), [2, 's|name']);
  assert.deepEqual([shown('oi', 'orderItems'), shown('hs', 'HTTPServer'), shown('s2', 'sales2026'), shown('s26', 'sales2026')], [[2, 'o|I'], [2, 'H|S'], [2, 's|2'], undefined]);
});

test('a part inside a word needs two letters, and no letter is passed over', () => {
  assert.deepEqual(names('helf'), ['shelf', 'shelf_name', 'clear_shelf']); assert.deepEqual(names('helf name'), ['shelf_name']); assert.deepEqual(names('oo'), ['book', 'cheap_books', 'books_of', 'book_check']);
  for (const term of ['shlf', 'bkid', 'o', 'ln', 'hn', '']) assert.deepEqual(names(term), [], term);
  assert.deepEqual(names('s'), ['shelf', 'shelf_name', 'stock_a']); assert.deepEqual(shown('helf', 'clear_shelf'), [4, 'helf']);
});

test('what is before a dot is where the object is, and the types of a routine do not count', () => {
  assert.deepEqual(names('public.book'), ['book', 'books_of', 'book_check', 'cheap_books']); assert.deepEqual(names('pub.sh'), ['shelf', 'shelf_name', 'clear_shelf', 'box_shape']);
  assert.deepEqual([names('shop.public.shelf'), names('shop.shelf_'), names('stock.shelf'), names('public.'), names('.book')], [['shelf', 'shelf_name', 'clear_shelf'], ['shelf_name'], [], [], ['book', 'books_of', 'book_check', 'cheap_books']]);
  assert.deepEqual(found('pub.shelf')[0].marks, []); assert.deepEqual(names('shelf_name('), ['shelf_name']); assert.deepEqual(names('shelf_name(int, text)'), ['shelf_name']);
  // A name can have a dot itself.
  assert.deepEqual(names('v1.pri', [{ name: 'v1.prices', places: ['public'] }]), ['v1.prices']);
});

test('the whole name comes first, then its beginning, the words and the rest', () => {
  assert.deepEqual(names('book'), ['book', 'books_of', 'book_check', 'cheap_books']); assert.deepEqual(names('shelf'), ['shelf', 'shelf_name', 'clear_shelf']);
  assert.deepEqual(found('shelf').map(item => item.rank), [0, 1, 3]);
});

test('names of all kinds are asked quickly', () => {
  const many = Array.from({ length: 60000 }, (_, index) => ({ name: `customer_order_line_item_${index}`, places: ['shop'] })), start = performance.now();
  assert.equal(names('coli59999', many).length, 1); assert.equal(names('zzz', many).length, 0); assert.ok(performance.now() - start < 4000, String(performance.now() - start));
  // Words that all begin alike do not make a search that never ends.
  assert.equal(nameMatcher('a'.repeat(40) + 'b')('a_'.repeat(90)), undefined);
  // Letters that become two in lower case, and what is no name.
  assert.deepEqual([nameMatcher('i')('\u0130stanbul'), nameMatcher('x')(undefined), nameMatcher(undefined)('x')], [undefined, undefined, undefined]);
});
