'use strict';

// Place constraints, Use surrogate names and Reformat generated code of the SQL Generator window for the engines of drivers, MySQL and MariaDB.

const assert = require('node:assert/strict');
const test = require('node:test');
const { isGeneratedName } = require('../src/db/generated-names');
const { jdbcScriptText, jdbcTable } = require('../src/db/jdbc-ddl');
const { tableDdl } = require('../src/db/mysql-ddl');
const { createSqlFormatter } = require('../src/db/sql-code-style');
const { registerSqlGeneratorWindow } = require('../src/db/sql-generator-window-vscode');

const column = (name, type, more) => ({ name, type, nullable: true, ...more });
const BOOK = { columns: [column('id', 'integer', { nullable: false }), column('shelf_id', 'integer'), column('title', 'text')], keys: [{ name: 'book_pkey', columns: ['id'], primary: true }, { name: 'one_title', columns: ['title', 'shelf_id'] }],
  foreignKeys: [{ name: 'book_shelf_id_fkey', columns: ['shelf_id'], table: 'shelf', referenced: ['id'], onDelete: 'cascade' }], checks: [{ name: 'book_title_check', text: "(title <> '')" }], indexes: [{ name: 'book_pkey', columns: ['id'], unique: true }, { name: 'by_title', columns: ['title'] }] };
const book = more => jdbcTable({ name: 'book', detail: BOOK, dialect: 'postgresql', schema: 'public', heading: false, ...more });

test('the constraints of a driver table go into the column, the table or behind it', () => {
  const head = `create table book
(
    id       integer not null,
    shelf_id integer,
    title    text`, index = '\ncreate index by_title\n    on book (title);\n\n';
  assert.equal(book(), `create table book
(
    id       integer not null
        constraint book_pkey
            primary key,
    shelf_id integer
        constraint book_shelf_id_fkey
            references shelf (id)
                on delete cascade,
    title    text,
    constraint one_title
        unique (title, shelf_id),
    constraint book_title_check
        check (title <> '')
);
${index}`);
  // Without the names of the server.
  assert.equal(book({ surrogate: false, place: 'table' }), `${head},
    primary key (id),
    constraint one_title
        unique (title, shelf_id),
    foreign key (shelf_id) references shelf (id)
        on delete cascade,
    check (title <> '')
);
${index}`);
  assert.equal(book({ surrogate: false, place: 'after' }), `${head}
);
${index}alter table book
    add primary key (id);

alter table book
    add constraint one_title
        unique (title, shelf_id);

alter table book
    add foreign key (shelf_id) references shelf (id)
        on delete cascade;

alter table book
    add check (title <> '');

`);
  // One part of a table keeps its name, whatever is chosen.
  assert.equal(jdbcTable({ name: 'book', detail: BOOK, dialect: 'postgresql', heading: false, surrogate: false, only: { kind: 'key', name: 'book_pkey', columns: ['id'], primary: true } }), 'alter table book\n    add constraint book_pkey\n        primary key (id);\n\n');
  const script = jdbcScriptText([{ kind: 'table', name: 'book' }], [BOOK], { dialect: 'postgresql', qualified: false, place: 'after', surrogate: false }); assert.equal(script, book({ surrogate: false, place: 'after' }));
});

test('the names that servers make are told from those of people', () => {
  const is = (dialect, kind, name, columns, table = 'book') => isGeneratedName(dialect, table, kind, name, columns);
  for (const [dialect, kind, name, columns] of [['postgresql', 'primary', 'book_pkey'], ['postgresql', 'unique', 'book_a_b_key', ['a', 'b']], ['postgresql', 'foreignKey', 'book_a_fkey1', ['a']], ['postgresql', 'check', 'book_check', ['a']], ['postgresql', 'check', 'book_a_check2', ['a', 'b']], ['cockroach', 'primary', 'book_pkey'],
    ['h2', 'primary', 'CONSTRAINT_1F'], ['hsqldb', 'foreignKey', 'SYS_FK_10092'], ['derby', 'primary', 'SQL0000000001-5b3c8a5e-0190-7a1b-8c3e-000012345678'], ['firebird', 'unique', 'INTEG_12'], ['oracle', 'check', 'SYS_C0012345'], ['sqlserver', 'primary', 'PK__book__3213E83F12AB34CD'],
    ['mysql', 'foreignKey', 'book_ibfk_2'], ['mariadb', 'foreignKey', 'book_ibfk_1'], ['mysql', 'check', 'book_chk_1']]) assert.equal(is(dialect, kind, name, columns), true, `${dialect} ${name}`);
  for (const [dialect, kind, name, columns] of [['postgresql', 'primary', 'pk_book'], ['postgresql', 'unique', 'book_b_key', ['a']], ['postgresql', 'foreignKey', 'shelf_a_fkey', ['a']], ['h2', 'primary', 'BOOK_PK'], ['mysql', 'unique', 'book_ibfk_1'], ['duckdb', 'primary', 'book_pkey'], ['postgresql', 'primary', undefined], ['mysql', 'foreignKey', 'other_ibfk_1']]) assert.equal(is(dialect, kind, name, columns), false, `${dialect} ${name}`);
  assert.equal(is('postgresql', 'primary', 'a.b_pkey', [], 'a.b'), true); assert.equal(is('postgresql', 'primary', 'axb_pkey', [], 'a.b'), false);
});

