'use strict';

// What the SQL editor reads from the server, from a client program and from its own text while somebody types, rests the pointer on a name or
// moves the caret (src/db/sql-vscode.js, sql-inlay-hints-vscode.js, sql-editing-vscode.js, kept-server-answers.js). The real features
// run here; the server is a stand-in that counts what it is asked. No database is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../src/db/sql-analysis');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { registerSqlInlayHints } = require('../src/db/sql-inlay-hints-vscode');
const { registerSqlEditing } = require('../src/db/sql-editing-vscode');
const { keptJoinCatalog, keptConsoleTypes } = require('../src/db/kept-server-answers');

const column = (name, more) => ({ name, type: 'int', nullable: false, extra: '', ...more }), table = (name, ...columns) => ({ name, kind: 'table', columns: columns.map((item, at) => ({ ...item, ordinal: at + 1 })) });
const shelf = table('shelf', column('id'), column('room_id')), room = table('room', column('id'), column('title'));
const catalog = { database: 'library', dialect: 'mysql', serverVersion: '8.4.0', scope: 'database', visibility: 'current-account', sqlMode: [], semanticContextObserved: true, tableNameCaseSensitive: false,
  coverage: { tables: 'loaded', columns: 'loaded' }, tables: [shelf, room], views: [], revision: 1 };
const withTable = (base, name, ...names) => ({ ...base, tables: [...base.tables, table(name, ...names.map(item => column(item)))] });
const settle = async () => { for (let at = 0; at < 6; at++) await new Promise(resolve => { setImmediate(resolve); }); };

class Emitter {
  listeners = new Set();
  event = run => { this.listeners.add(run); return { dispose: () => this.listeners.delete(run) }; };
  fire(value) { for (const run of [...this.listeners]) run(value); }
  dispose() { this.listeners.clear(); }
}
function editor() {
  const on = { edited: new Emitter(), opened: new Emitter(), closed: new Emitter(), settings: new Emitter(), active: new Emitter() }, documents = [], problems = new Map(), commands = new Map(), found = {}, applied = [];
  const nothing = { dispose() {} }, plain = class { constructor(...values) { this.values = values; } };
  const provider = name => (_selector, own) => { found[name] = own; return nothing; };
  const vscode = {
    EventEmitter: Emitter, CompletionItem: plain, Location: plain, Hover: class { constructor(contents) { this.contents = contents; } }, MarkdownString: class { value = ''; appendText(text) { this.value += text; return this; } },
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } }, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } }, CodeActionKind: { QuickFix: 'quickfix' }, CompletionItemKind: {}, TextEdit: plain,
    WorkspaceEdit: class { changes = []; insert(_uri, at, text) { this.changes.push([at.offset, text]); } replace(_uri, range, text) { this.changes.push([range.start.offset, range.end.offset, text]); } },
    InlayHint: class { constructor(position, label) { Object.assign(this, { position, label }); } }, InlayHintKind: { Parameter: 2 },
    window: { activeTextEditor: undefined, onDidChangeActiveTextEditor: on.active.event, showErrorMessage: async message => assert.fail(message) },
    workspace: { isTrusted: true, textDocuments: documents, getConfiguration: () => ({ get: (_key, fallback) => fallback }), applyEdit: async edit => { applied.push(...edit.changes); return true; },
      onDidChangeTextDocument: on.edited.event, onDidOpenTextDocument: on.opened.event, onDidCloseTextDocument: on.closed.event, onDidChangeConfiguration: on.settings.event },
    commands: { registerCommand(id, run) { commands.set(id, run); return nothing; } },
    languages: new Proxy({ createDiagnosticCollection: () => ({ set: (uri, list) => problems.set(uri.toString(), list), delete: uri => problems.delete(uri.toString()), clear: () => problems.clear(), dispose() {} }),
      registerHoverProvider: provider('hover'), registerDefinitionProvider: provider('definition'), registerInlayHintsProvider: provider('hints'), registerCodeActionsProvider: provider('actions') }, { get: (target, key) => target[key] ?? (() => nothing) })
  };
  return { vscode, on, found, commands, applied,
    open(name, text) {
      const document = { uri: { scheme: 'untitled', toString: () => name }, languageId: 'sql', version: 1, isClosed: false, getText: () => text, positionAt: offset => ({ offset }), offsetAt: position => position.offset,
        type(next) { text = next; document.version++; on.edited.fire({ document }); }, close() { document.isClosed = true; documents.splice(documents.indexOf(document), 1); on.closed.fire(document); },
        problems: () => (problems.get(name) ?? []).map(item => [item.code, item.message, item.range.start.offset, item.range.end.offset]) };
      documents.push(document); vscode.window.activeTextEditor = { document }; on.opened.fire(document);
      return document;
    } };
}

