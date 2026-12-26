'use strict';

// Two data sources A and B have tables of the same names with other columns. The checks, the hints, Alt+Enter, Format, the templates and Find Usages of
// a text read what is known of its own data source (src/db/document-catalog.js): the object that src/db/mysql-sources.js keeps, which is frozen here to
// its last column, so that whoever writes into it fails. No server is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createDocumentCatalogs } = require('../src/db/document-catalog');
const { createSourceContents } = require('../src/db/source-contents');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { registerSqlEditing } = require('../src/db/sql-editing-vscode');
const { registerSqlInlayHints } = require('../src/db/sql-inlay-hints-vscode');
const { registerSqlIntentions } = require('../src/db/sql-intentions-vscode');
const { registerSqlUsages } = require('../src/db/sql-usages-vscode');
const { catalogOf, fakeSources, settle } = require('./helpers/mysql-sources-fake');

function freeze(value) { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const own of Object.values(value)) freeze(own); } return value; }
const columns = names => names.map((name, at) => ({ name, type: 'int', nullable: false, primaryKey: at === 0, extra: '', ordinal: at + 1 }));
let clock = 0;
/** The catalog of a schema, frozen: { table: [columns] }. Each one was read after the one before. */
const shop = (tables, { database = 'shop', ...more } = {}) => freeze(catalogOf(database, Object.entries(tables).map(([name, own]) => ({ name, columns: columns(own) })),
  { visibility: 'current-account', loadedAt: new Date(1e12 + ++clock * 1000).toISOString(), revision: clock, ...more }));
const A = { orders: ['id', 'amount'] }, B = { orders: ['code', 'city'], places: ['code'] };

class Emitter {
  listeners = new Set();
  event = run => { this.listeners.add(run); return { dispose: () => this.listeners.delete(run) }; };
  fire(value) { for (const run of [...this.listeners]) run(value); }
  dispose() { this.listeners.clear(); }
}

/**
 * A window with the data sources A and B and the parts that read a text. A document is opened with the letter of its source, or without one. `known`: { a: catalog, b: catalog } is
 * what was read of them before. Nobody takes a copy of the catalog in front.
 */
