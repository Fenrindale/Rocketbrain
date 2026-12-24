'use strict';

// What a console marks as wrong, for every engine: words that cannot stand where they do, what is still open where the text ends, and names
// that the data source does not have. SQL that runs gets no mark. The SQLite console reads its catalog from a real file as the application does.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { createLiveConsoles } = require('../src/db/live/live-consoles');

class Emitter { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; fire(value) { for (const each of [...this.listeners]) each(value); } dispose() {} }
class Range { constructor(start, end) { Object.assign(this, { start, end }); } }
class Diagnostic { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } }

/** An editor with one text: a console, or with `metadata` a SQL file of a project. Its marks are read with `marks`, "code: marked text" each. */
function editor(t, { live, profileCatalog, metadata }) {
  const drawn = new Map(), events = Object.fromEntries(['onDidChangeTextDocument', 'onDidCloseTextDocument', 'onDidChangeConfiguration'].map(name => [name, new Emitter()])), none = () => ({ dispose() {} });
  const uri = { scheme: 'file', toString: () => 'file:///consoles/one.sql' };
  const document = { uri, languageId: 'sql', version: 1, isClosed: false, text: '', getText: () => document.text,
    positionAt(offset) { const before = document.text.slice(0, offset), line = before.lastIndexOf('\n'); return { line: before.split('\n').length - 1, character: offset - line - 1 }; },
    offsetAt: ({ line, character }) => document.text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character };
  const vscode = { EventEmitter: Emitter, Range, Diagnostic, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    languages: new Proxy({ createDiagnosticCollection: () => ({ clear: () => drawn.clear(), set: (target, list) => drawn.set(String(target), list), delete: target => drawn.delete(String(target)), dispose() {} }) }, { get: (own, name) => own[name] ?? none }),
    window: { activeTextEditor: { document }, showErrorMessage: async () => {} }, commands: { registerCommand: none },
    workspace: { isTrusted: true, textDocuments: [document], getConfiguration: () => ({ get: (_, fallback) => fallback }), ...Object.fromEntries(Object.entries(events).map(([name, emitter]) => [name, emitter.event])) } };
  const analysis = registerSQLAnalysis({}, vscode, metadata ? { desktop: true, catalog: async () => metadata, catalogSnapshot: () => metadata, onDidChangeDatabase: new Emitter().event }
    : { desktop: true, isProfileConsole: () => true, liveDialect: () => live, profileCatalog });
  t.after(() => analysis.dispose());
  const marks = () => (drawn.get(String(uri)) ?? []).map(item => `${item.code}: ${document.text.slice(document.offsetAt(item.range.start), document.offsetAt(item.range.end))}`);
  const pause = time => new Promise(resolve => setTimeout(resolve, time));
  const host = { document, analysis, marks, pause, list: () => drawn.get(String(uri)) ?? [],
    /** Changes the text as typing does. */
    type(text) { document.text = text; document.version++; events.onDidChangeTextDocument.fire({ document, contentChanges: [] }); },
    /** Puts a text there and answers its marks once the pause behind the last key is over. */
    async check(text) { host.type(text); await pause(300); for (let before; before !== marks().join();) { before = marks().join(); await pause(50); } return marks(); } };
  return host;
}
async function sqliteConsole(t, more = '') {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-wrong-sql-')), file = path.join(folder, 'one.sqlite'), db = new DatabaseSync(file);
  db.exec('create table people(id integer primary key, name text, "birth day" text); create table crate(id integer, label text, people_id integer); create view labels as select label as shown from crate; create virtual table memo using fts5(body);' + more);
  db.close();
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  let live;
  live = createLiveConsoles({ execute: async () => {}, database: {}, sqliteAdapter: { list: () => [{ id: 'lite', revision: 'r1', profile: { name: 'one.sqlite', file } }] } });
  const host = editor(t, { live: 'sqlite', profileCatalog: { key: () => live.catalogKey('lite'), read: () => live.catalog('lite') } });
  host.analysis.analyzeDocument(host.document);
  // It is read once nobody asked for 350 ms.
  for (let turn = 0; turn < 60 && !host.analysis.consoleCatalog(host.document); turn++) await host.pause(450);
  assert.ok(host.analysis.consoleCatalog(host.document), 'the catalog of the file is there');
  return Object.assign(host, { file });
}
/** A catalog as the consoles of the other engines read it, from "table column column; view column". */
const catalogOf = (dialect, tables, more = {}) => ({ database: 'app', dialect, sqlMode: [], tableNameCaseSensitive: false, visibility: 'current-account', loadedAt: 'observed', coverage: { tables: 'loaded', columns: 'loaded' }, semanticContextObserved: true, complete: true,
  tables: tables.split('; ').map(one => { const [name, ...columns] = one.split(' '); return { name, columns: columns.map(column => ({ name: column, type: 'int', nullable: true })) }; }), views: [], ...more });
