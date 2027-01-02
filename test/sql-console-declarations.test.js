'use strict';

// Ctrl+B, Ctrl+Click and the middle button on a name of a console whose engine is not MySQL, and of a SQL file without a data source.
// The analysis, the data sources, the readers of their definitions and the command of the key are the real ones; the editor is a stand-in.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { registerObjectSources } = require('../src/db/object-source-vscode');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { createDeclarationOrUsages } = require('../src/declaration-or-usages');
const { createFileNames, createKnownNames } = require('../src/db/known-names');

class EventEmitter { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; fire(value) { for (const each of this.listeners) each(value); } dispose() {} }
class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
class Range {
  constructor(start, end) { Object.assign(this, { start, end }); }
  contains({ line, character }) { return this.start.line === line && this.end.line === line && this.start.character <= character && character <= this.end.character; }
}
class Location { constructor(uri, range) { Object.assign(this, { uri, range }); } }
const uriOf = value => ({ scheme: value.slice(0, value.indexOf(':')), toString: () => value });
function textDocument(uri, text) {
  const own = { uri, languageId: 'sql', version: 1, isClosed: false, text, getText(range) { return range ? own.text.slice(own.offsetAt(range.start), own.offsetAt(range.end)) : own.text; },
    positionAt(offset) { const lines = own.text.slice(0, offset).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); },
    offsetAt: ({ line, character }) => own.text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character };
  return own;
}

async function desk(t, more = '', names) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-declarations-')), file = path.join(folder, 'one.sqlite'), db = new DatabaseSync(file);
  db.exec('create table crate(id integer primary key, label text); create view labels as select label from crate;'); db.exec(more); db.close();
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const commands = new Map(), contents = new Map(), found = {}, documents = [], went = [], none = () => ({ dispose() {} });
  const given = kind => (_selector, provider) => { found[kind] = provider; return none(); };
  const vscode = { EventEmitter, Position, Range, Location, Diagnostic: class {}, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    Uri: { parse: uriOf, from: ({ scheme, path: place, query = '', fragment = '' }) => uriOf(`${scheme}:${place}?${query}#${fragment}`) },
    commands: { registerCommand(id, run) { commands.set(id, run); return none(); },
      async executeCommand(id, ...args) {
        if (id === 'vscode.executeDefinitionProvider') return found.definition.provideDefinition(host.document, args[1]);
        if (id === 'vscode.executeReferenceProvider') return found.reference.provideReferences(host.document, args[1], { includeDeclaration: true });
        if (/^editor\.action\./u.test(id)) { went.push([id, ...args.slice(2)]); return undefined; }
        return commands.get(id)?.(...args);
      } },
    window: { activeTextEditor: undefined, showErrorMessage: async text => { went.push(['error', text]); }, setStatusBarMessage() {}, tabGroups: { all: [] } },
    workspace: { isTrusted: true, textDocuments: documents, getConfiguration: () => ({ get: (_, fallback) => fallback }), onDidChangeTextDocument: none, onDidCloseTextDocument: none, onDidChangeConfiguration: none,
      registerTextDocumentContentProvider(scheme, provider) { contents.set(scheme, provider); return none(); },
      async openTextDocument(uri) { const open = documents.find(item => String(item.uri) === String(uri)); if (open) return open; const made = textDocument(uri, contents.get(uri.scheme).provideTextDocumentContent(uri)); documents.push(made); return made; } },
    languages: { createDiagnosticCollection: () => ({ set() {}, delete() {}, clear() {}, dispose() {} }), registerDefinitionProvider: given('definition'), registerReferenceProvider: given('reference'),
      registerCompletionItemProvider: none, registerSignatureHelpProvider: none, registerHoverProvider: none, setTextDocumentLanguage: async document => document } };
  let live, objects;
  const rowOf = document => /^file:\/\/\/consoles\//u.test(String(document.uri ?? document)) ? 'lite' : undefined;
  const database = { withDatabaseAdmin: assert.fail, onDidChangeDatabase: none, describeEditorFile: uri => rowOf(uri) && { kind: 'console', profileId: rowOf(uri) },
    profileCatalog: { key: document => live.catalogKey(rowOf(document)), read: document => live.catalog(rowOf(document)) } };
  live = createLiveConsoles({ execute: vscode.commands.executeCommand, database, sqliteAdapter: { list: () => [{ id: 'lite', revision: 'r1', profile: { name: 'one.sqlite', file } }] } });
  const sources = registerObjectSources(vscode, { database, savedSourceCount: () => 2 });
  const analysis = registerSQLAnalysis({ subscriptions: [] }, vscode, { desktop: true, isManagedSql: document => Boolean(rowOf(document)), isProfileConsole: document => Boolean(rowOf(document)),
    liveDialect: document => rowOf(document) && 'sqlite', profileCatalog: database.profileCatalog, sourceDefinition: (document, target) => objects.locateDefinition(document.uri, target), definitionIn: (id, target) => objects.locateIn(id, target),
    ...names && { fileNames: createFileNames({ names: createKnownNames({ ...names, dataSources: () => [{ id: 'lite', name: 'one.sqlite', engine: 'sqlite' }, ...names.more ?? []], live: () => live }), dialectIdFor: () => 'SQLite', hasSource: document => Boolean(rowOf(document)), isDatabaseMode: () => true, pause: 0 }) } });
  objects = createTreeObjects(vscode, { database, dbConnections: { liveConsoles: live }, objectSources: sources });
  t.after(() => { analysis.dispose(); sources.dispose(); });
  const go = createDeclarationOrUsages(vscode);
  const host = { vscode, analysis, went, documents, file, document: undefined,
    /** Presses Ctrl+B in a text, with the caret at the sign |. Tells where it went, with the name that stands there. */
    async press(marked, address = 'file:///consoles/one.sql', press = go) {
      const caret = marked.indexOf('|'), document = host.document = textDocument(uriOf(address), marked.replace('|', ''));
      // The catalog is read once nobody asked for 350 ms.
      if (rowOf(document)) for (let turn = 0; turn < 60 && !analysis.consoleCatalog(document); turn++) await new Promise(resolve => setTimeout(resolve, 450));
      const active = document.positionAt(caret); vscode.window.activeTextEditor = { document, selection: { active } };
      await press(); if (!went.length) return undefined;
      const [command, places, , message] = went.splice(0)[0];
      if (!places.length) return message;
      return [command.replace('editor.action.', ''), ...places.map(({ uri, range }) => {
        const shown = String(uri) === String(document.uri) ? document : documents.find(item => String(item.uri) === String(uri)), from = shown.offsetAt(range.start);
        return `${shown === document ? '' : `${String(uri).slice(0, String(uri).indexOf('#'))} `}${from}:${/^[\w"]+/u.exec(shown.text.slice(from))?.[0]}`;
      })];
    } };
  return host;
}
const missing = 'No SQL declaration is available at the cursor.', table = 'rocketbrain-object-source:/Database/one.sqlite/main/tables/crate?rbDdlProfile=one.sqlite';

