'use strict';

// The commands of the rows that a driver only names, from the row to the server and back, with the real engines (docs/desktop-05830-engine-definitions.md): the script of a whole schema makes the same schema in an
// empty database, every row has its definition, and Drop, Rename and Find Usages work on what is there. Each engine is left out where its driver, or for Firebird its server, is not there.
const test = require('node:test');
const assert = require('node:assert/strict');
const { missing, openDatabase } = require('./helpers/engine-database');
const { filesOf } = require('../src/db/ddl-dump');
const { definitionOf, kindsOf, readObjects } = require('../src/db/engine-definitions');
const { driverDetail, schemaRows, schemasOf } = require('../src/db/engine-tree');
const { registerNameRows } = require('../src/db/name-rows-vscode');
const { createTreeRows } = require('../src/db/source-tree');
const { engineDefinitions } = require('../src/db/stored-definitions');
const { isStored } = require('../src/db/stored-rows-vscode');
const { namesOf } = require('../src/db/tree-objects');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { treePlace, upwards } = require('../src/db/tree-place');

const TREE = { TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } }, ThemeIcon: class { constructor(id) { this.id = id; } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 } };
const flat = async (row, wanted) => { const found = []; for (const child of await row.children?.() ?? []) { if (wanted(child)) found.push(child); found.push(...await flat(child, wanted)); } return found; };

/** Database Explorer, the clipboard and the windows around one database. `answers`: what the user says to a window, by its command. */
async function workbench(database, engine) {
  const commands = new Map(), said = [], copied = [], opened = [], ran = [], answers = {}; let catalog;
  const item = { id: 'p', name: 'books', engine, dialect: engine, database: database.home, revision: 1, server: 's' };
  const live = { ofNode: () => item, find: () => item, workingSchema: () => database.home, namingOf: () => catalog.connection.names, lend: (_item, work) => work(database.service),
    async run(_item, statements) { let completed = 0; for (const sql of statements) { ran.push(sql); try { await database.run(sql); completed++; } catch (failure) { return { failure, completed, attempted: true }; } } return { completed, attempted: true }; } };
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, usual) => usual }) }, ProgressLocation: { Notification: 15 }, env: { clipboard: { writeText: async text => { copied.push(text); } } },
    window: { showErrorMessage: async text => { said.push(text); }, showWarningMessage: async text => { said.push(text); }, showInformationMessage: async text => { said.push(text); }, setStatusBarMessage: () => ({ dispose() {} }), withProgress: async (_options, task) => task({ report() {} }, { onCancellationRequested: () => ({ dispose() {} }) }) },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (command, request) => answers[command]?.(request) } };
  const tree = { databaseExplorerChildren: async row => row?.children?.() ?? [], selectedDatabaseExplorerItem: () => undefined, selectedDatabaseExplorerItems: () => [] };
  const treeObjects = createTreeObjects(vscode, { database: tree, dbConnections: { liveConsoles: live }, objectSources: { openSourceDefinition: async request => { opened.push(request); return request.read(); } }, subscriptions: [] });
  registerNameRows(vscode, { database: tree, treeObjects, namesOf: () => namesOf({ family: 'jdbc', dialect: engine, current: database.home, naming: catalog.connection.names }) });
  /** The row of the schema as Database Explorer has it after Refresh. */
  async function schema() {
    catalog = await database.catalog(); const root = { id: 'one', ...['duckdb', 'postgresql'].includes(engine) ? { kind: 'jdbc-profile', dialect: engine, sourceId: 'p' } : { kind: `${engine}-profile` }, profileId: 'p', contextValue: 'rocketbrain.profileActive' };
    const schemas = schemasOf(catalog.objects, catalog.connection, object => ({ row: { kind: `${engine}-object`, objectTarget: { object }, isCurrent: () => true }, details: async () => driverDetail(await database.describe(object), engine) }), catalog);
    return schemaRows(createTreeRows(TREE), root, { schemas, dialect: engine, current: () => true }).find(row => !database.home || row.label === database.home);
  }
  const run = (name, ...values) => commands.get(`rocketbrain.db.names.${name}`)(...values);
  return { answers, copied, item, opened, ran, run, said, schema, treeObjects };
}