async function otherConsole(t, dialect, catalog = catalogOf(dialect, 'people id name; crate id label people_id')) {
  const own = ['mysql', 'mariadb'].includes(dialect), host = editor(t, { live: own ? undefined : dialect, profileCatalog: { key: () => 'session', read: async () => catalog } });
  host.analysis.analyzeDocument(host.document);
  if (catalog) for (let turn = 0; turn < 60 && !host.analysis.consoleCatalog(host.document); turn++) await host.pause(450);
  return host;
}

test('a SQLite console marks what is wrong and nothing that runs', async t => {
  const { check } = await sqliteConsole(t);
  for (const [text, ...marks] of [
    ['sxelect 1;', 'sql.syntax: sxelect'],
    ['select from where;', 'sql.syntax: from'],
    ['select id form people;', 'sql.syntax: people'],
    ["select 'open from people;", "sql.syntax: 'open from people;"],
    ['select nope from people;', 'sql.name.column: nope'],
    ['select lable from crate;', 'sql.name.column: lable'],
    ['select * from nothere;', 'sql.name.table: nothere'],
    ['select (1;', 'sql.syntax: ('],
    ['select 1 +;', 'sql.syntax: +'],
    ['select 1; /* open\nselect 2;', 'sql.syntax: /* open'],
    ['select p.nope, q.id from people p;', 'sql.name.column: nope', 'sql.name.qualifier: q'],
    ['select id from people p join crate c on c.people_id = p.id;', 'sql.name.ambiguous: id'],
    ['insert into crate(id, lable) values (1, 2);', 'sql.name.column: lable'],
    ['update people set nmae = 1 where idd = 2;', 'sql.name.column: nmae', 'sql.name.column: idd'],
    ['delete from people;', 'sql.dml.noWhere: delete'],
    ['delete from nothere where id = 1;', 'sql.name.table: nothere'],
    ['create table one(id integer,, x);', 'sql.syntax: ,'],
    ['select shown, label from labels;', 'sql.name.column: label'],
    ['select 1;\nsxelect 2;\nselect nope from people;\nselect 4;', 'sql.syntax: sxelect', 'sql.name.column: nope'],
    ['select nope from nothere;', 'sql.name.table: nothere']
  ]) assert.deepEqual(await check(text), marks, text);
  const fine = ['-- only a note', 'select 1;', 'select id, name, "birth day" from people where id = 1 order by name;', 'select * from main.people p left join crate c on c.people_id = p.id;', 'with small as (select id from people) select small.id from small;',
    "select count(*) as n, upper(name) from people group by name having n > 1;", 'select rowid, _rowid_ from people;', 'select body, rank from memo where memo match \'x\';', 'select * from people where id = ? and name = :name;', 'select * from people where name = ${name};',
    'select own_function(id) from people;', 'pragma table_info(people);', 'select name from sqlite_master;', "select \"nothing\" from people;", 'explain query plan select * from people;', "insert into people(name) values ('it''s; (one) -- of') on conflict(id) do update set name = excluded.name returning id;"];
  assert.deepEqual(await check(fine.join('\n')), []);
  for (const text of ['', 'select 1', 'create temp table mine(a); insert into mine values (1); select a from mine;', "attach 'x.sqlite' as other; select * from other.things;", 'alter table people add column age int; select age from people;', 'create trigger tidy after insert on crate begin update people set name = new.label where id = new.people_id; end;'
  ]) assert.deepEqual(await check(text), [], text);
});