/** The consoles of a data source as the workbench shows them: each read of a schema and each question to a session is counted. */
function consoles(own = {}) {
  const host = editor(), sessions = new Emitter(), database = new Emitter(), asked = { checks: 0, types: [], context: 0, copies: 0 };
  const server = { key: 'one', catalog, mode: [], resolves: 'Playground', isBusy: false, fails: false, gate: undefined };
  // What holds the session of a console is told by the list of the sessions, as the end of it is.
  async function hold(work) { if (server.isBusy) throw Error('A statement runs.'); server.isBusy = true; sessions.fire(); try { await server.gate; return work(); } finally { server.isBusy = false; sessions.fire(); } }
  const assertCurrent = () => { if (server.isBusy) throw Error('A statement runs.'); };
  const frame = schema => hold(() => {
    asked.types.push(schema ?? 'its own'); const { mode } = server;
    return { catalog: { ...server.catalog, ...schema && { database: schema }, sqlMode: mode }, assertCurrent, revalidate: () => hold(() => { asked.context++; if (server.mode !== mode) throw Error('The SQL mode changed.'); return true; }) };
  });
  const options = { catalogSnapshot: () => null, isProfileConsole: () => true, isManagedSql: () => true, managedResolveMode: () => server.resolves, onDidChangeDatabase: database.event, onDidChangeProfileSessions: sessions.event,
    profileCatalog: { key: document => typeof server.key === 'function' ? server.key(document) : server.key, async read() { asked.checks++; await server.gate; if (server.fails) throw Error('No answer.'); return server.catalog; } },
    captureProfileSqlTypeCatalog: () => frame(), captureManagedSqlResolveCatalog: (_document, schema) => frame(schema), ...own };
  const analysis = registerSQLAnalysis({}, host.vscode, options);
  return { ...host, analysis, sessions, database, server, asked,
    /** A statement runs in a console; meanwhile the session is busy. */
    run(change = {}) { server.isBusy = true; sessions.fire(); Object.assign(server, change, { isBusy: false }); sessions.fire(); },
    hover: async (document, word) => (await host.found.hover.provideHover(document, { offset: document.getText().indexOf(word) + 1 }))?.contents.value,
    hints: async document => (await host.found.hints.provideInlayHints(document, undefined, {})).map(item => item.label) };
}

