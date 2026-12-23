'use strict';

// The actions of Alt+Enter in SQL files and consoles (src/db/sql-intentions-vscode.js), and the checks of a data source's console
// (src/db/sql-vscode.js) with the catalog of its own session.

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs'), path = require('node:path');
const { registerSqlIntentions } = require('../src/db/sql-intentions-vscode');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');

const people = { name: 'people', kind: 'table', columns: [{ name: 'id', type: 'bigint', nullable: false }, { name: 'city', type: 'varchar(20)', nullable: true }] };
const orders = { name: 'orders', kind: 'table', columns: [{ name: 'id', type: 'bigint', nullable: false }, { name: 'city', type: 'varchar(20)', nullable: true }] };
const catalog = { database: 'shop', dialect: 'mysql', serverVersion: '8.4.0', sqlMode: [], semanticContextObserved: true, coverage: { tables: 'loaded', columns: 'loaded' }, tables: [people, orders], views: [] };

function editor({ language = 'sql', text = '', trusted = true } = {}) {
  class Emitter { listeners = new Set(); event = run => { this.listeners.add(run); return { dispose: () => this.listeners.delete(run) }; }; fire(value) { for (const run of [...this.listeners]) run(value); } dispose() { } }
  class Plain { constructor(...values) { Object.assign(this, values); } }
  const document = { uri: { scheme: 'file', fsPath: 'D:/a.sql', toString: () => 'file:///a.sql' }, languageId: language, version: 1, isClosed: false, text, getText() { return this.text; },
    positionAt: offset => ({ offset }), offsetAt: position => position.offset };
  const commands = new Map(), applied = [], ran = [], problems = new Map(), events = { change: new Emitter(), close: new Emitter(), open: new Emitter() };
  let provider, kind; const nothing = () => ({ dispose() { } });
  const vscode = {
    EventEmitter: Emitter, CodeActionKind: { RefactorRewrite: 'refactor.rewrite' }, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    CodeAction: class { constructor(title, own) { Object.assign(this, { title, kind: own }); } }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    TextEdit: class { constructor(range, newText) { Object.assign(this, { range, newText }); } }, SnippetString: class { constructor(value) { this.value = value; } }, SnippetTextEdit: class { constructor(range, snippet) { Object.assign(this, { range, snippet }); } },
    WorkspaceEdit: class { entries = []; set(uri, edits) { this.entries.push([uri, edits]); } }, CompletionItem: Plain, MarkdownString: Plain, Hover: Plain, Location: Plain, CompletionItemKind: {},
    workspace: { isTrusted: trusted, textDocuments: [document], applyEdit: async change => { applied.push(change); return true; }, getConfiguration: () => ({ get: (_key, fallback) => fallback }),
      onDidChangeTextDocument: events.change.event, onDidCloseTextDocument: events.close.event, onDidOpenTextDocument: events.open.event, onDidChangeConfiguration: nothing },
    window: { activeTextEditor: { document }, showQuickPick: async (items, options) => { ran.push(options.title); return items[1]; } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, request) => { if (id !== 'rocketbrain.desktop.newListPopup') { ran.push(id); return undefined; } ran.push(request.title, request.rows.map(row => row.label)); return request.rows[1].id; } },
    languages: new Proxy({ createDiagnosticCollection: () => ({ set: (uri, list) => problems.set(uri.toString(), list), delete: uri => problems.delete(uri.toString()), clear: () => problems.clear(), dispose() { } }),
      registerCodeActionsProvider: (selector, own, options) => { provider = own; kind = options.providedCodeActionKinds[0]; return { dispose() { } }; } }, { get: (target, key) => target[key] ?? nothing }),
  };
  const type = next => { document.text = next; document.version++; events.change.fire({ document }); };
  const problemsNow = () => (problems.get('file:///a.sql') ?? []).map(item => item.code);
  return { vscode, document, commands, applied, ran, events, type, problems: problemsNow, kind: () => kind,
    actions: (marked, context) => { const caret = marked.indexOf('|'); document.text = marked.replace('|', ''); document.version++; const at = { offset: caret }; return provider.provideCodeActions(document, { start: at, end: at, isEmpty: true }, context ?? {}); } };
}
// What an edit does, as plain text with the marks of the snippet.
const plain = action => action.edit.entries[0][1].map(item => [item.range.start.offset, item.range.end.offset, item.newText ?? item.snippet.value]);

