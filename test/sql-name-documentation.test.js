'use strict';

// Quick Documentation of a table, a view or a column named in SQL of a MySQL or MariaDB data source: src/db/sql-name-documentation.js and its
// command in src/db/sql-documentation-vscode.js. The server is a small one that answers the statements the real modules send.

const test = require('node:test');
const assert = require('node:assert/strict');
const { namedObject, objectStatement, namePage } = require('../src/db/sql-name-documentation');
const { registerSqlDocumentation, COMMANDS, STATEMENT_WAIT } = require('../src/db/sql-documentation-vscode');
const { LIMITS } = require('../src/db/sql-tree');

const catalog = () => ({ dialect: 'mariadb', database: 'home', sqlMode: [], tables: [
  { name: 'lamp', kind: 'table', columns: [{ name: 'id', type: 'int' }, { name: 'room', type: 'varchar(20)' }] },
  { name: 'lamp_rooms', kind: 'view', columns: [{ name: 'room' }, { name: 'lamps' }] }] });
const text = 'select l.id, room from lamp l;\nselect lamps, count(*) n from home.lamp_rooms;';
const at = (word, by = 1) => text.indexOf(word) + by;

// The time limits of the page keep no process running, and Node 22 ends a test that nothing else holds.
const awake = setInterval(() => {}, 1000); test.after(() => clearInterval(awake));

/** A MariaDB server with the table lamp and the view lamp_rooms in the schema home. `asked` lists what it was sent. */
function server() {
  const asked = [], held = {
    lamp: ['BASE TABLE', 'CREATE TABLE `lamp` (\n  `id` int(11) NOT NULL AUTO_INCREMENT,\n  `room` varchar(20) DEFAULT NULL,\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci'],
    lamp_rooms: ['VIEW', 'CREATE ALGORITHM=UNDEFINED DEFINER=`keeper`@`%` SQL SECURITY DEFINER VIEW `lamp_rooms` AS select `lamp`.`room` AS `room`,count(0) AS `lamps` from `lamp` group by `lamp`.`room`'] };
  const query = async (sql, values = []) => {
    asked.push(sql);
    if (sql === 'SELECT VERSION(), DATABASE()') return { columns: ['VERSION()', 'DATABASE()'], rows: [['11.4.2-MariaDB', 'home']] };
    const shown = /^SHOW CREATE (TABLE|VIEW) `home`\.`(\w+)`$/u.exec(sql), [schema, name] = values, found = held[name];
    if (shown) return shown[1] === 'VIEW' ? { columns: ['View', 'Create View', 'character_set_client', 'collation_connection'], rows: [[shown[2], held[shown[2]][1], 'utf8mb4', 'utf8mb4_general_ci']] }
      : { columns: ['Table', 'Create Table'], rows: [[shown[2], held[shown[2]][1]]] };
    if (/^SELECT TABLE_NAME FROM information_schema\.TABLES /u.test(sql)) return { columns: ['TABLE_NAME'], rows: schema === 'home' && found && sql.includes("'VIEW'") === (found[0] === 'VIEW') ? [[name]] : [] };
    if (sql.includes('information_schema.SCHEMATA')) return { columns: [], rows: [['InnoDB', 'utf8mb4_general_ci', '']] };
    if (sql.includes('VIEW_DEFINITION')) return { columns: [], rows: [['select `home`.`lamp`.`room` AS `room`,count(0) AS `lamps` from `home`.`lamp` group by `home`.`lamp`.`room`']] };
    return { columns: [], rows: [] };
  };
  return { asked, query };
}