test('documentation and declarations in a console read its schema once, and anew after what may have changed it', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const host = consoles(), document = host.open('a', 'select s.room_id from shelf s'), first = await host.hover(document, 'room_id');
  assert.match(first, /library\.shelf\.room_id/);
  for (let at = 0; at < 20; at++) {
    document.type(`select s.room_id, ${at} from shelf s`);
    assert.equal(await host.hover(document, 'room_id'), first);
    assert.equal((await host.found.definition.provideDefinition(document, { offset: 7 }, {})).length, 1, 'the alias of the statement');
  }
  assert.deepEqual([host.asked.types.length, host.asked.context], [1, 0]);
  // A statement ran: it may have set the SQL mode or a role, which is all the server is asked for.
  host.run();
  for (let at = 0; at < 5; at++) assert.equal(await host.hover(document, 'room_id'), first);
  assert.deepEqual([host.asked.types.length, host.asked.context], [1, 1]);
  host.run({ mode: ['ANSI_QUOTES'] });
  await host.hover(document, 'room_id');
  assert.deepEqual([host.asked.types.length, host.asked.context], [2, 2], 'another mode, another reading of the text');
  // A table was changed in the console, the source was refreshed, or two minutes went by.
  host.run({ key: 'two', catalog: { ...catalog, tables: [{ ...shelf, columns: [column('id'), column('room_id', { type: 'bigint' })] }, room] } });
  assert.match(await host.hover(document, 'room_id'), /bigint/);
  assert.equal(host.asked.types.length, 3);
  host.database.fire({}); await host.hover(document, 'room_id');
  assert.equal(host.asked.types.length, 4);
  t.mock.timers.tick(119000); await host.hover(document, 'room_id');
  assert.equal(host.asked.types.length, 4);
  t.mock.timers.tick(1001); await host.hover(document, 'room_id');
  assert.equal(host.asked.types.length, 5);
  document.close(); await host.hover(host.open('a', 'select s.room_id from shelf s'), 'room_id');
  assert.equal(host.asked.types.length, 6, 'a closed console is forgotten');
  // Without a session of its own there is nothing that tells of a change.
  host.server.key = undefined;
  const other = host.open('b', 'select s.room_id from shelf s');
  await host.hover(other, 'room_id'); await host.hover(other, 'room_id');
  assert.equal(host.asked.types.length, 8);
  host.analysis.dispose();
});

test('while a statement runs a console shows no documentation, and what was read is used again behind it', async () => {
  const host = consoles(), document = host.open('a', 'select s.room_id from shelf s');
  await host.hover(document, 'room_id');
  host.server.isBusy = true; host.sessions.fire();
  await assert.rejects(host.hover(document, 'room_id'), /A statement runs/);
  host.server.isBusy = false; host.sessions.fire();
  assert.match(await host.hover(document, 'room_id'), /room_id/);
  assert.deepEqual([host.asked.types.length, host.asked.context], [1, 1]);
  host.analysis.dispose();
});

test('two schemas of one console are asked about once each after a statement', async () => {
  const host = consoles(), document = host.open('a', 'use archive;\nselect s.room_id from shelf s');
  host.server.resolves = 'Script';
  const first = await host.hover(document, 'room_id');
  assert.match(first, /archive\.shelf\.room_id/);
  assert.deepEqual(host.asked.types, ['its own', 'archive']);
  host.run();
  for (let at = 0; at < 5; at++) assert.equal(await host.hover(document, 'room_id'), first);
  assert.deepEqual([host.asked.types.length, host.asked.context], [2, 2]);
  // Those who ask at the same time share the question.
  host.server.resolves = 'Playground'; host.run();
  await Promise.all([1, 2, 3].map(() => host.hover(document, 'room_id')));
  assert.equal(host.asked.context, 3);
  host.analysis.dispose();
});

test('a statement of one console during the question of another one is not overlooked', async () => {
  const asked = []; let meanwhile = () => {};
  const open = name => ({ uri: { toString: () => name }, isClosed: false }), one = open('one'), other = open('other');
  const types = keptConsoleTypes({ key: document => `session of ${document.uri}`, read: async document => ({ assertCurrent() {}, async revalidate() { asked.push(`${document.uri}`); meanwhile(); return true; } }) });
  await types.capture(one); await types.capture(other); types.sessionsChanged();
  await types.capture(one); await types.capture(other); await types.capture(one); await types.capture(other);
  assert.deepEqual(asked, ['one', 'other']);
  types.sessionsChanged(); await types.capture(other); asked.length = 0;
  meanwhile = () => types.sessionsChanged(); await types.capture(one); meanwhile = () => {};
  await types.capture(other); await types.capture(one);
  assert.deepEqual(asked, ['one', 'other'], 'what happened then may have been a statement of the other console');
});