test('the actions of a file use the active data source; names that can be typed over are linked', () => {
  const host = editor(), own = registerSqlIntentions(host.vscode, { database: { catalogSnapshot: () => catalog, isProfileSql: () => false, canRunSql: () => true } });
  const list = host.actions('select * from peo|ple where people.id = 1;');
  assert.deepEqual(list.map(action => action.title), ['Qualify identifier', 'Quote identifier', 'Run query in console', 'Convert to subquery', 'Introduce table alias']);
  assert.ok(list.every(action => action.kind === 'refactor.rewrite' && action.kind === host.kind()), 'one kind, or the list of Code OSS loses the order');
  assert.deepEqual([plain(list[0]), plain(list[1])], [[[14, 14, 'shop.']], [[14, 20, '`people`']]]);
  const alias = plain(list.at(-1));
  assert.deepEqual(alias, [[20, 20, ' ${1:p}'], [27, 33, '${1:p}']]);
  assert.ok(list.at(-1).edit.entries[0][1].every(item => item.keepWhitespace), 'the snippet must not shift the lines');
  assert.deepEqual(list[2].command, { command: 'rocketbrain.runQuery', title: 'Run query in console' });
  assert.deepEqual(plain(host.actions("select 'a$|}b';").find(action => action.title === 'Split string literal')), [[7, 13, "CONCAT('a\\$', $0, '\\}b')"]]);
  assert.deepEqual(host.actions('select na|me;', { only: { contains: () => false } }), []);
  own.dispose(); assert.equal(host.commands.size, 0);
});

test('the catalog of the active data source is copied once for each of its states, not at each caret move', () => {
  const host = editor(), changed = new host.vscode.EventEmitter(); let copies = 0, now = catalog;
  const own = registerSqlIntentions(host.vscode, { database: { catalogSnapshot: () => { copies++; return structuredClone(now); }, onDidChangeDatabase: changed.event, isProfileSql: () => false, canRunSql: () => true } });
  const expanded = () => plain(host.actions('select |* from people;').find(action => action.title === 'Expand column list'))[0][2];
  for (let at = 0; at < 5; at++) assert.equal(expanded(), 'id, city');
  assert.equal(copies, 1);
  now = { ...catalog, tables: [{ ...people, columns: [...people.columns, { name: 'street', type: 'text' }] }] }; changed.fire();
  assert.deepEqual([expanded(), expanded(), copies], ['id, city, street', 'id, city, street', 2]);
  own.dispose(); assert.equal(changed.listeners.size, 0);
});

test('a console uses the catalog of its session; a text of another database its own rules', () => {
  const host = editor(), asked = [];
  registerSqlIntentions(host.vscode, { database: { catalogSnapshot: () => assert.fail('not this one'), isProfileSql: () => true, canRunSql: () => true }, consoleCatalog: document => { asked.push(document); return catalog; }, readOnly: document => document.text.includes('locked') });
  assert.deepEqual(plain(host.actions('select |* from people;').find(action => action.title === 'Expand column list')), [[7, 8, 'id, city']]);
  assert.equal(asked[0], host.document);
  assert.deepEqual(host.actions('select na|me from locked;'), []);
  const sqlite = editor({ language: 'rocketbrain-sqlite' });
  registerSqlIntentions(sqlite.vscode, { database: { catalogSnapshot: () => assert.fail('not this one') } });
  const list = sqlite.actions('select na|me from people;');
  assert.deepEqual(plain(list[0]).concat(list.map(action => action.command?.command).filter(Boolean)), [[7, 11, '"name"'], 'rocketbrain.sqlite.run']);
  // A SQLite console knows the tables of the open snapshot: a column of two of them can be qualified.
  const snapshot = editor({ language: 'rocketbrain-sqlite' });
  registerSqlIntentions(snapshot.vscode, { database: { catalogSnapshot: () => assert.fail('not this one') }, sqliteCatalog: () => ({ dialect: 'sqlite', database: 'main',
    tables: [{ name: 'actor', schema: 'main', columns: [{ name: 'actor_id' }, { name: 'name' }] }, { name: 'film_actor', schema: 'main', columns: [{ name: 'actor_id' }, { name: 'film_id' }] }] }) });
  assert.ok(snapshot.actions('select actor|_id from actor, film_actor;').some(action => action.title === 'Qualify identifier'));
  assert.ok(!sqlite.actions('select actor|_id from actor, film_actor;').some(action => action.title === 'Qualify identifier'));
  const oracle = editor();
  registerSqlIntentions(oracle.vscode, { database: { catalogSnapshot: () => assert.fail('not this one') }, consoleDialect: () => 'oracle' });
  assert.deepEqual(plain(oracle.actions('select na|me from people;')[0]), [[7, 11, '"NAME"']]);
});