test('a table, a view and a column of a SQLite console lead to their definition, in every kind of statement', async t => {
  const { press, documents } = await desk(t), ddl = name => { const { text } = documents.find(item => String(item.uri).startsWith('rocketbrain-object-source')); return text.search(new RegExp(`\\b${name}\\b`, 'u')); };
  const [command, place] = await press('select label from cra|te;');
  assert.equal(command, 'goToLocations'); assert.equal(place, `${table} ${ddl('crate')}:crate`);
  for (const text of ['select label from |crate', 'select label from crate|;', 'select label from main.crat|e where id = 1;', 'select 1;\nupdate cr|ate set label = 1 where id = 2;', 'insert into cra|te(label) values (1);', 'delete from crat|e where id = 1;', 'select cr|ate.id from crate;']) {
    assert.deepEqual(await press(text), [command, place], text);
  }
  for (const text of ['select lab|el from crate;', 'select c.lab|el from crate c;', 'update crate set lab|el = 1 where id = 2;', 'insert into crate(lab|el) values (1);']) assert.deepEqual(await press(text), [command, `${table} ${ddl('label')}:label`], text);
  assert.match((await press('select * from lab|els;'))[1], /\/main\/views\/labels\?rbDdlProfile=one\.sqlite \d+:labels$/u);
  // The names that are not there have none.
  for (const text of ['select 1 from not|here;', 'select no|pe from crate;', 'sel|ect 1;', "select 'cra|te';", 'select * from crate where |']) assert.equal(await press(text), missing, text);
});

