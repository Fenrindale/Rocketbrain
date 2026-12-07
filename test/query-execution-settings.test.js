'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULTS, supportedChoices, validateSettings, readQueryExecutionSettings,
  splitVisibleStatements, resolveQueryExecution
} = require('../src/db/query-execution-settings');

test('observed Execute defaults and unsupported choices stay distinct', () => {
  assert.equal(DEFAULTS.executeCaretInside, 'Ask what to execute');
  assert.equal(DEFAULTS.executeCaretOutside, 'Nothing');
  assert.equal(DEFAULTS.executeSelection, 'Exactly as separate statements');
  assert.equal(DEFAULTS.reviewParameters, true);
  assert.equal(DEFAULTS.showExecutionTime, true);
  assert.equal(DEFAULTS.warnUnsafeQueries, true);
  assert.equal(supportedChoices('executeCaretInside').find(item => item.label === 'Whole script').supported, false);
  assert.equal(supportedChoices('executeSelection').find(item => item.label === 'Smart expand to script').supported, false);
  assert.deepEqual(validateSettings({}), DEFAULTS);
  assert.deepEqual(readQueryExecutionSettings((key, fallback) => key === 'reviewParameters' ? false : fallback),
    { ...DEFAULTS, reviewParameters: false });
  assert.throws(() => validateSettings({ executeCaretOutside: 'Run it all' }), /Invalid executeCaretOutside/);
});

test('selected SQL is split only at visible semicolons', () => {
  const text = "SELECT ';' AS marker; -- ignore ; here\nSELECT 2 /* ; here */;";
  assert.deepEqual(splitVisibleStatements(text).map(item => item.sql),
    ["SELECT ';' AS marker;", '-- ignore ; here\nSELECT 2 /* ; here */;']);
  const intent = resolveQueryExecution({ text, caretOffset: 0, selectionStart: 0, selectionEnd: text.length });
  assert.equal(intent.kind, 'execute');
  assert.equal(intent.scope, 'selection');
  assert.equal(intent.statements.length, 2);
  assert.throws(() => resolveQueryExecution({ text, caretOffset: 0, selectionStart: 0, selectionEnd: text.length },
    { ...DEFAULTS, executeSelection: 'Exactly as a single statement' }), /multiple SQL statements/);
  assert.throws(() => splitVisibleStatements("SELECT 'ambiguous\\' quote';"), /Observe the server SQL mode/);
  assert.equal(splitVisibleStatements("SELECT 'escaped\\' quote';", { noBackslashEscapes: false }).length, 1);
});

test('caret outside a statement does nothing and nesting requires review', () => {
  const text = '  SELECT 1;\n\nSELECT (SELECT 2);\n';
  assert.deepEqual(resolveQueryExecution({ text, caretOffset: 0 }),
    { kind: 'none', reason: 'caret-outside-statement' });
  const first = resolveQueryExecution({ text, caretOffset: 5 });
  assert.equal(first.kind, 'execute');
  assert.deepEqual(first.statements, ['SELECT 1;']);
  assert.deepEqual(resolveQueryExecution({ text: 'SELECT 1;', caretOffset: 'SELECT 1;'.length }).statements,
    ['SELECT 1;']);
  const nested = resolveQueryExecution({ text, caretOffset: text.indexOf('SELECT 2') + 3 });
  assert.equal(nested.kind, 'reviewRequired');
  assert.equal(nested.reason, 'nested-query-scope');
  const smallest = resolveQueryExecution({ text, caretOffset: text.indexOf('SELECT 2') + 3 },
    { ...DEFAULTS, executeCaretInside: 'Smallest statement' });
  assert.equal(smallest.kind, 'execute');
  assert.deepEqual(smallest.statements, ['SELECT (SELECT 2);']);
  assert.deepEqual(resolveQueryExecution({ text, caretOffset: text.length }),
    { kind: 'none', reason: 'caret-outside-statement' });
});

test('unimplemented policies stop execution rather than silently falling back', () => {
  const text = 'SELECT 1;';
  assert.throws(() => resolveQueryExecution({ text, caretOffset: 2 },
    { ...DEFAULTS, executeCaretInside: 'Whole script' }), /not implemented yet/);
  assert.throws(() => resolveQueryExecution({ text: text + ' ', caretOffset: text.length + 1 },
    { ...DEFAULTS, executeCaretOutside: 'Whole script' }), /not implemented yet/);
  assert.throws(() => resolveQueryExecution({ text, caretOffset: 0, selectionStart: 0, selectionEnd: text.length },
    { ...DEFAULTS, executeSelection: 'Smart expand to script' }), /not implemented yet/);
  assert.throws(() => splitVisibleStatements('SELECT /* unclosed'), /block comment is not closed/);
});
