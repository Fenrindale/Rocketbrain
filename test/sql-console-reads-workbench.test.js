'use strict';

// What a console of a data source asks its server for while somebody types, rests the pointer on a name and runs statements. The real workbench,
// its real MySQL service and the real SQL features run here; only the connection of the driver is a stand-in, which writes down each
// statement. Only the opt-in PostgreSQL test starts a disposable server.

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events'), { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { identifyConnection } = require('../src/db/connection-security');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { registerSqlInlayHints } = require('../src/db/sql-inlay-hints-vscode');
const { registerSqlEditing } = require('../src/db/sql-editing-vscode');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { workstation } = require('./sql-file-profiles-host');

const pause = time => new Promise(resolve => { setTimeout(resolve, time); });

/** A server with two tables. What it answers is the least that the service looks at. */
function library() {
  const server = { mode: 'STRICT_TRANS_TABLES', tables: { shelf: ['id', 'room_id'], room: ['id', 'title'] }, keys: [['library', 'shelf', 'fk_room', 'room_id', 1, 'library', 'room', 'id']], asked: [], readers: [], delay: 0, held: undefined };
  const columns = each => Object.entries(server.tables).flatMap(([name, list]) => list.map((column, at) => each(name, column, at)));
  let threads = 0;
  class Connection extends EventEmitter {
    threadId = ++threads; stream = new EventEmitter();
    connect(done) { setImmediate(done, null); }
    rows(sql, values = []) {
      if (/^SELECT @@SESSION\.sql_mode/.test(sql)) return [[server.mode, '8.4.0', 'library', this.threadId]];
      if (/^SELECT CURRENT_USER\(\), CURRENT_ROLE/.test(sql)) return [['app@localhost', 'NONE', 0]];
      if (/^SELECT VERSION\(\), @@sql_mode/.test(sql)) return [['8.4.0', server.mode, 0]];
      if (/^SELECT TABLE_NAME, TABLE_TYPE/.test(sql)) return Object.keys(server.tables).map(name => [name, 'BASE TABLE', 'InnoDB', null, '']);
      if (/^SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE/.test(sql)) return columns((name, column, at) => [name, column, 'int', 'NO', null, at ? '' : 'PRI', '', at + 1, '', null, null]);
      if (/^SELECT TABLE_SCHEMA,TABLE_NAME,TABLE_TYPE/.test(sql)) return Object.keys(server.tables).map(name => ['library', name, 'BASE TABLE']);
      if (/^SELECT TABLE_SCHEMA,TABLE_NAME,COLUMN_NAME/.test(sql)) return columns((name, column) => ['library', name, column, 'int', 'NO', null, null, '']);
      if (/^SELECT TABLE_SCHEMA,TABLE_NAME,CONSTRAINT_NAME/.test(sql)) return server.keys;
      if (/^SELECT SCHEMA_NAME/.test(sql)) return [values];
      return /^\s*(?:select|with)/iu.test(sql) ? /information_schema/iu.test(sql) ? [] : [['1']] : undefined;
    }
    query(given, done) {
      const sql = given.sql ?? given, answer = new EventEmitter(), rows = this.rows(sql, given.values), header = { affectedRows: 0, serverStatus: 2, warningStatus: 0 };
      server.asked.push(sql);
      if (sql.startsWith('SELECT TABLE_NAME, TABLE_TYPE')) server.readers.push(this.threadId);
      const added = /^(?:--.*\n|\s)*alter table (\w+) add column (\w+)/u.exec(sql), mode = /^set sql_mode = '(\w*)'/u.exec(sql);
      if (added) server.tables[added[1]].push(added[2]);
      if (mode) server.mode = mode[1];
      const end = () => {
        if (done) return done(null, rows ?? header);
        if (!rows) answer.emit('result', header);
        else { answer.emit('fields', (rows[0] ?? ['']).map((_, at) => ({ name: `c${at}`, columnType: 253 }))); for (const row of rows) answer.emit('result', row); }
        answer.emit('end');
      };
      if (/hold/u.test(sql) || server.holds?.(sql, this.threadId)) server.held = end; else setTimeout(end, server.delay);
      return answer;
    }
    execute(given) { return this.query(given); }
    pause() {} resume() {} destroy() {} end(done) { done?.(); }
  }
  return { server, connect: () => new Connection(), schemas: thread => server.readers.filter(own => thread === undefined || own === Number(thread)).length };
}