function desk({ known = {}, disk, own = {} } = {}) {
  const contents = createSourceContents({ root: disk }), fake = fakeSources({ contents }), { sources, ids } = fake;
  const on = { edited: new Emitter(), opened: new Emitter(), closed: new Emitter(), settings: new Emitter(), active: new Emitter() }, database = new Emitter(), sessions = new Emitter();
  const documents = [], problems = new Map(), marked = [], commands = new Map(), found = {}, picked = [], homes = new Map(), reads = [], shown = [];
  const nothing = { dispose() {} }, plain = class { constructor(...values) { this.values = values; } }, provider = name => (_selector, given) => { (found[name] ??= []).push(given); return nothing; };
  const vscode = {
    EventEmitter: Emitter, CompletionItem: plain, Location: plain, Hover: plain, MarkdownString: class { value = ''; appendText(text) { this.value += text; return this; } }, EndOfLine: { LF: 1, CRLF: 2 }, ProgressLocation: { Window: 10 },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } }, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } }, CodeActionKind: { QuickFix: 'quickfix', RefactorRewrite: 'refactor.rewrite' }, CompletionItemKind: {},
    TextEdit: class { constructor(range, newText) { Object.assign(this, { range, newText }); } static replace(range, newText) { return { range, newText }; } }, WorkspaceEdit: class { entries = []; set(uri, edits) { this.entries.push(...edits); } },
    SnippetString: class { constructor(value) { this.value = value; } }, SnippetTextEdit: class { constructor(range, snippet) { Object.assign(this, { range, snippet }); } }, InlayHint: class { constructor(position, label) { Object.assign(this, { position, label }); } }, InlayHintKind: { Parameter: 2 },
    window: { activeTextEditor: undefined, onDidChangeActiveTextEditor: on.active.event, showErrorMessage: async message => { shown.push(message); }, showQuickPick: async (items, { title }) => { picked.push([title, items.map(item => item.label)]); return items.find(item => item.label === 'rb-select') ?? items[0]; } },
    workspace: { isTrusted: true, textDocuments: documents, getConfiguration: () => ({ get: (_key, usual) => usual }), findFiles: async () => [], onDidChangeTextDocument: on.edited.event, onDidOpenTextDocument: on.opened.event, onDidCloseTextDocument: on.closed.event, onDidChangeConfiguration: on.settings.event },
    commands: { registerCommand(id, run) { commands.set(id, run); return nothing; }, executeCommand: async (id, request) => { shown.push([id, request]); } },
    languages: new Proxy({ createDiagnosticCollection: () => ({ set: (uri, list) => { marked.push(uri.toString()); problems.set(uri.toString(), list); }, delete: uri => problems.delete(uri.toString()), clear: () => problems.clear(), dispose() {} }), registerInlayHintsProvider: provider('hints'),
      registerCodeActionsProvider: provider('actions'), registerDocumentFormattingEditProvider: provider('format'), registerCompletionItemProvider: () => nothing }, { get: (target, key) => target[key] ?? (() => nothing) })
  };
  vscode.run = (id, ...values) => commands.get(id)(...values);
  const nobody = name => () => assert.fail(`${name} makes a copy`);
  // What src/database-workbench.js answers. A home is { profileId, database, key }: a console with a schema has a session.
  const homeOf = uri => homes.get(uri.toString()), api = { onDidChangeDatabase: database.event, onDidChangeProfileSessions: sessions.event, catalogSnapshot: () => (sources.front() ? nobody('catalogSnapshot')() : null), liveCatalogSnapshot: nobody('liveCatalogSnapshot'),
    liveCatalogIdentity: () => (sources.front() ? sources.identity(sources.front().id) : null), isProfileSql: document => homeOf(document.uri) !== undefined, canRunSql: () => true, activeConnectionProfile: () => sources.front()?.profile,
    editorSource: uri => { const { profileId, database: schema } = homeOf(uri) ?? {}; return profileId && { profileId, ...schema && { database: schema } }; }, describeEditorFile: uri => homeOf(uri) && { profileId: homeOf(uri).profileId, label: homeOf(uri).label },
    liveConsoleDialect: document => homeOf(document.uri)?.dialect, profileCatalog: { key: document => homeOf(document.uri)?.key, async read(document) { const home = homeOf(document.uri); reads.push(document.uri.toString()); await home.gate; if (home.fails) throw Error('No answer.'); return home.sees; }, columnsOf: async () => new Map() } };
  const place = letter => ({ id: ids[letter], target: sources.record(ids[letter]).target }), keep = (letter, catalog) => contents.put(place(letter), catalog.database, catalog);
  for (const [letter, catalog] of Object.entries(known)) keep(letter, catalog);
  const analysis = registerSQLAnalysis({}, vscode, { catalogSnapshot: api.catalogSnapshot, onDidChangeDatabase: database.event, onDidChangeProfileSessions: sessions.event, isProfileConsole: api.isProfileSql, profileCatalog: api.profileCatalog, liveDialect: api.liveConsoleDialect,
    sources, editorSource: api.editorSource, ...own });
  const parts = [analysis, registerSqlInlayHints(vscode, { getMode: () => 'datagrip', catalogSnapshot: api.catalogSnapshot, isProfileSql: api.isProfileSql, onDidChangeDatabase: database.event, sources }),
    registerSqlIntentions(vscode, { database: api, consoleCatalog: analysis.consoleCatalog, sources }), registerSqlEditing({}, vscode, { database: api, sqlAnalysis: analysis, sources }),
    registerSqlUsages(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, database: api, live: () => undefined, sources })];
  return { ...fake, vscode, contents, database, sessions, analysis, problems, marked, reads, picked, shown, usages: parts.at(-1), place, keep, api,
    /** `home`: the letter of a data source, or { profileId, database, key, sees, ... }. */
    open(name, text, home) {
      const at = typeof home === 'string' ? { profileId: ids[home] ?? home } : home; if (at) homes.set(name, at);
      const document = { uri: { scheme: 'untitled', path: name, toString: () => name }, languageId: 'sql', version: 1, isClosed: false, eol: 1, getText: range => (range ? text.slice(range.start.offset, range.end.offset) : text), positionAt: offset => ({ offset }), offsetAt: position => position.offset,
        type(next) { text = next; document.version++; on.edited.fire({ document }); }, close() { document.isClosed = true; documents.splice(documents.indexOf(document), 1); on.closed.fire(document); }, home: at };
      documents.push(document); vscode.window.activeTextEditor = editorOf(document); on.opened.fire(document); analysis.analyzeDocument(document);
      return document;
    },
    codes: document => (problems.get(document.uri.toString()) ?? []).map(item => `${item.code} ${document.getText().slice(item.range.start.offset, item.range.end.offset)}`),
    async hints(document) { vscode.window.activeTextEditor = editorOf(document); return (await found.hints[0].provideInlayHints(document, undefined, {})).map(item => item.label); },
    expanded(document) { const at = { offset: document.getText().indexOf('*') }, action = found.actions[0].provideCodeActions(document, { start: at, end: at, isEmpty: true }, {}).find(item => item.title === 'Expand column list'); return action?.edit.entries[0].newText; },
    async formatted(document) {
      const edits = await found.format[0].provideDocumentFormattingEdits(document, { tabSize: 2 }); let text = document.getText();
      for (const { range, newText } of [...edits].reverse()) text = text.slice(0, range.start.offset) + newText + text.slice(range.end.offset); return edits.length ? text : undefined;
    },
    async template(document) { const editor = vscode.window.activeTextEditor = editorOf(document); picked.length = 0; let text; editor.insertSnippet = async snippet => { text = snippet.value; return true; }; await commands.get('rocketbrain.sql.insertTemplate')(); return text; },
    dispose() { for (const part of parts) part.dispose(); } };
}
const editorOf = document => ({ document, options: { tabSize: 2 }, selection: { isEmpty: true, active: { offset: 0 }, isEqual: () => true } });
const INSERT = 'insert into orders values (1, 2);', STAR = 'select * from orders;';

