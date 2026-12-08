'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scanSqlConsoleParameters, createSqlConsoleParameterReview } = require('../src/db/sql-console-parameters');
const { analyzeScript, bindScript } = require('../src/db/sql-script');

const source = (text, overrides = {}) => ({ uri: 'file:///owned/console.sql', version: 5, text,
  target: { profileId: 'owned-maria', sessionId: 'console-1', connectionEpoch: 3, connectionId: 81, key: 'owned-key' },
  ...overrides });

test('empty editor and comments do not open a Parameters review', () => {
  assert.equal(createSqlConsoleParameterReview(source('')), null);
  assert.equal(createSqlConsoleParameterReview(source('-- :ignore\n/* :also_ignore */')), null);
});

test('named placeholder in the observed SELECT draft has a null value and can be edited without running SQL', () => {
  const draft = source('SELECT :rb_probe_param;');
  const review = createSqlConsoleParameterReview(draft);
  assert.deepEqual(review.snapshot().rows.map(({ name, statementKind, displayValue }) =>
    ({ name, statementKind, displayValue })),
  [{ name: 'rb_probe_param', statementKind: 'SELECT', displayValue: '<null>' }]);
  review.setValue('rb_probe_param', 'kept in memory');
  assert.equal(review.snapshot().rows[0].displayValue, 'kept in memory');
  const confirmed = review.confirm(draft);
  assert.equal(confirmed.style, 'named');
  assert.deepEqual(confirmed.parameters.rb_probe_param, { kind: 'text', value: 'kept in memory' });
  assert.deepEqual(Object.keys(confirmed.parameters), ['rb_probe_param']);
  assert.throws(() => review.snapshot(), { code: 'ROCKETBRAIN_PARAMETERS_CLOSED' });
  const bound = bindScript(analyzeScript(draft.text, { sqlMode: [], readOnly: true }), confirmed.parameters);
  assert.equal(bound.statements[0].preparedSql, 'SELECT ?;');
  assert.deepEqual(bound.statements[0].values, ['kept in memory']);
});

test('quotes, comments and assignment syntax cannot create phantom parameters', () => {
  const sql = [
    "SELECT ':literal', \"quoted :name\", `:identifier`, :real, :real;",
    '-- :line_comment', '# :hash_comment', '/* :block_comment */',
    "SELECT @x := 1, 'escaped \\' :hidden', :second;"
  ].join('\n');
  const result = scanSqlConsoleParameters(sql);
  assert.deepEqual(result.rows.map(row => [row.name, row.statementKind, row.occurrences]),
    [['real', 'SELECT', 2], ['second', 'SELECT', 1]]);
  assert.equal(result.style, 'named');
  assert.deepEqual(scanSqlConsoleParameters('SELECT "quoted :ignored", :ok;',
    { sqlMode: ['ANSI_QUOTES'] }).rows.map(row => row.name), ['ok']);
});

test('positional placeholders bind in occurrence order; cancellation returns no values', () => {
  const draft = source('SELECT ? + ?;');
  const review = createSqlConsoleParameterReview(draft);
  assert.deepEqual(review.snapshot().rows.map(row => row.name), ['1', '2']);
  review.setValue('1', '7');
  review.setValue('2', null);
  const confirmed = review.confirm(draft);
  assert.deepEqual(confirmed.parameters, [{ kind: 'text', value: '7' }, { kind: 'null' }]);
  const bound = bindScript(analyzeScript(draft.text, { sqlMode: [], readOnly: true }), confirmed.parameters);
  assert.deepEqual(bound.statements[0].values, ['7', null]);
  const canceled = createSqlConsoleParameterReview(draft);
  canceled.setValue('1', 'private');
  assert.equal(canceled.cancel(), undefined);
  assert.throws(() => canceled.confirm(draft), { code: 'ROCKETBRAIN_PARAMETERS_CLOSED' });
});

test('changing the SQL source or profile connection blocks confirmation', () => {
  const draft = source('SELECT :value;');
  const review = createSqlConsoleParameterReview(draft);
  review.setValue('value', 'private');
  assert.throws(() => review.confirm(source('SELECT :value + 1;')), { code: 'ROCKETBRAIN_PARAMETERS_STALE' });
  assert.throws(() => review.confirm(source(draft.text, { version: 6 })), { code: 'ROCKETBRAIN_PARAMETERS_STALE' });
  assert.throws(() => review.confirm(source(draft.text,
    { target: { ...draft.target, connectionId: 82 } })), { code: 'ROCKETBRAIN_PARAMETERS_STALE' });
  assert.deepEqual(review.confirm(draft).parameters.value, { kind: 'text', value: 'private' });
});

test('ambiguous or over-limit drafts fail closed before bindings are produced', () => {
  const mixed = createSqlConsoleParameterReview(source('SELECT :named, ?;'));
  assert.equal(mixed.snapshot().style, 'mixed');
  assert.throws(() => mixed.confirm(source('SELECT :named, ?;')), { code: 'ROCKETBRAIN_PARAMETERS_INPUT' });
  assert.throws(() => scanSqlConsoleParameters('SELECT /* :hidden'), { code: 'ROCKETBRAIN_PARAMETERS_INPUT' });
  assert.throws(() => scanSqlConsoleParameters('SELECT /*! :hidden */'), { code: 'ROCKETBRAIN_PARAMETERS_INPUT' });
  assert.throws(() => scanSqlConsoleParameters('SELECT ' + 'x'.repeat(131072)),
    { code: 'ROCKETBRAIN_PARAMETERS_INPUT' });
  const review = createSqlConsoleParameterReview(source('SELECT :v;'));
  assert.throws(() => review.setValue('v', 'a'.repeat(131073)), { code: 'ROCKETBRAIN_PARAMETERS_LIMIT' });
});
