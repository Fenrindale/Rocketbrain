'use strict';

// Generate (Alt+Insert) in a SQL editor as DataGrip 2026.3 shows it (docs/desktop-04740-sql-generate.md).
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DIALECTS, generateRows, rowKey, canGenerateAt, snippetOf } = require('../src/db/sql-generate');

test('each dialect lists the objects DataGrip offers, in its order', () => {
  const labels = dialect => generateRows(dialect).map(row => row.label);
  assert.deepEqual(labels('sqlite'), ['Table', 'Index', 'Trigger', 'View', 'Virtual Table']);
  assert.deepEqual(labels('mysql'), ['Function', 'Procedure', 'Table', 'Trigger', 'View', 'Schema', 'User', 'Role', 'Event']);
  assert.deepEqual(labels('MariaDB'), ['Package', 'Package Body', 'Function', 'Procedure', 'Table', 'Trigger', 'View', 'Schema', 'User', 'Role', 'Sequence', 'Event']);
  assert.deepEqual(labels('GenericSQL'), ['Function', 'Procedure', 'Table', 'Index', 'Trigger', 'View', 'Schema', 'Database', 'Sequence']);
  assert.deepEqual(labels(undefined), labels('GenericSQL'));
  for (const unseen of ['firebird', 'duckdb', 'constructor']) assert.deepEqual(labels(unseen), labels('GenericSQL'), unseen);
  assert.deepEqual(labels('postgresql'), ['Function', 'Procedure', 'Table', 'Index', 'Rule', 'Security Policy', 'Trigger', 'Event Trigger', 'View', 'Materialized View', 'Schema', 'Database', 'Role', 'User', 'Foreign Table', 'Aggregate', 'Operator', 'Sequence', 'Enum',
    'Domain', 'Composite Type', 'Collation', 'Operator Class', 'Operator Family', 'Foreign Data Wrapper', 'Server', 'Access Method', 'Extension', 'Language', 'Cast', 'Tablespace']);
  assert.deepEqual(labels('oracle'), ['Block', 'Package', 'Package Body', 'Function', 'Procedure', 'Table', 'Index', 'Trigger', 'View', 'Materialized View', 'User', 'Dblink', 'Cluster', 'Sequence', 'Object Type', 'Object Type Body', 'Collection Type', 'Synonym', 'Tablespace']);
  assert.deepEqual(labels('sqlserver'), ['Block', 'Function', 'Procedure', 'Table', 'Trigger', 'View', 'Schema', 'Database', 'Database Principal', 'Sequence', 'Alias Type', 'Table Type', 'Synonym', 'Rule', 'Security Policy', 'Column Master Key', 'Column Encryption Key', 'Filegroup', 'Partition Function', 'Partition Scheme', 'Server Principal']);
  assert.deepEqual(labels('h2'), ['Alias', 'Table', 'Index', 'Trigger', 'View', 'Schema', 'Role', 'User', 'Aggregate', 'Sequence', 'Object Type', 'Synonym', 'Constant']);
  assert.deepEqual(labels('hsqldb'), ['Function', 'Procedure', 'Table', 'Index', 'Trigger', 'View', 'Schema', 'Sequence', 'Synonym']);
  assert.deepEqual(labels('derby'), ['Function', 'Procedure', 'Table', 'Index', 'Trigger', 'View', 'Schema', 'Role', 'Sequence', 'Synonym']);
  assert.deepEqual(labels('clickhouse'), ['Table', 'Index', 'View', 'Materialized View', 'Schema', 'Role', 'User']);
  assert.deepEqual(labels('cockroach'), ['Table', 'Index', 'View', 'Materialized View', 'Schema', 'Database', 'Role', 'User', 'Sequence', 'Enum']);
});

test('every row writes one statement with fields, and Edit Generate has the rows of each dialect in their order', () => {
  for (const dialect of DIALECTS) for (const { label, text } of generateRows(dialect)) {
    assert.match(text, /^(?:create|alter database|alter table|begin)\b[^]*;$/u, `${dialect} ${label}`); assert.match(snippetOf(text), /\$\{1:/u, `${dialect} ${label}`); assert.doesNotMatch(text.replace(/\{[^{}]+\}/gu, ''), /[{}]|undefined|\?\?/u, `${dialect} ${label}`);
  }
  const line = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8').split('\n').find(text => text.startsWith('export const datagripMainMenuSpec'));
  const rows = JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1)).find(menu => menu.title === 'Edit').items.find(row => row.t === 'Generate…').s.filter(row => row.a);
  for (const dialect of DIALECTS) {
    const labels = generateRows(dialect).map(row => row.label), key = `|${labels.map(rowKey).join('|')}|`;
    assert.deepEqual(rows.filter(row => new RegExp(/^rocketbrain\.sql\.generateRows =~ \/(.+)\/$/u.exec(row.w)[1], 'u').test(key)).map(row => row.a), labels, dialect);
  }
  assert.ok(rows.every(row => !row.w.includes('||')), 'no sign of a condition inside a pattern');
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
