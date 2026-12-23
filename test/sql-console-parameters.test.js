'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scanSqlConsoleParameters, createSqlConsoleParameterReview } = require('../src/db/sql-console-parameters');
const { withParameters } = require('../src/db/sql-lexis');
const { POSITIONAL_SOURCE, reviewsParameters } = require('../src/db/query-execution-settings');

const source = (text, overrides = {}) => ({ uri: 'file:///owned/console.sql', version: 5, text,
  target: { profileId: 'owned-maria', sessionId: 'console-1', connectionEpoch: 3, connectionId: 81, key: 'owned-key' },
  ...overrides });

test('a text without placeholders opens no Parameters window', () => {
  assert.equal(createSqlConsoleParameterReview(source('')), null);
  assert.equal(createSqlConsoleParameterReview(source('-- :ignore\n/* :also_ignore */')), null);
});

test('a parameter shows the expression it stands in and no value until one is given', () => {
  const draft = source("select * from box where label = :name and size > :least + 1 -- :no");
  const review = createSqlConsoleParameterReview(draft);
  assert.deepEqual(review.snapshot().rows.map(({ name, context, displayValue }) => [name, context, displayValue]),
    [['name', 'label = _', '<null>'], ['least', 'size > _ + 1', '<null>']]);
  review.setValue('name', "'kept'");
  assert.equal(review.snapshot().rows[0].displayValue, "'kept'");
  const values = review.confirm(draft);
  assert.deepEqual([...values], [['name', "'kept'"], ['least', null]]);
  assert.throws(() => review.snapshot(), { code: 'ROCKETBRAIN_PARAMETERS_CLOSED' });
  assert.equal(withParameters(draft.text, 'mysql', item => values.get(item.key)), "select * from box where label = 'kept' and size > NULL + 1 -- :no");
});

test('the values a console used last are there again', () => {
  const review = createSqlConsoleParameterReview(source('select :a, :b'), { known: new Map([['a', '7'], ['gone', '1']]) });
  assert.deepEqual(review.snapshot().rows.map(row => [row.name, row.context, row.displayValue]), [['a', '', '7'], ['b', '', '<null>']]);
});

test('quotes, comments and assignments hold no parameters', () => {
  const sql = [
    "SELECT ':literal', \"quoted :name\", `:identifier`, :real, :real;",
    '-- :line_comment', '# :hash_comment', '/* :block_comment */',
    "SELECT @x := 1, 'escaped \\' :hidden', :second;"
  ].join('\n');
  assert.deepEqual(scanSqlConsoleParameters(sql).rows.map(row => [row.name, row.occurrences]), [['real', 2], ['second', 1]]);
  assert.deepEqual(scanSqlConsoleParameters('select x::int, $$ :no $$, :yes', { dialect: 'postgresql' }).rows.map(row => row.name), ['yes']);
});

test('positional parameters are numbered in their order; a closed window gives no values', () => {
  const draft = source('SELECT ? + ?;'), review = createSqlConsoleParameterReview(draft);
  assert.deepEqual(review.snapshot().rows.map(row => [row.name, row.context]), [['1', '_ + ?'], ['2', '? + _']]);
  review.setValue('1', '7');
  assert.deepEqual([...review.confirm(draft)], [['1', '7'], ['2', null], [POSITIONAL_SOURCE, 'SELECT ? + ?;']], 'numbers mean something only with their statement');
  // View Parameters takes a selection with the line end behind it, Execute the statement in it.
  const line = source('SELECT ?;\n'), known = createSqlConsoleParameterReview(line, { known: new Map([['1', '7']]) }).confirm(line);
  assert.deepEqual([reviewsParameters(false, scanSqlConsoleParameters('SELECT ?;').rows, known), reviewsParameters(false, scanSqlConsoleParameters('SELECT -?;').rows, known)], [false, true]);
  const closed = createSqlConsoleParameterReview(draft);
  closed.cancel();
  assert.throws(() => closed.confirm(draft), { code: 'ROCKETBRAIN_PARAMETERS_CLOSED' });
});

test('another text or connection is not confirmed', () => {
  const draft = source('SELECT :value;'), review = createSqlConsoleParameterReview(draft);
  assert.throws(() => review.confirm(source('SELECT :value + 1;')), { code: 'ROCKETBRAIN_PARAMETERS_STALE' });
  assert.throws(() => review.confirm(source(draft.text, { version: 6 })), { code: 'ROCKETBRAIN_PARAMETERS_STALE' });
  assert.throws(() => review.confirm(source(draft.text, { target: { ...draft.target, connectionId: 82 } })), { code: 'ROCKETBRAIN_PARAMETERS_STALE' });
  assert.equal(review.confirm(draft).get('value'), null);
});

test('a statement of any length a console runs is read, too long values are refused', () => {
  // The rows of a dump: longer than 128 KiB, with a placeholder behind them.
  const rows = Array.from({ length: 20000 }, (_, at) => `(${at}, 'it''s :no')`).join(', ');
  assert.deepEqual(scanSqlConsoleParameters(`insert into box values ${rows}, (:last, ?)`).rows.map(row => [row.key, row.context]), [['last', ''], ['1', '']]);
  assert.throws(() => scanSqlConsoleParameters('SELECT \0'), { code: 'ROCKETBRAIN_PARAMETERS_INPUT' });
  const review = createSqlConsoleParameterReview(source('SELECT :v;'));
  assert.throws(() => review.setValue('v', 'a'.repeat(131073)), { code: 'ROCKETBRAIN_PARAMETERS_LIMIT' });
  assert.throws(() => review.setValue('w', '1'), { code: 'ROCKETBRAIN_PARAMETERS_INPUT' });
});
