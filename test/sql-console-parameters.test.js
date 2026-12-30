'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scanSqlConsoleParameters, createSqlConsoleParameterReview, fillStatements, textOf } = require('../src/db/sql-console-parameters');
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
  assert.deepEqual(review.snapshot().rows.map(row => [row.name, row.context]), [['#1', '_ + ?'], ['#2', '? + _']]);
  review.setValue('1', '7');
  assert.deepEqual([...review.confirm(draft)], [['1', '7'], ['2', null], [POSITIONAL_SOURCE, 'SELECT ? + ?;']], 'numbers mean something only with their statement');
  // View Parameters takes a selection with the line end behind it, Execute the statement in it.
  const line = source('SELECT ?;\n'), known = createSqlConsoleParameterReview(line, { known: new Map([['1', '7']]) }).confirm(line);
  assert.deepEqual([reviewsParameters(false, scanSqlConsoleParameters('SELECT ?;').rows, known), reviewsParameters(false, scanSqlConsoleParameters('SELECT -?;').rows, known)], [false, true]);
  const closed = createSqlConsoleParameterReview(draft);
  closed.cancel();
  assert.throws(() => closed.confirm(draft), { code: 'ROCKETBRAIN_PARAMETERS_CLOSED' });
});

test('a parameter with a name of its own, and one of several values', () => {
  const shown = sql => scanSqlConsoleParameters(sql).rows.map(row => row.context);
  assert.deepEqual(shown('select ? as a, ? b, ? from t as u'), ['_ as a', '_ b', '']); assert.deepEqual(shown('insert into t values (?, ?), (1, ?)'), ['(_, ?)', '(?, _)', '(1, _)']);
  assert.deepEqual(shown('select f((?), ?, g(?)) from t where x in (?)'), ['', '((?), _, g(?))', '', '']); assert.deepEqual(shown('with a as (select ?) select 1'), ['']);
});

test('the statements of a run share one window, their names and the numbers of `?`', () => {
  const statements = ['insert into box values (:id, ?);', 'select 1;', 'select * from box where id = :id and size > ?;'], run = { ...source(textOf(statements)) }, review = createSqlConsoleParameterReview(run, { statements });
  assert.deepEqual(review.snapshot().rows.map(row => [row.key, row.name, row.context]), [['id', 'id', '(_, ?)'], ['1', '#1', '(:id, _)'], ['2', '#2', 'size > _']]);
  review.setValue('id', '4'); review.setValue('1', '10'); review.setValue('2', '9');
  assert.deepEqual(fillStatements(statements, review.confirm(run)), ['insert into box values (4, 10);', 'select 1;', 'select * from box where id = 4 and size > 9;']);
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
  assert.deepEqual(scanSqlConsoleParameters(`insert into box values ${rows}, (:last, ?)`).rows.map(row => [row.key, row.context]), [['last', '(_, ?)'], ['1', '(:last, _)']]);
  assert.throws(() => scanSqlConsoleParameters('SELECT \0'), { code: 'ROCKETBRAIN_PARAMETERS_INPUT' });
  const review = createSqlConsoleParameterReview(source('SELECT :v;'));
  assert.throws(() => review.setValue('v', 'a'.repeat(131073)), { code: 'ROCKETBRAIN_PARAMETERS_LIMIT' });
  assert.throws(() => review.setValue('w', '1'), { code: 'ROCKETBRAIN_PARAMETERS_INPUT' });
});