async function workbench(t) {
  const own = library(), driver = require('mysql2'), folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-console-reads-')), found = {}, problems = new Map();
  t.mock.method(driver, 'createConnection', own.connect);
  const shell = workstation(folder, new Map()), { vscode } = shell, edited = new vscode.EventEmitter(), plain = class { constructor(...values) { this.values = values; } };
  // The parts of the editor this host lacks do nothing here.
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  const provider = name => (_selector, given) => { found[name] = given; return { dispose() {} }; };
  shell.context.extensionUri = vscode.Uri.file(folder);
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  vscode.workspace.onDidChangeTextDocument = edited.event;
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window),
    languages: quiet({ registerHoverProvider: provider('hover'), registerInlayHintsProvider: provider('hints'), registerCodeActionsProvider: provider('actions'),
      createDiagnosticCollection: () => ({ set: (uri, list) => problems.set(uri.toString(), list), delete: uri => problems.delete(uri.toString()), clear: () => problems.clear(), dispose() {} }) }),
    CompletionItem: plain, CompletionItemKind: {}, Location: plain, SnippetString: plain, WorkspaceEdit: plain, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 }, CodeActionKind: { QuickFix: 'quickfix' }, InlayHintKind: { Parameter: 2 },
    Hover: class { constructor(contents) { this.contents = contents; } }, MarkdownString: class { value = ''; appendText(text) { this.value += text; return this; } }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } }, CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } }, InlayHint: class { constructor(position, label) { Object.assign(this, { position, label }); } } });
  class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  // As src/extension.js puts them together.
  const analysis = registerSQLAnalysis(shell.context, vscode, { catalog: api.databaseCatalog, catalogSnapshot: api.catalogSnapshot, onDidChangeDatabase: api.onDidChangeDatabase, joinCatalog: api.joinCompletionCatalog, liveCatalogIdentity: api.liveCatalogIdentity,
    captureProfileSqlTypeCatalog: api.captureProfileSqlTypeCatalog, captureManagedSqlResolveCatalog: api.captureManagedSqlResolveCatalog, isManagedSql: api.isManagedSql, managedResolveMode: api.managedResolveMode, isProfileConsole: api.isProfileSql,
    onDidChangeSqlFileProfile: api.onDidChangeSqlFileProfile, profileCatalog: api.profileCatalog, liveDialect: api.liveConsoleDialect, onDidChangeProfileSessions: api.onDidChangeProfileSessions, desktop: true });
  const hints = registerSqlInlayHints(vscode, { getMode: () => 'datagrip', catalogSnapshot: api.catalogSnapshot, isProfileSql: api.isProfileSql, captureProfileSqlCatalog: api.captureProfileSqlCopyCatalog,
    onDidChangeDatabase: api.onDidChangeDatabase, onDidChangeProfileSessions: api.onDidChangeProfileSessions, onDidChangeSqlFileProfile: api.onDidChangeSqlFileProfile });
  const editing = registerSqlEditing(shell.context, vscode, { database: api, sqlAnalysis: analysis, openDesigner: async () => true });
  t.after(async () => { editing.dispose(); hints.dispose(); analysis.dispose(); await api.dispose(); await fs.rm(folder, { recursive: true, force: true }); });
  const id = randomUUID(), place = { host: '127.0.0.1', port: 3306, user: 'app', database: 'library' }, config = identifyConnection({ ...place, password: 'example' }, { ...place, id, name: 'library' });
  // An offset is the position in it.
  const editable = document => Object.assign(document, { positionAt: offset => ({ offset }), offsetAt: position => position?.offset ?? position ?? 0, getText(range) { return range ? this.text.slice(this.offsetAt(range.start), this.offsetAt(range.end)) : this.text; },
    type(text) { this.text = text; this.version++; edited.fire({ document: this }); } });
  const files = createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') });
  return { ...own, vscode, api, analysis, folder, shell, problems, errors: shell.errors, show: document => vscode.window.showTextDocument(document), run: () => shell.run('rocketbrain.runQuery'),
    async console(text) {
      const file = await files.createConsole(id); await fs.writeFile(file, text);
      const uri = vscode.Uri.file(file); await api.openProfileConsole(config, { fileUri: uri.toString() });
      return editable(await vscode.workspace.openTextDocument(uri));
    },
    /** A console file of another data source, for one of the other engines. */
    async consoleFile(profile) { const file = await files.createConsole(profile); await fs.writeFile(file, 'select 1;'); return vscode.Uri.file(file); },
    async opened(uri) { const document = editable(await vscode.workspace.openTextDocument(uri)); await this.show(document); return document; },
    /** The tables that the checks and the completion of a console know, once they are those that are expected or a while went by. */
    async knows(document, expected, turn = 0) {
      const tables = () => analysis.consoleCatalog(document)?.tables.map(item => item.name).join();
      // They are read once nobody asked for 350 ms.
      do { tables(); await pause(450); } while (tables() !== expected && ++turn < 8);
      return tables();
    },
    /** An editor of the source that Database Explorer is connected to. */
    async editor(text) {
      if (!api.liveCatalogIdentity()) await api.connectMysql(config);
      const document = editable({ uri: vscode.Uri.parse('untitled:one'), languageId: 'sql', version: 1, isClosed: false, text }); vscode.workspace.textDocuments.push(document); await this.show(document);
      return document;
    },
    hover: async (document, word) => (await found.hover.provideHover(document, { offset: document.text.indexOf(word) + 1 }))?.contents.value,
    hints: async document => (await found.hints.provideInlayHints(document, undefined, {})).map(item => item.label),
    bulb: async (document, offset) => (await found.actions.provideCodeActions(document, { start: { offset } }, {}, {})).map(item => item.title) };
}

