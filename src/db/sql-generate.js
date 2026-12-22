'use strict';

// Generate (Alt+Insert) in a SQL editor, as DataGrip 2026.3 shows it (docs/desktop-04740-sql-generate.md): a list of the objects
// the dialect can create, or "Nothing here" when the caret is inside a statement. A chosen row writes its statement at the caret
// with its names as fields to type over.
const { lexemeAt } = require('./sql-lexis');

// [label, text]: a field is written {name}; the first field is the one chosen first.
const ROWS = Object.freeze({
  sqlite: [
    ['Table', 'create table {table_name}\n(\n    {column_name} {integer}\n);'],
    ['Index', 'create index {index_name}\n    on {table_name} ({idx_column});'],
    ['Trigger', 'create trigger {trigger_name}\n    {after} {insert}\n    on {table_name}\nbegin\n    {-- todo: implement}\nend;'],
    ['View', 'create view {view_name} as\n{select *\nfrom my_table};'],
    ['Virtual Table', 'create virtual table {virtual_table_name} using {???}\n(\n    {arg}\n);']
  ],
  mysql: [
    ['Function', 'create function {routine_name}({arg1 int}) returns {varchar}\n{-- todo: implement}\n;'],
    ['Procedure', 'create procedure {routine_name}({IN arg1 int})\n{-- todo: implement}\n;'],
    ['Table', 'create table {table_name}\n(\n    {column_name} {int} null\n);'],
    ['Trigger', 'create trigger {trigger_name}\n    {after} {insert}\n    on {table_name}\n    for each row\nbegin\n    {-- todo: implement}\nend;'],
    ['View', 'create view {view_name} as\n{select *\nfrom my_table};'],
    ['Schema', 'create schema {schema_name};'],
    ['User', 'create user {user_name};'],
    ['Role', 'create role {user_name};'],
    ['Event', 'create event {event_name} on schedule\n    {every 1 hour}\n    do\n{-- todo: implement};']
  ],
  generic: [
    ['Function', 'create function {routine_name}({arg1 int}) returns {varchar} as\n{-- todo: implement}\n;'],
    ['Procedure', 'create procedure {routine_name}({arg1 int}) as\n{-- todo: implement}\n;'],
    ['Table', 'create table {table_name}\n(\n    {column_name} {integer}\n);'],
    ['Index', 'create index {index_name}\n    on {table_name} ({idx_column});'],
    ['Trigger', 'create trigger {trigger_name}\n    {after} {insert}\n    on {table_name}\n    for each {statement}\n{-- todo: implement}\n;'],
    ['View', 'create view {view_name} as\n{select *\nfrom my_table};'],
    ['Schema', 'create schema {schema_name};'],
    ['Database', 'create\ndatabase {database_name};'],
    ['Sequence', 'create sequence {sequence_name};']
  ]
});

/** The rows of the dialect: MariaDB has the rows of MySQL, and a dialect not seen in DataGrip those of Generic SQL. */
function generateRows(dialect) {
  const name = String(dialect || '').toLowerCase();
  return (name === 'sqlite' ? ROWS.sqlite : name === 'mysql' || name === 'mariadb' ? ROWS.mysql : ROWS.generic).map(([label, text]) => ({ label, text }));
}

/**
 * Whether a statement can be written at `offset`, as DataGrip decides it: at the end of the text, in a comment, on a `;`, and in
 * blanks that follow a `;`, a comment at the start, or nothing. Anywhere else the caret is in a statement.
 */
function canGenerateAt(text, offset, dialect) {
  const name = String(dialect || '').toLowerCase();
  if (offset >= text.length) return true;
  let last = '';
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (/\s/u.test(c)) {
      let end = i + 1;
      while (end < text.length && /\s/u.test(text[end])) end++;
      if (offset < end) return last === '' || last === ';';
      i = end;
      continue;
    }
    const lexeme = lexemeAt(text, i, name);
    const end = lexeme ? Math.max(lexeme.end, i + 1) : i + 1;
    if (offset < end) return lexeme?.kind === 'comment' || c === ';' && !lexeme;
    if (lexeme?.kind !== 'comment') last = !lexeme && c === ';' ? ';' : 'other';
    i = end;
  }
  return true;
}

/** The row's text as a snippet of the editor: its fields become tab stops in order. */
function snippetOf(text) {
  let stop = 0;
  const escape = part => part.replace(/[$}\\]/gu, '\\$&');
  return text.split(/(\{[^{}]+\})/u).map(part => /^\{[^{}]+\}$/u.test(part) ? `\${${++stop}:${escape(part.slice(1, -1))}}` : escape(part)).join('');
}

module.exports = { generateRows, canGenerateAt, snippetOf };
