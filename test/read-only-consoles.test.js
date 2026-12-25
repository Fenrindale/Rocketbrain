'use strict';

// Which consoles count as read-only, and that the inspection of statements that change something hears of it. The real workbench, the real consoles on a file of SQLite and the
// real analysis; only the editor is a stand-in.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { normalizeProfile } = require('../src/db/connection-profiles');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { readOnlyConsoles } = require('../src/db/read-only-consoles');
const { ProjectTree } = require('../src/project-tree');
const { shop, sqlDesk } = require('./helpers/sql-desk');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
/** The workbench over two saved data sources of MySQL, one of them read-only, and one of SQLite. `profiles`: as they are saved. */
async function open(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-read-only-')), shell = workstation(folder, new Map()), { vscode } = shell;
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder); vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages) }); vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  const api = await registerDatabaseWorkbench(shell.context, vscode, ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  t.after(async () => { await api.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const saved = (name, change) => normalizeProfile({ id: randomUUID(), name, host: '127.0.0.1', port: 3306, user: 'reader', database: 'shop', ...change });
  const profiles = { free: saved('free'), locked: saved('locked', { writeProtection: { connectionReadOnly: true, tables: [] } }) }, byId = new Map(Object.values(profiles).map(profile => [profile.id, profile])), lite = randomUUID();
  api.attachConsoleConnector({ available: id => id === lite || byId.has(id), dialect: id => id === lite ? 'sqlite' : 'mysql', catalogKey: () => undefined, catalog: async () => undefined, connect: async () => undefined });
  const files = createManagedConsoleFiles(shell.context.globalStorageUri), show = async file => { const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file)); await vscode.window.showTextDocument(document); return document; };
  const consoleOf = async id => { const file = await files.createConsole(id); await fs.writeFile(file, 'delete from customer;'); return show(file); };
  return { api, folder, profiles, lite, show, consoleOf, readOnlyOf: readOnlyConsoles(api, id => byId.get(id)) };
}

test('a console without a session is as its data source is, and so is a SQL file with a data source', async t => {
  const { api, folder, profiles, lite, show, consoleOf, readOnlyOf } = await open(t);
  assert.deepEqual([readOnlyOf(await consoleOf(profiles.locked.id)), readOnlyOf(await consoleOf(profiles.free.id)), readOnlyOf(await consoleOf(lite))], [true, false, false]);
  const file = path.join(folder, 'change.sql'); await fs.writeFile(file, 'delete from customer;'); const document = await show(file); assert.equal(readOnlyOf(document), false);
  await api.attachSqlFile(document.uri, { id: profiles.locked.id, name: 'locked' }); assert.equal(readOnlyOf(document), true);
  await api.attachSqlFile(document.uri, { id: profiles.free.id, name: 'free' }); assert.equal(readOnlyOf(document), false);
  assert.equal(readOnlyOf(undefined), false);
});

test('a console with a session is as the session is, from the moment its mode changes', async t => {
  const { api, folder, lite, consoleOf, readOnlyOf } = await open(t), document = await consoleOf(lite), file = path.join(folder, 'shop.sqlite'), db = new DatabaseSync(file); db.exec('CREATE TABLE customer (id INTEGER PRIMARY KEY)'); db.close();
  await api.openLiveConsole({ profile: { id: lite, name: 'shop' }, label: 'shop', endpoint: 'here', routeKey: 'sqlite:shop', dialect: 'sqlite', createService: reporters => new LiveConsoleService(createSqliteSource({ file }), reporters), changed() {} }, { fileUri: document.uri.toString() });
  const [{ sessionId, id = sessionId }] = api.profileSessionList(), told = []; assert.equal(readOnlyOf(document), false);
  const listening = api.onDidChangeProfileSessions(() => { told.push(readOnlyOf(document)); });
  await api.configureConsoleSession(id, { readOnly: true }); assert.equal(readOnlyOf(document), true); assert.deepEqual(told.splice(0).at(-1), true, 'the consoles are looked at again, and then it is known');
  await api.configureConsoleSession(id, { readOnly: false }); assert.equal(readOnlyOf(document), false); assert.deepEqual(told.at(-1), false); listening.dispose();
});

test('a statement that changes something is marked while its console is read-only', async t => {
  const locked = new Set(), desk = await sqlDesk(t, { consoles: { 'a.sql': { catalog: shop('mysql') } }, readOnlyOf: document => locked.has(path.basename(document.uri.path)) }), document = desk.open('/project/a.sql', 'delete from customer where id = 1;\nselect name from customer;\n'), effects = marks => marks.filter(mark => mark.includes('SqlSideEffects'));
  assert.deepEqual(effects(await desk.settled(document)), []);
  locked.add('a.sql'); desk.sessions.fire(); assert.equal(effects(await desk.settled(document)).length, 1);
  locked.clear(); desk.sessions.fire(); assert.deepEqual(effects(await desk.settled(document)), []);
});

test('the extension asks for the mode of a console', async () => {
  assert.match(await fs.readFile(path.join(__dirname, '..', 'src', 'extension.js'), 'utf8'), /readOnlyOf: require\('\.\/db\/read-only-consoles'\)\.readOnlyConsoles\(database, savedProfileOf\)/u);
});