test('documentation in a console reads the schema once, and a statement that ran asks for the state of the session alone', async t => {
  const host = await workbench(t), document = await host.console('select s.room_id from shelf s;'), first = await host.hover(document, 'room_id');
  assert.match(first, /library\.shelf\.room_id/);
  const { asked } = host.server, before = host.schemas(), statements = asked.length;
  for (let at = 0; at < 10; at++) { document.type(`select s.room_id, ${at} from shelf s;`); assert.equal(await host.hover(document, 'room_id'), first); }
  assert.equal(asked.length, statements, 'nothing is asked at a key');
  for (let round = 0; round < 3; round++) {
    await host.run(); const ran = asked.length;
    for (let at = 0; at < 3; at++) assert.equal(await host.hover(document, 'room_id'), first);
    assert.ok(asked.slice(ran).every(sql => !/information_schema\.(?:TABLES|COLUMNS)/u.test(sql) || /REFERENCED/u.test(sql)), asked.slice(ran).join('\n'));
  }
  assert.equal(host.schemas(), before);
  // Another SQL mode and a new column are seen at once.
  document.type("set sql_mode = 'ANSI_QUOTES'"); await host.run(); document.type('select "s"."room_id" from shelf "s";');
  assert.match(await host.hover(document, 'room_id'), /library\.shelf\.room_id/);
  document.type('alter table shelf add column width int'); await host.run(); document.type('select s.width from shelf s;');
  assert.match(await host.hover(document, 'width'), /library\.shelf\.width/);
  assert.deepEqual(host.errors, []);
});

test('a statement that runs in one console holds the documentation of another one back for nothing', async t => {
  const host = await workbench(t), busy = await host.console('select s.room_id as hold from shelf s;'), idle = await host.console('select r.title from room r;');
  const first = await host.hover(idle, 'title'); assert.match(first, /library\.room\.title/);
  await host.show(busy); await host.hover(busy, 'room_id');
  const running = host.run(); for (let turn = 0; turn < 200 && !host.server.held; turn++) await pause(5);
  // This one waits for the session, as its statement holds it.
  const [{ connectionId }] = host.api.profileSessionList(), before = host.schemas(connectionId);
  const waiting = host.hover(busy, 'room_id').catch(() => {}); await pause(20);
  await host.show(idle);
  assert.equal(await Promise.race([host.hover(idle, 'title'), pause(1000)]), first);
  host.server.held(); await Promise.all([running, waiting]);
  // It is asked for its state behind the statement, not for its whole schema.
  assert.deepEqual([host.errors, before, host.schemas(connectionId)], [[], 1, 1]);
});