test('each text reads the tables of its own data source, and nobody copies a catalog or writes into it', async t => {
  const a = shop(A), b = shop(B), host = desk({ known: { a, b } }); t.after(host.dispose);
  const one = host.open('one', `${INSERT}\n${STAR}\nselect city from orders;`, 'a'), two = host.open('two', `${INSERT}\n${STAR}\nselect city from orders;`, 'b');
  assert.equal(host.analysis.consoleCatalog(one), a, 'the object itself'); assert.equal(host.analysis.consoleCatalog(two), b);
  assert.deepEqual([host.codes(one), host.codes(two)], [['sql.name.column city'], []]);
  assert.deepEqual([await host.hints(one), await host.hints(two)], [['id:', 'amount:'], ['code:', 'city:']]);
  assert.deepEqual([host.expanded(one), host.expanded(two)], ['id, amount', 'code, city']);
  // Each key asks again.
  for (let at = 0; at < 5; at++) { one.type(`${one.getText()} `); assert.equal(host.analysis.catalogOf(one), a); assert.equal(host.expanded(one), 'id, amount'); }
  assert.deepEqual(host.reads, [], 'without a session nothing is asked for');
  // A script that makes and changes tables is followed on objects of its own.
  one.type('create table boxes (id int);\nalter table orders add column city int;\nselect city from orders;\nselect id from boxes;\ndrop table orders;');
  assert.deepEqual(host.codes(one), []); assert.equal(host.analysis.consoleCatalog(one), a);
});

test('behind a start the tables come from the disk, once, and the console is checked when they are there', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-kept-consumers-')), before = desk({ disk: root }), a = shop(A), b = shop(B);
  t.after(() => fs.rmSync(root, { recursive: true, force: true })); await before.keep('a', a); await before.keep('b', b); before.dispose();
  const host = desk({ disk: root }), document = host.open('one', 'select city from orders;', 'a'), other = host.open('two', 'select city from orders;', 'b'); t.after(host.dispose);
  assert.equal(host.analysis.consoleCatalog(document), undefined); assert.deepEqual(host.codes(document), []);
  const asked = []; host.analysis.onDidChange(own => { if (own) asked.push(own.uri.toString()); });
  for (let turn = 0; turn < 200 && asked.length < 2; turn++) await new Promise(resolve => { setTimeout(resolve, 10); });
  assert.deepEqual(asked.sort(), ['one', 'two'], 'the lists and the hints are told as well');
  assert.deepEqual([host.codes(document), host.codes(other)], [['sql.name.column city'], []]);
  assert.deepEqual(host.analysis.consoleCatalog(document).tables[0].columns.map(({ name }) => name), ['id', 'amount']);
});