test('the checks of the consoles of one session read its tables once, whatever is typed while they are read', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = consoles(), wait = async time => { t.mock.timers.tick(time); await settle(); };
  let answer; host.server.gate = new Promise(resolve => { answer = resolve; });
  const first = host.open('a', 'select missing from shelf;'), second = host.open('b', 'select lost from room;');
  await wait(400);
  assert.equal(host.asked.checks, 1);
  for (let at = 0; at < 10; at++) { first.type(`select missing, ${at} from shelf;`); await wait(400); }
  assert.equal(host.asked.checks, 1, 'no second read while the first one is under way');
  assert.deepEqual([first.problems(), second.problems()], [[], []]);
  answer(); await settle();
  assert.deepEqual([first.problems().map(item => item[0]), second.problems().map(item => item[0])], [['sql.name.column'], ['sql.name.column']]);
  for (let at = 0; at < 10; at++) { first.type(`select id, ${at} from shelf;`); await wait(400); }
  assert.deepEqual([host.asked.checks, first.problems()], [1, []]);
  // One of the two is closed, the other goes on with the list. A new table is another key and is read at once.
  first.close(); second.type('select id from box;'); await wait(400);
  assert.deepEqual([host.asked.checks, second.problems().map(item => item[0])], [1, ['sql.name.table']]);
  host.run({ key: 'two', catalog: withTable(catalog, 'box', 'id') }); await wait(400);
  assert.deepEqual([host.asked.checks, second.problems()], [2, []]);
  // Refresh in Database Explorer: the list stays until the new one is there.
  host.server.catalog = catalog; host.database.fire({});
  assert.deepEqual(second.problems(), []);
  await wait(400);
  assert.deepEqual([host.asked.checks, second.problems().map(item => item[0])], [3, ['sql.name.table']]);
  host.analysis.dispose();
});

test('a refresh or a new table during a read is not lost', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = consoles(), wait = async time => { t.mock.timers.tick(time); await settle(); }, read = host.server.catalog;
  let answer; const hold = () => { host.server.gate = new Promise(resolve => { answer = resolve; }); };
  hold(); const document = host.open('a', 'select id from box;'); await wait(400);
  host.database.fire({}); answer(); await settle(); await wait(400);
  assert.equal(host.asked.checks, 2, 'what was read before the refresh may be the old state');
  hold(); host.database.fire({}); await wait(400);
  host.server.key = 'two'; host.sessions.fire(); host.server.gate = undefined; answer(); await settle();
  host.server.catalog = withTable(read, 'box', 'id'); await wait(400);
  assert.deepEqual([host.asked.checks, document.problems()], [4, []]);
  host.analysis.dispose();
});

test('tables that cannot be read are asked for less and less often', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = consoles(), document = host.open('a', 'select 0;'), at = []; host.server.fails = true;
  for (let second = 1, seen = 0; second <= 600; second++) { document.type(`select ${second};`); t.mock.timers.tick(1000); await settle(); if (host.asked.checks > seen) { seen = host.asked.checks; at.push(second); } }
  const waits = at.slice(1).map((second, index) => second - at[index]);
  assert.deepEqual(waits, [31, 61, 121, 121, 121, 121], 'thirty seconds, a minute, then every two minutes');
  host.server.fails = false; document.type('select missing from shelf;');
  for (let second = 0; second < 125; second++) { t.mock.timers.tick(1000); await settle(); document.type(`select missing, ${second} from shelf;`); }
  assert.equal(document.problems().length, 1);
  host.analysis.dispose();
});