test('a statement started while the documentation asks for the state of the session is not refused', async t => {
  const host = await workbench(t), document = await host.console('select s.room_id from shelf s;');
  await host.hover(document, 'room_id'); await host.run();
  const runs = () => host.server.asked.filter(sql => sql === document.text).length, before = runs();
  const asked = host.server.asked.length;
  host.server.delay = 15; const asking = host.hover(document, 'room_id').catch(() => {}); await pause(20);
  assert.ok(host.server.asked.length > asked, 'the question is under way');
  await host.run(); await asking;
  assert.deepEqual([host.errors, runs()], [[], before + 1]);
});

test('the names before inserted values stay while statements run, and no schema is read for them', async t => {
  const host = await workbench(t), document = await host.console('insert into room values (1, 2);');
  // The tables are read once the typing stops.
  await host.hints(document); for (let turn = 0; turn < 10 && !(await host.hints(document)).length; turn++) await pause(500);
  const before = host.schemas();
  for (let at = 0; at < 5; at++) { document.type(`insert into room values (${at}, 2);`); assert.deepEqual(await host.hints(document), ['id:', 'title:']); await host.run(); assert.deepEqual(await host.hints(document), ['id:', 'title:']); }
  await pause(500);
  assert.deepEqual([host.schemas(), host.errors], [before, []]);
});

test('the light bulb in an unfinished JOIN asks once, and again after the schema was refreshed', async t => {
  const host = await workbench(t), text = 'select * from shelf s join room r', document = await host.editor(text), questions = () => host.server.asked.filter(sql => sql.startsWith('SELECT TABLE_SCHEMA,TABLE_NAME,CONSTRAINT_NAME')).length;
  for (let at = 0; at < 10; at++) { document.type(text + ' '.repeat(at)); assert.deepEqual(await host.bulb(document, text.length), ['Complete JOIN using fk_room']); }
  assert.equal(questions(), 1);
  host.server.keys = []; await host.api.refreshSchema();
  assert.deepEqual([await host.bulb(document, text.length), questions()], [[], 2]);
});

test('a schema that was read while its console was typed in, ran a statement or was left is kept', async t => {
  const host = await workbench(t), document = await host.console('select s.room_id from shelf s;');
  // The checks of a text read over a connection of their own, the documentation over the one of the console.
  const [{ connectionId }] = host.api.profileSessionList(), read = () => host.schemas(connectionId);
  // On a slow server there is always a key while the schema is read. What asked for it has nothing to show then, but the next one has.
  host.server.delay = 5;
  for (let at = 0; at < 6; at++) {
    const reading = host.hover(document, 'room_id').catch(() => {}); await pause(20);
    document.type(`select s.room_id, ${at} from shelf s;`); await reading;
  }
  assert.match(await host.hover(document, 'room_id'), /library\.shelf\.room_id/);
  assert.equal(read(), 1);
  // The same when a statement is started, or another console is looked at, before the schema is there.
  const meanwhile = { statement: async () => { await host.run(); }, 'other console': async () => { await host.show(other); await pause(600); await host.show(document); } };
  const other = await host.console('select 1;');
  for (const [name, happens] of Object.entries(meanwhile)) {
    host.api.consoleObjectsChanged(); await host.show(document);
    const before = read(), reading = host.hover(document, 'room_id').catch(() => {}); await pause(60);
    assert.equal(read(), before + 1, 'the schema is being read');
    await happens(); await reading;
    assert.match(await host.hover(document, 'room_id'), /library\.shelf\.room_id/);
    assert.equal(read(), before + 1, name);
  }
  assert.deepEqual(host.errors, []);
});

test('a schema that was being read when a table changed elsewhere, or when it was refreshed, is not kept', async t => {
  const host = await workbench(t), { server, api } = host, plain = await host.editor('select 1;'), document = await host.console('select 1;');
  await host.show(plain); await host.run(); await api.configureConsoleSession(api.sessions().find(item => !item.profile).id, { readOnly: false, autocommit: true });
  const [{ connectionId }] = api.profileSessionList(), meanwhile = {
    width: async () => { await host.show(plain); plain.type('alter table shelf add column width int'); await host.run(); },
    // Made with another program, and Refresh in Database Explorer.
    height: async () => { server.tables.shelf.push('height'); await api.refreshSchema(); }
  };
  for (const [column, happens] of Object.entries(meanwhile)) {
    document.type(`select s.${column} from shelf s;`); api.consoleObjectsChanged(); await host.show(document); server.held = undefined;
    // The columns were told by now, and the indexes take a while.
    server.holds = (sql, thread) => thread === Number(connectionId) && sql.startsWith('SELECT TABLE_NAME, INDEX_NAME');
    const reading = host.hover(document, column).catch(() => {}); for (let turn = 0; turn < 200 && !server.held; turn++) await pause(5);
    server.holds = undefined; await happens(); await host.show(document);
    const next = host.hover(document, column); await pause(20); server.held(); await reading;
    for (const shown of [await next, await host.hover(document, column)]) assert.match(shown ?? '', new RegExp(`library\\.shelf\\.${column}`), column);
  }
  assert.deepEqual(host.errors, []);
});