test('a source that was removed or is of another engine is read with nothing, and never with the one in front', async t => {
  const a = shop(A, { sqlMode: ['ORACLE'] }), host = desk({ known: { a } }); t.after(host.dispose);
  host.servers.a.schemas = { shop: ['orders'] }; await host.sources.connect(host.ids.a); await settle();
  const gone = host.open('gone', `${INSERT}\n${STAR}\nselect city from orders;`, 'cccccccc-0000-4000-8000-000000000000'), lite = host.open('lite', STAR, { profileId: 'lite', dialect: 'sqlite' }), changing = host.open('changing', STAR, { profileId: undefined });
  for (const document of [gone, lite, changing]) {
    assert.equal(host.analysis.consoleCatalog(document), undefined); assert.equal(host.expanded(document), undefined); assert.equal((await host.usages.underCaret())?.source.catalog, undefined);
    assert.equal(await host.template(document), undefined); assert.match(host.shown.at(-1), /Refresh the active schema/u);
  }
  assert.deepEqual([host.codes(gone), await host.hints(gone)], [[], []]);
  // A text without a data source has the one in front.
  host.state.metadata = a; const plain = host.open('plain', `${INSERT}\n${STAR}`); assert.equal(host.expanded(plain), 'id, amount'); assert.equal(host.analysis.consoleCatalog(gone), undefined);
  host.state.metadata = shop(A); assert.deepEqual(await host.hints(plain), ['id:', 'amount:']);
});

test('what is read of one data source leaves the texts of the others alone', async t => {
  const host = desk({ known: { a: shop(A), b: shop(B) } }); t.after(host.dispose);
  host.servers.a.schemas = { shop: [{ name: 'orders', columns: columns(['id', 'amount']) }] }; host.servers.b.schemas = { shop: [{ name: 'orders', columns: columns(['code', 'city']) }] };
  await host.sources.connect(host.ids.a); host.database.fire({ metadata: host.state.metadata, sourceId: host.ids.a, kind: 'connected' }); await settle();
  const one = host.open('one', 'select city from orders;', 'a'), two = host.open('two', 'select amount from orders;', 'b'), plain = host.open('plain', 'select city from orders;');
  assert.deepEqual([host.codes(one), host.codes(two), host.codes(plain)], [['sql.name.column city'], ['sql.name.column amount'], ['sql.name.column city']]);
  const told = []; host.analysis.onDidChange(own => { if (own) told.push(own.uri.toString()); });
  const quiet = () => { host.marked.length = 0; told.length = 0; };
  // B was read: neither the console of A nor the plain file, which has the source in front.
  quiet(); await host.keep('b', shop({ orders: ['code', 'amount'] })); await settle();
  assert.deepEqual([host.marked, told, host.codes(two)], [['two'], ['two'], []]);
  // A schema that nobody of them is in.
  quiet(); await host.keep('a', shop({ orders: ['city'] }, { database: 'other' })); await settle(); assert.deepEqual([host.marked, told], [[], []]);
  // A was refreshed: its console and the plain file, each of them once, whoever tells of it first.
  quiet(); host.servers.a.schemas.shop[0].columns = columns(['id', 'city']); await host.sources.refresh(host.ids.a); await settle();
  assert.deepEqual([[...host.marked].sort(), told, host.codes(one), host.codes(plain)], [['one', 'plain'], ['one'], [], []]);
  quiet(); host.database.fire({ metadata: host.state.metadata, epoch: host.state.epoch }); await settle(); assert.deepEqual(host.marked, ['plain'], 'the workbench says that the source in front was read');
  // B takes the place in front. The marks of the consoles stay all the time.
  quiet(); const kept = host.problems.get('two'); await host.sources.connect(host.ids.b); host.database.fire({ metadata: host.state.metadata, sourceId: host.ids.b, kind: 'connected' });
  assert.equal(host.problems.get('two'), kept); await settle();
  assert.equal(host.analysis.catalogOf(plain), host.sources.peek(host.ids.b)); assert.deepEqual(host.codes(plain), []); assert.ok(!host.marked.includes('one'), 'A holds the same as before');
  plain.type('select amount from orders;'); assert.deepEqual(host.codes(plain), ['sql.name.column amount']);
});

