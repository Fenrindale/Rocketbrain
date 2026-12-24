'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createTextMatcher, patternFor, textSearchOptions } = require('../src/navigation-text-search');

test('literal text search escapes punctuation and supports case and Unicode whole words', async () => {
  const matcher = createTextMatcher('A+B', { matchCase: true, wholeWords: true });
  try {
    assert.deepEqual(await matcher.match('A+B A+BC a+b 한A+B끝 𐐀A+B A+B𐐀'), [{ index: 0, length: 3 }]);
  } finally { matcher.dispose(); }
  const folded = createTextMatcher('a+b', {});
  try { assert.deepEqual(await folded.match('A+B a+b'), [{ index: 0, length: 3 }, { index: 4, length: 3 }]); }
  finally { folded.dispose(); }
});

test('regular expression search reports the exact selected range and rejects invalid patterns', async () => {
  const matcher = createTextMatcher('item-\\d+', { regex: true });
  try { assert.deepEqual(await matcher.match('item-12 and ITEM-345'),
    [{ index: 0, length: 7 }, { index: 12, length: 8 }]); }
  finally { matcher.dispose(); }
  assert.throws(() => patternFor('([', { regex: true }), /invalid/);
  assert.throws(() => textSearchOptions({ regex: 'true' }), /Invalid/);
  assert.throws(() => textSearchOptions('regex'), /Invalid/);
});

test('a pathological regular expression is stopped outside the extension host', async () => {
  const matcher = createTextMatcher('(a+)+$', { regex: true }, undefined, 200);
  try { await assert.rejects(matcher.match('a'.repeat(50000) + '!'), /took too long/); }
  finally { matcher.dispose(); }
});

test('the time a project takes to be read is no fault of the pattern', async () => {
  const matcher = createTextMatcher('a+', { regex: true }, undefined, 1500), wait = time => new Promise(resolve => setTimeout(resolve, time));
  try {
    assert.equal((await matcher.match('aa')).length, 1);
    await wait(1700); assert.equal((await matcher.match('aa')).length, 1);
  } finally { matcher.dispose(); }
});

test('search cancellation terminates a pending regex request', async () => {
  let cancel;
  const token = { isCancellationRequested: false,
    onCancellationRequested(callback) { cancel = callback; return { dispose() {} }; } };
  const matcher = createTextMatcher('(a+)+$', { regex: true }, token, 8000);
  try {
    const pending = matcher.match('a'.repeat(50000) + '!');
    cancel();
    await assert.rejects(pending, /cancelled/);
  } finally { matcher.dispose(); }
});
