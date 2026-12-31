'use strict';

// Find Usages inside what a PostgreSQL database keeps (docs/desktop-05690-stored-definitions.md): the text of a routine between dollar signs, and the rows of Database Explorer. The stand-in answers what
// the server would find; test/postgresql-definitions.integration.test.js asks a real one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogLookup, declarationAt, sqlReferences, usageTarget, usagesIn } = require('../src/db/sql-usages');
const { objectLookup } = require('../src/db/sql-object-usages');
const { registerSqlUsages } = require('../src/db/sql-usages-vscode');

const catalog = { dialect: 'postgresql', database: 'public', tables: [{ name: 'book', columns: ['id', 'shelf_id', 'title', 'price'] }, { name: 'shelf', columns: ['id', 'label', 'kind'] }], routines: [{ name: 'add_up', type: 'function' }, { name: 'clear', type: 'procedure' }] };
const options = { dialect: 'postgresql', lookup: catalogLookup(catalog), objects: objectLookup([catalog], 'public') };
/** What the names of a text stand for: 'name kind', with ! where one is declared. */
const named = text => sqlReferences(text, options).map(item => { assert.equal(text.slice(item.start, item.end).replaceAll('"', ''), item.name); return `${item.name} ${item.what.kind}${item.declares ? '!' : ''}`; });

test('the names in the text of a routine are read where they stand', () => {
  assert.deepEqual(named('create or replace function f(wanted integer) returns setof book language plpgsql as\n$body$ begin return query select b.id from book b where b.shelf_id = wanted; end $body$;\nselect 1 from shelf'), ['book table', 'id column', 'book table', 'shelf_id column', 'shelf table']);
  assert.deepEqual(named('do $$ declare one shelf%rowtype; name public.shelf.label%type; begin perform add_up(1, 2); call clear(); delete from book where shelf_id = 3; end $$'), ['shelf table', 'public schema', 'shelf table', 'label column', 'add_up function', 'clear procedure', 'book table', 'shelf_id column']);
  assert.deepEqual(named("create function f() returns bigint language sql as 'select id from book'"), ['id column', 'book table'], 'a text between quotation marks');
  // A text that is no SQL, one with quotation marks of its own, whose places cannot be told, and a string that is no text of a routine.
  for (const text of ["create function f() returns text language plpython3u as $$ select id from book $$", "create function f() returns text language sql as 'select ''x'' from book'", "comment on table lent is $$ select id from book $$"]) assert.deepEqual(named(text), [], text);
});

test('an alias inside the text of a routine is its own name, and the places belong to the whole statement', () => {
  const text = 'select b.id from book b;\ncreate function f() returns bigint language sql as $$ select b.id from book b $$;', at = text.lastIndexOf('b.id'), target = usageTarget(text, at, options);
  assert.equal(target.kind, 'alias'); assert.deepEqual(usagesIn(text, target, options).map(({ start }) => start), [at]); assert.deepEqual(declarationAt(text, at, options), { start: text.lastIndexOf('b $$'), end: text.lastIndexOf('b $$') + 1 });
  const [, inRoutine] = usagesIn(text, usageTarget(text, text.indexOf('book'), options), options); assert.equal(inRoutine.start, text.lastIndexOf('book')); assert.equal(inRoutine.statement.start, text.indexOf('create'));
});

test('a trigger uses the function that it executes, and a foreign key the columns that it refers to', () => {
  assert.deepEqual(named('create trigger stamp before insert on book for each row execute function add_up()'), ['book table', 'add_up function']);
  assert.deepEqual(named('create trigger stamp before insert on book for each row execute procedure add_up()'), ['book table', 'add_up function'], 'the older word for the same');
  assert.deepEqual(named('create function add_up(a integer) returns integer language sql as $$ select 1 $$'), ['add_up function!']);
  assert.deepEqual(named('alter table book add constraint c foreign key (shelf_id) references shelf (id)'), ['book table', 'shelf_id column', 'shelf table', 'id column']);
});