test('a name of SQL stands for the table, the view or the column the data source holds, and names the text makes have no window', () => {
  const found = (word, by) => { const target = namedObject(text, at(word, by), catalog()); return target && [target.kind, target.schema, target.table ?? '', target.name]; };
  assert.deepEqual(found('lamp l'), ['table', 'home', '', 'lamp']);
  assert.deepEqual(found('l.id', 2), ['column', 'home', 'lamp', 'id'], 'behind the alias of its table');
  assert.deepEqual(found('room'), ['column', 'home', 'lamp', 'room']);
  assert.deepEqual(found('lamp_rooms'), ['view', 'home', '', 'lamp_rooms'], 'behind its schema');
  assert.deepEqual(found('lamps'), ['column', 'home', 'lamp_rooms', 'lamps']);
  assert.equal(namedObject(text, at('lamps'), catalog()).tableKind, 'view');
  // The alias of a table, a name of the result, a function and a keyword.
  for (const [word, by] of [[' l;', 1], [' n from', 1], ['count', 1], ['select', 1]]) assert.equal(found(word, by), undefined, word);
  assert.equal(namedObject(text, at('lamp l'), { ...catalog(), tables: [] }), undefined, 'the data source does not hold it');
  assert.equal(namedObject(text, -1, catalog()), undefined); assert.equal(namedObject(text, text.length + 1, catalog()), undefined); assert.equal(namedObject(text, 1.5, catalog()), undefined);
  assert.equal(namedObject(text, at('lamp l'), undefined), undefined); assert.equal(namedObject(undefined, 0, catalog()), undefined);
  const long = `select id from lamp; -- ${'x'.repeat(LIMITS.bytes)}`;
  assert.equal(namedObject(long, long.indexOf('lamp') + 1, catalog()), undefined, 'a text too long to read');
});

test('a name of a SQL file without a data source is told of by the first source of its dialect that has it, with the statement of that one', async () => {
  const document = { uri: { toString: () => 'file:///plain.sql' }, languageId: 'sql', version: 1, getText: () => text }, { asked, query } = server(), other = { ...catalog(), tables: [catalog().tables[1]], views: [] }, about = [], commands = new Map(); let parts = [{ id: 'empty', name: 'Nothing', engine: 'mysql', catalogs: [other] }, { id: 'home', name: 'Lamps', engine: 'mysql', catalogs: [catalog()] }], isFor = true;
  const none = () => ({ dispose() {} }), vscode = { workspace: { isTrusted: true, textDocuments: [document], getConfiguration: () => ({ get: (_key, usual) => usual }), onDidChangeTextDocument: none, onDidCloseTextDocument: none, onDidChangeConfiguration: none }, commands: { registerCommand: (id, run) => { commands.set(id, run); return none(); }, executeCommand: async () => undefined }, window: { onDidChangeActiveTextEditor: none, onDidChangeTextEditorSelection: none, registerWebviewViewProvider: none }, languages: { registerHoverProvider: none } };
  registerSqlDocumentation(vscode, { fileNames: { isFor: () => isFor, read: async () => ({ parts }) }, catalogOf: () => undefined }, { database: { readConnection: () => undefined, liveCatalogIdentity: () => undefined }, dbConnections: { list: () => [], ddlSources: { about: async (one, offset) => { about.push([one === document, offset]); return { target: { kind: 'table', schema: 'files', name: 'lamp' }, source: 'From files', code: 'create table lamp (id int);', catalog: catalog() }; } } } });
  const look = word => commands.get(COMMANDS.name)('file:///plain.sql', at(word)), page = await look('lamp l'); assert.equal(page.title, 'lamp'); assert.deepEqual(page.rows[0], ['Data Source', 'Lamps']); assert.equal((await look('lamp_rooms')).title, 'lamp_rooms'); assert.equal(await look('select'), undefined);
  // The names of a file of a DDL data source come from its files.
  parts = [{ id: 'ddl:one', name: 'From files', engine: 'mysql', catalogs: [catalog()] }]; const own = await look('lamp l'); assert.deepEqual([own.rows[0], about, asked, typeof query], [['Data Source', 'From files'], [[true, at('lamp l')]], [], 'function']); assert.match(JSON.stringify(own), /create table lamp \(id int\)/u);
});

