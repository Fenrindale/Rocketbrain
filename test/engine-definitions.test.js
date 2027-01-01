'use strict';

// The definitions of routines, sequences, types, triggers, synonyms and packages of Oracle and SQL Server (docs/desktop-05830-engine-definitions.md). No such server was here: the catalogs below hold the rows
// that their documentation describes. test/engine-definitions.integration.test.js asks real servers of the other engines.

const test = require('node:test');
const assert = require('node:assert/strict');
const { canRename, definitionOf, dropTarget, isDefined, kindsOf, readObjects, readSchemaParts, readsTexts, renameStatements } = require('../src/db/engine-definitions');
const { jdbcScriptText } = require('../src/db/jdbc-ddl');
const { engineDefinitions } = require('../src/db/stored-definitions');
const { dropSql, namesOf } = require('../src/db/tree-objects');

/** A server that answers by the view behind FROM: a list of rows, or a function of the statement. */
const server = catalog => { const asked = []; return Object.assign(async sql => { asked.push(sql); const [, view] = [...sql.matchAll(/\bfrom (?:sys\.)?(\w+)/giu)].find(([, name]) => name !== 'extended_properties') ?? [], rows = catalog[view]; assert.ok(rows, `nobody expected ${view}: ${sql.slice(0, 200)}`); return { rows: typeof rows === 'function' ? rows(sql) : rows }; }, { asked }); };
const texts = async (dialect, query, kind, schema, what, options) => (await readObjects(dialect, query, kind, schema, what)).map(item => definitionOf(dialect, kind, item, options).text);
const statements = async (dialect, query, kind, schema, current = schema) => { const names = namesOf({ family: 'jdbc', dialect, current }); return (await readObjects(dialect, query, kind, schema)).map(item => { const target = dropTarget(dialect, kind, item); return [dropSql(target, names), dropSql(target, names, { qualify: 'always', ifExists: true, cascade: true })]; }); };

const SOURCES = [['ADD_BOOK', 'PROCEDURE', 'procedure add_book(t varchar2) as\n'], ['ADD_BOOK', 'PROCEDURE', 'begin insert into book (title) values (t); end;'], ['TWICE', 'FUNCTION', 'function twice(n number) return number is\n'], ['TWICE', 'FUNCTION', 'begin return n * 2; end;\n'],
  ['KEEP', 'TRIGGER', 'trigger keep before insert on book for each row\n'], ['KEEP', 'TRIGGER', 'begin :new.pages := 1; end;'],
  ['SHELVES', 'PACKAGE', 'package shelves as\n  function many return number;\n'], ['SHELVES', 'PACKAGE', 'end;'], ['SHELVES', 'PACKAGE BODY', 'package body shelves as\n  function many return number is begin return add_one(1); end;\n'], ['SHELVES', 'PACKAGE BODY', 'end;'],
  ['A_LIST', 'TYPE', 'type a_list as table of volume'], ['VOLUME', 'TYPE', 'type volume as object (pages number)']];
const oracle = () => server({ ALL_SOURCE: sql => { const [, list] = /TYPE in \(([^)]*)\)/u.exec(sql), [, name] = /NAME = '(\w+)'/u.exec(sql) ?? []; return SOURCES.filter(([own, type]) => list.includes(`'${type}'`) && (!name || own === name)); },
  ALL_TRIGGERS: [['KEEP', 'BOOK', 'DISABLED'], ['HIDDEN', 'BOOK', 'ENABLED']], ALL_VIEWS: [['THICK', 'select id, title from book where pages > 100']],
  ALL_SEQUENCES: [['BOOK_NO', '1', '9999999999999999999999999999', '1', 'N', 'N', '20', '41'], ['ODD', '1', '99', '2', 'Y', 'Y', '0', '1'], ['DOWN', '-999999999999999999999999999', '-1', '-1', 'N', 'N', '5', '-1']],
  ALL_SYNONYMS: [['VOLUMES', 'APP', 'BOOK', null], ['FAR', 'SHOP', 'Loan', 'BRANCH.WORLD'], ['THERE', null, 'BOOK', 'BRANCH.WORLD']] });