test('a SQLite file with a view whose table is gone, and with names that are not ASCII, is checked as any other', async t => {
  const { check } = await sqliteConsole(t, 'create table gone(id integer); create view broken as select id from gone; drop table gone; create table "Öl"(id integer, "Menge" integer); create table "ТАБЛИЦА"(id integer);');
  assert.deepEqual(await check('select id from broken; select nope from people; select * from nothere;'), ['sql.name.column: nope', 'sql.name.table: nothere']);
  assert.deepEqual(await check('select id, menge from Öl; select o.id from "Öl" o; select id from ТАБЛИЦА; select nope from Öl;'), ['sql.name.column: nope']);
  // SQLite tells the large letters from the small ones here.
  assert.deepEqual(await check('select id from öl;'), ['sql.name.table: öl']);
});

test('a wrong word in one of 80 statements marks that statement alone, and the mark goes with the mistake', async t => {
  const { check, list } = await sqliteConsole(t), lines = Array.from({ length: 80 }, (_, at) => `select id from people where id = ${at};`);
  assert.deepEqual(await check(lines.join('\n')), []);
  assert.deepEqual(await check(lines.with(40, 'sxelect id from people where id = 40;').join('\n')), ['sql.syntax: sxelect']);
  const [{ range, message, severity }] = list();
  assert.deepEqual([range.start, range.end, message, severity], [{ line: 40, character: 0 }, { line: 40, character: 7 }, '"sxelect" is not expected here.', 0]);
  assert.deepEqual(await check(lines.join('\n')), []);
});

test('nothing is said of a statement while it is typed, and the marks of the others stay', async t => {
  const host = await sqliteConsole(t);
  await host.check('sxelect 1;\n');
  for (const typed of ['s', 'se', 'select', 'select ', 'select (', 'select (id', 'select (id)', 'select (id) from', 'select (id) from people;']) {
    host.type('sxelect 1;\n' + typed); await host.pause(20);
    assert.deepEqual(host.marks(), ['sql.syntax: sxelect'], typed);
  }
  assert.deepEqual(await host.check('sxelect 1;\nselect (id) from peo'), ['sql.syntax: sxelect', 'sql.name.table: peo']);
});

test('a host that stands still while somebody types takes the keys that waited before it checks', async t => {
  const { MessageChannel } = require('node:worker_threads'), hold = time => { const end = Date.now() + time; while (Date.now() < end); };
  for (const [dialect, host] of [['sqlite', await sqliteConsole(t)], ['postgresql', await otherConsole(t, 'postgresql')], ['mariadb', await otherConsole(t, 'mariadb')]]) {
    const { port1, port2 } = new MessageChannel(), told = [], done = 'select id, name from people where id = 1;'; t.after(() => port1.close());
    // MySQL and MariaDB tell the names that are not there at each key; what no engine takes waits for the pause there too.
    const look = () => told.push(...host.marks().filter(mark => dialect !== 'mariadb' || mark.startsWith('sql.syntax')));
    port2.on('message', text => { host.type(text); look(); });
    host.type('select ('); look();
    // The keys come by a message each, as from the window. Each time the host is held for longer than the pause that ends the typing, and
    // its timers are looked at before its messages.
    const turn = () => new Promise(resolve => setImmediate(resolve)); await turn();
    for (const text of ['select (i', 'select (id), na', 'select id, name fr', done]) { port1.postMessage(text); hold(320); await turn(); look(); await turn(); }
    assert.equal(host.document.text, done);
    await host.pause(400);
    assert.deepEqual([told, host.marks()], [[], []], dialect);
    assert.deepEqual(await host.check('select nope from people;'), ['sql.name.column: nope'], 'the pause is still found');
  }
});

test('a catalog that comes while somebody types waits for the pause as well', async t => {
  let give; const catalog = catalogOf('postgresql', 'people id name'), host = editor(t, { live: 'postgresql', profileCatalog: { key: () => 'session', read: () => new Promise(resolve => { give = () => resolve(catalog); }) } });
  host.analysis.analyzeDocument(host.document);
  for (let turn = 0; turn < 60 && !give; turn++) await host.pause(50);
  host.type('select nam from people'); give(); await host.pause(100);
  assert.equal(host.analysis.consoleCatalog(host.document), catalog);
  assert.deepEqual(host.marks(), [], 'the word is not finished');
  assert.deepEqual(await host.check('select name, na from people;'), ['sql.name.column: na']);
});