test('USE, table and call qualifiers, functions and CALL resolve in the current MySQL or MariaDB schema', () => {
  for (const dialect of ['mysql', 'mariadb']) {
    const model = { ...catalog(), dialect, coverage: { routines: 'loaded' }, routines: [
      { name: 'find_it', type: 'PROCEDURE' }, { name: 'find_it', type: 'FUNCTION', comment: 'Look up a lamp' },
      { name: 'count', type: 'FUNCTION' }] };
    const find = (sql, word, settings) => namedObject(sql, sql.indexOf(word) + 1, { ...model, ...settings });
    const sql = 'select l.id, home.FIND_IT(l.id) from home.lamp l';
    const routine = find(sql, 'FIND_IT');
    assert.deepEqual(routine, { kind: 'function', name: 'find_it', schema: 'home' });
    assert.deepEqual(namePage(routine, 'Store', undefined, model).lines, ['Look up a lamp']);
    assert.equal(find('call home.find_it(1)', 'find_it').kind, 'procedure');
    assert.equal(find('CALL find_it;', 'find_it').kind, 'procedure');
    assert.equal(find('select find_it(1)', 'find_it').kind, 'function');
    for (const statement of [sql, 'SELECT * FROM home.lamp', 'USE home', 'CALL home.find_it(1)']) {
      assert.deepEqual(namePage(find(statement, 'home'), 'Store'), { title: 'home', rows: [['Data Source', 'Store'], ['Schema', 'home']], contents: [] });
    }
    assert.equal(find('select home.count(1)', 'count').kind, 'function');
    assert.equal(find('select count(*) from lamp', 'count'), undefined);
    assert.equal(find('select "find_it"(1)', 'find_it', { sqlMode: ['ANSI_QUOTES'] }).kind, 'function');
    for (const other of ['select "find_it"', 'select 1 /* find_it() */', 'select other.find_it(1)', 'select find_it from lamp',
      'select database_name.home.find_it(1)', 'select 1 as find_it', 'select 1 from lamp find_it']) assert.equal(find(other, 'find_it'), undefined, other);
    assert.equal(find(sql, 'FIND_IT', { coverage: { routines: 'unavailable' } }), undefined);
    assert.equal(find(sql, 'FIND_IT', { routines: [...model.routines, model.routines[1]] }), undefined);
    assert.equal(find('select * from HOME.lamp', 'HOME', { tableNameCaseSensitive: true }), undefined);
    assert.equal(find('select * from LAMP', 'LAMP', { tableNameCaseSensitive: true }), undefined);
    assert.equal(find('select * from lamp', 'lamp', { tables: [{ schema: 'elsewhere', name: 'lamp' }] }), undefined);
    assert.equal(find('with lamp as (select 1 as id) select * from lamp;', 'lamp;'), undefined);
  }
});

test('the statement of a table and of a view is the one of the DDL editor, a column of a table has the one that adds it, and a column of a view has none', async () => {
  const of = async word => { const { asked, query } = server(); return [await objectStatement(namedObject(text, at(word), catalog()), query), asked]; };
  const [table, forTable] = await of('lamp l');
  assert.equal(table, '-- auto-generated definition\ncreate table lamp\n(\n    id   int auto_increment\n        primary key,\n    room varchar(20) null\n);');
  assert.deepEqual(forTable.slice(0, 3).map(sql => sql.split(' ').slice(0, 3).join(' ')), ['SELECT VERSION(), DATABASE()', 'SELECT TABLE_NAME FROM', 'SHOW CREATE TABLE'], 'only reads');
  assert.ok(forTable.every(sql => /^(?:SELECT|SHOW CREATE) /u.test(sql)), forTable.join('\n'));
  assert.equal((await of('room'))[0], 'alter table lamp\n    add room varchar(20) null;');
  const [view] = await of('lamp_rooms');
  assert.match(view, /^create (?:definer = \S+ )?view lamp_rooms as\n/u); assert.match(view, /select .*room.*\n?.*from .*lamp/su); assert.ok(!view.endsWith('\n'));
  const [none, forNone] = await of('lamps'); assert.equal(none, undefined); assert.deepEqual(forNone, [], 'the server is not asked');
  // An object that is gone meanwhile.
  const { query } = server(); await assert.rejects(objectStatement({ kind: 'table', schema: 'home', name: 'gone' }, query));
});

test('the window says where the object is, as the one of a SQLite name does', () => {
  const page = (word, ...rest) => namePage(namedObject(text, at(word), catalog()), ...rest);
  assert.deepEqual(page('lamp l', 'store', 'create table lamp;'), { title: 'lamp', rows: [['Data Source', 'store'], ['Schema', 'home'], ['Table', 'lamp']], contents: [], code: 'create table lamp;' });
  assert.deepEqual(page('room', 'store'), { title: 'room', rows: [['Data Source', 'store'], ['Schema', 'home'], ['Table', 'lamp'], ['Column', 'room']], contents: [] });
  assert.deepEqual(page('lamp_rooms', undefined, 'create view lamp_rooms'), { title: 'lamp_rooms', rows: [['Schema', 'home'], ['View', 'lamp_rooms']], contents: [], code: 'create view lamp_rooms' });
  assert.deepEqual(page('lamps', 'store').rows.slice(2), [['View', 'lamp_rooms'], ['Column', 'lamps']]);
});