test('a session has the schema it is in: what was read of it last at once, and then what it sees itself', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 2e12 });
  const wait = async time => { t.mock.timers.tick(time); await settle(); }, host = desk({ known: { a: shop(A) } }), older = shop({ orders: ['id', 'note'] }, { database: 'archive' }); t.after(host.dispose);
  await host.keep('a', older); let answer; const sees = shop({ orders: ['id', 'note'], boxes: ['id'] }, { database: 'archive' });
  const home = { profileId: host.ids.a, database: 'archive', key: 'one', sees, gate: new Promise(resolve => { answer = resolve; }) }, document = host.open('one', `select note from orders;\nselect id from boxes;\n${STAR}`, home);
  assert.equal(host.analysis.consoleCatalog(document), older); assert.equal(host.expanded(document), 'id, note');
  assert.deepEqual(host.codes(document), ['sql.name.table boxes'], 'nothing was made in the session yet');
  await wait(400); assert.deepEqual(host.reads, ['one']); answer(); await settle();
  assert.equal(host.analysis.consoleCatalog(document), sees); assert.deepEqual(host.codes(document), []);
  document.type('select gone from orders;'); assert.deepEqual(host.codes(document), ['sql.name.column gone']);
  // A statement of the session changed a table: another key. The names stay known while it is read again, and what is not among them may be new.
  Object.assign(home, { key: 'two', sees: shop({ orders: ['id', 'gone'], boxes: ['id'] }, { database: 'archive' }) }); host.sessions.fire(); await settle();
  assert.equal(host.analysis.consoleCatalog(document), sees, 'and not what the store had before the session read'); assert.deepEqual(host.codes(document), []); await wait(400);
  assert.equal(host.analysis.consoleCatalog(document), home.sees); assert.equal(host.reads.length, 2);
  // Another console read the schema later: that is taken over, and not read once more. What is older is not.
  const newer = shop({ orders: ['id'] }, { database: 'archive' }); await host.keep('a', newer); await settle();
  assert.equal(host.analysis.consoleCatalog(document), newer); assert.deepEqual(host.codes(document), ['sql.name.column gone']);
  await host.keep('a', older); await settle(); assert.equal(host.analysis.consoleCatalog(document), newer); await wait(60000); assert.equal(host.reads.length, 2);
  // Changes from elsewhere are still looked for after two minutes, and at once when Database Explorer connects this source; not when it connects another one.
  document.type('select id from orders;'); await wait(61000); document.type('select id from orders; '); await wait(400); assert.equal(host.reads.length, 3);
  host.database.fire({ sourceId: host.ids.b, kind: 'connected' }); await wait(400); document.type('select id from orders;'); await wait(400); assert.equal(host.reads.length, 3);
  host.database.fire({ sourceId: host.ids.a, kind: 'connected' }); await wait(400); assert.equal(host.reads.length, 4);
  // The session ended: the console is one of its source again, in the schema that opens with it.
  home.database = undefined; host.sessions.fire(); assert.deepEqual(host.analysis.consoleCatalog(document).tables[0].columns.map(({ name }) => name), ['id', 'amount']);
});

test('the inspections hear that a catalog may lack what the session made', async t => {
  const given = {}; t.mock.method(require('../src/inspections/inspections-vscode'), 'inspectionsOf', () => ({ mode: () => 'database' }));
  t.mock.method(require('../src/inspections/sql-live'), 'createSqlLive', () => ({ look(document, source) { given[document.uri] = [source.catalog, source.isUnread]; return true; }, forget() {}, dispose() {} }));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 2e12 });
  const older = shop(A), sees = shop(B), host = desk({ known: { a: older }, own: { desktop: true, readOnlyOf: () => false } }), home = { profileId: host.ids.a, database: 'shop', key: 'one', sees }; t.after(host.dispose);
  host.open('one', STAR, home); host.open('two', STAR, 'a'); host.open('three', STAR, 'b');
  assert.deepEqual(given, { one: [older, false], two: [older, false], three: [undefined, true] });
  t.mock.timers.tick(400); await settle(); assert.deepEqual(given.one, [sees, false]);
  // A table was made in the session: no name is judged before its tables were read again.
  const next = home.sees = shop({ ...B, boxes: ['id'] }); home.key = 'two'; host.sessions.fire(); await settle(); assert.deepEqual(given.one, [sees, true]);
  t.mock.timers.tick(400); await settle(); assert.deepEqual(given.one, [next, false]);
  // Another schema is no change of this one.
  const archive = shop({ boxes: ['id'] }, { database: 'archive' }); await host.keep('a', archive); Object.assign(home, { key: 'three', database: 'archive' }); host.sessions.fire(); await settle(); assert.deepEqual(given.one, [archive, false]);
});

