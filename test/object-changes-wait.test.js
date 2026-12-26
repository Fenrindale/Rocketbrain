'use strict';

// Drop, Rename and Modify wait for the open transactions of the query consoles (assertNoOpenWork in src/database-workbench.js,
// docs/desktop-04970-trust-menus-execute.md). The workbench and its MySQL service are the real ones; only the connection of the driver is a stand-in.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { identifyConnection } = require('../src/db/connection-security');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { createSourceContents } = require('../src/db/source-contents');
const { makesOnlyNew } = require('../src/db/new-objects');
const { mysqlChanges } = require('../src/db/mysql-table-model'), { mysqlName } = require('../src/db/mysql-ddl');
const { schemaServer } = require('./helpers/schema-server');
const { workstation } = require('./sql-file-profiles-host');

const newProfile = name => ({ id: randomUUID(), name, group: '', color: 'none', host: `${name}.example.test`, port: 3306, user: 'solo', database: 'app', provider: 'mariadb', tls: { mode: 'disabled' }, ssh: null });

/** A window that is connected to the data source orchard, with consoles of it and of another one. */
async function newWindow(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-waits-')), server = schemaServer({ app: [{ name: 'trees', columns: 2 }] });
  t.mock.method(require('mysql2'), 'createConnection', server.createConnection);
  const shell = workstation(folder, new Map()), { vscode } = shell, orchard = newProfile('orchard'), cellar = newProfile('cellar');
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder); vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = nothing; vscode.window.createTreeView = nothing;
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages), TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    TreeItem: class { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }, ThemeIcon: class {}, ThemeColor: class {} });
  const contents = createSourceContents({ root: folder }), files = createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') });
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, SchemaTree, undefined, undefined,
    { desktop: true, sampleData: false, datasetWorkflows: false, contents, profileOf: id => [orchard, cellar].find(profile => profile.id === id) });
  t.after(async () => { await api.dispose(); await contents.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 5 }); });
  api.nameConsoles(uri => path.basename(uri.fsPath, '.sql'));
  const configOf = profile => identifyConnection({ host: profile.host, port: profile.port, user: profile.user, database: profile.database, password: 'only of this test' }, profile);
  await api.connectMysql(configOf(orchard));
  /** Opens a console and gives what is run in it. */
  const newConsole = async profile => {
    const file = await files.createConsole(profile.id); await fs.writeFile(file, 'select 1;'); const uri = vscode.Uri.file(file);
    const { sessionId } = await api.openProfileConsole(configOf(profile), { fileUri: uri.toString() }), document = await vscode.workspace.openTextDocument(uri);
    const command = id => async () => { await vscode.window.showTextDocument(document); await shell.run(id); assert.deepEqual(shell.errors, []); };
    return { document, sessionId, name: path.basename(file, '.sql'), begin: command('rocketbrain.beginTransaction'), commit: command('rocketbrain.commit'), rollback: command('rocketbrain.rollback') };
  };
  const change = (...statements) => api.runCatalogStatements({ statements, assertSource() {} });
  /** The statements that reached the server and are among `statements`. */
  const sent = () => server.asked.filter(sql => /^(?:DROP|RENAME|ALTER|CREATE (?:TABLE|INDEX|VIEW))/u.test(sql));
  return { api, server, newConsole, change, sent, orchard, cellar };
}

test('Drop, Rename and Modify wait until the transaction of a console of the data source ends', async t => {
  const { newConsole, change, sent, orchard } = await newWindow(t), one = await newConsole(orchard), two = await newConsole(orchard);
  assert.equal((await change('DROP TABLE trees')).completed, 1, 'consoles without a transaction hold nothing back');
  await two.begin();
  for (const sql of ['DROP TABLE trees', 'RENAME TABLE trees TO bushes', 'ALTER TABLE trees ADD height int', 'CREATE INDEX by_height ON trees (height)', 'CREATE OR REPLACE VIEW tall AS SELECT 1']) {
    await assert.rejects(change(sql), error => error.message === `Commit or roll back the transaction of ${two.name} before changing database objects.`, sql);
  }
  await assert.rejects(change('CREATE TABLE baskets (id int)', 'DROP TABLE trees'), /Commit or roll back/u);
  assert.deepEqual(sent(), ['DROP TABLE trees'], 'nothing went to the server meanwhile');
  // A new table, view or schema waits for nobody, as the original creates it at once.
  assert.equal((await change('CREATE TABLE baskets (id int)')).completed, 1);
  assert.equal((await change('CREATE TABLE crates (id int, size int)', 'CREATE INDEX by_size ON crates (size)')).completed, 2, 'with its indexes');
  // The server locks the table that a foreign key names.
  await assert.rejects(change('CREATE TABLE fruit (id int, tree int, FOREIGN KEY (tree) REFERENCES trees (id))'), /Commit or roll back/u);
  await one.begin(); await two.commit(); await assert.rejects(change('DROP TABLE trees'), new RegExp(`transaction of ${one.name} `, 'u'));
  await one.rollback(); assert.equal((await change('DROP TABLE trees', 'ALTER TABLE baskets ADD size int')).completed, 2);
});