/** The command with an editor of the text above. `source`: the editor is a console of that data source; `connected`: on its own connection. */
function host({ source, connected = false, explorer = 'store', dialect, sqlite } = {}) {
  const uri = { toString: () => 'file:///project/lamps.sql' }, document = { uri, languageId: 'sql', version: 1, isClosed: false, getText: () => text };
  const commands = new Map(), mysql = server(), state = { catalog: catalog(), identity: explorer ? { connection: 7, epoch: 1, database: 'home' } : null, busy: [], trusted: true };
  const vscode = { ConfigurationTarget: { Global: 1 }, Range: class {}, Position: class {},
    window: { activeTextEditor: { document, selection: { active: { line: 0, character: 0 } } }, visibleTextEditors: [], registerWebviewViewProvider: () => ({ dispose() {} }), onDidChangeTextEditorSelection: () => ({ dispose() {} }) },
    workspace: { get isTrusted() { return state.trusted; }, textDocuments: [document], getConfiguration: () => ({ get: (key, usual) => usual }), onDidChangeConfiguration: () => ({ dispose() {} }) },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() { commands.delete(id); } }; },
      async executeCommand(id, ...args) { if (id === 'rocketbrain.db.editorDocumentation') { state.busy.push('sqlite'); return sqlite?.(...args); } } } };
  // Only what lends a connection for a read may be used: anything that marks the data source busy is a mistake for a window under the mouse.
  const database = {
    liveConsoleDialect: () => dialect, consoleSourceId: () => source, editorSource: () => source ? { profileId: source, ...connected && { database: 'home' } } : undefined,
    describeEditorFile: () => ({ label: 'cellar · home' }), activeConnectionProfile: () => explorer ? { id: explorer, name: 'Store' } : undefined, liveCatalogIdentity: () => state.identity,
    async consoleObjects(given, options) { assert.equal(given, document); assert.ok(connected, 'a console that is not connected is left alone'); assert.equal(options.connectedOnly, true); assert.equal(options.catalog, state.catalog); state.busy.push('console'); return { login: state.login, read: action => action(mysql.query) }; },
    async lendCatalogService(work, { assertSource, writes }) { assert.notEqual(writes, true); assertSource(); state.busy.push('explorer'); return work({ _metadataQuery: mysql.query }); },
    withDatabaseAdmin() { throw Error('The data source would be marked busy.'); },
  };
  const controller = registerSqlDocumentation(vscode, { catalogOf: given => { assert.equal(given, document); return state.catalog; }, documentationAt: () => undefined },
    { database, dbConnections: { list: () => [{ id: 'cellar', profile: { name: 'Cellar' } }] } });
  const name = commands.get(COMMANDS.name);
  return { controller, state, mysql, document, ask: word => name(uri.toString(), typeof word === 'number' ? word : at(word)) };
}

test('a file without a data source of its own reads the statement over the connection of Database Explorer, once for each reading of its names', async t => {
  const h = host(); t.after(() => h.controller.dispose());
  assert.deepEqual(await h.ask('lamp l'), { title: 'lamp', rows: [['Data Source', 'Store'], ['Schema', 'home'], ['Table', 'lamp']], contents: [],
    code: '-- auto-generated definition\ncreate table lamp\n(\n    id   int auto_increment\n        primary key,\n    room varchar(20) null\n);' });
  assert.deepEqual(h.state.busy, ['sqlite', 'explorer'], 'the SQLite file is asked first');
  const sent = h.mysql.asked.length; assert.ok(sent > 0);
  assert.equal((await h.ask('lamp l')).code.split('\n')[1], 'create table lamp'); assert.equal(h.mysql.asked.length, sent, 'the same name again asks nothing');
  assert.equal(await h.ask('l.id'), undefined, 'the alias in front of a column is the name of nothing the source holds');
  assert.deepEqual((await h.ask(at('l.id', 2))).rows.at(-1), ['Column', 'id']); assert.ok(h.mysql.asked.length > sent);
  // The names were read anew: the statement may be another one.
  const again = h.mysql.asked.length; h.state.catalog = catalog(); await h.ask('lamp l'); assert.ok(h.mysql.asked.length > again);
  // Names of the text and places off a name have no window.
  assert.equal(await h.ask(' n from'), undefined); assert.equal(await h.ask('count'), undefined); assert.equal(await h.ask(text.length + 5), undefined); assert.equal(await h.ask(1.5), undefined);
});