const SHOWN = `CREATE TABLE \`loan\` (
  \`id\` int NOT NULL AUTO_INCREMENT,
  \`book_id\` int DEFAULT NULL,
  \`days\` int DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`one_book\` (\`book_id\`,\`days\`),
  KEY \`by_days\` (\`days\`),
  CONSTRAINT \`loan_ibfk_1\` FOREIGN KEY (\`book_id\`) REFERENCES \`book\` (\`id\`) ON DELETE CASCADE,
  CONSTRAINT \`loan_chk_1\` CHECK ((\`days\` > 0))
) ENGINE=InnoDB`;
test('the same for MySQL and MariaDB, where a counter waits for its key', () => {
  const write = (more, sql = SHOWN) => tableDdl(sql, { dialect: 'mysql', facts: { engine: 'InnoDB' }, heading: false, ...more });
  assert.ok(write().includes('    id      int auto_increment\n        primary key,\n')); assert.ok(write().includes('constraint loan_ibfk_1\n        foreign key'));
  const inside = write({ place: 'table', surrogate: false }); assert.ok(inside.includes('    id      int auto_increment,\n'), inside); assert.ok(inside.includes('    primary key (id),\n    constraint one_book\n        unique (book_id, days),\n    foreign key (book_id) references book (id)\n        on delete cascade,\n    check'), inside);
  const after = write({ place: 'after', surrogate: false });
  assert.match(after, /^create table loan\n\(\n {4}id {6}int,\n {4}book_id int null,\n {4}days {4}int null\n\);\n\ncreate index by_days\n {4}on loan \(days\);\n\nalter table loan\n {4}add primary key \(id\);\n\nalter table loan\n {4}add constraint one_book\n {8}unique \(book_id, days\);\n\nalter table loan\n {4}add foreign key \(book_id\) references book \(id\)\n {8}on delete cascade;\n\nalter table loan\n {4}add check \([^;]+;\n\nalter table loan\n {4}modify id int auto_increment;\n\n$/u);
  // A table with the history of its rows takes no constraint later.
  const old = write({ place: 'after' }, SHOWN + ' WITH SYSTEM VERSIONING'); assert.ok(!old.includes('alter table'), old); assert.ok(old.includes('    primary key (id),'));
});

test('the window lays the text out as the code style says, and asks only for what the engine has', async () => {
  const vscode = { window: {}, workspace: { getConfiguration: () => ({ get: (_, usual) => usual }) }, commands: { executeCommand: async () => {} } }, asked = [];
  const window = registerSqlGeneratorWindow({ subscriptions: [] }, vscode, {}), text = 'create table a\n(\n    id int\n);\n\n';
  const target = { generate: async options => { asked.push(options); return text; }, reformat: own => createSqlFormatter(vscode, { dialectOf: () => 'mysql' }).lay(undefined, own.toUpperCase(), {}).text, can: { surrogate: true, after: false } };
  await window.show(target); assert.equal(window.state().text, text); await window.handle({ type: 'option', key: 'reformat', value: true }); assert.match(window.state().text, /^CREATE TABLE A/iu); assert.notEqual(window.state().text, text);
  await window.handle({ type: 'option', key: 'mode', value: 'truncate' }); assert.equal(window.state().text, text, 'Truncate has no such box'); await window.handle({ type: 'option', key: 'mode', value: 'create' });
  await window.handle({ type: 'option', key: 'surrogate', value: true }); await window.handle({ type: 'option', key: 'place', value: 'after' }); assert.deepEqual([asked.at(-1).surrogate, asked.at(-1).place], [true, 'column']); await window.handle({ type: 'option', key: 'place', value: 'table' }); assert.equal(asked.at(-1).place, 'table');
  await window.show({ generate: target.generate }); assert.deepEqual([asked.at(-1).surrogate, asked.at(-1).reformat, window.state().text], [false, false, text]);
});
