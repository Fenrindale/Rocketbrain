'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { registerAttachDataSource, executeRows, EXECUTE_COMMAND } = require('../src/db/attach-data-source-vscode');
const { identifyConnection } = require('../src/db/connection-security');
const { MysqlService } = require('../src/db/mysql');
const { ProjectTree } = require('../src/project-tree');
const { workstation } = require('./sql-file-profiles-host');

function host(t, engine = 'mysql') {
  const uri = { scheme: 'file', path: '/d:/shop/book.sql', fsPath: 'd:/shop/book.sql', toString: () => 'file:///d:/shop/book.sql' };
  const document = { uri, languageId: 'sql', version: 1, offsetAt: position => position };
  const editor = { document, selection: { active: 9, start: 9, end: 9 } };
  const source = { engine, id: 'a', revision: 3, name: 'Books', description: 'inventory' };
  const observed = { database: 'inventory', introspected: 'inventory', profileId: 'a',
    available: ['information_schema', 'inventory', 'orders', 'secondary'] };
  const h = { source, document, editor, observed, mode: 'datagrip', first: 'schema:a', pick: 'secondary', read: ['orders'],
    menus: [], errors: [], runs: [], states: [], sources: [source] };
  const commands = new Map();
  h.vscode = { workspace: { isTrusted: true, getWorkspaceFolder: () => ({ uri }) },
    window: { activeTextEditor: editor, showErrorMessage: error => h.errors.push(error) },
    commands: {
      registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      async executeCommand(id, request) {
        if (id === 'rocketbrain.runQuery') { h.runs.push('direct'); return; }
        if (id === 'rocketbrain.schemaCatalog.introspectedSchemas') {
          assert.equal(request.profileId, 'a'); h.onRead?.(); return h.read;
        }
        assert.equal(id, 'rocketbrain.desktop.newListPopup');
        h.menus.push(request);
        if (request.title === 'Data Sources') { h.onSource?.(); return h.first; }
        assert.equal(request.title, 'Choose Schema');
        h.onPick?.();
        return h.reply ?? request.rows.find(row => row.label === h.pick)?.id;
      }
    } };
  const database = {
    describeEditorFile() { if (h.attached) return { kind: 'query', profileId: h.attached }; },
    async attachSqlFile(file, item) {
      assert.equal(file, uri); h.attached = item.id; h.onAttach?.(); return { state: 'attached' };
    },
    async executeWithSchema(file, check, choose) {
      assert.equal(file, document);
      h.states.push('connected'); check();
      const chosen = await choose(observed);
      if (chosen === undefined) return;
      check(); h.onStarted?.(); check({ started: true }); h.runs.push(chosen); return 'done';
    },
    toldFailures: () => h.told
  };
  h.api = registerAttachDataSource(h.vscode, { database, getMode: () => h.mode, sources: () => h.sources });
  t.after(() => h.api.dispose());
  h.execute = () => commands.get(EXECUTE_COMMAND)();
  return h;
}

test('only MySQL, MariaDB and SQLite offer Choose Schema', () => {
  for (const engine of ['mysql', 'mariadb', 'sqlite', 'postgresql', 'duckdb', 'oracle', 'h2', undefined]) {
    const option = executeRows([{ id: 'a', name: 'Books', engine }], [])[0].rows[1];
    assert.equal(option.label, 'Choose Schema');
    assert.equal(!option.disabled, ['mysql', 'mariadb', 'sqlite'].includes(engine));
  }
});

for (const engine of ['mysql', 'mariadb']) test(`${engine}: pick a schema by its row, without running the default query`, async t => {
  const h = host(t, engine);
  h.onPick = () => { assert.equal(h.attached, 'a'); assert.deepEqual(h.runs, []); };
  assert.equal(await h.execute(), 'done');
  assert.deepEqual(h.errors, []);
  assert.deepEqual(h.runs, ['secondary']);
  const menu = h.menus[1];
  assert.ok(menu.caret && menu.untitled && menu.plain && menu.speedSearch);
  assert.deepEqual(menu.rows.map(r => [r.label, r.group]), [['inventory', undefined], ['orders', undefined],
    ['information_schema', 'Non-Introspected'], ['secondary', 'Non-Introspected']]);
  await h.execute();
  assert.deepEqual(h.runs, ['secondary', 'direct']);
  assert.equal(h.menus.length, 2);
});