/** Rows below a PostgreSQL source, and the window that Find Usages of them opens. */
function start({ active = true, dialect = 'postgresql', views = [], routines = [], triggers = [], links = [], twins = [] } = {}) {
  const root = { kind: 'jdbc-profile', profileId: 'p', dialect }, schema = { kind: 'source-schema', label: 'public', isCurrent: () => true, parent: root }, folder = (label, objectKind) => ({ kind: 'source-folder', label, objectKind, parent: schema });
  const table = { kind: 'jdbc-object', objectTarget: { object: { name: 'book', kind: 'TABLE', schema: 'public' } }, parent: folder('tables', 'table') }, routine = { kind: 'source-name', elementKind: 'routine', element: { name: 'total', type: 'FUNCTION', specific: 'total_9' }, parent: folder('routines') };
  const shown = [], asked = [], commands = new Map(), sessions = new Set(); let provider;
  const service = { consoleQueryLimits: {}, openSession: async (id, { readOnly }) => { assert.equal(readOnly, true); sessions.add(id); }, closeSession: async id => { sessions.delete(id); }, query: async sql => {
    asked.push(sql); if (/server_version_num/u.test(sql)) return { rows: [['160004']] };
    return { rows: /pg_get_constraintdef\(k\.oid\)/u.test(sql) ? links : /^select distinct n\.nspname/u.test(sql) ? twins : /relkind in \('v', 'm'\)/u.test(sql) ? views : (/\nfrom pg_catalog\.pg_proc /u.test(sql) ? routines : triggers).map(item => [JSON.stringify(item)]) };
  } };
  const item = { id: 'p', name: 'books', engine: 'jdbc', dialect, database: 'public', active: () => active }, live = { ofNode: () => item, find: id => id === 'p' ? item : undefined, catalog: async () => ({ ...catalog, dialect }), catalogKey: () => 'one', columnsOf: async () => [], lend: async (_item, work) => work(service) };
  const vscode = { Uri: { parse: text => ({ scheme: text.slice(0, text.indexOf(':')), toString: () => text }), file: text => ({ scheme: 'file', fsPath: text, toString: () => `file:///${text}` }) }, ProgressLocation: { Window: 10 }, EventEmitter: class { event = () => {}; fire() {} dispose() {} },
    workspace: { isTrusted: true, textDocuments: [], registerTextDocumentContentProvider: (_scheme, own) => { provider = own; return { dispose() {} }; } }, window: { withProgress: (_options, work) => work(), showErrorMessage: async text => { shown.push(['error', text]); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, executeCommand: async (id, value) => { shown.push([id, value]); } } };
  registerSqlUsages(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, database: { onDidChangeDatabase: () => ({ dispose() {} }) }, live: () => live, sources: undefined });
  const find = async row => { shown.length = 0; await commands.get('rocketbrain.sql.findUsages')(row); const [id, value] = shown[0]; return id === 'rocketbrain.desktop.findUsagesWindow' ? [value.title, value.caption, ...value.places.map(place => `${place.type}: ${place.unit.title} ${place.line}:${place.column}`), ...value.notes] : [id, value.heading ?? value, ...value.notes ?? []]; };
  return { table, routine, find, asked, sessions, shown, textOf: uri => provider.provideTextDocumentContent({ toString: () => uri }) };
}
const total = { oid: '9', schema: 'other', name: 'worth', kind: 'f', given: '', own: '', result: 'numeric', types: [], language: 'plpgsql', source: ' begin return (select sum(price) from book) + total(); end ', library: null, body: null, change: 'v', strict: false, definer: false, leakproof: false, parallel: 'u', cost: 100, rows: 0, many: false, support: '-', settings: null, transforms: null, owner: 'clerk', comment: null, extension: null, made: false, aggregate: null };

test('Find Usages of a table and of a routine reads the views, routines and foreign keys of the server', async () => {
  const at = start({ views: [['public', 'cheap', 'v', ' SELECT id FROM book WHERE total() > 3;'], ['public', 'dear', 'm', ' SELECT title FROM book;']], routines: [total], links: [['public', 'lent', 'lent_book', 'FOREIGN KEY (book_id) REFERENCES book(id)']] });
  assert.deepEqual(await at.find(at.table), ['public.book in Project Files', 'Table', 'Usage in Views: cheap 2:17', 'Usage in Views: dear 2:20', 'Usage in Routines: worth 4:41', 'Usage in Database Schema: lent 2:63']);
  const { places } = at.shown[0][1]; assert.match(at.textOf(places[0].uri), /^create view cheap as\n SELECT id/u); assert.match(at.textOf(places[1].uri), /^create materialized view dear as\n/u); assert.match(at.textOf(places[2].uri), /^create function other\.worth\(\) returns numeric\n/u, 'the schema of a routine of another one'); assert.equal(at.sessions.size, 0);
  assert.deepEqual(await at.find(at.routine), ['public.total in Project Files', 'Routine', 'Usage in Views: cheap 2:28', 'Usage in Routines: worth 4:49']);
  assert.ok(at.asked.every(sql => !/\b(?:insert|update|delete|alter|drop|grant)\b/iu.test(sql)), 'nothing but reading');
  // The schema of the routine has a book of its own, and so a name alone is that one.
  const twin = start({ routines: [total], twins: [['other']] }); assert.deepEqual((await twin.find(twin.table)).slice(0, 2), ['rocketbrain.desktop.findNothing', 'Usages of book']);
  const named = start({ routines: [{ ...total, source: ' begin return (select sum(price) from public.book); end ' }], twins: [['other']] }); assert.deepEqual((await named.find(named.table)).slice(2), ['Usage in Routines: worth 4:48']);
});

test('a source that is not connected stays so, and an engine whose definitions are not read says it', async () => {
  const off = start({ active: false }); assert.deepEqual(await off.find(off.table), ['rocketbrain.desktop.findNothing', 'Usages of book', 'books is not connected, so its views, routines and triggers were not searched.']); assert.equal(off.asked.length, 0);
  const other = start({ dialect: 'h2' }); assert.deepEqual(await other.find(other.table), ['rocketbrain.desktop.findNothing', 'Usages of book', 'The views, routines and triggers of books were not searched. Rocketbrain reads them of MySQL, MariaDB, PostgreSQL and SQLite only.']); assert.equal(other.asked.length, 0);
});
