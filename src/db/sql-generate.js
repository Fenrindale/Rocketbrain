'use strict';

// Generate (Alt+Insert) in a SQL editor, as DataGrip 2026.3 shows it (docs/desktop-04740-sql-generate.md): a list of the objects
// the dialect can create, or "Nothing here" when the caret is inside a statement. A chosen row writes its statement at the caret
// with its names as fields to type over. The rows of PostgreSQL, MariaDB, Oracle, SQL Server, H2, HSQLDB, Derby, ClickHouse and CockroachDB
// are those DataGrip listed there; the statements behind them are written for the engine, so that one runs once its names are right.
const { lexemeAt } = require('./sql-lexis');

// [label, text]: a field is written {name}; the first field is the one chosen first.
const todo = '{-- todo: implement}', made = (what, name = `${what.replaceAll(' ', '_')}_name`) => `create ${what} {${name}};`, selected = (what, name) => `create ${what} {${name}} as\n{select *\nfrom my_table};`;
const tableOf = (type, tail = '') => `create table {table_name}\n(\n    {column_name} {${type}}\n)${tail};`, INDEX = ['Index', 'create index {index_name}\n    on {table_name} ({idx_column});'], VIEW = ['View', selected('view', 'view_name')], STORED = ['Materialized View', selected('materialized view', 'materialized_view_name')];
const SCHEMA = ['Schema', made('schema')], DATABASE = ['Database', made('database')], ROLE = ['Role', made('role')], USER = ['User', made('user')], SEQUENCE = ['Sequence', made('sequence')], SYNONYM = ['Synonym', 'create synonym {synonym_name} for {object_name};'], ENUM = ['Enum', "create type {type_name} as enum ({'label'});"];
const BLOCK = ['Block', `begin\n    ${todo}\nend;`], postgresRoutine = head => `create ${head}\n    language {plpgsql}\nas\n$$\nbegin\n    ${todo}\nend;\n$$;`;
const ROWS = Object.freeze({
  postgresql: [
    ['Function', postgresRoutine('function {routine_name}({arg1 int}) returns {varchar}')], ['Procedure', postgresRoutine('procedure {routine_name}({arg1 int})')], ['Table', tableOf('integer')], INDEX,
    ['Rule', 'create rule {rule_name} as\n    on {insert} to {table_name}\n    do {nothing};'],
    ['Security Policy', 'create policy {policy_name} on {table_name}\n    for {all};'],
    ['Trigger', 'create trigger {trigger_name}\n    {after} {insert}\n    on {table_name}\n    for each {row}\nexecute procedure {routine_name}();'],
    ['Event Trigger', 'create event trigger {trigger_name}\n    on {ddl_command_end}\nexecute procedure {routine_name}();'], VIEW, STORED, SCHEMA, DATABASE, ROLE, USER,
    ['Foreign Table', 'create foreign table {table_name}\n(\n    {column_name} {integer}\n)\n    server {server_name};'],
    ['Aggregate', 'create aggregate {aggregate_name}({int}) (\n    sfunc = {int4pl},\n    stype = {int}\n);'],
    ['Operator', 'create operator {===} (\n    procedure = {int4eq},\n    leftarg = {int},\n    rightarg = {int}\n);'], SEQUENCE, ENUM,
    ['Domain', 'create domain {domain_name} as {integer};'], ['Composite Type', 'create type {type_name} as\n(\n    {attribute_name} {integer}\n);'],
    ['Collation', "create collation {collation_name} (\n    locale = {'C'}\n);"],
    ['Operator Class', 'create operator class {class_name} for type {int} using {btree} as\n    {operator 1 <};'], ['Operator Family', 'create operator family {family_name} using {btree};'],
    ['Foreign Data Wrapper', made('foreign data wrapper', 'wrapper_name')], ['Server', 'create server {server_name}\n    foreign data wrapper {wrapper_name};'],
    ['Access Method', 'create access method {method_name}\n    type {index} handler {bthandler};'], ['Extension', made('extension')], ['Language', 'create language {language_name}\n    handler {plpgsql_call_handler};'],
    ['Cast', 'create cast ({source_type} as {target_type})\n    without function;'], ['Tablespace', "create tablespace {tablespace_name}\n    location {'/path'};"]
  ],
  oracle: [
    BLOCK, ['Package', `create package {package_name} as\n    ${todo}\nend;`], ['Package Body', `create package body {package_name} as\n    ${todo}\nend;`],
    ['Function', `create function {routine_name}({arg1 int}) return {varchar2} as\nbegin\n    ${todo}\nend;`], ['Procedure', `create procedure {routine_name}({arg1 int}) as\nbegin\n    ${todo}\nend;`], ['Table', tableOf('integer')], INDEX,
    ['Trigger', `create trigger {trigger_name}\n    {after} {insert}\n    on {table_name}\n    for each row\nbegin\n    ${todo}\nend;`], VIEW,
    ['Materialized View', 'create materialized view {materialized_view_name}\n    refresh {on demand}\nas\n{select *\nfrom my_table};'], ['User', 'create user {user_name} identified by {password};'],
    ['Dblink', "create database link {link_name}\n    connect to {user_name} identified by {password}\n    using {'remote_database'};"], ['Cluster', 'create cluster {cluster_name}\n(\n    {column_name} {int}\n);'], SEQUENCE,
    ['Object Type', 'create type {type_name} as object\n(\n    {attribute_name} {int}\n);'], ['Object Type Body', `create type body {type_name} as\n    ${todo}\nend;`], ['Collection Type', 'create type {type_name} as table of {varchar2(100)};'], SYNONYM,
    ['Tablespace', "create tablespace {tablespace_name}\n    datafile {'file.dbf'} size {10m};"]
  ],
  sqlserver: [
    BLOCK, ['Function', `create function {routine_name}({@arg1 int}) returns {int} as\nbegin\n    ${todo}\n    return {null};\nend;`], ['Procedure', `create procedure {routine_name}({@arg1 int}) as\nbegin\n    ${todo}\nend;`], ['Table', tableOf('int')],
    ['Trigger', `create trigger {trigger_name}\n    on {table_name}\n    {after} {insert}\n    as\nbegin\n    ${todo}\nend;`], VIEW, SCHEMA, DATABASE, ['Database Principal', made('user')], ['Sequence', 'create sequence {sequence_name}\n    as {int};'],
    ['Alias Type', 'create type {type_name} from {varchar(100)};'], ['Table Type', 'create type {type_name} as table\n(\n    {column_name} {int}\n);'], SYNONYM, ['Rule', 'create rule {rule_name} as {@value > 0};'],
    ['Security Policy', 'create security policy {policy_name}\n    add filter predicate {schema_name.function_name(column_name)} on {schema_name.table_name};'],
    ['Column Master Key', "create column master key {key_name}\n    with (\n    key_store_provider_name = {N'provider'},\n    key_path = {N'path'}\n    );"],
    ['Column Encryption Key', "create column encryption key {key_name}\n    with values (\n    column_master_key = {master_key_name},\n    algorithm = {'RSA_OAEP'},\n    encrypted_value = {0x00}\n    );"],
    ['Filegroup', 'alter database {database_name}\n    add filegroup {filegroup_name};'], ['Partition Function', 'create partition function {function_name}({int})\n    as range {left} for values ({1, 100});'],
    ['Partition Scheme', 'create partition scheme {scheme_name}\n    as partition {function_name} all to ({[primary]});'], ['Server Principal', "create login {login_name} with password = {N'password'};"]
  ],
  h2: [
    ['Alias', 'create alias {alias_name} for {"java.lang.Math.sqrt"};'], ['Table', tableOf('integer')], INDEX, ['Trigger', "create trigger {trigger_name}\n    {after} {insert}\n    on {table_name}\n    for each row\n    call {'package.TriggerClass'};"], VIEW, SCHEMA, ROLE,
    ['User', "create user {user_name} password {'password'};"], ['Aggregate', "create aggregate {aggregate_name} for {'package.AggregateClass'};"], SEQUENCE, ['Object Type', 'create domain {domain_name} as {integer};'], SYNONYM, ['Constant', 'create constant {constant_name} value {1};']
  ],
  hsqldb: [
    ['Function', 'create function {routine_name}({arg1 int}) returns {int}\n    return {arg1};'], ['Procedure', `create procedure {routine_name}({arg1 int})\n    modifies sql data\nbegin atomic\n    ${todo}\nend;`], ['Table', tableOf('integer')], INDEX,
    ['Trigger', `create trigger {trigger_name}\n    {after} {insert}\n    on {table_name}\n    for each row\nbegin atomic\n    ${todo}\nend;`], VIEW, SCHEMA, SEQUENCE, SYNONYM
  ],
  derby: [
    ['Function', "create function {routine_name}({arg1 int})\n    returns {int}\n    language java\n    parameter style java\n    no sql\n    external name {'java.lang.Math.abs'};"],
    ['Procedure', "create procedure {routine_name}({arg1 int})\n    language java\n    parameter style java\n    external name {'package.Class.method'};"], ['Table', tableOf('integer')], INDEX,
    ['Trigger', `create trigger {trigger_name}\n    {after} {insert}\n    on {table_name}\n    for each {statement}\n${todo}\n;`], VIEW, SCHEMA, ROLE, SEQUENCE, SYNONYM
  ],
  clickhouse: [
    ['Table', tableOf('Int32', '\n    engine = {Memory}')], ['Index', 'alter table {table_name}\n    add index {index_name} {idx_column} type {minmax} granularity {1};'], VIEW, ['Materialized View', 'create materialized view {materialized_view_name}\n    engine = {Memory}\nas\n{select *\nfrom my_table};'],
    ['Schema', made('database', 'schema_name')], ROLE, ['User', "create user {user_name}\n    identified by {'password'};"]
  ],
  cockroach: [['Table', tableOf('integer')], INDEX, VIEW, STORED, SCHEMA, DATABASE, ROLE, USER, SEQUENCE, ENUM],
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

// MariaDB has the rows of MySQL with its packages in front and its sequence before the event.
const MARIADB = [['Package', `create package {package_name}\n    ${todo}\nend;`], ['Package Body', `create package body {package_name}\n    ${todo}\nend;`], ...ROWS.mysql.slice(0, -1), SEQUENCE, ROWS.mysql.at(-1)];
/** The rows of the dialect. One that was not seen in DataGrip has those of Generic SQL. */
function generateRows(dialect) {
  const name = String(dialect || '').toLowerCase();
  return (name === 'mariadb' ? MARIADB : Object.hasOwn(ROWS, name) ? ROWS[name] : ROWS.generic).map(([label, text]) => ({ label, text }));
}
/** The dialects with rows of their own. Edit ▸ Generate… holds the rows of them all. */
const DIALECTS = Object.freeze([...Object.keys(ROWS), 'mariadb']);
/** A row in the context key that says what the list at the caret has. */
const rowKey = label => label.toLowerCase().replace(/\s+/gu, '-');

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

module.exports = { DIALECTS, generateRows, rowKey, canGenerateAt, snippetOf };