test('the page of a SQLite name comes as it is, and consoles of other engines keep what they had', async t => {
  const page = { title: 'crate', rows: [['Table', 'crate']], contents: [] }, h = host({ sqlite: (uri, offset) => { assert.equal(uri, 'file:///project/lamps.sql'); return offset === at('lamp l') ? page : undefined; } });
  t.after(() => h.controller.dispose());
  assert.equal(await h.ask('lamp l'), page); assert.deepEqual(h.state.busy, ['sqlite']); assert.deepEqual(h.mysql.asked, []);
  const other = host({ dialect: 'postgresql', source: 'cellar', connected: true }); t.after(() => other.controller.dispose());
  assert.equal(await other.ask('lamp l'), undefined); assert.deepEqual(other.mysql.asked, []);
  const failing = host({ sqlite: () => { throw Error('no file'); } }); t.after(() => failing.controller.dispose());
  assert.equal((await failing.ask('lamp l')).title, 'lamp', 'a file that cannot answer does not stand in the way');
});

test('a console asks its own connection while it has one, and connects nothing for the window', async t => {
  const own = host({ source: 'cellar', connected: true }); t.after(() => own.controller.dispose());
  const page = await own.ask('lamp_rooms'); assert.deepEqual(page.rows, [['Data Source', 'Cellar'], ['Schema', 'home'], ['View', 'lamp_rooms']]); assert.match(page.code, /^create /u);
  assert.deepEqual(own.state.busy, ['sqlite', 'console'], 'whatever Database Explorer is connected to');
  // A console that is not connected has the statement when Database Explorer shows its data source, and the place of the object otherwise.
  const shown = host({ source: 'store' }); t.after(() => shown.controller.dispose());
  assert.match((await shown.ask('lamp l')).code, /create table lamp/u); assert.deepEqual(shown.state.busy, ['sqlite', 'explorer']);
  const away = host({ source: 'cellar' }); t.after(() => away.controller.dispose());
  assert.deepEqual(await away.ask('room'), { title: 'room', rows: [['Data Source', 'Cellar'], ['Schema', 'home'], ['Table', 'lamp'], ['Column', 'room']], contents: [] }); assert.deepEqual(away.mysql.asked, []);
  const nothing = host({ explorer: null }); t.after(() => nothing.controller.dispose());
  assert.deepEqual(await nothing.ask('lamp l'), { title: 'lamp', rows: [['Schema', 'home'], ['Table', 'lamp']], contents: [] });
  // A data source that is not saved is named as its editor names it.
  const unsaved = host({ source: 'attic' }); t.after(() => unsaved.controller.dispose()); assert.deepEqual((await unsaved.ask('lamp l')).rows[0], ['Data Source', 'cellar']);
});

test('a cached definition stays with its login and is never reused across a catalog, trust or SQL mode change', async t => {
  const h = host({ source: 'cellar', connected: true }); t.after(() => h.controller.dispose());
  h.state.login = 'old';
  assert.ok((await h.ask('lamp l')).code);
  const count = h.mysql.asked.length;
  h.state.login = 'new';
  assert.ok((await h.ask('lamp l')).code);
  assert.ok(h.mysql.asked.length > count);
  const original = h.mysql.query;
  for (const change of [() => { h.state.catalog = catalog(); }, () => { h.state.catalog.sqlMode.push('ANSI_QUOTES'); }, () => { h.state.trusted = false; }]) {
    h.state.catalog = catalog();
    h.mysql.query = async (...args) => { change(); return original(...args); };
    assert.equal(await h.ask('lamp l'), undefined);
  }
});

