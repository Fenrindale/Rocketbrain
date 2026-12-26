'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { MysqlService } = require('../src/db/mysql');
const { ProjectTree } = require('../src/project-tree');
const { TableEditor } = require('../src/table-editor');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }

test('registered database workbench opens new tables at 500 rows unless the user chose another size', async () => {
  const shell = workstation(process.cwd(), new Map());
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  let configured;
  shell.vscode.workspace.getConfiguration = () => ({
    get: (key, fallback) => key === 'dataEditor.pageSize' && configured !== undefined ? configured : fallback
  });
  await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree,
    undefined, undefined, { sampleData: false });
  const editor = shell.context.subscriptions.find(item => item instanceof TableEditor);
  assert.ok(editor, 'the workbench registered its table editor');
  assert.equal(editor._defaultPageSize(), 500);
  configured = 120;
  assert.equal(editor._defaultPageSize(), 120, 'a chosen size of any kind counts');
  configured = 20000;
  assert.equal(editor._defaultPageSize(), 1000, 'this grid takes 1,000 rows at most');
  configured = 0;
  assert.equal(editor._defaultPageSize(), 1000, 'All opens with as many rows as this grid takes');
  configured = -3;
  assert.equal(editor._defaultPageSize(), 500, 'a size that is none uses the usual one');
  configured = 250;
  assert.equal(editor._defaultPageSize(), 250, 'a supported saved size remains effective');
});

test('a statement of a plain SQL file runs on the connection that such files share, whatever the page size is', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-plain-sql-')), file = path.join(folder, 'plain.sql'), sent = [];
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.writeFile(file, 'select 1');
  // The server is a stand-in from the point where the service would write to its socket.
  t.mock.method(MysqlService.prototype, 'metadata', async () => ({ dialect: 'mysql', serverVersion: '8.4.0', sqlMode: '', database: 'shop', loadedAt: '2026-01-01T00:00:00.000Z', tables: [], views: [], triggers: [] }));
  t.mock.method(MysqlService.prototype, '_ensureConnection', async session => { Object.assign(session, { connected: true, connectionId: 7, needsReconnect: false }); });
  t.mock.method(MysqlService.prototype, '_refreshState', async () => {});
  t.mock.method(MysqlService.prototype, '_stream', async (_session, sql, _values, { maxRows }) => { sent.push([sql, maxRows]); return { columns: ['n'], rows: [['1']], rowCount: 1, truncated: false, durationMs: 1 }; });
  for (const [size, most] of [[500, 500], [5000, 5000], [5001, 5000], [0, 5000]]) {
    const shell = workstation(folder, new Map()), { vscode } = shell, nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
    const quiet = part => new Proxy(part, { get: (own, key) => key in own ? own[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
    shell.context.extensionUri = vscode.Uri.file(folder);
    vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
    Object.assign(vscode, { Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, Selection: class { constructor(start, end) { Object.assign(this, { start, end, active: end }); } }, ThemeColor: class {} });
    vscode.workspace.getConfiguration = () => ({ get: (key, fallback) => key === 'dataEditor.pageSize' ? size : fallback, inspect: () => undefined });
    Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages) });
    vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
    vscode.window.createTextEditorDecorationType = () => ({ dispose() {} });
    const api = await registerDatabaseWorkbench(shell.context, vscode, ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
    await api.connectMysql({ host: '127.0.0.1', port: 3401, user: 'tester', password: 'synthetic', database: 'shop' });
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file)), editor = await vscode.window.showTextDocument(document);
    document.lineAt = line => ({ text: document.text, range: { end: { line, character: 8 } } });
    Object.assign(editor, { setDecorations() {}, selection: { isEmpty: false, start: 0, end: 8, active: 8 } });
    sent.length = 0;
    await shell.run('rocketbrain.runQuery').catch(() => {});
    const { state, error } = api.results().at(-1);
    assert.deepEqual([state, error, sent.find(([sql]) => sql === 'select 1')], ['done', undefined, ['select 1', most]], `page size ${size}`);
    await api.dispose();
  }
});

test('profile table DDL hides the general database status and restores it on other editors', async () => {
  const shell = workstation(process.cwd(), new Map());
  const visible = [];
  shell.vscode.window.createStatusBarItem = () => ({
    show() { visible.push(true); }, hide() { visible.push(false); }, dispose() {},
  });
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree,
    undefined, undefined, { sampleData: true });
  assert.equal(visible.at(-1), true);
  const ddl = { uri: { scheme: 'rocketbrain-object-source', query: 'rbDdlProfile=Owned Maria',
    toString: () => 'rocketbrain-object-source:/Database/Owned%20Maria/fixture/tables/departments?rbDdlProfile=Owned%20Maria' },
    languageId: 'sql', isClosed: false };
  await shell.vscode.window.showTextDocument(ddl);
  assert.equal(visible.at(-1), false);
  const ordinary = { uri: shell.vscode.Uri.file(__filename), languageId: 'sql', isClosed: false };
  await shell.vscode.window.showTextDocument(ordinary);
  assert.equal(visible.at(-1), true);
  await api.dispose();
});