test('Oracle: a source gets its CREATE and the line that ends it, a body stands behind its specification', async () => {
  const query = oracle();
  assert.deepEqual(await texts('oracle', query, 'routines', 'APP'), ['create procedure add_book(t varchar2) as\nbegin insert into book (title) values (t); end;\n/\n\n', 'create function twice(n number) return number is\nbegin return n * 2; end;\n/\n\n']);
  assert.deepEqual(await texts('oracle', query, 'packages', 'APP'), ['create package shelves as\n  function many return number;\nend;\n/\n\ncreate package body shelves as\n  function many return number is begin return add_one(1); end;\nend;\n/\n\n']);
  const [one] = await readObjects('oracle', query, 'routines', 'APP', { name: 'TWICE' }), { text, at } = definitionOf('oracle', 'routines', one, { heading: true }); assert.equal(text.slice(at, at + 5), 'twice'); assert.doesNotMatch(text, /auto-generated/u, 'the server keeps this text');
  // A name with a quotation mark ends no text.
  await readObjects('oracle', query, 'sequences', "O'APP", { name: "O'ONE" }); assert.match(query.asked.at(-1), /SEQUENCE_OWNER = 'O''APP'.*SEQUENCE_NAME = 'O''ONE'/u);
});

test('Oracle: a sequence goes on behind its last number, and has only what is unlike a new one', async () => {
  assert.deepEqual(await texts('oracle', oracle(), 'sequences', 'APP', undefined, { heading: true }), ['-- auto-generated definition\ncreate sequence BOOK_NO\n    start with 41;\n\n',
    '-- auto-generated definition\ncreate sequence ODD\n    maxvalue 99\n    increment by 2\n    cycle\n    nocache\n    order;\n\n', '-- auto-generated definition\ncreate sequence DOWN\n    increment by -1\n    cache 5;\n\n']);
});

test('Oracle: a synonym, and a trigger that is off or whose source is not shown', async () => {
  const query = oracle(); assert.deepEqual(await texts('oracle', query, 'synonyms', 'APP'), ['create synonym VOLUMES for BOOK;\n\n', 'create synonym FAR for SHOP."Loan"@BRANCH.WORLD;\n\n', 'create synonym THERE for BOOK@BRANCH.WORLD;\n\n']);
  const [keep, hidden] = await readObjects('oracle', query, 'triggers', 'APP', { table: 'BOOK' }); assert.deepEqual([keep.table, hidden.table], ['BOOK', 'BOOK']);
  assert.equal(definitionOf('oracle', 'triggers', keep).text, 'create trigger keep before insert on book for each row\nbegin :new.pages := 1; end;\n/\n\nalter trigger KEEP disable;\n\n');
  assert.throws(() => definitionOf('oracle', 'triggers', hidden), { message: 'Oracle does not show the source of the trigger HIDDEN to this user.' });
});

test('Oracle: the script of a schema has types behind those they name, and bodies behind the routines they call', async () => {
  const left = new Set(), { before, among, after } = await readSchemaParts('oracle', oracle(), 'APP', { left }), heads = text => [...text.matchAll(/^create (?:package body|\w+) \w+/gimu)].map(([line]) => line);
  assert.deepEqual(heads(before), ['create sequence BOOK_NO', 'create sequence ODD', 'create sequence DOWN', 'create type volume', 'create type a_list']);
  assert.deepEqual(among.map(({ name, text }) => [name, ...heads(text)]), [['VOLUMES', 'create synonym VOLUMES'], ['FAR', 'create synonym FAR'], ['THERE', 'create synonym THERE'], ['SHELVES', 'create package shelves'], ['ADD_BOOK', 'create procedure add_book'], ['TWICE', 'create function twice']]);
  assert.deepEqual(heads(after), ['create package body shelves', 'create trigger keep']); assert.deepEqual([...left], ['HIDDEN']);
});

