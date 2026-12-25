'use strict';

// Ctrl+Enter in a console whose data source was removed, and in a SQL file that had it. The key needs rocketbrain.sqlToolbarRunnable
// (desktop/keyboard-defaults.cjs, held by desktop-keyboard-defaults.test.js), which was off there: nothing happened and nothing was said.
// The real workbench over a host without a server (sql-file-profiles-host.js).

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { ProjectTree } = require('../src/project-tree');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
const flush = () => new Promise(done => setImmediate(done));
const CONSOLE = 'Rocketbrain: The data source of this console was removed. Open a console of another data source to run its statements.';
const FILE = 'Rocketbrain: The data source of this SQL file was removed. Attach another one to run its statements.';

async function open(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-lost-source-')); t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const shell = workstation(folder, new Map()), { vscode, errors } = shell, contexts = new Map(), id = randomUUID(), state = { sources: [id], connects: 0 };
  // The parts of the editor that this host lacks do nothing here.
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder); vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages) }); vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  vscode.commands.registerCommand('setContext', (key, value) => { contexts.set(key, value); });
  const api = await registerDatabaseWorkbench(shell.context, vscode, ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false }); t.after(() => api.dispose());
  // Nobody finishes the connecting here, as when its window is closed.
  api.attachConsoleConnector({ available: one => state.sources.includes(one), dialect: () => 'sqlite', catalogKey: () => undefined, catalog: async () => ({}), connect: async () => { state.connects++; } });
  const show = async file => { const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file)); await vscode.window.showTextDocument(document); await flush(); return document; };
  const bar = () => Object.fromEntries(['Runnable', 'Autocommit', 'Explainable', 'Analysable'].map(name => [name, contexts.get(`rocketbrain.sqlToolbar${name}`)]));
  /** What is said for a command, once. */
  const said = async (command, ...args) => { errors.length = 0; await shell.run(command, ...args); return [...errors]; };
  return { folder, shell, api, id, state, show, bar, said };
}

test('Ctrl+Enter in the console of a removed data source says that it was removed', async t => {
  const { shell, api, id, state, show, bar, said } = await open(t), directory = createManagedConsoleFiles(shell.context.globalStorageUri).profileDirectory(id), file = path.join(directory, 'console.sql');
  await fs.mkdir(directory, { recursive: true }); await fs.writeFile(file, 'select 1;\n'); const document = await show(file);
  assert.deepEqual(bar(), { Runnable: true, Autocommit: true, Explainable: true, Analysable: false }); assert.deepEqual(await said('rocketbrain.runQuery'), []); assert.equal(state.connects, 1, 'with its data source it connects');
  state.sources = []; await shell.vscode.window.showTextDocument(document); await flush();
  assert.deepEqual(bar(), { Runnable: true, Autocommit: true, Explainable: false, Analysable: false }, 'the key works, and nothing can be explained'); assert.equal(api.canRunSql(document), false, 'no action offers to run it');
  // Execute, and what else a console connects for.
  for (const command of ['rocketbrain.runQuery', 'rocketbrain.sql.executeToFile', 'rocketbrain.sql.executeSelection', 'rocketbrain.consoleToolbar.transactionState', 'rocketbrain.consoleToolbar.schemaState']) assert.deepEqual(await said(command, document.uri), [CONSOLE], command);
  assert.equal(state.connects, 1); assert.equal(await api.consoleObjects(document), undefined);
  // The data source is back, as after an undone change of its file.
  state.sources = [id]; assert.deepEqual(await said('rocketbrain.runQuery'), []); assert.equal(state.connects, 2);
});

test('a SQL file whose data source was removed says so too, and one without a data source keeps its own way', async t => {
  const { folder, api, id, state, show, bar, said, shell } = await open(t), file = path.join(folder, 'intent.sql'), other = path.join(folder, 'other.sql');
  await fs.writeFile(file, 'select 1;\n'); await fs.writeFile(other, 'select 2;\n'); const document = await show(file); assert.equal(bar().Runnable, false);
  await api.attachSqlFile(document.uri, { id, name: 'one' }); await flush(); assert.deepEqual(bar(), { Runnable: true, Autocommit: true, Explainable: true, Analysable: false }); assert.equal(api.canRunSql(document), true);
  state.sources = []; await shell.vscode.window.showTextDocument(document); await flush(); assert.deepEqual(await said('rocketbrain.runQuery'), [FILE]);
  assert.deepEqual(bar(), { Runnable: true, Autocommit: true, Explainable: false, Analysable: false }, 'as in a console: the key works, and nothing can be explained'); assert.equal(api.canRunSql(document), false, 'no action offers to run it');
  await show(other); assert.equal(bar().Runnable, false, 'the toolbar of the file asks for a data source there');
});