test('a console is not shown as running while its documentation or its hints ask for the state of the session', async t => {
  const host = await workbench(t), document = await host.console('select s.room_id from shelf s;'), shown = [], { asked } = host.server;
  await host.hover(document, 'room_id'); await host.run();
  host.vscode.commands.registerCommand('setContext', (key, value) => { if (value && /sqlRunning|sqlToolbarCanCancel/u.test(key)) shown.push(key); });
  let told = 0; host.api.onDidChangeProfileSessions(() => { told++; });
  const before = asked.length; await host.hover(document, 'room_id');
  assert.ok(asked.length > before, 'the session was asked');
  assert.deepEqual([shown, told], [[], 0]);
  // Commit is no less possible in that moment.
  await host.run(); shown.length = 0; host.server.delay = 15;
  const asking = host.hover(document, 'room_id').catch(() => {}); await pause(20);
  await host.shell.run('rocketbrain.commit'); await asking;
  host.server.delay = 0;
  assert.deepEqual([host.errors, asked.at(-1) === 'COMMIT' || asked.includes('COMMIT')], [[], true]);
  // What is read for a copied reference, and for the hints where the mode of the session decides.
  shown.length = told = 0;
  assert.equal((await host.api.captureProfileSqlCopyCatalog(document)).catalog.tables.length, 2);
  assert.deepEqual([shown, told], [[], 0]);
});

test('three MySQL consoles share one background read and keep their own sessions for documentation and temporary tables', async t => {
  const host = await workbench(t), { profileCatalog } = host.api;
  const docs = [];
  for (let i = 0; i < 3; i++) docs.push(await host.console('select s.room_id from shelf s;'));
  assert.equal(new Set(docs.map(profileCatalog.key)).size, 3);
  const keys = docs.map(profileCatalog.analysisKey);
  assert.ok(keys[0]); assert.equal(new Set(keys).size, 1);
  assert.equal(await host.knows(docs[0], 'shelf,room'), 'shelf,room');
  assert.equal(host.schemas(), 1);
  assert.ok(docs.every(doc => host.analysis.consoleCatalog(doc) === host.analysis.consoleCatalog(docs[0])));
  const last = docs[2];
  await host.show(last);
  last.type('create temporary table t (id int)'); await host.run();
  assert.equal(profileCatalog.analysisKey(last), undefined);
  assert.ok(profileCatalog.analysisKey(docs[0]));
  assert.deepEqual(host.errors, []);
});

test('MySQL table changes in a dedicated console reach the Database Explorer catalog', async t => {
  const host = await workbench(t);
  await host.editor('select 1;');
  const source = host.api.sources.front(), document = await host.console('alter table shelf add column width int');
  const sees = column => source.metadata.tables.find(table => table.name === 'shelf').columns.some(item => item.name === column);
  assert.equal(sees('width'), false);
  const reads = host.schemas();
  await host.run();
  const shared = await host.api.profileCatalog.read(document);
  assert.equal(shared, source.metadata);
  assert.equal(sees('width'), true);
  assert.equal(host.schemas(), reads + 1);
  for (let turn = 0; !sees('width') && turn < 80; turn++) await pause(50);
  assert.equal(sees('width'), true);
  const before = source.metadata;
  document.type('select 1;'); await host.run();
  document.type('create temporary table x (id int)'); await host.run();
  await pause(350);
  assert.equal(source.metadata, before);
  assert.deepEqual(host.errors, []);
});