const CASES = {
  postgresql: { make: `create sequence book_no start with 10; create type mood as enum ('sad', 'good'); create table shelf (id integer primary key, label varchar(30) not null);
create table book (id integer default nextval('book_no') primary key, shelf integer constraint book_shelf references shelf (id), feel mood, pages integer constraint book_pages check (pages < 900));
create function doubled(num integer) returns integer language sql immutable as 'select num * 2'; create view thick as select id, pages from book where doubled(pages) > 100; create function thickest(lowest integer) returns setof thick language sql stable as 'select * from thick where pages > lowest';
create function noted() returns trigger language plpgsql as $$ begin return new; end $$; create trigger book_call before insert on book for each row execute function noted(); create rule keep_thick as on delete to book where old.pages > 800 do instead nothing;`,
    // The original leaves these out of the script of a schema too.
    left: ['triggers', 'rules'], rows: ['routines doubled', 'routines noted', 'routines thickest', 'rules keep_thick', 'sequences book_no', 'triggers book_call', 'types mood'], rename: ['routines', 'doubled', 'twofold'] },
  h2: { make: `create sequence book_no start with 10; create domain amount as decimal(10,2) check (value >= 0); create constant most value 500; create alias doubled as $$ int doubled(int value) { return value * 2; } $$;
create table shelf (id int primary key, label varchar(30) not null); create table book (id int default next value for book_no primary key, shelf int, price amount, pages int constraint book_pages check (pages < 900), constraint book_shelf foreign key (shelf) references shelf (id));
create view thick as select id, pages from book where doubled(pages) > 100; create synonym volumes for book; create force trigger book_call before insert on book for each row call "some.Watcher";`,
    rows: ['constants MOST', 'routines DOUBLED', 'sequences BOOK_NO', 'synonyms VOLUMES', 'triggers BOOK_CALL', 'types AMOUNT'], rename: ['types', 'AMOUNT', 'PRICE_TYPE'], uses: ['trigger BOOK_CALL', 'view THICK'] },
  hsqldb: { make: `create sequence book_no start with 10; create domain amount as decimal(10,2) check (value >= 0); create table shelf (id int primary key, label varchar(30) not null);
create table book (id int generated by default as sequence book_no primary key, shelf int, price amount, pages int, constraint book_pages check (pages < 900), constraint book_shelf foreign key (shelf) references shelf (id));
create function doubled(num int) returns int return num * 2; create function thickest() returns int reads sql data return (select max(pages) from book); create view thick as select id, pages from book where pages > 100 and doubled(pages) < thickest(); create procedure add_book(in wanted int) modifies sql data begin atomic insert into book (id, pages) values (wanted, 1); update book set pages = 2 where id = wanted; end;
create trigger book_call before insert on book referencing new row as n for each row set n.pages = coalesce(n.pages, 0) + 1; create synonym volumes for book;`,
    rows: ['routines ADD_BOOK', 'routines DOUBLED', 'routines THICKEST', 'sequences BOOK_NO', 'synonyms VOLUMES', 'triggers BOOK_CALL', 'types AMOUNT'], rename: ['routines', 'ADD_BOOK', 'INSERT_BOOK'], uses: ['function THICKEST', 'procedure ADD_BOOK', 'trigger BOOK_CALL', 'view THICK'] },
  derby: { make: `create sequence book_no as int start with 10; create type price external name 'some.Price' language java; create function hexed(num int) returns varchar(20) parameter style java no sql language java external name 'java.lang.Integer.toHexString';
create table shelf (id int primary key, label varchar(30) not null); create table book (id int primary key, shelf int, pages int constraint book_pages check (pages < 900), constraint book_shelf foreign key (shelf) references shelf (id));
create view thick as select id, pages from book where hexed(pages) > '1'; create trigger book_call after insert on book referencing new as n for each row update book set pages = 2 where id = n.id; create synonym volumes for book;`,
    rows: ['routines HEXED', 'sequences BOOK_NO', 'synonyms VOLUMES', 'triggers BOOK_CALL', 'types PRICE'], rename: ['synonyms', 'VOLUMES', 'TOMES'], uses: ['trigger BOOK_CALL', 'view THICK'] },
  duckdb: { make: `create sequence book_no start with 10; create type mood as enum ('sad', 'good'); create macro doubled(num) as num * 2;
create table shelf (id integer primary key, label varchar not null); create table book (id integer primary key default nextval('book_no'), shelf integer references shelf (id), feel mood, pages integer check (pages < 900));
create macro thick_ones(least) as table select id from book where pages > least; create view thick as select id, pages from book where doubled(pages) > 100 and id in (select id from thick_ones(50));`,
    rows: ['routines doubled', 'routines thick_ones', 'sequences book_no', 'types mood'], rename: ['routines', 'doubled', 'twofold'], uses: ['function thick_ones', 'view thick'] },
  firebird: { make: `create sequence book_no start with 10; create domain amount as numeric(10,2) check (value >= 0); create table shelf (id integer not null primary key, label varchar(30) not null);
create table book (id integer not null primary key, shelf integer, price amount, pages integer, constraint book_pages check (pages < 900), constraint book_shelf foreign key (shelf) references shelf (id));
create function doubled(num integer) returns integer as begin return num * 2; end; create view thick (id, pages) as select id, pages from book where doubled(pages) > 100; create procedure add_book(wanted integer) as begin insert into book (id, pages) values (:wanted, 1); update book set pages = 2 where id = :wanted; end;
create package shelves as begin function many returns integer; end; create package body shelves as begin function many returns integer as begin return (select count(*) from book); end end; create trigger book_call for book active before insert position 0 as begin new.pages = coalesce(new.pages, 0) + 1; end;`,
    rows: ['packages SHELVES', 'routines ADD_BOOK', 'routines DOUBLED', 'sequences BOOK_NO', 'triggers BOOK_CALL', 'types AMOUNT'], rename: ['types', 'AMOUNT', 'PRICE_TYPE'], uses: ['package SHELVES', 'procedure ADD_BOOK', 'trigger BOOK_CALL', 'view THICK'] }
};
/** The names that a server gives to what has none. */
const MADE = /^(?:SQL\d{10}|INTEG_\d|RDB\$\w+\d$|SYS_|CONSTRAINT_|PRIMARY_KEY_)/u;
const KIND_OF = { routine: 'routines', sequence: 'sequences', type: 'types', synonym: 'synonyms', constant: 'constants', package: 'packages', trigger: 'triggers', rule: 'rules' };
const nameOf = row => `${KIND_OF[row.elementKind]} ${row.element.name}`;