test('the list of tables, the previews and a text that changed in between', async () => {
  const host = editor(), sent = [];
  registerSqlIntentions(host.vscode, { database: { catalogSnapshot: () => catalog, isProfileSql: () => false, canRunSql: () => true, runSqlText: async (document, sql) => { sent.push([document, sql]); return 7; } } });
  const run = action => host.commands.get(action.command.command)(...action.command.arguments);
  const qualify = host.actions('select ci|ty from people p, orders;').find(action => action.title === 'Qualify identifier');
  assert.equal(qualify.edit, undefined);
  assert.equal(await run(qualify), true);
  assert.deepEqual(host.ran, ['Qualify With…', ['p', 'orders']]);
  assert.deepEqual(plain({ edit: host.applied[0] }), [[7, 7, 'orders.']]);
  const preview = host.actions('delete from peo|ple where id = 1;').find(action => action.title === 'Preview delete');
  assert.equal(await run(preview), 7);
  assert.deepEqual(sent, [[host.document, 'select people.id, people.city from people where id = 1']]);
  host.type('delete from people;');
  assert.equal(await run(preview), false);
  assert.equal(await run(qualify), false);
  assert.deepEqual([sent.length, host.applied.length], [1, 1]);
});

test('the rows of Edit > Refactor work on the caret and say when there is nothing to do', async () => {
  const host = editor(), said = [], outside = host.vscode.commands.executeCommand;
  host.vscode.commands.executeCommand = async (id, ...args) => host.commands.has(id) ? host.commands.get(id)(...args) : outside(id, ...args);
  host.vscode.window.setStatusBarMessage = text => { said.push(text); };
  host.vscode.window.activeTextEditor.selection = { active: { offset: 8 } };
  registerSqlIntentions(host.vscode, { database: { catalogSnapshot: () => catalog, isProfileSql: () => false, canRunSql: () => true } });
  const refactor = (marked, name) => { host.actions(marked); host.vscode.window.activeTextEditor.selection.active.offset = marked.indexOf('|'); return host.commands.get('rocketbrain.sql.refactorAtCaret')(name); };
  assert.equal(await refactor('select |* from people;', 'Expand Column List'), true);
  assert.equal(await refactor('select id from people where id |= 1;', 'Flip Expression'), true);
  assert.deepEqual(host.applied.map(edit => plain({ edit })), [[[7, 8, 'id, city']], [[28, 30, '1'], [33, 34, 'id']]]);
  assert.equal(await refactor('select ci|ty from people p, orders;', 'Qualify Identifier'), true);
  assert.deepEqual(host.ran, ['Qualify With…', ['p', 'orders']], 'a column of two tables asks for its table');
  assert.equal(await refactor('select 1|;', 'Expand Column List'), false);
  assert.deepEqual(said, ['Expand Column List: nothing at the caret to change.']);
});

// DataGrip 2026.3 has Qualify Identifier, Quote Identifier, Convert to Subquery and the other SQL rows of Edit > Refactor on only where
// they change something at the caret (docs/desktop-04770-refactor-rows.md).
test('the rows of Edit > Refactor are on only where they change something at the caret', async () => {
  const line = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8').split('\n').find(text => text.startsWith('export const datagripMainMenuSpec'));
  const refactor = JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1)).find(menu => menu.title === 'Edit').items.find(row => row.t === 'Refactor').s;
  const refactorRows = refactor.filter(row => row !== '-' && /refactorRows/u.test(row.e ?? ''));
  assert.equal(refactor.find(row => row.t === 'Rename…').e, 'editorHasRenameProvider && !editorReadonly && (editorLangId != sql || rocketbrain.sql.canRenameAtCaret)');
  const host = editor(), shown = [], moved = new Set(), outside = host.vscode.commands.executeCommand;
  host.vscode.commands.executeCommand = async (id, ...args) => id === 'setContext' ? shown.push(args) : outside(id, ...args);
  host.vscode.window.onDidChangeTextEditorSelection = run => { moved.add(run); return { dispose: () => moved.delete(run) }; };
  host.vscode.window.onDidChangeActiveTextEditor = () => ({ dispose() { } });
  const active = host.vscode.window.activeTextEditor; active.selection = { active: { offset: 0 } };
  const api = registerSqlIntentions(host.vscode, { database: { catalogSnapshot: () => catalog, isProfileSql: () => false, canRunSql: () => true } });
  const rows = async marked => {
    host.document.text = marked.replace('|', ''); host.document.version++; active.selection = { active: { offset: marked.indexOf('|') } };
    for (const run of moved) run();
    await new Promise(resolve => { setTimeout(resolve, 150); });
    const [key, value] = shown.at(-1); assert.equal(key, 'rocketbrain.sql.refactorRows');
    return refactorRows.filter(row => new RegExp(row.e.match(/^rocketbrain\.sql\.refactorRows =~ \/(.+)\/$/u)[1], 'u').test(value)).map(row => row.t);
  };
  try {
    assert.deepEqual(refactorRows.map(row => row.t), ['Expand Column List', 'Convert to Subquery', 'Qualify Identifier', 'Unqualify Identifier', 'Quote Identifier', 'Unquote Identifier', 'Flip Expression']);
    assert.deepEqual(await rows('select ci|ty from people;'), ['Convert to Subquery', 'Qualify Identifier', 'Quote Identifier']);
    assert.deepEqual(await rows('select p.ci|ty from people p;'), ['Convert to Subquery', 'Unqualify Identifier', 'Quote Identifier']);
    assert.deepEqual(await rows('select |* from people;'), ['Expand Column List', 'Convert to Subquery']);
    assert.deepEqual(await rows('select id from people where id |= 1;'), ['Convert to Subquery', 'Flip Expression']);
    assert.deepEqual(await rows('sel|ect id from people;'), ['Convert to Subquery']);
    assert.deepEqual(await rows('select 1|2;'), ['Convert to Subquery']);
    assert.deepEqual(await rows('|'), []);
  } finally { api.dispose(); }
});

