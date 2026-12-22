'use strict';

// Two servers with a table of the same name: Database Explorer is connected to one, the console belongs to the other. What the console
// asks for happens on its own server only (docs/desktop-04810-console-own-source.md). Runs with ROCKETBRAIN_CONSOLE_SOURCE_LIVE=1.
const assert = require('node:assert/strict'), fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { randomUUID } = require('node:crypto'), { test } = require('node:test');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { registerObjectSources } = require('../src/db/object-source-vscode');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { identifyConnection } = require('../src/db/connection-security');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { quickEvaluation } = require('../src/db/sql-evaluate');
const { workstation } = require('./sql-file-profiles-host');

test('Rename, Modify, New and Edit Data of a MariaDB console work on its own server, whatever Database Explorer shows', {
  skip: process.env.ROCKETBRAIN_CONSOLE_SOURCE_LIVE !== '1', timeout: 600000
}, async t => {
  const { startFixture } = require('../scripts/integration-db'), folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-own-source-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const servers = [];
  t.after(async () => { for (const server of servers) await server.stop(); });
  for (const name of ['shown', 'own']) {
    const server = await startFixture();
    servers.push(server);
    await server.withAdmin(async admin => {
      await admin.query('CREATE TABLE rocketbrain_fixture.crate (id INT PRIMARY KEY, label VARCHAR(40))');
      await admin.query('INSERT INTO rocketbrain_fixture.crate VALUES (1, ?)', [name]);
      await admin.query('CREATE VIEW rocketbrain_fixture.crate_labels AS SELECT label FROM rocketbrain_fixture.crate');
    });
  }
  const [shown, own] = servers, names = server => server.withAdmin(async admin => (await admin.query(
    "SELECT TABLE_NAME AS t, GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION) AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = 'rocketbrain_fixture' AND TABLE_NAME LIKE 'crate%' GROUP BY TABLE_NAME ORDER BY TABLE_NAME"))[0]
    .map(row => `${row.t}(${row.c})`));
  const shell = workstation(folder, new Map()), { vscode } = shell;
  // The parts of the editor this host lacks do nothing here.
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder);
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  vscode.window.createWebviewPanel = () => ({ webview: { cspSource: 'https://grid.test', asWebviewUri: address => address.toString(), onDidReceiveMessage() {}, postMessage() {} }, dispose() {} });
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages ?? {}) });
  class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  t.after(() => api.dispose());
  const configOf = (server, id, more) => identifyConnection({ ...server.config, ...more }, { ...server.config, ...more, password: undefined, id, name: id === ids.shown ? 'shown server' : 'own server' });
  const ids = { shown: randomUUID(), own: randomUUID() };
  await api.connectMysql(configOf(shown, ids.shown));
  assert.equal(api.activeConnectionProfile().id, ids.shown);
  const file = await createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') }).createConsole(ids.own);
  await fs.writeFile(file, 'select label from crate;\n');
  const uri = vscode.Uri.file(file);
  await api.openProfileConsole(configOf(own, ids.own), { fileUri: uri.toString() });
  const document = await vscode.workspace.openTextDocument(uri);
  assert.deepEqual(api.editorSource(uri), { profileId: ids.own, database: 'rocketbrain_fixture' });

  const objectSources = registerObjectSources(vscode, { database: api, desktop: true }), asked = [], answers = [], renamed = [];
  const execute = vscode.commands.executeCommand.bind(vscode.commands);
  const host = { ...vscode, workspace: vscode.workspace, window: { showErrorMessage: async text => { asked.push(['error', text]); }, showWarningMessage: async text => { asked.push(['warning', text]); },
    withProgress: (_, run) => run({ report() {} }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }) },
  commands: { executeCommand: async (id, request, ...rest) => { if (!/^rocketbrain\.desktop\./u.test(id)) return execute(id, request, ...rest); asked.push([id, request]); return answers.shift()?.(request); } } };
  const actions = createTreeObjects(host, { database: api, objectSources, dbConnections: {}, renames: () => ({ sourceRename: async (...values) => { renamed.push(values); } }) });
  const before = await names(shown);
  assert.deepEqual(before, ['crate(id,label)', 'crate_labels(label)']);

  // Rename a column, then the table: the statements run on the server of the console.
  answers.push(() => ({ name: 'title' }));
  assert.deepEqual(await actions.renameNamed({ uri: uri.toString(), table: 'crate', column: 'label' }), { state: 'applied' });
  assert.equal(asked[0][0], 'rocketbrain.desktop.renameObject');
  answers.push(() => ({ name: 'box' }));
  assert.deepEqual(await actions.renameNamed({ uri: uri.toString(), table: 'crate' }), { state: 'applied' });
  assert.deepEqual([await names(shown), (await names(own)).filter(name => !name.startsWith('crate_labels'))], [before, []], 'the other server keeps its table');
  await own.withAdmin(async admin => { const [rows] = await admin.query('SELECT * FROM rocketbrain_fixture.box'); assert.deepEqual(rows.map(row => ({ ...row })), [{ id: 1, title: 'own' }]); });
  assert.deepEqual(renamed, [], 'the SQL files of the project belong to the source of Database Explorer');

  // Modify reads the table of the console's server, and New ▸ Column begins from it.
  await actions.modifyNamed({ uri: uri.toString(), table: 'box', column: 'title' });
  const [, modify] = asked.at(-1);
  assert.deepEqual([modify.place, modify.model.columns.map(column => column.name)], ['rocketbrain_fixture [own server]', ['id', 'title']]);
  await actions.newNamed({ uri: uri.toString(), table: 'box', kind: 'column' });
  assert.deepEqual([asked.at(-1)[1].place, Boolean(asked.at(-1)[1].add)], ['rocketbrain_fixture [own server]', true]);
  // Edit Data shows the rows of that server.
  await actions.editDataNamed({ uri: uri.toString(), table: 'box' });
  let grid;
  for (let turn = 0; turn < 100 && !(grid?.result?.rows); turn++) { await new Promise(resolve => setTimeout(resolve, 100)); grid = api.results().find(item => item.surface === 'table'); }
  assert.deepEqual([grid.sourceLabel, grid.result.rows.map(row => row.map(String))], ['own server', [['1', 'own']]]);
  // Nothing of that name is on the server of the console any more: the other one is not asked instead.
  await assert.rejects(actions.modifyNamed({ uri: uri.toString(), table: 'crate' }));
  assert.ok(asked.every(([id]) => id !== 'error'), JSON.stringify(asked.filter(([id]) => id === 'error')));

  // A console in a transaction changes nothing: an ALTER of another session would wait for it.
  await vscode.window.showTextDocument(document);
  await vscode.commands.executeCommand('rocketbrain.beginTransaction', uri);
  await api.evaluateInConsole(document, 'select * from box');
  assert.equal(api.managedConsoleSession(uri).inTransaction, true);
  asked.length = 0;
  answers.push(() => ({ name: 'crate' }));
  await assert.rejects(actions.renameNamed({ uri: uri.toString(), table: 'box' }), /Commit or roll back the transaction of this console/u);
  assert.ok((await names(own)).every(name => !name.startsWith('crate(')), 'the table keeps its name');
  await vscode.commands.executeCommand('rocketbrain.rollback', uri);
  assert.equal(api.managedConsoleSession(uri).inTransaction, false);
  answers.length = 0;
  // One of a read-only data source changes nothing either.
  await api.evaluateInConsole(document, 'select 1');
  // Evaluate names the types of the server.
  await own.withAdmin(admin => admin.query("CREATE TABLE rocketbrain_fixture.kinds (a INT, b BIGINT UNSIGNED, c DECIMAL(10,2), d DOUBLE, e VARCHAR(20), f VARBINARY(20), g CHAR(3), h TEXT, i BLOB, j DATETIME, k DATE, l ENUM('x','y'), m SET('x','y'), n TINYINT, o LONGTEXT)"));
  assert.deepEqual(quickEvaluation(await api.evaluateInConsole(document, 'select * from kinds')).columns.map(column => column.type),
    ['int', 'bigint', 'decimal', 'double', 'varchar', 'varbinary', 'char', 'text', 'blob', 'datetime', 'date', 'enum', 'set', 'tinyint', 'text']);
  assert.equal(api.managedConsoleSession(uri).connected, true);
  const guarded = randomUUID(), other = vscode.Uri.file(await createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') }).createConsole(guarded));
  await api.openProfileConsole(identifyConnection({ ...own.config, writeProtection: { connectionReadOnly: true } }, { ...own.config, password: undefined, id: guarded, name: 'guarded', writeProtection: { connectionReadOnly: true } }), { fileUri: other.toString() });
  await vscode.workspace.openTextDocument(other);
  await assert.rejects(actions.renameNamed({ uri: other.toString(), table: 'box' }), /read only/u);
});
