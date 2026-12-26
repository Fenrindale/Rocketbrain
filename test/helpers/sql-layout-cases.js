'use strict';

// Cases for the layout of SQL (src/db/sql-layout). A text and what becomes of it stand below each other, with --- between them and === behind each pair:
//
//   layouts('INSERT', { dialect: 'postgresql', options: { INSERT_EL_WRAP: 1 } }, `
//   insert into plant (id) values (1)
//   ---
//   insert into plant (id)
//   values (1)
//   `);

const assert = require('node:assert/strict');
const test = require('node:test');
const { layout } = require('../../src/db/sql-layout');

const applied = (text, edits) => { let out = '', last = 0; for (const { start, end, text: own } of edits) { assert.ok(start >= last && end >= start, 'the edits stand in the order of the text'); out += text.slice(last, start) + own; last = end; } return out + text.slice(last); };
const withoutBlanks = text => text.replace(/\s+/g, '');

/**
 * Lays out one text and looks at what has to hold for every one: nothing but white space changes, the edits give the same text, and a second layout changes nothing. isWorded: words or quotes may change,
 * too. isUnstable: the original changes its own layout once more.
 */
function layoutOf(text, { dialect, options, indent, isWorded = false, isUnstable = false, isBroken = false, ...range }) {
  const settings = { dialect, options, indent, ...range }, done = layout(text, { ...settings, debug: () => {} }); assert.equal(applied(text, done.edits), done.text);
  if (!isBroken) assert.deepEqual(done.skipped, [], 'every statement is laid out'); if (!isWorded) assert.equal(withoutBlanks(done.text), withoutBlanks(text));
  if (!isUnstable && range.from === undefined && range.to === undefined) assert.equal(layout(done.text, settings).text, done.text, 'the layout of a layout is the same'); return done.text;
}

/** The pairs of a list of cases. */
const pairsOf = cases => cases.replace(/^\n/, '').replace(/\n$/, '').split('\n===\n').map(pair => pair.split('\n---\n'));

/** One test for a list of cases. */
function layouts(name, settings, cases) {
  test(name, () => { for (const [text, expected, ...more] of pairsOf(cases)) { assert.ok(expected !== undefined && !more.length, `a text and its layout: ${text}`); assert.equal(layoutOf(text, settings), expected); } });
}

module.exports = { layoutOf, layouts, pairsOf };
