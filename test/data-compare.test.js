'use strict';

// Every case was seen in DataGrip 2026.3 (_local/qa-0317/observed.md), unless it says otherwise.

const assert = require('node:assert/strict');
const test = require('node:test');
const { compareData } = require('../src/db/data-compare');

const one = { columns: ['a', 'b', 'c'], rows: [[1, 'x', 10], [2, 'y', 20], [3, 'z', 30], [4, 'w', 40], [6, 's', 60]] };
const wide = (names, third = 30.4) => ({ columns: names, rows: one.rows.map(([a, b, c]) => [a, 'n', b, a === 3 ? third : c]) });

test('rows are compared in their order', () => {
  const other = { columns: ['a', 'b', 'c'], rows: [[1, 'x', 10], [3, 'z', 30], [4, 'v', 40], [5, 'q', 50], [6, 's', 61]] };
  assert.deepEqual(compareData(other, one), { pairs: [[0, 0], [1, 1], [2, 2]], extra: { left: [], right: [] }, blocks: [{ from: 1, to: 1, left: 1, right: 2 }, { from: 2, to: 5, left: 3, right: 5 }], cells: [] });
  assert.deepEqual(compareData(one, one).blocks, []);
});

test('a column of one side only is found by its values', () => {
  for (const names of [['a', 'm', 'b', 'c'], ['p', 'q', 'r', 't']]) {
    const { pairs, extra, blocks } = compareData(wide(names), one);
    assert.deepEqual([pairs, extra, blocks], [[[0, 0], [2, 1], [3, 2]], { left: [1], right: [] }, [{ from: 2, to: 3, left: 2, right: 3 }]]);
  }
  assert.deepEqual(compareData(one, wide(['p', 'q', 'r', 't'])).extra, { left: [], right: [1] });
  // Without the search: the same names, else the last column is the one too many.
  assert.deepEqual(compareData(wide(['a', 'm', 'b', 'c']), one, { detect: false }).extra, { left: [1], right: [] });
  const last = compareData(wide(['p', 'q', 'r', 't']), one, { detect: false }); assert.deepEqual([last.extra, last.blocks], [{ left: [3], right: [] }, [{ from: 0, to: 5, left: 0, right: 5 }]]);
  // Nothing in common: the first columns are too many.
  const people = { columns: ['id', 'name', 'city', 'score'], rows: [[1, 'Ada', 'Seoul', 5], [2, 'Bo', 'Busan', 6]] }, big = { columns: ['n', 'label'], rows: [[11, 'row 1'], [12, 'row 2'], [13, 'row 3']] };
  assert.deepEqual(compareData(big, people).extra, { left: [], right: [0, 1] });
});

test('Tolerance lets some cells of a row differ', () => {
  assert.deepEqual(compareData(wide(['a', 'm', 'b', 'c']), one, { tolerance: 1 }), { pairs: [[0, 0], [2, 1], [3, 2]], extra: { left: [1], right: [] }, blocks: [], cells: [[2, 2, [2]]] });
  const turned = { columns: ['c', 'a', 'b'], rows: one.rows.map(([a, b, c]) => [c, a, b]) }; assert.equal(compareData(turned, one, { tolerance: 1 }).blocks.length, 1, 'columns in another order are not found');
});

test('empty values, bytes and grids without rows', () => {
  const side = rows => ({ columns: ['v'], rows });
  assert.equal(compareData(side([[null]]), side([['']])).blocks.length, 1); assert.equal(compareData(side([[{ hex: '00ff' }]]), side([[{ hex: '00ff' }]])).blocks.length, 0);
  assert.deepEqual(compareData(side([]), side([['1']])).blocks, [{ from: 0, to: 0, left: 0, right: 1 }]);
  assert.deepEqual(compareData({ columns: [], rows: [] }, one).pairs, []);
});