test('a long SQLite console is checked to its end, also for names', async t => {
  const { check, marks, pause } = await sqliteConsole(t), lines = Array.from({ length: 3000 }, (_, at) => `select id, name, "birth day" from people where id = ${at};`);
  await check(lines.with(2900, 'select lable from crate;').with(2950, 'sxelect 1;').join('\n'));
  for (let turn = 0; turn < 100 && marks().length < 2; turn++) await pause(50);
  assert.deepEqual(marks(), ['sql.name.column: lable', 'sql.syntax: sxelect']);
});

test('a long MySQL console and a long SQL file are checked for the same', async t => {
  const lines = Array.from({ length: 1200 }, (_, at) => `select id, name from people where id = ${at};`).with(700, 'select id form people;').with(900, 'select (1;').with(1199, "select 'open from people;").join('\n');
  for (const host of [await otherConsole(t, 'mysql'), await otherConsole(t, 'mysql', null), editor(t, { metadata: catalogOf('mysql', 'people id name') })]) {
    await host.check(lines);
    const syntax = () => host.marks().filter(mark => mark.startsWith('sql.syntax'));
    for (let turn = 0; turn < 100 && syntax().length < 3; turn++) await host.pause(50);
    assert.deepEqual(syntax(), ['sql.syntax: people', 'sql.syntax: (', "sql.syntax: 'open from people;"]);
  }
});

test('the consoles of the engines behind a driver mark what no engine takes, and the names that are not there', async t => {
  await Promise.all(['postgresql', 'h2', 'hsqldb', 'derby', 'firebird', 'cockroach', 'duckdb', 'clickhouse', 'oracle', 'sqlserver', 'generic'].map(async dialect => {
    const some = (...marks) => marks.filter(Boolean), isOne = (...names) => names.includes(dialect);
    const { check } = await otherConsole(t, dialect, catalogOf(dialect, 'people id name; crate id label people_id', isOne('postgresql', 'cockroach') ? { database: 'public' } : {}));
    assert.deepEqual(await check("select 'open from people;"), ["sql.syntax: 'open from people;"], dialect);
    assert.deepEqual(await check('select (1;'), ['sql.syntax: ('], dialect);
    assert.deepEqual(await check('select 1);'), ['sql.syntax: )'], dialect);
    // In SQL Server a statement may begin with the name of a procedure.
    assert.deepEqual(await check('sxelect 1;'), some(!isOne('sqlserver', 'generic') && 'sql.syntax: sxelect'), dialect);
    assert.deepEqual(await check('select id from where id = 1;'), some(!isOne('generic') && 'sql.syntax: where'), dialect);
    assert.deepEqual(await check('select * from nothere;'), some(!isOne('oracle', 'sqlserver', 'generic') && 'sql.name.table: nothere'), dialect);
    assert.deepEqual(await check('select nope from people;'), some(isOne('postgresql', 'h2', 'hsqldb', 'derby', 'firebird', 'cockroach') && 'sql.name.column: nope'), dialect);
    const fine = ['select p.id, name as n from people p where p.id = 1 order by n;', 'with small(x) as (select id from people) select x from small;', 'select * from crate c join people p on c.people_id = p.id;', 'insert into people(id, name) values (1, 2);',
      'update people set name = 2 where id = 1;', "select '(' as \"(\" from people; -- (\n", '(select 1 from people) union (select 2 from people);', 'call something(1);', 'create table t(a int, b int); select a from t;', 'select count(*) from other_schema.things;',
      'select extract(year from name), case when id = 1 then 2 else 3 end as k from people order by k;', 'select id from people offset 2 rows fetch next 3 rows only;', 'select count(*) filter (where id > 1), sum(id) over (partition by name order by id) from people;',
      'select c.id from people p, lateral (select people_id as id from crate where people_id = p.id) c;', "select id from people where name = ? and id = :id or name like 'x' escape '!';", 'select people.* from people where exists (select 1 from crate where people_id = people.id);', 'select "a.b" from "some.file";',
      ...isOne('postgresql', 'cockroach') ? ['select * from only people;', 'select id::text from people;', 'select p from people p;'] : isOne('h2', 'hsqldb', 'firebird') ? ['select dateadd(day, 1, name) from people;'] : isOne('clickhouse') ? ['select id from people array join name as n;'] : []];
    assert.deepEqual(await check(fine.join('\n')), [], dialect);
  }));
});