test('a shared session starts at its current schema; a schema name cannot be mistaken for an action', async t => {
  const h = host(t);
  h.observed.database = 'secondary';
  h.observed.available.push('run:a', 'a`b');
  h.pick = 'run:a';
  await h.execute();
  assert.equal(h.menus[1].rows[0].label, 'secondary');
  assert.deepEqual(h.runs, ['run:a']);
  assert.equal(h.menus[1].rows.some(row => row.id === 'run:a'), false);
});

test('Escape, an unknown row, a disabled action and an empty SQLite list never run the SQL', async t => {
  for (const engine of ['mysql', 'mariadb', 'sqlite', 'postgresql']) {
    const h = host(t, engine);
    h.pick = undefined;
    if (engine === 'mariadb') h.reply = 'run:a';
    if (engine === 'sqlite') h.pick = 'Nothing to show';
    await h.execute();
    assert.deepEqual(h.runs, []);
    assert.equal(h.attached, engine === 'postgresql' ? undefined : 'a');
    if (engine === 'sqlite') {
      assert.deepEqual(h.states, []);
      assert.ok(h.menus[1].rows[0].disabled);
    }
  }
});

test('reject an invalid or unbounded schema list without sending it to the workbench', async t => {
  for (const bad of [['inventory', 'a\nb'], ['inventory', ''], ['inventory', 'x'.repeat(65)], ['other'], ['inventory', 'inventory'],
    ['inventory', ...Array.from({ length: 200 }, (_, i) => 's' + i)]]) {
    const h = host(t);
    h.observed.available = bad;
    await h.execute();
    assert.equal(h.menus.length, 1);
    assert.equal(h.errors.length, 1);
    assert.deepEqual(h.runs, []);
  }
});

test('once the statement was taken from the editor, typing and the focus are free, but not its file, source or trust', async t => {
  const run = async change => {
    const h = host(t);
    h.onStarted = () => change(h);
    await h.execute();
    return [h.runs.length, h.errors.length];
  };
  for (const change of [h => { h.vscode.window.activeTextEditor = undefined; }, h => { h.document.version++; }, h => { h.editor.selection.active++; }]) {
    assert.deepEqual(await run(change), [1, 0]);
  }
  for (const change of [h => { h.document.isClosed = true; }, h => { h.source.revision++; }, h => { h.vscode.workspace.isTrusted = false; }, h => { h.attached = 'other'; }, h => { h.mode = 'intellij'; }]) {
    assert.deepEqual(await run(change), [0, 1]);
  }
});

test('a failure that a balloon of the data source showed is not said again', async t => {
  for (const isTold of [true, false]) {
    const h = host(t);
    h.told = { mark: () => 4, isTold: (error, since) => { assert.match(error.message, /changed/); assert.equal(since, 4); return isTold; } };
    h.onPick = () => { h.source.revision++; };
    await h.execute();
    assert.deepEqual([h.runs.length, h.errors.length], [0, isTold ? 0 : 1]);
  }
});