test('a console of another data source holds nothing back, and one that lost its connection only with a transaction', async t => {
  const { api, server, newConsole, change, orchard, cellar } = await newWindow(t), other = await newConsole(cellar), idle = await newConsole(orchard);
  const breakAll = () => { for (const connection of server.connections) if (connection.options.host === orchard.host) connection.emit('error', Object.assign(Error('Connection lost'), { code: 'PROTOCOL_CONNECTION_LOST', fatal: true })); };
  await other.begin(); assert.equal((await change('DROP TABLE trees')).completed, 1);
  assert.throws(() => api.assertNoOpenWork(cellar.id, ['DROP TABLE trees']), /Commit or roll back/u); assert.doesNotThrow(() => api.assertNoOpenWork(orchard.id, ['DROP TABLE trees']));
  breakAll(); assert.equal((await change('DROP TABLE trees')).completed, 1);
  const busy = await newConsole(orchard); await busy.begin(); breakAll();
  await assert.rejects(change('DROP TABLE trees'), error => error.message === `It is not known how the transaction of ${busy.name} ended. Reconnect or close it before changing database objects.`);
  assert.notEqual(idle.name, busy.name);
});

test('objects that are changed from a console wait for the other consoles of its data source too', async t => {
  const { api, newConsole, sent, orchard } = await newWindow(t), one = await newConsole(orchard), two = await newConsole(orchard);
  const objects = await api.consoleObjects(one.document), change = () => objects.run({ statements: ['DROP TABLE trees'] });
  await two.begin(); await assert.rejects(change(), new RegExp(`transaction of ${two.name} `, 'u')); await two.rollback();
  await one.begin(); await assert.rejects(change(), /transaction of this console/u); await one.commit();
  assert.deepEqual(sent(), []); assert.equal((await change()).completed, 1); assert.deepEqual(sent(), ['DROP TABLE trees']);
});

test('what the Create window writes for a new table makes only new objects, unless a foreign key names another table', () => {
  const column = (id, name) => ({ id, name, comment: '', type: 'int', notNull: false, counted: false, kind: 'NORMAL', expression: '', hidden: false, onUpdate: '', collation: '' });
  const key = table => ({ id: 'k', name: 'to_box', table, columns: [{ column: 'b', target: 'id' }], onDelete: 'no action', onUpdate: 'no action' });
  const model = (name, ...foreignKeys) => ({ table: { name, comment: 'references trees', engine: '', collation: '', options: '', partition: [] }, columns: [column('a', 'id'), column('b', 'on')], keys: [], foreignKeys, checks: [],
    indexes: [{ id: 'i', name: 'by on', comment: '', unique: true, type: 'btree', where: '', columns: [{ column: 'b', order: '' }] }], triggers: [{ id: 't', name: 'seen', definer: '`solo`@`%`', events: 'INSERT', turn: 'AFTER', source: 'begin\n  delete from trees;\nend' }] });
  const facts = { engine: 'InnoDB', collation: 'utf8mb4_general_ci', collations: { utf8mb4: 'utf8mb4_general_ci' } };
  const write = given => mysqlChanges(undefined, { family: 'mysql', dialect: 'mariadb', ...given }, { facts, prefix: 'app.', label: name => mysqlName(name, 'mariadb') });
  for (const name of ['basket', '새 표', 'my "new" `table`']) {
    const list = write(model(name)); assert.ok(list.length > 2, list.join('\n')); assert.equal(makesOnlyNew(list), true, list.join('\n'));
    assert.equal(makesOnlyNew(write(model(name, key(name)))), true, 'a key to the table itself');
    assert.equal(makesOnlyNew(write(model(name, key('trees')))), false, write(model(name, key('trees'))).join('\n'));
  }
  assert.equal(makesOnlyNew(['create table a (id int)', 'create table b (a int references a (id))']), true);
  for (const sql of ['create view v as select 1', 'CREATE SCHEMA app2', '-- new\ncreate database app3', 'create table if not exists `x`.`y` (id int)']) assert.equal(makesOnlyNew([sql]), true, sql);
  // A schema is chosen for the statements behind it, and those are looked at as before.
  assert.equal(makesOnlyNew(['use `shop test`;', 'create view v as select 1']), true); assert.equal(makesOnlyNew(['use shop;', 'drop table a']), false);
  for (const list of [['create index i on trees (id)'], ['create table basket (id int)', 'create index i on app.trees (id)'], ['create trigger seen after insert on trees for each row set @a = 1'], ['create or replace view v as select 1'], ['create table basket (id int)', 'drop table trees'],
    ['drop table trees /* create table */'], ['alter table trees rename to bushes']]) assert.equal(makesOnlyNew(list), false, list.join('\n'));
});