test('at a key only the statement that changed is analysed, and the problems are those of a new reading', async t => {
  const analysed = [], real = engine.analyzeSql;
  t.mock.method(engine, 'analyzeSql', (source, ...rest) => { analysed.push(source); return real(source, ...rest); });
  const host = consoles({ catalogSnapshot: () => catalog, isProfileConsole: () => false, isManagedSql: () => false });
  const lines = Array.from({ length: 60 }, (_, at) => `select id, ${at} from shelf where room_id = ${at};`), document = host.open('a', lines.join('\n'));
  assert.equal(host.analysis.analyzeDocument(document).statements.length, 60); analysed.length = 0;
  for (let at = 0; at < 20; at++) { lines[30] = `select mis${'s'.repeat(at)} from shelf;`; document.type(lines.join('\n')); }
  assert.equal(analysed.length, 20);
  assert.deepEqual(document.problems().map(item => item[0]), ['sql.name.column']);
  // Lines above belong to the first statement. The others move, and the problem with them.
  const [, , before] = document.problems()[0]; analysed.length = 0; document.type('\n\n' + lines.join('\n'));
  assert.deepEqual([analysed.length, document.problems()[0][2]], [1, before + 2]);
  // Another catalog: everything is read again.
  analysed.length = 0;
  host.database.fire({ metadata: withTable(catalog, 'box', 'id') });
  assert.equal(analysed.length, 60);
  host.analysis.dispose();
});

test('after any edits the problems of the kept statements are those of an editor that keeps none', () => {
  const options = { catalogSnapshot: () => catalog, isProfileConsole: () => false, isManagedSql: () => false }, kept = consoles(options), fresh = consoles(options);
  const samples = ['select id from shelf;', 'select nothing from shelf;', 'select r.title from room r join shelf s on s.room_id = r.id;', 'select * from lost;', 'delete from shelf;', 'set @a = 1;', 'use other;', 'drop table room;',
    'insert into room (id, title) values (1, 2);', "select 'a", '-- a note', '/*!40101 set names x */;', 'update shelf set id = 1 where gone = 2;', 'alter table shelf add column gone int;', 'create table box (id int);', 'select gone from shelf;', 'select id from box;'];
  let seed = 494; const random = below => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % below; };
  const lines = ['select id from shelf;'], document = kept.open('a', lines[0]);
  for (let round = 0; round < 500; round++) {
    if (random(3) || lines.length < 3) lines.splice(random(lines.length + 1), 0, samples[random(samples.length)]); else lines.splice(random(lines.length), 1);
    if (lines.length > 14) lines.length = 4;
    const text = lines.join(random(2) ? '\n' : ' ') || ' '; document.type(text);
    const other = fresh.open('b', text); fresh.analysis.analyzeDocument(other);
    assert.deepEqual(document.problems(), other.problems(), `round ${round}: ${text}`); other.close();
  }
  kept.analysis.dispose(); fresh.analysis.dispose();
});

test('a schema that was asked for before a refresh is not kept', async () => {
  const host = consoles(), document = host.open('a', 'select s.room_id from shelf s');
  let answer; host.server.gate = new Promise(resolve => { answer = resolve; });
  const pending = host.hover(document, 'room_id'); await settle();
  host.database.fire({}); answer(); host.server.gate = undefined;
  assert.match(await pending, /room_id/);
  await host.hover(document, 'room_id'); await host.hover(document, 'room_id');
  assert.equal(host.asked.types.length, 2);
  host.analysis.dispose();
});

function withHints(own) {
  const host = consoles(own);
  const captured = { count: 0 }, hints = registerSqlInlayHints(host.vscode, { getMode: () => 'datagrip', isProfileSql: document => document.uri.toString() !== 'plain', onDidChangeDatabase: host.database.event, onDidChangeProfileSessions: host.sessions.event,
    catalogSnapshot: () => { host.asked.copies++; return structuredClone(host.server.catalog); },
    async captureProfileSqlCatalog() { captured.count++; const { mode } = host.server; return host.server.catalog.dialect === 'mysql' ? { catalog: { ...host.server.catalog, sqlMode: mode }, assertCurrent() { if (host.server.isBusy) throw Error('A statement runs.'); } } : undefined; } });
  return { ...host, captured, dispose() { hints.dispose(); host.analysis.dispose(); } };
}

