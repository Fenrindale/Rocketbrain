'use strict';

// What Drop, Rename and Modify ask about the open transactions of consoles (assertNoOpenWork in src/database-workbench.js), for a SQLite file.
// MySQL is in test/object-changes-wait.test.js. The workbench, the console and the file are real ones.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }

test('objects of a SQLite file wait until the transaction of a console of it ends', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-live-waits-')), shell = workstation(folder, new Map()), { vscode } = shell, id = randomUUID(), file = path.join(folder, 'one.sqlite');
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder); vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages) });
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  const db = new DatabaseSync(file); db.exec('create table crate(id integer)'); db.close();
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  t.after(async () => { await api.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 5 }); });
  const consoles = createLiveConsoles({ execute: async () => {}, database: api, sqliteAdapter: { list: () => [{ id, revision: 1, profile: { name: 'one', file } }] }, sqliteTree: { forget() {} } }), source = consoles.find(id);
  const own = await createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') }).createConsole(id); await fs.writeFile(own, 'insert into crate values (1);');
  const uri = vscode.Uri.file(own); await consoles.openConsole(source, { fileUri: uri.toString() });
  const editor = await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri)); editor.selection = { isEmpty: true, start: 1, end: 1, active: 1 };
  const command = async name => { await shell.run(`rocketbrain.${name}`); assert.deepEqual(shell.errors, []); }, ask = (...statements) => api.assertNoOpenWork(source.id, statements);
  const change = ['alter table crate rename to box;'], make = ['begin immediate;', 'create table shelf(id integer);', 'commit;'];

  assert.doesNotThrow(() => ask(...change));
  // The transaction of such a console begins with its first statement.
  await command('beginTransaction'); assert.doesNotThrow(() => ask(...change)); await command('runQuery');
  assert.throws(() => ask(...change), /^Error: Commit or roll back the transaction of .+ before changing database objects\.$/u);
  // The transaction locks the whole file, so a new table waits as well.
  assert.throws(() => ask(...make), /Commit or roll back/u); assert.throws(() => ask('create table shelf(id integer)'), /Commit or roll back/u);
  const other = new DatabaseSync(file); try { assert.throws(() => other.exec('create table shelf(id integer)'), /locked/u, 'as SQLite itself says'); } finally { other.close(); }
  await assert.rejects(consoles.run(source, change), /Commit or roll back/u);
  await command('rollback'); assert.doesNotThrow(() => ask(...change)); assert.doesNotThrow(() => ask(...make));
});