/** The real workbench and MySQL service. Only what the service would write to its socket goes to this stand-in. */
async function managedHost(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-schema-')), schemas = ['information_schema', 'inventory', 'orders', 'secondary'];
  const { vscode: v, context, errors, run } = workstation(folder, new Map()), h = { v, errors, run, sent: [], connections: 0 };
  const schemaOf = new WeakMap(), noop = () => ({ dispose() {} });
  t.mock.method(MysqlService.prototype, 'metadata', async () => ({ dialect: 'mysql', serverVersion: '8.4.0', sqlMode: '', database: 'inventory',
    loadedAt: '2026-01-01T00:00:00.000Z', tables: [], views: [], triggers: [] }));
  t.mock.method(MysqlService.prototype, '_ensureConnection', async session => {
    if (session.connected) return;
    Object.assign(session, { connected: true, connectionId: ++h.connections, autocommit: true, inTransaction: false, transactionState: 'idle' });
    schemaOf.set(session, 'inventory');
  });
  t.mock.method(MysqlService.prototype, '_control', async (session, sql) => {
    const next = /^USE `(\w+)`$/u.exec(sql)?.[1];
    if (next) schemaOf.set(session, next);
    return { serverStatus: 2 };
  });
  t.mock.method(MysqlService.prototype, '_executeStream', async (session, sql, values) => {
    const answer = (columns, rows) => ({ columns, rows, fields: [], rowCount: rows.length, truncated: false, durationMs: 1, affectedRows: 0, warningCount: 0 });
    if (/ FROM information_schema\.SCHEMATA/u.test(sql)) return answer(['SCHEMA_NAME'], schemas.filter(name => !values?.length || name === values[0]).map(name => [name]));
    if (sql.startsWith('SELECT @@SESSION.sql_mode')) return answer(['a', 'b', 'c', 'd'], [['', '8.4.0', schemaOf.get(session), session.connectionId]]);
    h.sent.push([schemaOf.get(session), sql]);
    return answer(['here'], [[schemaOf.get(session)]]);
  });
  context.extensionUri = v.Uri.file(folder);
  v.Uri.joinPath = (uri, ...parts) => v.Uri.file(path.join(uri.fsPath, ...parts));
  v.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  v.window.createTreeView = () => ({ visible: false, selection: [], dispose() {}, onDidChangeActiveItem: noop, onDidChangeVisibility: noop });
  v.window.createWebviewPanel = () => ({ webview: { cspSource: 'https://test.local', asWebviewUri: String, onDidReceiveMessage: noop, postMessage() {} }, dispose() {} });
  v.Range = class { constructor(start, end) { Object.assign(this, { start, end }); } };
  v.workspace.getConfiguration = () => ({ get: (key, fallback) => key === 'openToolWindowAfterQueryExecution' ? 'never' : fallback });
  const config = { host: '127.0.0.1', port: 3401, user: 'tester', password: 'synthetic', database: 'inventory' };
  const source = h.source = { engine: 'mysql', id: randomUUID(), name: 'Books', description: 'inventory', revision: 1 };
  const profile = { ...config, ...source, password: undefined, provider: 'mysql', tls: { mode: 'disabled' } };
  class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
  const desktop = h.desktop = await registerDatabaseWorkbench(context, v, ProjectTree, Tree, undefined, undefined,
    { desktop: true, sampleData: false, datasetWorkflows: false, profileOf: id => id === source.id ? profile : undefined });
  const api = registerAttachDataSource(v, { database: desktop, getMode: () => 'datagrip', sources: () => [source] });
  t.after(async () => { api.dispose(); await desktop.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 4 }); });
  desktop.attachConsoleConnector({ available: id => id === source.id, dialect: () => undefined, connect: async uri => {
    h.opening = await desktop.openProfileConsole(identifyConnection(config, profile), { fileUri: uri.toString(), shown: true });
    return h.opening;
  } });
  v.commands.registerCommand('rocketbrain.desktop.newListPopup', async ({ title, rows }) => {
    if (title === 'Data Sources') return 'schema:' + source.id;
    await h.onPick?.();
    return rows.find(row => row.label === h.pick)?.id;
  });
  v.commands.registerCommand('rocketbrain.schemaCatalog.introspectedSchemas', () => ['inventory']);
  let files = 0;
  h.execute = async (sql, { pick, onPick, whole } = {}) => {
    const uri = v.Uri.file(path.join(folder, `t${++files}.sql`));
    await fs.writeFile(uri.fsPath, sql);
    const document = await v.workspace.openTextDocument(uri), editor = await v.window.showTextDocument(document);
    editor.selection = whole ? { active: sql.length, start: 0, end: sql.length, isEmpty: false } : { active: 1, start: 1, end: 1, isEmpty: true };
    Object.assign(h, { pick, onPick, editor, uri });
    h.sent.length = errors.length = 0;
    return run(EXECUTE_COMMAND);
  };
  h.close = () => desktop.closeConsoleSession(h.opening.sessionId);
  return h;
}