test('a table that was changed in the ordinary console of the source is known in its other consoles', async t => {
  const host = await workbench(t), plain = await host.editor('select 1;'), document = await host.console('select s.width from shelf s;');
  const codes = () => (host.problems.get(document.uri.toString()) ?? []).map(item => item.code), wait = async expected => { for (let turn = 0; turn < 60 && codes().join() !== expected; turn++) await pause(50); return codes().join(); };
  assert.equal(await wait('sql.name.column'), 'sql.name.column');
  assert.doesNotMatch(await host.hover(document, 'width') ?? '', /library\.shelf\.width/);
  await host.show(plain); await host.run();
  const session = host.api.sessions().find(item => !item.profile);
  await host.api.configureConsoleSession(session.id, { readOnly: false, autocommit: true });
  plain.type('alter table shelf add column width int'); await host.run();
  assert.deepEqual(host.errors, []);
  // It is read without a key in that console, and the mark at the unknown column is gone.
  const shelf = async column => { const own = () => host.analysis.consoleCatalog(document)?.tables.find(item => item.name === 'shelf').columns.map(item => item.name) ?? []; for (let turn = 0; turn < 8 && !own().includes(column); turn++) await pause(450); return own(); };
  assert.deepEqual(await shelf('width'), ['id', 'room_id', 'width']); assert.equal(await wait(''), '');
  await host.show(document);
  assert.match(await host.hover(document, 'width'), /library\.shelf\.width/);
  // The same for a reviewed script. One that only reads makes nobody read the schema again.
  const script = async sql => {
    await host.show(plain);
    const review = await host.api.previewSqlScript(sql, { document: plain });
    return host.api.runSqlScript({ ...review, allowImplicitCommit: true });
  };
  document.type('select s.height from shelf s;'); assert.equal(await wait('sql.name.column'), 'sql.name.column');
  assert.equal((await script('select 1; alter table shelf add column height int;')).state, 'completed');
  assert.deepEqual(await shelf('height'), ['id', 'room_id', 'width', 'height']); assert.equal(await wait(''), '');
  const refreshed = () => host.api.sources.front().metadata.tables.find(item => item.name === 'shelf').columns.map(column => column.name);
  for (let turn = 0; turn < 60 && !refreshed().includes('height'); turn++) await pause(50);
  assert.deepEqual(refreshed(), ['id', 'room_id', 'width', 'height']);
  assert.equal(host.analysis.consoleCatalog(document), host.api.sources.front().metadata);
  const before = host.schemas(); assert.equal((await script('select 1; select 2;')).state, 'completed'); await pause(500);
  assert.equal(host.schemas(), before);
});

test('a table that was made in a transaction is known once the transaction ends, however it ends', async t => {
  const { DatabaseSync } = require('node:sqlite'), host = await workbench(t), { api, shell } = host, id = randomUUID(), read = [];
  const file = path.join(host.folder, 'one.sqlite'), db = new DatabaseSync(file); db.exec('PRAGMA journal_mode=wal; CREATE TABLE crate(id INTEGER)'); db.close();
  const consoles = createLiveConsoles({ execute: async () => {}, database: api, sqliteAdapter: { list: () => [{ id, revision: 1, profile: { name: 'one', file } }] }, sqliteTree: { forget: source => read.push(source) } });
  const uri = await host.consoleFile(id); await consoles.openConsole(consoles.find(id), { fileUri: uri.toString() });
  const document = await host.opened(uri), run = async sql => { document.type(sql); await host.run(); };
  assert.equal(await host.knows(document, 'crate'), 'crate');
  const known = ['crate'], ends = {
    COMMIT: () => run('COMMIT'), END: () => run('END TRANSACTION'), 'the toolbar': () => shell.run('rocketbrain.commit'),
    Services: () => api.controlConsoleSession(api.sessions()[0].id, 'commit')
  };
  let made = 0;
  for (const [name, end] of Object.entries(ends)) {
    const table = `made_${++made}`;
    await run('BEGIN'); await run(`CREATE TABLE ${table}(id INTEGER)`);
    assert.equal(await host.knows(document, known.join()), known.join(), 'nobody else sees it yet'); read.length = 0;
    await end(); known.push(table);
    assert.equal(await host.knows(document, known.join()), known.join(), name);
    assert.deepEqual(read, [id], `${name}: Database Explorer reads the file again, once`);
  }
  // A savepoint outside of a transaction is one, and its release ends it.
  await run('SAVEPOINT here'); await run('CREATE TABLE saved(id INTEGER)'); await host.knows(document, known.join()); await run('RELEASE here');
  assert.equal(await host.knows(document, `${known},saved`), `${known},saved`);
  // One without a schema statement makes nobody read anything.
  read.length = 0; const key = api.profileCatalog.key(document);
  await run('BEGIN'); await run('INSERT INTO crate VALUES (1)'); await run('COMMIT'); await run('BEGIN IMMEDIATE'); await run('ROLLBACK');
  assert.deepEqual([api.profileCatalog.key(document), read], [key, []]);
  await run('BEGIN'); await run('CREATE TABLE lost(id INTEGER)'); await run('ROLLBACK');
  assert.equal(await host.knows(document, `${known},saved`), `${known},saved`);
  assert.deepEqual(host.errors, []);
});