test('tables, routines and views of a script stand behind what they name', () => {
  const column = name => ({ name, typeName: 'INTEGER', nullable: true }), table = (name, more = {}) => [{ name, kind: 'table', schema: 'S' }, { columns: [column('ID')], ...more }], view = (name, viewDefinition) => [{ name, kind: 'view', schema: 'S' }, { columns: [column('ID')], viewDefinition }];
  const of = (among, ...rows) => [...jdbcScriptText(rows.map(([target]) => target), rows.map(([, detail]) => detail), { dialect: 'hsqldb', among }).matchAll(/^create \w+ "?([\w ]+)/gmu)].map(([, name]) => name.trim()), routine = (name, body) => ({ name, text: `create function ${name}() ${body};\n\n` });
  const book = table('BOOK', { foreignKeys: [{ name: 'F', columns: ['ID'], table: 'SHELF', referenced: ['ID'] }] }), shelf = table('SHELF');
  assert.deepEqual(of([], book, shelf, view('A_VIEW', 'select id from book')), ['SHELF', 'BOOK', 'A_VIEW']);
  // A view calls a function that reads a table, and another function reads that view.
  assert.deepEqual(of([routine('ALL_OF', 'select count(*) from A_VIEW'), routine('MANY', 'select count(*) from BOOK')], book, shelf, view('A_VIEW', 'select many() from shelf')), ['SHELF', 'BOOK', 'MANY', 'A_VIEW', 'ALL_OF']);
  // A condition of a table can call one too. It comes in front of that table, with the tables that it reads.
  assert.deepEqual(of([routine('SURE', 'return true')], table('A_LIST', { checks: [{ name: 'C', text: '(SURE())' }] }), shelf), ['SURE', 'A_LIST', 'SHELF']);
  // Two forms of one name, one that calls itself, two that call each other, and a name with a space.
  assert.deepEqual(of([routine('F', 'x integer'), routine('F', 'x varchar'), routine('G', 'return H() + G()'), routine('H', 'return G()')], view('V', 'select f(1) from "My Table"'), table('My Table')), ['My Table', 'F', 'F', 'V', 'H', 'G']);
});

test('Oracle: Drop has no IF EXISTS, and Rename works on the own objects alone', async () => {
  const query = oracle(), all = await Promise.all(['routines', 'packages', 'types', 'sequences', 'synonyms'].map(async kind => (await statements('oracle', query, kind, 'APP'))[0]));
  assert.deepEqual(all, [['drop procedure ADD_BOOK;', 'drop procedure APP.ADD_BOOK;'], ['drop package SHELVES;', 'drop package APP.SHELVES;'], ['drop type A_LIST;', 'drop type APP.A_LIST force;'], ['drop sequence BOOK_NO;', 'drop sequence APP.BOOK_NO;'], ['drop synonym VOLUMES;', 'drop synonym APP.VOLUMES;']]);
  const [sequence] = await readObjects('oracle', query, 'sequences', 'APP'); assert.deepEqual([renameStatements('oracle', 'sequences', sequence, 'Other', { current: 'APP' }), renameStatements('oracle', 'sequences', sequence, 'Other', { current: 'SHOP' })], [['rename BOOK_NO to "Other";'], undefined]);
  assert.deepEqual(['routines', 'packages', 'types', 'sequences', 'synonyms'].map(kind => canRename('oracle', kind)), [false, false, false, true, true]);
});

const mssql = () => server({
  objects: [['add_book', 'P', 'create procedure dbo.add_book @t nvarchar(50) as\ninsert into book (title) values (@t)\n', 'Adds a book'], ['twice', 'FN', 'CREATE FUNCTION dbo.twice(@n int) RETURNS int AS BEGIN RETURN @n * 2 END', null], ['hidden', 'P', null, null]],
  triggers: [['keep', 'book', 'create trigger dbo.keep on dbo.book after insert as update dbo.book set pages = 2', '1', "The reader's"]], views: [['thick', 'create view dbo.thick as select id, title from dbo.book']],
  sequences: [['book_no', 'bigint', '19', '-9223372036854775808', '-9223372036854775808', '9223372036854775807', '1', '0', '1', null, null], ['odd', 'int', '10', '1', '1', '99', '2', '1', '0', null, 'Odd ones'], ['wide', 'decimal', '20', '5', '-99999999999999999999', '99999999999999999999', '1', '0', '1', '50', null]],
  types: [['label', 'nvarchar', '100', '0', '0', '0', '0', '0', '257', 'A label'], ['price', 'decimal', '9', '12', '2', '1', '0', '0', '258', null], ['line list', null, '-1', '0', '0', '0', '1', '0', '259', null], ['point3', null, '-1', '0', '0', '1', '0', '1', '260', null]],
  table_types: sql => /sys\.indexes/u.test(sql) ? [['259', '1', '1', 'CLUSTERED', 'no', '0'], ['259', '2', '0', 'NONCLUSTERED', 'name', '1']]
    : [['259', 'no', 'int', '4', '10', '0', '0', '1', null, null, '0', 'sys'], ['259', 'name', 'label', '100', '0', '0', '1', '0', "(N'?')", null, '1', 'dbo'], ['259', 'twice', 'int', '4', '10', '0', '1', '0', null, '([no]*(2))', '0', 'sys']],
  synonyms: [['volumes', '[dbo].[book]', null], ['far', '[branch].[shop].[dbo].[loan ]]s]', 'Of the branch']]
});

test('SQL Server: each statement of a routine or a trigger is a batch of its own, and a comment is a property', async () => {
  const query = mssql(), [add, twice, hidden] = await readObjects('sqlserver', query, 'routines', 'dbo');
  assert.equal(definitionOf('sqlserver', 'routines', add, { heading: true }).text, "create procedure dbo.add_book @t nvarchar(50) as\ninsert into book (title) values (@t)\ngo\n\nexec sp_addextendedproperty 'MS_Description', N'Adds a book', 'SCHEMA', N'dbo', 'PROCEDURE', N'add_book';\ngo\n\n");
  assert.equal(definitionOf('sqlserver', 'routines', twice).text, 'CREATE FUNCTION dbo.twice(@n int) RETURNS int AS BEGIN RETURN @n * 2 END\ngo\n\n'); assert.throws(() => definitionOf('sqlserver', 'routines', hidden), /^Error: The source of hidden is encrypted, stands in an assembly, or is not shown to this user\.$/u);
  assert.deepEqual(await texts('sqlserver', query, 'triggers', 'dbo', { name: 'keep', table: 'book' }), ["create trigger dbo.keep on dbo.book after insert as update dbo.book set pages = 2\ngo\n\ndisable trigger keep on book;\ngo\n\nexec sp_addextendedproperty 'MS_Description', N'The reader''s', 'SCHEMA', N'dbo', 'TABLE', N'book', 'TRIGGER', N'keep';\ngo\n\n"]);
  assert.match(query.asked.at(-1), /t\.name = N'keep' and p\.name = N'book'/u);
});

test('SQL Server: sequences, types of a base type and of a table, and synonyms', async () => {
  const query = mssql(), plain = list => list.map(text => text.replace(/\ngo\n\n/gu, ' ¶ '));
  assert.deepEqual(plain(await texts('sqlserver', query, 'sequences', 'dbo')), ['create sequence book_no; ¶ ', "create sequence odd\n    as int\n    maxvalue 99\n    increment by 2\n    minvalue 1\n    cycle\n    no cache; ¶ exec sp_addextendedproperty 'MS_Description', N'Odd ones', 'SCHEMA', N'dbo', 'SEQUENCE', N'odd'; ¶ ",
    'create sequence wide\n    as decimal(20)\n    start with 5\n    maxvalue 99999999999999999999\n    minvalue -99999999999999999999\n    cache 50; ¶ ']);
  const types = await readObjects('sqlserver', query, 'types', 'dbo'); assert.equal(types[3].untold, 'The type point3 stands in an assembly.');
  assert.deepEqual(plain(types.slice(0, 3).map(item => definitionOf('sqlserver', 'types', item).text)), ["create type label from nvarchar(50) not null; ¶ exec sp_addextendedproperty 'MS_Description', N'A label', 'SCHEMA', N'dbo', 'TYPE', N'label'; ¶ ", 'create type price from decimal(12, 2); ¶ ',
    "create type [line list] as table\n(\n    no    int identity not null,\n    name  dbo.label default (N'?'),\n    twice as ([no]*(2)),\n    primary key clustered (no),\n    unique nonclustered (name desc)\n); ¶ "]);
  assert.deepEqual(plain(await texts('sqlserver', query, 'synonyms', 'dbo')), ['create synonym volumes for dbo.book; ¶ ', "create synonym far for branch.shop.dbo.[loan ]]s]; ¶ exec sp_addextendedproperty 'MS_Description', N'Of the branch', 'SCHEMA', N'dbo', 'SYNONYM', N'far'; ¶ "]);
});

test('SQL Server: Drop can ask whether an object is there, and Rename leaves out what keeps its name in its text', async () => {
  const query = mssql(), first = async kind => (await statements('sqlserver', query, kind, 'dbo'))[0];
  assert.deepEqual(await Promise.all(['routines', 'sequences', 'types', 'synonyms'].map(first)), [['drop procedure add_book;', 'drop procedure if exists dbo.add_book;'], ['drop sequence book_no;', 'drop sequence if exists dbo.book_no;'], ['drop type label;', 'drop type if exists dbo.label;'], ['drop synonym volumes;', 'drop synonym if exists dbo.volumes;']]);
  const [type] = await readObjects('sqlserver', query, 'types', 'dbo'), [synonym] = await readObjects('sqlserver', query, 'synonyms', 'dbo');
  assert.deepEqual([renameStatements('sqlserver', 'types', type, "owner's", { current: 'dbo' }), renameStatements('sqlserver', 'synonyms', synonym, 'books', { current: 'other' })], [["exec sp_rename 'label', 'owner''s', 'USERDATATYPE';"], ["exec sp_rename 'dbo.volumes', 'books';"]]);
  assert.equal(canRename('sqlserver', 'routines'), false);
});

test('Find Usages reads the texts of an engine that name the target, and tells what it could not read', async () => {
  const mentions = text => /book/iu.test(text), of = async (dialect, query, schemas, home) => { const { found, notes } = await engineDefinitions(query, { dialect, schemas, home, mentions }); return [found.map(({ kind, schema, name, table, home: at }) => [kind, schema, name, at, ...table ? [table] : []].join(' ')), notes]; };
  assert.deepEqual(await of('oracle', oracle(), ['APP'], 'APP'), [['view APP THICK APP', 'procedure APP ADD_BOOK APP', 'trigger APP KEEP APP BOOK'], ['One definition could not be read with this account.']]);
  assert.deepEqual(await of('sqlserver', mssql(), ['dbo'], 'dbo'), [['view dbo thick dbo', 'procedure dbo add_book dbo', 'trigger dbo keep dbo book'], ['One definition could not be read with this account.']]);
  const refused = async sql => { if (/ALL_SOURCE|ALL_TRIGGERS/u.test(sql)) throw Error('ORA-00942'); return oracle()(sql); };
  assert.deepEqual(await of('oracle', refused, ['APP'], 'APP'), [['view APP THICK APP'], ['The routines of APP could not be read: ORA-00942', 'The packages of APP could not be read: ORA-00942', 'The triggers of APP could not be read: ORA-00942']]);
  await assert.rejects(of('oracle', async () => { throw Object.assign(Error('stopped'), { code: 'ROCKETBRAIN_CANCELLED' }); }, ['APP'], 'APP'), { message: 'stopped' });
});

test('an engine whose catalog is not read has no definitions', async () => {
  assert.deepEqual([kindsOf('clickhouse'), kindsOf('cockroach'), kindsOf(undefined), isDefined('clickhouse', 'routines'), readsTexts('clickhouse')], [[], [], [], false, false]); assert.equal(await readSchemaParts('clickhouse', server({}), 's'), undefined);
  await assert.rejects(readObjects('clickhouse', server({}), 'routines', 's'), { message: 'Rocketbrain does not write the definitions of these objects for this engine.' });
  for (const [dialect, kinds] of Object.entries({ h2: ['constants', 'routines', 'sequences', 'synonyms', 'triggers', 'types'], duckdb: ['routines', 'sequences', 'types'], postgresql: ['routines', 'rules', 'sequences', 'triggers', 'types'] })) assert.deepEqual(kindsOf(dialect).filter(kind => kind !== 'exceptions').sort(), kinds, dialect);
});