test('the names before inserted values come from the tables that the checks of the console keep', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = withHints(), wait = async () => { t.mock.timers.tick(400); await settle(); }, document = host.open('a', "insert into shelf values (1, 2);");
  assert.deepEqual(await host.hints(document), [], 'the tables are not there yet');
  let asks = 0; host.found.hints.onDidChangeInlayHints(() => { asks++; });
  await wait();
  assert.ok(asks > 0, 'the editor is told when they are');
  assert.deepEqual(await host.hints(document), ['id:', 'room_id:']);
  for (let at = 0; at < 20; at++) { document.type(`insert into shelf values (${at}, 2);`); host.run(); assert.deepEqual(await host.hints(document), ['id:', 'room_id:']); await wait(); }
  assert.deepEqual([host.asked.checks, host.captured.count, host.asked.types.length], [1, 0, 0]);
  host.run({ key: 'two', catalog: { ...catalog, tables: [table('shelf', ...shelf.columns, column('width')), room] } }); document.type('insert into shelf values (1, 2, 3);');
  await wait();
  assert.deepEqual(await host.hints(document), ['id:', 'room_id:', 'width:']);
  assert.deepEqual([host.asked.checks, host.captured.count], [2, 0]);
  host.dispose();
});

test('where the SQL mode decides what a value is, the session of the console is asked', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = withHints(), document = host.open('a', String.raw`insert into shelf values ('a\'', 2);`);
  t.mock.timers.tick(400); await settle();
  assert.deepEqual([await host.hints(document), host.captured.count], [['id:', 'room_id:'], 1]);
  assert.deepEqual([await host.hints(document), host.captured.count], [['id:', 'room_id:'], 1]);
  host.run({ mode: ['NO_BACKSLASH_ESCAPES'] });
  assert.deepEqual([await host.hints(document), host.captured.count], [[], 2], 'the quote behind the backslash ends the text now');
  // The same value in each mode needs no question.
  document.type(String.raw`insert into shelf values ('a\n', "b");`); host.run();
  assert.deepEqual([await host.hints(document), host.captured.count], [['id:', 'room_id:'], 2]);
  host.dispose();
});

test('a text that can have no hint reads nothing, and a console of another engine asks for no mode of its server', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const host = withHints({ liveDialect: () => 'postgresql' }); host.server.catalog = { database: 'library', dialect: 'postgresql', tables: [shelf], views: [] };
  const document = host.open('a', 'insert into shelf values (1, 2);'); t.mock.timers.tick(400); await settle();
  for (let at = 0; at < 10; at++) { document.type(`insert into shelf values (${at}, '2');`); assert.deepEqual(await host.hints(document), ['id:', 'room_id:']); host.run(); }
  assert.deepEqual([host.captured.count, host.asked.checks], [0, 1]);
  // The query console of the active data source: one copy of its catalog until there is another one.
  host.server.catalog = catalog; const plain = host.open('plain', 'select id from shelf;');
  for (let at = 0; at < 10; at++) assert.deepEqual(await host.hints(plain), []);
  assert.equal(host.asked.copies, 0);
  for (let at = 0; at < 10; at++) { plain.type(`insert into room values (${at}, 2);`); assert.deepEqual(await host.hints(plain), ['id:', 'title:']); }
  assert.equal(host.asked.copies, 1);
  host.server.catalog = { ...catalog, tables: [table('room', column('id'), column('name'))] }; host.database.fire({});
  assert.deepEqual([await host.hints(plain), host.asked.copies], [['id:', 'name:'], 2]);
  host.dispose();
});

function withBulb({ life = true } = {}) {
  const host = editor(), changed = new Emitter(), sessions = new Emitter(), asked = { copies: 0, joins: [] };
  const server = { catalog, epoch: 1, edges: [{ name: 'fk_room', kind: 'physical', child: { schema: 'library', table: 'shelf' }, parent: { schema: 'library', table: 'room' }, parts: [{ column: 'room_id', parentColumn: 'id', ordinal: 1 }] }] };
  const copy = () => { asked.copies++; return structuredClone(server.catalog); };
  const database = { catalogSnapshot: copy, liveCatalogSnapshot: copy, liveCatalogIdentity: () => ({ connection: 'c', epoch: server.epoch, database: 'library' }), isProfileSql: () => false,
    ...life && { onDidChangeDatabase: changed.event }, onDidChangeProfileSessions: sessions.event,
    async joinCompletionCatalog(request) { asked.joins.push(request.endpoints.length); if (server.fails) throw Error('No answer.'); return { tables: server.catalog.tables.map(table => ({ ...table, schema: 'library' })), edges: server.edges, unknowns: [] }; } };
  const editing = registerSqlEditing({}, host.vscode, { database, openDesigner: async () => true });
  return { ...host, server, asked, changed, sessions, dispose: () => editing.dispose(),
    async bulb(document, offset) { const at = { offset }; return (await host.found.actions.provideCodeActions(document, { start: at, end: at }, {}, {})).map(action => [action.title, action.command.arguments[0].replacement, action.command]); } };
}