test('a statement under a comment that is a ruler is done at once', async t => {
  const host = await workbench(t), document = await host.console('select 1;');
  await host.run(); await host.api.configureConsoleSession(host.api.profileSessionList()[0].id, { readOnly: false, autocommit: true });
  const run = async text => {
    document.type(text); const caret = { offset: text.indexOf('table') }; host.vscode.window.activeTextEditor.selection = { active: caret, anchor: caret, start: caret, end: caret, isEmpty: true };
    const started = performance.now(); await host.run(); return Math.round(performance.now() - started);
  };
  const taken = await run(`-- ${'-'.repeat(40)}\nalter table shelf add column width int`);
  assert.deepEqual([host.errors, host.server.tables.shelf], [[], ['id', 'room_id', 'width']]);
  assert.ok(taken < 3000, `${taken} ms`);
  // A pattern that runs out of its stack in a very long one would leave the console running for ever.
  await run(`/*${' '.repeat(16e6)}*/ alter table shelf add column height int`);
  assert.deepEqual([host.errors, host.api.profileSessionList()[0].busy], [[], false]);
});

/** A PostgreSQL server as far as its transactions go. The connection tells of one as the JDBC worker does: only without auto-commit, from the first statement on. */
function shop() {
  const tables = ['crate'], connect = async ({ autocommit }) => {
    let auto = autocommit, dirty = false, begun = false, made = [];
    const end = keep => { if (keep) tables.push(...made); made = []; begun = false; };
    return { server: { product: 'PostgreSQL', version: '17.2' }, closed: () => false, onLost() {}, async close() {},
      state: () => ({ open: true, autocommit: auto, inTransaction: dirty, isolation: 'READ COMMITTED', catalog: 'shop', schema: 'public' }),
      async setAutocommit(value) { auto = value; dirty = false; },
      async commit() { if (!auto) end(true); dirty = false; }, async rollback() { if (!auto) end(false); dirty = false; },
      async run(sql) {
        const [, name] = /^create table (\w+)/u.exec(sql) ?? [];
        if (sql === 'begin') begun = true; else if (/^(?:commit|end)/u.test(sql)) end(true); else if (sql === 'rollback') end(false);
        else if (name) { made.push(name); if (auto && !begun) end(true); }
        dirty = !auto;
        return { results: [{ updated: 0 }] };
      },
      tables: async () => ({ tables: tables.map(table => ({ name: table, kind: 'TABLE' })) }), columns: async () => ({ columns: tables.map(table => ({ table, name: 'id', typeName: 'int4' })) }) };
  };
  return { engine: 'postgresql', dialect: 'postgresql', switches: 'schema', database: 'shop', connect };
}

