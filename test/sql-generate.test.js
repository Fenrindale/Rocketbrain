'use strict';

// Generate (Alt+Insert) in a SQL editor as DataGrip 2026.3 shows it (docs/desktop-04740-sql-generate.md).
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { generateRows, canGenerateAt, snippetOf } = require('../src/db/sql-generate');

test('each dialect lists the objects DataGrip offers, in its order', () => {
  const labels = dialect => generateRows(dialect).map(row => row.label);
  assert.deepEqual(labels('sqlite'), ['Table', 'Index', 'Trigger', 'View', 'Virtual Table']);
  assert.deepEqual(labels('mysql'), ['Function', 'Procedure', 'Table', 'Trigger', 'View', 'Schema', 'User', 'Role', 'Event']);
  assert.deepEqual(labels('MariaDB'), labels('mysql'));
  assert.deepEqual(labels('GenericSQL'), ['Function', 'Procedure', 'Table', 'Index', 'Trigger', 'View', 'Schema', 'Database', 'Sequence']);
  assert.deepEqual(labels(undefined), labels('GenericSQL'));
  assert.deepEqual(labels('postgresql'), labels('GenericSQL'));
});

test('a statement can be written in blanks after a semicolon, in a comment and at the end, not inside a statement', () => {
  // [caret, text, list shown] as DataGrip answered in a SQLite console.
  const seen = [
    [18, 'select id, label from crate;\n', false], [10, 'select id, label from crate;\n', false], [2, 'select id, label from crate;\n', false],
    [24, 'select id, label from crate;\n', false], [0, 'select id, label from crate;\n', false], [28, 'select id, label from crate;\n', true],
    [29, 'select id, label from crate;\n\n', true], [0, '', true], [0, '\nselect 1;\n', true], [10, 'select 1;\n\n', true],
    [10, 'select 1;\nselect 2;\n', false], [8, 'select 1', true], [10, 'select 1; ', true], [7, 'select \n', false],
    [9, 'select 1;select 2;', false], [12, 'select 1;\n  \n', true], [6, 'select 1\n', false], [9, 'select 1\n\n', false],
    [9, 'select 1\n\nselect 2;\n', false], [8, 'select \n\n', false], [20, 'select id from crate;\n', true], [9, 'select 1 ', true],
    [0, '-- note\nselect 1;\n', true], [4, '-- note\nselect 1;\n', true], [9, 'select 1;-- c\n', true]
  ];
  for (const [at, text, shown] of seen) assert.equal(canGenerateAt(text, at, 'sqlite'), shown, `${JSON.stringify(text)} at ${at}`);
  // A semicolon inside quotes does not end a statement.
  assert.equal(canGenerateAt("select ';' \n", 11, 'mysql'), false);
});

test('the chosen row becomes a snippet whose fields are its names, in order', () => {
  const text = name => generateRows(name === 'event' ? 'mysql' : 'sqlite').find(row => row.label.toLowerCase() === name).text;
  assert.equal(snippetOf(text('view')), 'create view ${1:view_name} as\n${2:select *\nfrom my_table};');
  assert.equal(snippetOf(text('trigger')), 'create trigger ${1:trigger_name}\n    ${2:after} ${3:insert}\n    on ${4:table_name}\nbegin\n    ${5:-- todo: implement}\nend;');
  assert.equal(snippetOf(text('event')), 'create event ${1:event_name} on schedule\n    ${2:every 1 hour}\n    do\n${3:-- todo: implement};');
  assert.equal(snippetOf('a {b$}c} $d'), 'a ${1:b\\$}c\\} \\$d');
});