test('the light bulb in an unfinished JOIN asks the server once for its keys, and the chosen action asks again', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const host = withBulb(), text = 'select * from shelf s join room r', document = host.open('a', text), first = await host.bulb(document, text.length);
  assert.equal(first.length, 1); assert.match(first[0][1], /ON .*room_id/);
  for (let at = 0; at < 20; at++) { document.type(`${text}${' '.repeat(at + 1)}`); assert.deepEqual((await host.bulb(document, text.length - at % 3)).map(item => item[1]), [first[0][1]]); }
  assert.deepEqual([host.asked.joins, host.asked.copies], [[2], 1]);
  const [[, replacement, chosen]] = await host.bulb(document, text.length);
  assert.equal(await host.commands.get(chosen.command)(...chosen.arguments), true);
  assert.deepEqual([host.asked.joins, host.applied], [[2, 2], [[text.length, replacement]]]);
  // The key is gone: the action does nothing, and the next light bulb after a refresh, a statement of a console or ten seconds knows it.
  host.server.edges = [];
  assert.equal(await host.commands.get(chosen.command)(...chosen.arguments), false);
  for (const tell of [() => host.changed.fire({}), () => host.sessions.fire(), () => t.mock.timers.tick(10001), () => { host.server.epoch++; }]) {
    const before = host.asked.joins.length; tell();
    assert.deepEqual(await host.bulb(document, text.length), []); await host.bulb(document, text.length);
    assert.equal(host.asked.joins.length, before + 1);
  }
  host.server.fails = true; host.changed.fire({});
  await host.bulb(document, text.length).catch(() => {}); const before = host.asked.joins.length; await host.bulb(document, text.length).catch(() => {});
  assert.equal(host.asked.joins.length, before + 1, 'a failed answer is not kept');
  host.dispose();
});

test('the light bulb copies the catalog once for each state of the database, and an action checks the newest', async () => {
  const host = withBulb(), document = host.open('a', 'select titl from room');
  for (let at = 0; at < 10; at++) assert.deepEqual((await host.bulb(document, 9)).map(item => item[0]), ['Use `title`', 'Design Column `titl` on `room`']);
  assert.equal(host.asked.copies, 1);
  const [[, , chosen]] = await host.bulb(document, 9);
  host.server.catalog = { ...catalog, revision: 2, tables: [table('room', column('id'), column('name'))] }; host.changed.fire({});
  assert.equal(await host.commands.get(chosen.command)(...chosen.arguments), false);
  assert.deepEqual((await host.bulb(document, 9)).map(item => item[0]), ['Design Column `titl` on `room`']);
  host.dispose();
  // Where nothing tells of a change, each request takes its own copy.
  const other = withBulb({ life: false }), plain = other.open('a', 'select titl from room');
  await other.bulb(plain, 9); const before = other.asked.copies; await other.bulb(plain, 9);
  assert.ok(other.asked.copies > before);
  other.dispose();
});

test('at most sixteen answers about JOINs are kept', async () => {
  let reads = 0; const ask = keptJoinCatalog(async () => ++reads, () => 'one');
  for (let at = 0; at < 17; at++) await ask({ at });
  await ask({ at: 16 }); assert.equal(reads, 17); await ask({ at: 0 }); assert.equal(reads, 18);
});