test('an alias and the name of a query in WITH lead to their place in the statement, and from there to their uses', async t => {
  const { press } = await desk(t);
  for (const address of ['file:///consoles/one.sql', 'file:///project/plain.sql']) {
    const at = (text, name, from = 0) => `${text.replace('|', '').indexOf(name, from)}:${/^\w+/u.exec(name)[0]}`;
    let text = 'select 1;\nwith small as (select id from crate) select sm|all.id from small;';
    assert.deepEqual(await press(text, address), ['goToLocations', at(text, 'small as')], address);
    text = text.replace('sm|all.id from small', 'small.id from smal|l'); assert.deepEqual(await press(text, address), ['goToLocations', at(text, 'small as')]);
    text = 'select |q.id from crate q where q.id > 1'; assert.deepEqual(await press(text, address), ['goToLocations', at(text, 'q where')]);
    text = 'select id as numb|er from crate order by number'; assert.deepEqual(await press(text, address), ['peekLocations', at(text, 'number', 30)]);
    text = 'select q.id from crate |q where q.id > 1'; assert.deepEqual(await press(text, address), ['peekLocations', at(text, 'q.id'), at(text, 'q.id', 20)]);
    text = 'with sma|ll as (select id from crate) select small.id from small;'; assert.deepEqual(await press(text, address), ['peekLocations', at(text, 'small.id'), at(text, 'small;')]);
  }
  // A file without a data source knows no table.
  assert.equal(await press('select * from cra|te;', 'file:///project/plain.sql'), missing);
});

test('a definition that a tab shows is kept while the pointer looks many others up', async t => {
  const host = await desk(t), { press, vscode, documents } = host;
  const db = new DatabaseSync(host.file); db.exec(Array.from({ length: 20 }, (_, at) => `create table extra${at}(id integer)`).join(';')); db.close();
  await press('select * from cra|te;');
  const { uri } = documents.find(item => String(item.uri).startsWith(table)), shown = () => vscode.workspace.openTextDocument(uriOf(String(uri)));
  vscode.window.tabGroups.all = [{ tabs: [{ input: { uri } }] }];
  for (let at = 0; at < 20; at++) assert.match(String(await press(`create table if not exists extra${at}(id integer); select * from ext|ra${at};`)), new RegExp(`extra${at}`, 'u'));
  documents.length = 0;
  assert.match((await shown()).text, /create table crate/u);
});

test('Related Symbol leads from a column and a table along the foreign keys', async t => {
  const { press, vscode, documents } = await desk(t, 'create table lid(id integer primary key, crate_id integer not null constraint lid_crate references crate(id), other integer references crate); create table "Big Box"(id integer primary key);'), lists = []; let take = 0;
  vscode.commands.registerCommand('rocketbrain.desktop.targets.choose', async ({ title, rows }) => { lists.push([title, ...rows.map(({ label, detail }) => `${label} ${detail}`.trim())]); return take < 0 ? undefined : { row: take }; });
  const related = text => press(text, undefined, () => vscode.commands.executeCommand('rocketbrain.sql.relatedSymbol')), word = place => place?.[1].split(':').at(-1), table = place => /tables\/([^?]+)/u.exec(place?.[1] ?? '')?.[1];
  // A column without a key and a table that nothing leads to open at once.
  let place = await related('select lab|el from crate;'); assert.deepEqual([place[0], table(place), word(place), lists], ['goToLocations', 'crate', 'label', []]); place = await related('select * from li|d;'); assert.deepEqual([table(place), word(place), lists], ['lid', 'lid', []]);
  place = await related('select * from lab|els;'); assert.match(place[1], /views\/labels/u);
  // The column of a foreign key: the key, the column it leads to, and itself. SQLite tells no names of its keys.
  const expected = [['Choose Target', 'lid (crate_id)', 'id (crate)', 'crate_id (lid)']], at = [];
  for (take of [0, 1, 2]) { place = await related('select l.crate_|id from lid l;'); at.push([table(place), word(place)]); assert.deepEqual(lists.splice(0), expected); }
  assert.deepEqual(at, [['lid', 'crate_id'], ['crate', 'id'], ['lid', 'crate_id']]);
  // A key without a name is called by its table and its columns, and one that names no column leads to the primary key.
  take = 1; place = await related('update lid set oth|er = 1;'); assert.deepEqual([table(place), word(place), lists.splice(0)], ['crate', 'id', [['Choose Target', 'lid (other)', 'id (crate)', 'other (lid)']]]);
  // The table: the keys that lead to it, and itself. Nothing chosen goes nowhere.
  take = 2; place = await related('select * from cra|te;'); assert.deepEqual([table(place), word(place)], ['crate', 'crate']); assert.deepEqual(lists.splice(0), [['Choose Target', 'lid (crate_id)', 'lid (other)', 'crate (main)']]);
  take = -1; assert.equal(await related('select * from cra|te;'), undefined);
  for (const text of ['sel|ect 1;', 'select c.id from crate |c;', 'select no|pe from crate;', "select 'cra|te';"]) assert.equal(await related(text), undefined, text);
  assert.ok(documents.length);
});