test('Format reads a text by the rules of its own data source', async t => {
  const text = "select 'a\\', b from orders; -- '", host = desk({ known: { a: shop(A, { dialect: 'mysql', sqlMode: ['ORACLE'] }), b: shop(B, { sqlMode: ['NO_BACKSLASH_ESCAPES'] }) } }); t.after(host.dispose);
  // Where a backslash is a character as any other the text ends behind it, and b is a column.
  const byB = await host.formatted(host.open('two', text, 'b')); assert.equal(byB, "select 'a\\', b\nfrom orders; -- '");
  assert.equal(await host.formatted(host.open('one', text, 'a')), undefined, 'and here all of it is one text');
  // Such a source in front does not matter to the console of another one, nor to that of another engine.
  host.servers.a.schemas = { shop: ['orders'] }; await host.sources.connect(host.ids.a); await settle(); const { metadata } = host.state;
  host.state.metadata = freeze({ ...metadata, sqlMode: ['ORACLE', 'NO_BACKSLASH_ESCAPES'] }); assert.equal(host.sources.peek(host.ids.a), host.state.metadata);
  assert.equal(await host.formatted(host.open('three', text, 'b')), byB);
  assert.equal(await host.formatted(host.open('lite', 'select "id", \'a\\\' from orders', { profileId: 'lite', dialect: 'sqlite' })), 'select "id", \'a\\\'\nfrom orders', 'the names and texts of standard SQL');
  assert.equal(await host.formatted(host.open('gone', 'select id,amount from orders', 'cccccccc-0000-4000-8000-000000000000')), 'select id, amount\nfrom orders'); assert.equal(await host.formatted(host.open('gone', text, 'cccccccc-0000-4000-8000-000000000000')), undefined);
  assert.equal(await host.formatted(host.open('plain', text)), byB, 'a text without a source has the rules of the one in front');
});

test('Format knows the rules of a source behind a start, and those of its server where only that was asked', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-kept-format-')), before = desk({ disk: root }), text = "select 'a\\', b from orders; -- '"; t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  await before.keep('b', shop(B, { sqlMode: ['NO_BACKSLASH_ESCAPES'] })); before.dispose();
  const host = desk({ disk: root }); t.after(host.dispose); assert.match(await host.formatted(host.open('two', text, 'b')), /'a\\', b\n/u);
  // The command of the menu, in a window that has not read the source yet.
  const next = desk({ disk: root, own: { catalogSnapshot: () => null } }); t.after(next.dispose); const editor = next.vscode.window.activeTextEditor = editorOf(next.open('two', text, 'b')); const written = [];
  editor.edit = async change => { change({ replace: ({ start }, words) => { written.push([start.offset, words]); } }); return true; }; await next.vscode.run('rocketbrain.sql.format'); assert.deepEqual(written, [[text.indexOf(' from'), '\n']]);
  const only = desk(); t.after(only.dispose); await only.contents.putHead(only.place('a'), { dialect: 'mariadb', sqlMode: ['NO_BACKSLASH_ESCAPES'], names: ['shop'] }); assert.match(await only.formatted(only.open('one', text, 'a')), /'a\\', b\n/u);
  const documents = createDocumentCatalogs({ sources: only.sources, editorSource: only.api.editorSource, isOwn: only.api.isProfileSql }); t.after(documents.dispose);
  assert.deepEqual(documents.rulesOf(only.open('two', STAR, 'b')), { dialect: undefined, sqlMode: undefined }); only.rows.find(row => row.id === only.ids.b).profile.provider = 'mariadb';
  assert.equal(documents.rulesOf(only.open('three', STAR, 'b')).dialect, 'mariadb', 'what the saved profile says');
});

test('a template offers the tables of the data source of the console', async t => {
  const host = desk({ known: { a: shop(A), b: shop(B) } }); t.after(host.dispose);
  assert.equal(await host.template(host.open('two', '', 'b')), 'SELECT `code`, `city`\nFROM `shop`.`orders`\nLIMIT ${1:100};'); assert.deepEqual(host.picked.at(-1), ['Template Table', ['orders', 'places']]);
  assert.equal(await host.template(host.open('one', '', 'a')), 'SELECT `id`, `amount`\nFROM `shop`.`orders`\nLIMIT ${1:100};'); assert.deepEqual(host.picked.at(-1), ['Template Table', ['orders']]); assert.deepEqual(host.shown, []);
});