test('a table that PostgreSQL shows to others only after the commit is known then, typed or pressed', async t => {
  const host = await workbench(t), { api, shell } = host, id = randomUUID(), uri = await host.consoleFile(id);
  const refreshes = [];
  const opened = await api.openLiveConsole({ profile: { id, name: 'shop' }, label: 'shop', endpoint: 'here', routeKey: 'postgresql:shop', dialect: 'postgresql',
    createService: reporters => new LiveConsoleService(shop(), reporters), changed(change) { if (change.schema && !change.inTransaction) refreshes.push(id); } }, { fileUri: uri.toString() });
  const document = await host.opened(uri), run = async sql => { document.type(sql); await host.run(); };
  assert.equal(await host.knows(document, 'crate'), 'crate');
  // With auto-commit the driver says nothing of a transaction that was typed.
  await run('begin'); await run('create table one (id int)'); assert.equal(await host.knows(document, 'crate'), 'crate');
  await run('savepoint keep'); await run('rollback /* still open */ to savepoint keep');
  assert.equal(refreshes.length, 0);
  await run('commit');
  assert.equal(await host.knows(document, 'crate,one'), 'crate,one');
  assert.equal(refreshes.length, 1);
  await run('begin'); await run('create table unwanted (id int)'); await run('rollback');
  assert.equal(refreshes.length, 2);
  await run('begin'); await run('create table two (id int)'); await host.knows(document, 'crate,one'); await run('end');
  assert.equal(await host.knows(document, 'crate,one,two'), 'crate,one,two');
  // Without it, it goes on telling of one after a COMMIT that was typed.
  await api.configureConsoleSession(opened.sessionId, { autocommit: false });
  await run('create table three (id int)'); await host.knows(document, 'crate,one,two'); await run('commit');
  assert.equal(await host.knows(document, 'crate,one,two,three'), 'crate,one,two,three');
  await run('create table four (id int)'); await host.knows(document, 'crate,one,two,three'); await shell.run('rocketbrain.commit');
  assert.equal(await host.knows(document, 'crate,one,two,three,four'), 'crate,one,two,three,four');
  assert.equal(refreshes.length, 5);
  assert.deepEqual(host.errors, []);
});

const { ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar, ROCKETBRAIN_POSTGRES_JAVA_HOME: javaHome } = process.env;
test('actual PostgreSQL JDBC Explorer sees console DDL only after the transaction ends', { skip: !bin || !jar || !javaHome, timeout: 120000 }, async t => {
  const { createJdbcProfiles } = require('../src/db/jdbc-profiles');
  const { createJdbcSources } = require('../src/db/live/jdbc-source');
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture');
  const host = await workbench(t), fixture = await startPostgreSqlFixture(bin), values = new Map();
  const sources = createJdbcSources({ getJavaHome: () => javaHome });
  const jdbc = createJdbcProfiles({ state: { get: key => values.get(key), update: async (key, value) => values.set(key, value) },
    getJavaHome: () => javaHome, isTrusted: () => true, read: sources.run });
  t.after(async () => { jdbc.dispose(); await sources.dispose(); await fixture.close(); });
  await fixture.ownerQuery('GRANT CREATE ON SCHEMA pilot TO rb_fixture');
  const profile = { name: 'shop', user: fixture.auth.user, jar, driverClass: 'org.postgresql.Driver', postgresql: fixture.route };
  const { id } = await jdbc.save((await jdbc.prepare(profile)).id, true);
  await jdbc.open(id, fixture.auth);
  jdbc.dialogAdapter = { list: () => [{ id, revision: '1', engine: 'postgresql', profile: { name: profile.name, ...fixture.route } }] };
  const reads = [], again = jdbc.refreshCatalog;
  jdbc.refreshCatalog = (...args) => { const read = again(...args); reads.push(read); return read; };
  const live = createLiveConsoles({ jdbc, sources, database: host.api }), uri = await host.consoleFile(id);
  const { sessionId } = await live.openConsole(live.find(id), { fileUri: uri.toString() });
  const document = await host.opened(uri), run = async sql => { document.type(sql); await host.run(); assert.deepEqual(host.errors, []); };
  const visible = () => jdbc.catalog(id).objects.some(table => table.name === 'added');
  const refreshed = async count => {
    for (let turn = 0; reads.length < count && turn < 100; turn++) await pause(50);
    assert.equal(reads.length, count);
    assert.ok(await reads.at(-1));
  };
  await run('BEGIN');
  await run('CREATE TABLE pilot.added (id int)');
  await pause(350);
  assert.equal(reads.length, 0);
  assert.equal(visible(), false);
  await run('COMMIT');
  await refreshed(1);
  assert.equal(visible(), true);
  await host.api.configureConsoleSession(sessionId, { autocommit: false });
  await run('DROP TABLE pilot.added');
  await pause(350);
  assert.equal(reads.length, 1);
  await host.api.controlConsoleSession(sessionId, 'rollback');
  await refreshed(2);
  assert.equal(visible(), true);
  await run('DROP TABLE pilot.added');
  await host.shell.run('rocketbrain.commit');
  await refreshed(3);
  assert.equal(visible(), false);
});