test('a foreign key of another schema and the place of its name', () => {
  const { constraintIn, relatedSymbols } = require('../src/db/related-symbol'), key = (name, referencedTable, referencedSchema) => ({ name, referencedTable, referencedSchema, columns: [{ name: 'a_id', referencedColumn: 'id' }] });
  const catalog = { database: 'shop', schema: 'shop', tables: [{ name: 'a', columns: [] }, { name: 'b', columns: [], foreignKeys: [key('b_a', 'a', 'shop'), key('b_far', 'a', 'far')] }] }, rows = target => relatedSymbols(catalog, target).map(({ label, object }) => [label, object.schema, object.table ?? object.name]);
  assert.deepEqual(rows({ kind: 'table', name: 'a', schema: 'shop' }), [['b_a', 'shop', 'b'], ['a', 'shop', 'a']]); assert.deepEqual(rows({ kind: 'table', name: 'a', schema: 'far' }), [['a', 'far', 'a']]);
  assert.deepEqual(rows({ kind: 'column', name: 'a_id', table: 'b', tableKind: 'table', schema: 'shop' }), [['b_a', 'shop', 'b'], ['id', 'shop', 'a'], ['b_far', 'shop', 'b'], ['id', 'far', 'a'], ['a_id', 'shop', 'b']]); assert.deepEqual(rows({ kind: 'alias', name: 'x' }), []);
  const text = 'create table b (\n  a_id int constraint "b.a" references a,\n  constraint `k` foreign key (x) references a\n);'; for (const name of ['b.a', 'k']) { const { start, end } = constraintIn(text, name); assert.equal(text.slice(start, end), name); } assert.equal(constraintIn(text, 'b_a'), undefined); assert.equal(constraintIn(text, undefined), undefined);
});

test('a file without a data source leads into every source of its dialect that has the name', async t => {
  const asked = [], { press, analysis } = await desk(t, 'create table lid(id integer primary key, crate_id integer references crate(id));', { kept: async id => { asked.push(id); return { dialect: 'sqlite', database: 'main', tables: [{ name: 'far', columns: [{ name: 'id' }] }], views: [] }; }, more: [{ id: 'gone', name: 'gone.sqlite', engine: 'sqlite' }] });
  const file = 'file:///project/a.sql', go = text => press(text, file), word = place => place?.[1].split(':').at(-1), tableOf = place => /(?:tables|views)\/([^?]+)/u.exec(place?.[1] ?? '')?.[1];
  let place = await go('select lab|el from crate;'); assert.deepEqual([place[0], tableOf(place), word(place), place.length], ['goToLocations', 'crate', 'label', 2]); assert.deepEqual(asked.includes('gone'), true);
  place = await go('update li|d set crate_id = 1;'); assert.deepEqual([tableOf(place), word(place)], ['lid', 'lid']); place = await go('select * from lab|els;'); assert.equal(tableOf(place), 'labels');
  // The alias and a name with the schema; a name that nobody has, one of a source that is not there, and a column that the table lacks lead nowhere.
  place = await go('select c.id from crate c where |c.id = 1;'); assert.equal(place[1].split(':').at(-1), 'c'); place = await go('select * from main.cra|te;'); assert.equal(tableOf(place), 'crate');
  for (const text of ['select * from no|ne;', 'select * from fa|r;', 'select no|ne from crate;', 'sel|ect 1;']) { const answer = await go(text); assert.ok(!Array.isArray(answer), `${text}: ${answer}`); }
  assert.equal(analysis.fileNames.isFor({ uri: uriOf('file:///consoles/one.sql'), languageId: 'sql' }), false);
});