for (const [engine, own] of Object.entries(CASES)) test(`${engine}: the script of a schema, and the definition, a new name and the end of each row`, { skip: missing(engine), timeout: 240_000 }, async t => {
  /** What is there: the definitions of all kinds, and what the driver tells of each table. */
  const contents = async database => {
    const found = {}, { objects } = await database.catalog(); for (const kind of kindsOf(engine)) found[kind] = (await readObjects(engine, database.query, kind, database.home)).map(item => definitionOf(engine, kind, item).text).sort();
    const isOwn = object => !database.home || object.schema === database.home; found.tables = await Promise.all(objects.filter(isOwn).map(async object => [object.name, await database.describe(object)])); return JSON.parse(JSON.stringify(found, (key, value) => key === 'name' && MADE.test(value) ? 'made by the server' : key === 'viewDefinition' ? value.toLowerCase() : key === 'checks' ? value.filter(({ text }) => !/ is not null\)$/iu.test(text)).map(({ number: _number, ...check }) => check) : value));
  };
  const one = await openDatabase(t, engine); await one.run(own.make); const at = await workbench(one, engine), schema = await at.schema();
  const text = await at.treeObjects.definitionText(schema); if (process.env.RB_SHOW) console.log(text); assert.deepEqual(at.said.splice(0), own.left ? [`The script does not include definitions for: ${own.left.join(', ')}.`] : []);
  const two = await openDatabase(t, engine); await two.run(text); const [first, second] = [await contents(one), await contents(two)];
  for (const table of [...first.tables, ...second.tables]) for (const kind of own.left ?? []) delete table[1][kind];
  for (const kind of Object.keys(first)) if (!own.left?.includes(kind)) assert.deepEqual(second[kind], first[kind], kind);
  // The files of Dump to DDL Data Source, run in the order of their numbers, make all of it, also what the script leaves out.
  const dumped = await at.treeObjects.dumpOf(schema), texts = []; for (const { write, ...object } of dumped.objects) texts.push({ ...object, text: await write({ qualify: 'never' }) }); if (process.env.RB_SHOW) console.log(texts.map(({ kind, name, text: made }) => `######## ${kind} ${name}\n${made}`).join('\n'));
  const three = await openDatabase(t, engine); for (const file of filesOf(texts, { files: 'order' }, { dialect: engine })) { try { await three.run(file.text); } catch (error) { throw Error(`${file.path}: ${error.message}\n${file.text}`); } }
  assert.deepEqual([[...dumped.skipped ?? []], dumped.notes, dumped.left, dumped.schemas.length], [[], [], 0, 1]); const third = await contents(three), whole = await contents(one); for (const kind of Object.keys(whole)) assert.deepEqual(third[kind], whole[kind], `${kind} of the files`);

  // Each row has a definition of its own, and a folder those of all of them.
  const rows = await flat(schema, row => ['source-name', 'source-element'].includes(row.kind) && isStored(row)); assert.deepEqual(rows.map(nameOf).sort(), own.rows);
  for (const row of rows) {
    if (treePlace(row)) await at.treeObjects.goToDdl(row); else await at.run('goToDdl', row);
    const tab = at.opened.at(-1), { text: shown, at: place } = await tab.read(); assert.deepEqual([at.said, tab.object.name], [[], row.element.name]); assert.ok(shown.slice(place).replace(/^"/u, '').toLowerCase().startsWith(row.element.name.toLowerCase()), `${nameOf(row)}: ${shown}`);
  }
  assert.equal(new Set(at.opened.map(tab => JSON.stringify([tab.key, tab.object]))).size, rows.length, 'a tab for each');
  const folder = async label => (await (await at.schema()).children()).find(row => row.label === label), inFolder = async (label, name) => (await folder(label)).children().find(row => row.label === name);
  await at.run('copyDdl', await folder('sequences')); assert.match(at.copied.pop(), /^create sequence \S+[^]*;\n\n$/iu); assert.deepEqual(at.said, []);

  // What names a table is found in the definitions of the schema.
  // PostgreSQL has a search of its own (test/postgresql-definitions.integration.test.js).
  const { found, notes } = !own.uses ? { found: [], notes: [] } : await engineDefinitions(one.query, { dialect: engine, schemas: [one.home], home: one.home, mentions: words => /\bbook\b/iu.test(words) }); assert.deepEqual([found.map(({ kind, name }) => `${kind} ${name}`).sort(), notes], [own.uses ?? [], []]);

  const [kind, from, to] = own.rename, label = kind === 'types' ? 'object types' : kind; at.answers['rocketbrain.desktop.renameObject'] = () => ({ name: to });
  await at.run('rename', await inFolder(label, from)); assert.deepEqual(at.said, []); assert.ok(await inFolder(label, to), `${to} is there`); assert.equal(await inFolder(label, from), undefined);
  // Somebody else drops it before the row is read again.
  const stale = (await folder('sequences')).children()[0], sequence = { ...stale, element: { ...stale.element, name: 'NOWHERE' } };
  await at.run('goToDdl', sequence); assert.deepEqual(at.said.splice(0), ['NOWHERE is no longer there. Refresh Database Explorer.']);

  // Everything at once. The window shows the statements, and they are run in their order.
  at.answers['rocketbrain.desktop.statements'] = request => { const [key] = Object.keys(request.texts); return { key, text: request.texts[key], console: false }; };
  const all = (await (await at.schema()).children()).filter(row => row.description !== undefined); await at.run('drop', all.find(row => isStored(row)), all); assert.deepEqual(at.said, [], at.ran.join('\n'));
  const { objects } = await one.catalog(); assert.deepEqual(objects.filter(object => !one.home || object.schema === one.home), []); const rest = await contents(one); for (const list of kindsOf(engine)) assert.deepEqual(rest[list], [], list);
});

test('a source that is read only drops and renames nothing', { skip: missing('h2'), timeout: 120_000 }, async t => {
  const database = await openDatabase(t, 'h2'); await database.run('create sequence book_no; create domain amount as int;'); const at = await workbench(database, 'h2'), schema = await at.schema(), [sequence] = await flat(schema, row => row.elementKind === 'sequence'), [type] = await flat(schema, row => row.elementKind === 'type');
  assert.ok([...upwards(sequence)].length > 2); at.item.readOnly = true; await at.run('drop', sequence); await at.run('rename', type); assert.deepEqual(at.said, ['The selected data source is read only.', 'The selected data source is read only.']); assert.deepEqual(at.ran, []);
  await at.run('goToDdl', sequence); assert.match((await at.opened[0].read()).text, /create sequence BOOK_NO/u);
  at.item.readOnly = false; await at.run('rename', sequence); assert.equal(at.said.at(-1), 'This engine has no statement that renames the sequence BOOK_NO.');
});