test('a server that fails or is slow leaves the window without the statement, and is asked again the next time', async t => {
  const h = host(); t.after(() => h.controller.dispose());
  const usual = h.mysql.query; let fail = true;
  h.mysql.query = async (...args) => { if (fail) { h.mysql.asked.push('failed'); throw Error('gone away'); } return usual(...args); };
  assert.deepEqual(await h.ask('lamp l'), { title: 'lamp', rows: [['Data Source', 'Store'], ['Schema', 'home'], ['Table', 'lamp']], contents: [] });
  fail = false; assert.match((await h.ask('lamp l')).code, /create table lamp/u);
  // The connection of Database Explorer changed while the statement was read.
  h.state.catalog = catalog(); h.mysql.query = async (...args) => { h.state.identity = { connection: 8, epoch: 2, database: 'home' }; return usual(...args); };
  assert.equal(await h.ask('lamp l'), undefined);
  // A slow server: the window does not wait for it longer than a moment.
  h.state.catalog = catalog(); h.mysql.query = usual; let release; const gate = new Promise(resolve => { release = resolve; });
  h.mysql.query = async (...args) => { await gate; return usual(...args); };
  const began = Date.now(), slow = await h.ask('lamp l'); assert.equal(slow.code, undefined); assert.ok(Date.now() - began >= STATEMENT_WAIT - 50 && Date.now() - began < STATEMENT_WAIT + 1500);
  release(); await new Promise(resolve => setTimeout(resolve, 20)); assert.match((await h.ask('lamp l')).code, /create table lamp/u, 'what arrived late is there for the next look');
  // A workspace that is not trusted, a text that changed while the server answered, and a closed controller.
  h.state.trusted = false; assert.equal(await h.ask('lamp l'), undefined); h.state.trusted = true;
  h.state.catalog = catalog(); h.mysql.query = async (...args) => { h.document.version = 2; return usual(...args); }; assert.equal(await h.ask('lamp l'), undefined);
  h.state.catalog = catalog(); h.mysql.query = usual; h.controller.dispose(); assert.equal(await h.ask('lamp l'), undefined);
});

/** The tool window beside the editor of the text above, with the real analysis. `file`: the editor is a SQL file over the connection of Database Explorer, and no console of a data source. */
async function beside(t, { file = false } = {}) {
  const { registerSQLAnalysis } = require('../src/db/sql-vscode'), { FOLLOW_DELAY, VIEW_ID } = require('../src/db/sql-documentation-vscode');
  class Emitter { listeners = new Set(); event = run => { this.listeners.add(run); return { dispose: () => this.listeners.delete(run) }; }; fire(value) { for (const run of [...this.listeners]) run(value); } dispose() {} }
  class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
  const positionAt = offset => { const before = text.slice(0, offset); return new Position(before.split('\n').length - 1, offset - before.lastIndexOf('\n') - 1); }, offsetAt = ({ line, character }) => (line ? text.indexOf('\n') + 1 : 0) + character;
  const uri = { scheme: 'file', path: '/project/lamps.sql', toString: () => 'file:///project/lamps.sql' }, document = { uri, languageId: 'sql', version: 1, isClosed: false, getText: () => text, positionAt, offsetAt }, editor = { document, selection: { active: positionAt(0) } };
  const none = () => ({ dispose() {} }), commands = new Map(), mysql = server(), select = new Emitter(), settings = {}, shown = [];
  const names = { ...catalog(), visibility: 'current-account', loadedAt: 'observed', coverage: { tables: 'loaded', columns: 'loaded' }, semanticContextObserved: true, tableNameCaseSensitive: false, serverVersion: '11.4.2-MariaDB' };
  let provider; const view = { webview: { html: '', onDidReceiveMessage: none }, onDidDispose: none };
  const vscode = { EventEmitter: Emitter, Position, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, Location: class {}, Hover: class { constructor(value) { this.contents = [value]; } }, MarkdownString: class { value = ''; appendText(more) { this.value += more; } }, Diagnostic: class {}, DiagnosticSeverity: {}, ConfigurationTarget: { Global: 1 },
    languages: new Proxy({ createDiagnosticCollection: () => ({ clear() {}, set() {}, delete() {}, dispose() {} }) }, { get: (own, name) => own[name] ?? none }),
    window: { activeTextEditor: editor, visibleTextEditors: [editor], showErrorMessage: async message => { throw Error(message); }, onDidChangeTextEditorSelection: select.event, registerWebviewViewProvider(id, value) { assert.equal(id, VIEW_ID); provider = value; return none(); } },
    workspace: { isTrusted: true, textDocuments: [document], getConfiguration: () => ({ get: (key, usual) => settings[key] ?? usual }), onDidChangeTextDocument: none, onDidCloseTextDocument: none, onDidChangeConfiguration: none,
      openTextDocument: async () => document },
    commands: { registerCommand(id, run) { commands.set(id, run); return none(); }, async executeCommand(id) { if (id === VIEW_ID + '.focus') provider.resolveWebviewView(view); } } };
  vscode.window.showTextDocument = async (_document, { selection }) => { shown.push(offsetAt(selection.start)); };
  const analysis = registerSQLAnalysis({}, vscode, { desktop: true, catalog: async () => names, catalogSnapshot: () => file ? names : undefined, onDidChangeDatabase: none, isProfileConsole: () => !file, profileCatalog: { key: () => 'session', read: async () => names } });
  const controller = registerSqlDocumentation(vscode, analysis, { dbConnections: { list: () => [{ id: 'cellar', profile: { name: 'Cellar' } }] }, database: { liveConsoleDialect: () => undefined, consoleSourceId: () => file ? undefined : 'cellar', editorSource: () => file ? undefined : { profileId: 'cellar', database: 'home' },
    consoleObjects: async () => ({ read: action => action(mysql.query) }), activeConnectionProfile: () => ({ id: 'cellar', name: 'Cellar' }), liveCatalogIdentity: () => ({ connection: 1, epoch: 1, database: 'home' }), lendCatalogService: work => work({ _metadataQuery: mysql.query }) } });
  t.after(() => { controller.dispose(); analysis.dispose(); });
  // They are read once nobody asked for 350 ms.
  if (!file) for (let turn = 0; turn < 20 && !analysis.catalogOf(document); turn++) await new Promise(resolve => setTimeout(resolve, 450));
  assert.ok(analysis.catalogOf(document), 'the names are there');
  const move = offset => { editor.selection = { active: positionAt(offset) }; select.fire({ textEditor: editor }); }, html = () => /<main[\s\S]*<\/main>|<body[\s\S]*/u.exec(view.webview.html)[0];
  return { controller, document, move, shown, html, places: offset => positionAt(offset), run: (name, ...args) => commands.get(COMMANDS[name])(...args), rest: () => new Promise(resolve => setTimeout(resolve, FOLLOW_DELAY + 150)) };
}