test('the managed console moves to the chosen schema before the statement and stays there', async t => {
  const h = await managedHost(t);
  await h.execute('select database();', { pick: 'secondary', onPick: () => assert.deepEqual(h.sent, []) });
  assert.deepEqual(h.errors, []);
  assert.deepEqual(h.sent, [['secondary', 'select database();']]);
  assert.equal(h.desktop.describeEditorFile(h.uri).database, 'secondary');
  await h.run('rocketbrain.runQuery', h.uri);
  assert.deepEqual(h.sent.map(([schema]) => schema), ['secondary', 'secondary']);
  await h.close();
  await h.execute('select database();', { pick: 'inventory' });
  assert.deepEqual(h.sent, [['inventory', 'select database();']]);
});

test('nothing is sent when the choice is cancelled or its console changed under the list', async t => {
  const h = await managedHost(t), write = 'insert into crate values (1);';
  const move = async schema => {
    const resource = h.uri, observed = await h.run('rocketbrain.consoleToolbar.schemaState', resource);
    await h.run('rocketbrain.consoleToolbar.setSchema', { resource, observed, schema });
  };
  for (const [what, pick, onPick] of [['Escape', undefined], ['reconnected', 'secondary', () => h.desktop.reconnectConsoleSession(h.opening.sessionId)],
    ['moved there and back', 'secondary', async () => { await move('orders'); await move('inventory'); }]]) {
    await h.execute(write, { pick, onPick });
    assert.deepEqual(h.sent, [], what);
    assert.equal(h.errors.length, what === 'Escape' ? 0 : 1, what);
    await h.close();
  }
});

test('a queued statement is checked again when its turn comes, and only the first one of a script', async t => {
  const h = await managedHost(t), send = MysqlService.prototype.query;
  let change = () => { h.source.revision++; };
  t.mock.method(MysqlService.prototype, 'query', function (sql, options) {
    const pending = send.call(this, sql, options);
    if (/^(?:insert|select 1)/u.test(sql)) change();
    return pending;
  });
  await h.execute('insert into crate values (1);', { pick: 'secondary' });
  assert.deepEqual(h.sent, []);
  await h.close();
  change = () => { h.editor.document.version++; h.v.window.activeTextEditor = undefined; };
  await h.execute('select 1;\nselect 2;\nselect 3;', { pick: 'secondary', whole: true });
  assert.deepEqual(h.errors, []);
  assert.deepEqual(h.sent, [1, 2, 3].map(n => ['secondary', `select ${n};`]));
});

for (const [what, change] of Object.entries({
  tab: h => { h.vscode.window.activeTextEditor = { ...h.editor }; },
  document: h => { h.editor.document = { ...h.document }; },
  edit: h => { h.document.version++; },
  close: h => { h.document.isClosed = true; },
  selection: h => { h.editor.selection.start--; },
  caret: h => { h.editor.selection.active++; },
  removed: h => { h.sources.length = 0; },
  revision: h => { h.source.revision++; },
  provider: h => { h.source.engine = 'sqlite'; },
  trust: h => { h.vscode.workspace.isTrusted = false; },
  mode: h => { h.mode = 'intellij'; },
  folder: h => { h.vscode.workspace.getWorkspaceFolder = () => undefined; },
  route: h => { h.attached = 'other'; },
  disposal: h => { h.api.dispose(); }
})) test(`a change of ${what} cancels the action at each step before execution`, async t => {
  for (const step of ['onSource', 'onAttach', 'onRead', 'onPick']) {
    const h = host(t);
    h[step] = () => change(h);
    await h.execute();
    assert.deepEqual(h.runs, [], step);
    if (step === 'onSource' || step === 'onAttach') assert.deepEqual(h.states, [], step);
    if (step !== 'onPick') assert.equal(h.menus.length, 1, step);
  }
});