test('words of one engine that stand where a column may stand are no unknown columns', async t => {
  for (const [dialect, ...fine] of [
    ['postgresql', "select jsonb '{}', inet '10.0.0.1', uuid '6f1c0a52-0c65-4d0e-9d6a-0f5a3a4f0f11' from people;", 'select id from people order by id using <;', 'select U&"n\\0061me" from people;'],
    ['firebird', 'select gen_id(gen_people, 1) from people;'], ['h2', 'select ids.nextval, ids.currval from people;', 'select convert(id, varchar) from people;', "select uuid '6f1c0a52-0c65-4d0e-9d6a-0f5a3a4f0f11' from people;"],
    ['hsqldb', 'select convert(id, varchar(20)) from people;', 'declare local temporary table mine(own int); select own from mine;'], ['derby', 'select current schema, id from people;', 'declare global temporary table session.mine(own int) not logged; select own from session.mine;']
  ]) { const { check } = await otherConsole(t, dialect); for (const text of fine) assert.deepEqual(await check(text), [], `${dialect}: ${text}`); assert.deepEqual(await check('select nope from people;'), ['sql.name.column: nope'], dialect); }
});

test('a console whose catalog is not read yet, or not whole, says nothing of names', async t => {
  for (const dialect of ['postgresql', 'mysql']) {
    const waiting = await otherConsole(t, dialect, null);
    assert.deepEqual(await waiting.check('select nope from nothere;'), [], dialect);
    assert.deepEqual((await waiting.check('sxelect 1; delete from people;')).sort(), ['sql.dml.noWhere: delete', 'sql.syntax: sxelect'], dialect);
  }
  const partial = await otherConsole(t, 'postgresql', catalogOf('postgresql', 'people id name', { complete: false }));
  assert.deepEqual(await partial.check('select nope from people; select * from nothere;'), []);
});

test('a table of PostgreSQL may stand in another schema of the search path', async t => {
  const own = await otherConsole(t, 'postgresql', catalogOf('postgresql', 'people id name', { database: 'app' }));
  assert.deepEqual(await own.check('select * from nothere; select * from app.nothere; select nope from people;'), ['sql.name.table: nothere', 'sql.name.column: nope']);
  assert.equal(own.list()[0].range.start.character, 'select * from nothere; select * from app.'.length);
  const open = await otherConsole(t, 'postgresql', catalogOf('postgresql', 'people id name', { database: 'public' }));
  assert.deepEqual(await open.check('select * from nothere;'), ['sql.name.table: nothere']);
});

test('MySQL and MariaDB: the same mistakes are marked in a console and in a SQL file, once each', async t => {
  await Promise.all(['mysql', 'mariadb'].flatMap(dialect => ['console', 'file'].map(async kind => {
    const host = kind === 'console' ? await otherConsole(t, dialect) : editor(t, { metadata: catalogOf(dialect, 'people id name; crate id label people_id') }), { check } = host, own = `${dialect} ${kind}`;
    for (const [text, ...marks] of [
      ['sxelect 1;', 'sql.syntax: sxelect'], ['select from where;', 'sql.syntax: from'], ['select id form people;', 'sql.name.column: id', 'sql.name.column: form', 'sql.syntax: people'], ["select 1;\nselect 'open from people;", "sql.syntax: 'open from people;"], ['select (1;', 'sql.syntax: ('],
      ['select nope from people;', 'sql.name.column: nope'], ['select * from nothere;', 'sql.name.table: nothere'], ['delete from people;', 'sql.dml.noWhere: delete'], ['select 1;\nsxelect 2;\nselect 3;', 'sql.syntax: sxelect']
    ]) assert.deepEqual(await check(text), marks, `${own}: ${text}`);
    for (const text of ['select id, name from people where id = 1;', "select 'it\\'s (' from people;", 'delimiter //\ncreate procedure p() begin select 1; end//\ndelimiter ;\nselect 2;', '/*!40101 set names utf8mb4 */;', 'select sql_no_cache id from people;', 'show tables;', 'use app;'
    ]) assert.deepEqual(await check(text), [], `${own}: ${text}`);
    // While it is typed nothing is said, and what stands above keeps its mark.
    await check('sxelect 1;\n');
    for (const typed of ['selec', 'select (', 'select (1']) { host.type('sxelect 1;\n' + typed); await host.pause(20); assert.deepEqual(host.marks(), ['sql.syntax: sxelect'], `${own}: ${typed}`); }
  })));
});