for (const file of [false, true]) test(`the tool window follows the caret and the mouse in a ${file ? 'SQL file over Database Explorer' : 'MariaDB console'} with the pages of the popup`, async t => {
  const h = await beside(t, { file }), row = (name, value) => `<b>${name}</b>: ${value}<`;
  const popup = await h.run('name', 'file:///project/lamps.sql', at('lamp l'));
  // Ctrl+Q twice opens the window with the page of the popup.
  await h.run('page', { key: popup.title, label: popup.title, text: require('../src/db/sql-documentation-vscode').sourceDocumentationText(popup), found: popup });
  assert.ok(h.html().includes(row('Table', 'lamp')) && !h.html().includes('<b>Column</b>'), h.html());
  h.move(at('lamp l')); await h.rest(); assert.equal(h.controller.snapshot().history, 1, 'the same page as the popup has');
  h.move(at('room')); await h.rest();
  assert.ok(h.html().includes(row('Column', 'room')) && h.html().includes('add room varchar(20) null'), h.html());
  // The mouse rests on another name.
  const over = async offset => { const { line, character } = h.places(offset); assert.equal(await h.run('hover', 'file:///project/lamps.sql', line, character), true); };
  await over(at('lamp_rooms')); assert.ok(h.html().includes(row('View', 'lamp_rooms')), h.html());
  await over(at('lamps')); assert.ok(h.html().includes(row('Column', 'lamps')), h.html());
  // A word without a page leaves the window as it is.
  await over(at('select')); h.move(at('select')); await h.rest(); assert.ok(h.html().includes(row('Column', 'lamps')), h.html());
  assert.equal(h.controller.snapshot().history, 4);
  // The place a page came from is found again, and Ctrl+Q without its popup opens the same page.
  h.move(at('room')); await h.rest(); assert.equal(await h.run('source'), true); assert.deepEqual(h.shown, [at('room')]);
  h.move(at('lamp l')); assert.equal(await h.run('open'), true); assert.ok(h.html().includes('create table lamp'), h.html());
});