test('Find Usages names the column of the data source of the text', async t => {
  const host = desk({ known: { a: shop(A), b: shop(B) } }); t.after(host.dispose);
  const at = async (document, word) => { const editor = host.vscode.window.activeTextEditor = editorOf(document); editor.selection.active = { offset: document.getText().indexOf(word) + 1 }; return host.usages.underCaret(); };
  const one = await at(host.open('one', 'select amount from orders;', 'a'), 'amount'), two = await at(host.open('two', 'select city from orders;', 'b'), 'city');
  assert.deepEqual([one.target.kind, one.target.table, one.source.id, one.source.catalog], ['column', 'orders', host.ids.a, host.sources.peek(host.ids.a)]); assert.deepEqual([two.target.name, two.source.catalog], ['city', host.sources.peek(host.ids.b)]);
  assert.deepEqual(host.reads, []);
  const kept = host.open('kept', 'select amount from orders;', { profileId: host.ids.a, key: 'kept', fails: true }); assert.equal((await at(kept, 'orders')).source.catalog, one.source.catalog); assert.deepEqual(host.reads, []);
  // A session is asked itself, once. Where it does not answer it is what was read last.
  const sees = shop({ boxes: ['id'] }, { database: 'archive' }), home = { profileId: host.ids.a, database: 'archive', key: 'one', sees }, own = host.open('three', 'select id from boxes;', home);
  assert.equal((await at(own, 'boxes')).source.catalog, sees); await at(own, 'id'); assert.deepEqual(host.reads, ['three']);
  await host.keep('a', shop({ boxes: ['size'] }, { database: 'archive' })); Object.assign(home, { key: 'two', fails: true }); assert.equal((await at(own, 'boxes')).source.catalog, host.sources.peek(host.ids.a, 'archive'));
  // A text without a source is read with the one in front.
  host.servers.b.schemas = { shop: ['orders'] }; await host.sources.connect(host.ids.b); const plain = await at(host.open('plain', STAR), 'orders'); assert.equal(plain.source.catalog, host.state.metadata); assert.equal(plain.source.name, 'B');
});

test('who shows a text hears of its own data source and schema alone, once for all that happens at once', async () => {
  const { sources, ids } = fakeSources(), homes = { one: { profileId: ids.a }, other: { profileId: ids.a, database: 'archive' }, two: { profileId: ids.b }, gone: { profileId: 'gone' }, plain: undefined }, told = [];
  const documents = createDocumentCatalogs({ sources, editorSource: uri => homes[uri] }), meant = isMeant => Object.keys(homes).filter(uri => isMeant({ uri }));
  documents.onDidChange(({ isMeant, isFront }) => { told.push([meant(isMeant), isFront]); }); const taken = () => told.splice(0);
  await sources.connect(ids.a); await settle(); assert.deepEqual(taken(), [[['one', 'other', 'plain'], true]], 'the connection, its front and its schema');
  await sources.refresh(ids.a, { schemas: ['shop'] }); await settle(); const [[own, isFront], ...more] = taken(); assert.deepEqual([own, isFront, more], [['one', 'plain'], true, []]);
  await sources.setShown(ids.a, ['shop']); await settle(); assert.deepEqual(taken(), [], 'a row of the tree');
  await sources.connect(ids.b); await settle(); assert.deepEqual(taken(), [[['one', 'other', 'two', 'plain'], true]]); documents.dispose(); await sources.detach(ids.b); await settle(); assert.deepEqual(taken(), []);
});

test('metadata without a data source is copied once for each state of the database', () => {
  let copies = 0; const changed = new Emitter(), { sources } = fakeSources(), documents = createDocumentCatalogs({ sources, catalogSnapshot: () => { copies++; return { copies }; }, onDidChangeDatabase: changed.event });
  const plain = { uri: { toString: () => 'plain' } }; assert.equal(documents.peek(plain), documents.front()); assert.deepEqual(documents.front(), { copies: 1 }); changed.fire(); assert.deepEqual([documents.front(), documents.peek(plain)], [{ copies: 2 }, { copies: 2 }]);
  documents.dispose(); assert.equal(changed.listeners.size, 0);
});