test('nothing runs from a folder that is not trusted, or without a console to run in', () => {
  const titles = options => { const host = editor(options); registerSqlIntentions(host.vscode, { database: { catalogSnapshot: () => catalog, isProfileSql: () => false, canRunSql: () => options.run !== false } }); return host.actions('delete from peo|ple where id = 1;').map(action => action.title); };
  assert.deepEqual(titles({}), ['Qualify identifier', 'Quote identifier', 'Preview delete', 'Run query in console']);
  assert.deepEqual(titles({ trusted: false }), ['Qualify identifier', 'Quote identifier']);
  assert.deepEqual(titles({ run: false }), ['Qualify identifier', 'Quote identifier', 'Run query in console']);
});

const settle = () => new Promise(resolve => { setImmediate(resolve); });
test('a console of a data source is checked with the tables of its own session', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = editor({ text: 'select missing from people;\ndelete from people;' }), sessions = new host.vscode.EventEmitter(), reads = [];
  let key = 'one', answer = async () => catalog;
  const api = registerSQLAnalysis({}, host.vscode, { catalog: async () => assert.fail('the active data source is not asked'), catalogSnapshot: () => null, isProfileConsole: () => true, onDidChangeProfileSessions: sessions.event,
    profileCatalog: { key: () => key, read: document => { reads.push(document); return answer(); } } });
  const wait = async time => { t.mock.timers.tick(time); await settle(); await settle(); };
  assert.equal(api.analyzeDocument(host.document).state, 'disabled', 'navigation and completion keep their own way in a console');
  assert.deepEqual(host.problems(), ['sql.dml.noWhere'], 'what needs no tables is there at once');
  assert.equal(api.consoleCatalog(host.document), undefined);
  await wait(400);
  assert.equal(reads.length, 1);
  assert.deepEqual(host.problems(), ['sql.dml.noWhere', 'sql.name.column']);
  assert.equal(api.consoleCatalog(host.document), catalog);
  host.type('select id from people;'); await wait(400);
  assert.deepEqual([host.problems(), reads.length], [[], 1]);
  // A table made in the console: the old list is dropped and read again.
  host.type('select id from notes;');
  assert.deepEqual(host.problems(), ['sql.name.table']);
  key = 'two'; answer = async () => ({ ...catalog, tables: [...catalog.tables, { ...people, name: 'notes' }] });
  sessions.fire(); host.type('select id from notes; '); await wait(400);
  assert.deepEqual([host.problems(), reads.length], [[], 2]);
  // Changes made elsewhere are seen after two minutes, and a failed read does not lose the list.
  answer = async () => { throw Error('busy'); };
  t.mock.timers.tick(120001); host.type('select city from notes;'); await wait(400);
  assert.deepEqual([host.problems(), reads.length], [[], 3]);
  host.type('select city from notes; '); await wait(400);
  assert.equal(reads.length, 3, 'not asked again at once');
  key = undefined; sessions.fire(); host.type('select city from nowhere;'); await wait(400);
  assert.deepEqual([host.problems(), reads.length], [[], 3], 'a closed session has no tables to compare with');
  api.dispose();
});

test('a closed console is forgotten, also when its tables arrive late', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = editor({ text: 'select missing from people;' }); let finish;
  const api = registerSQLAnalysis({}, host.vscode, { catalogSnapshot: () => null, isProfileConsole: () => true, profileCatalog: { key: () => 'one', read: () => new Promise(resolve => { finish = resolve; }) } });
  host.events.open.fire(host.document); t.mock.timers.tick(400); await settle();
  host.document.isClosed = true; host.events.close.fire(host.document);
  finish(catalog); await settle(); await settle();
  assert.deepEqual(host.problems(), []);
  api.dispose();
});
