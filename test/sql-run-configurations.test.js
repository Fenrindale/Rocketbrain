'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { registerSqlRunConfigurations } = require('../src/db/sql-run-configurations-vscode');
const { registerSqlScripts } = require('../src/db/sql-script-vscode');
const { MysqlService } = require('../src/db/mysql');
const { tableLayoutConnectionKey } = require('../src/db/result-layouts');

const runContext = 'rocketbrain.sql.runContextConfiguration';
const pickRun = 'rocketbrain.sql.pickRunConfiguration';
const runPickedFile = 'rocketbrain.sql.runPickedFile';
const uri = text => {
  const value = new URL(text);
  return { scheme: value.protocol.slice(0, -1), path: value.pathname, toString: () => value.toString() };
};

function harness({ state = new Map(), mysql, activate = true } = {}) {
  const commands = new Map(), documents = new Map(), errors = [], reports = [], status = [], savedProfiles = [];
  const openings = [], providers = new Map();
  const instance = { pick: () => undefined, input: () => undefined, chooseFiles: () => undefined, run: (...args) => commands.get(args.shift())(...args) };
  const row = { id: 'profile-01', revision: 1, profile: { id: 'profile-01', name: 'Fixture database', host: '127.0.0.1',
    port: 3306, user: 'rb_fixture', database: 'rocketbrain_fixture' } };
  const targetConnection = tableLayoutConnectionKey(row.profile, row.profile);
  savedProfiles.push(row);
  let live = activate ? { connection: targetConnection, epoch: 1, database: row.profile.database } : undefined;
  let progressListener, nextResult = 0;
  const context = { workspaceState: { get: (key, fallback) => state.get(key) ?? fallback,
    update: async (key, value) => { state.set(key, structuredClone(value)); } } };
  const vscode = {
    Uri: { parse: uri }, ProgressLocation: { Notification: 15 },
    workspace: {
      isTrusted: true,
      getWorkspaceFolder: resource => resource.path.startsWith('/workspace/') ? { uri: uri('file:///workspace/') } : undefined,
      onDidCloseTextDocument: () => ({ dispose() {} }),
      registerTextDocumentContentProvider: (scheme, provider) => { providers.set(scheme, provider); return { dispose() {} }; },
      async openTextDocument(resource) {
        openings.push(resource.toString());
        if (resource.scheme === 'rocketbrain-script-review') return { uri: resource };
        if (!documents.has(resource.toString())) throw Error('Configured fixture input is missing.');
        return documents.get(resource.toString());
      }
    },
    commands: {
      registerCommand(id, command) { commands.set(id, command); return { dispose: () => commands.delete(id) }; },
      async executeCommand(id, profileId) {
        assert.equal(id, 'rocketbrain.connections.connect');
        assert.equal(profileId, row.id);
        live = { connection: targetConnection, epoch: 3, database: row.profile.database };
        status.push('activated');
      }
    },
    window: {
      activeTextEditor: undefined,
      showQuickPick: (items, options) => instance.pick(items, options.title),
      showInputBox: options => instance.input(options.title),
      showOpenDialog: options => instance.chooseFiles(options),
      showErrorMessage: async value => errors.push(value),
      showWarningMessage: async (...args) => instance.warn?.(...args),
      showTextDocument: async () => {},
      withProgress: async (options, action) => {
        assert.equal(options.cancellable, true);
        status.push(options.title);
        return action({ report({ message }) { status.push(message); } }, { isCancellationRequested: false,
          onCancellationRequested(handler) { progressListener = handler; return { dispose() { progressListener = undefined; } }; } });
      }
    }
  };
  const database = {
    isProfileSql: document => document?.attached === true,
    liveCatalogIdentity: () => live,
    savedQueryTarget: () => ({ profile: activate || live ? { id: row.id } : undefined, label: row.profile.name }),
    source: () => 'Fixture', showResults: async () => {},
    describeSqlScript: async (sql, { document, inspectParameters }) => ({ ...await mysql.describeScript(sql, { inspectParameters }),
      connectionEpoch: live.epoch, documentUri: document.uri.toString() }),
    previewSqlScript: async (sql, { document, parameters }) => ({ ...await mysql.previewScript(sql, { parameters }),
      connectionEpoch: live.epoch, documentUri: document.uri.toString() }),
    discardSqlScript: id => mysql.discardScript(id),
    async runSqlScript(request) {
      const report = await mysql.runScript(request);
      reports.push(report);
      return report;
    },
    scriptResultBegin: () => ++nextResult,
    scriptResultFinish: () => {}
  };
  const sqlScripts = mysql ? registerSqlScripts(context, vscode, { database }) : { runDocument: async (document, check, signal) => {
    check();
    assert.equal(signal.aborted, false);
    status.push('run ' + document.uri.path);
    instance.onRun?.();
    return { state: 'completed' };
  } };
  const app = registerSqlRunConfigurations(context, vscode, { database, dbConnections: { list: () => savedProfiles }, sqlScripts });
  Object.assign(instance, { app, errors, reports, status, openings, providers, vscode, state, row, database, sqlScripts,
    use(resource, text) {
      const document = { uri: uri(resource), version: 1, languageId: 'sql', getText: () => text, isClosed: false };
      documents.set(document.uri.toString(), document);
      vscode.window.activeTextEditor = { document, selection: { isEmpty: false } };
      return document;
    },
    disconnect() { live = undefined; },
    setUnexpectedRoute() { live = { connection: 'another-endpoint', epoch: 1, database: row.profile.database }; },
    bumpEpoch() { live = { ...live, epoch: live.epoch + 1 }; },
    cancel: () => progressListener?.(),
    async close() { app.dispose(); await sqlScripts.dispose?.(); }
  });
  return instance;
}

test('a Database Script of Run/Debug Configurations connects its data source and tells each statement in the Run window', async t => {
  const h = harness({ activate: false }); t.after(() => h.close());
  const { scriptRuns } = h.app, lines = [], seen = [];
  assert.deepEqual(scriptRuns.dataSources(), [{ id: 'profile-01', name: 'Fixture database', namespace: 'rocketbrain_fixture' }]);
  // The typed SQL comes from a document of its own scheme; an untitled document would open as an editor tab.
  const open = h.vscode.workspace.openTextDocument, { providers } = h;
  h.vscode.Uri.from = parts => ({ ...parts, toString: () => `${parts.scheme}:${parts.path}` });
  h.vscode.workspace.openTextDocument = async resource => resource.scheme !== 'rocketbrain-database-script' ? open(resource)
    : { uri: resource, version: 1, languageId: 'sql', isClosed: false, getText: () => providers.get(resource.scheme).provideTextDocumentContent(resource) };
  h.vscode.Uri.file = file => uri('file://' + file);
  let answer = { state: 'completed', completed: 2, failed: 0, notRun: 0, durationMs: 7, statements: [
    { sql: 'SELECT\n  1', status: 'completed', durationMs: 3, rowCount: 1, affectedRows: 0 },
    { sql: 'DELETE FROM t', status: 'completed', durationMs: 4, rowCount: 0, affectedRows: 2 }] };
  h.sqlScripts.runDocument = async (document, check, signal, options) => { check(); seen.push([document.getText(), options.quiet]); return answer; };
  const write = (text, category = 'stdout') => {
    // The time of each line goes to the millisecond, as in DataGrip.
    assert.match(text, /^\[\d{4}-\d\d-\d\d \d\d:\d\d:\d\d:\d{3}\] /u);
    lines.push(category + ' ' + text.slice(26).trimEnd());
  };
  assert.equal(await scriptRuns.run({ targets: [{ id: 'profile-01' }], scriptText: 'SELECT 1; DELETE FROM t', write }), 0);
  assert.deepEqual(seen, [['SELECT 1; DELETE FROM t', true]]);
  assert.ok(h.status.includes('activated'), 'the data source was connected');
  assert.deepEqual(lines, ['stdout Connecting to Fixture database (rocketbrain_fixture)', 'stdout Running the SQL of this configuration', 'stdout SELECT 1',
    'stdout   done in 3 ms, 1 row', 'stdout DELETE FROM t', 'stdout   done in 4 ms, 2 rows changed', 'stdout 2 of 2 statements ran in 7 ms']);
  // Files run in their order and a failed statement ends the run.
  h.use('file:///workspace/one.sql', 'SELECT 2;');
  answer = { state: 'failed', completed: 0, failed: 1, notRun: 1, durationMs: 2, statements: [{ sql: 'SELECT nope', status: 'failed', durationMs: 2, error: 'Unknown column' }] };
  lines.length = 0;
  assert.equal(await scriptRuns.run({ targets: [{ id: 'profile-01', namespace: 'rocketbrain_fixture' }], scriptMode: 'files', files: ['/workspace/one.sql'], write }), 1);
  assert.deepEqual(lines.slice(1), ['stdout Running /workspace/one.sql', 'stdout SELECT nope', 'stderr Unknown column', 'stdout 0 of 2 statements ran in 2 ms, 1 failed, 1 not run']);
  // A closed review runs nothing.
  answer = undefined; lines.length = 0;
  assert.equal(await scriptRuns.run({ targets: [{ id: 'profile-01' }], scriptText: 'UPDATE t SET a = 1', write }), 1);
  assert.equal(lines.at(-1), 'stderr Not run: the review was closed.');
  await assert.rejects(scriptRuns.run({ targets: [{ id: 'gone' }], scriptText: 'SELECT 1', write }), /no longer exists/u);
  await assert.rejects(scriptRuns.run({ targets: [{ id: 'profile-01', namespace: 'other' }], scriptText: 'SELECT 1', write }), /rocketbrain_fixture only/u);
  await assert.rejects(scriptRuns.run({ targets: [], scriptText: 'SELECT 1', write }), /Choose a data source/u);
});

function newConfiguration(app, name, files) {
  app.pick = (items, title) => {
    const selected = { Run: '0. Edit Configurations…', 'Edit Database Script Configurations': 'New Database Script Configuration',
      'Target Data Source / Schema': 'Fixture database', 'Script Files': 'Choose SQL Files' }[title];
    return items.find(item => item.label === selected);
  };
  app.input = () => name;
  app.chooseFiles = () => files.map(document => document.uri);
  return app.run(pickRun);
}

test('D143 runs the whole current file and D144 saves and launches ordered script files', async () => {
  const app = harness();
  try {
    const first = app.use('file:///workspace/first.sql', 'SELECT 1;SELECT 2;');
    assert.deepEqual(await app.run(runContext), [{ state: 'completed' }]);
    const second = app.use('file:///workspace/second.sql', 'SELECT 3;');
    const configuration = await newConfiguration(app, 'Ordered SQL scripts', [first, second, first]);
    assert.deepEqual(configuration.files, [first.uri.toString(), second.uri.toString()]);
    assert.deepEqual(configuration.target, { profileId: app.row.id, revision: 1, schema: 'rocketbrain_fixture',
      connection: tableLayoutConnectionKey(app.row.profile, app.row.profile) });
    assert.ok(!JSON.stringify([...app.state.values()]).includes('SELECT'));
    const reopened = harness({ state: app.state, activate: false });
    try {
      reopened.use(first.uri.toString(), first.getText());
      reopened.use(second.uri.toString(), second.getText());
      reopened.setUnexpectedRoute();
      reopened.pick = items => items.find(item => item.label === 'Ordered SQL scripts');
      assert.deepEqual(await reopened.run(pickRun), [{ state: 'completed' }, { state: 'completed' }]);
      assert.equal(reopened.status[0], 'activated');
      assert.deepEqual(reopened.status.filter(value => value.startsWith('run ')), ['run /workspace/first.sql', 'run /workspace/second.sql']);
      await reopened.run(runContext);
      assert.equal(reopened.status.filter(value => value === 'Ordered SQL scripts').length, 2);
      assert.deepEqual(reopened.errors, []);
    } finally { await reopened.close(); }
  } finally { await app.close(); }
});

test('Run picker opens a chosen SQL script without an active editor and rejects files outside the workspace', async () => {
  const app = harness();
  try {
    const file = app.use('file:///workspace/from-files.sql', 'SELECT 44 AS chosen_file;');
    app.vscode.window.activeTextEditor = undefined;
    app.pick = items => items.find(item => item.label === 'Run SQL Script…');
    app.chooseFiles = options => {
      assert.equal(options.title, 'Run SQL Script');
      assert.equal(options.canSelectMany, false);
      assert.equal(options.openLabel, 'Run');
      return [file.uri];
    };
    assert.deepEqual(await app.run(pickRun), [{ state: 'completed' }]);
    assert.ok(app.status.includes('Run SQL Script · from-files.sql'));
    assert.ok(app.status.includes('run /workspace/from-files.sql'));

    const completed = app.status.filter(value => value.startsWith('run ')).length;
    app.chooseFiles = () => undefined;
    assert.equal(await app.run(pickRun), undefined);
    assert.equal(app.status.filter(value => value.startsWith('run ')).length, completed);

    const outside = app.use('file:///outside/from-files.sql', 'SELECT 99;');
    app.vscode.window.activeTextEditor = undefined;
    app.chooseFiles = () => [outside.uri];
    assert.equal(await app.run(pickRun), undefined);
    assert.match(app.errors.pop(), /in this workspace/);
    assert.equal(app.status.filter(value => value.startsWith('run ')).length, completed);
  } finally { await app.close(); }
});

test('Files context runs the selected SQL script without opening a second file picker', async () => {
  const app = harness();
  try {
    const file = app.use('file:///workspace/from-context.sql', 'SELECT 12;');
    app.vscode.window.activeTextEditor = undefined;
    app.chooseFiles = () => assert.fail('A selected SQL file must not open another file picker.');
    assert.deepEqual(await app.run(runPickedFile, file.uri), [{ state: 'completed' }]);
    assert.ok(app.status.includes('run /workspace/from-context.sql'));
    const outside = app.use('file:///other/from-context.sql', 'SELECT 13;');
    assert.equal(await app.run(runPickedFile, outside.uri), undefined);
    assert.match(app.errors.pop(), /in this workspace/);
  } finally { await app.close(); }
});

test('configured runs reject foreign paths, changed profile revisions, cancelled or stale documents', async () => {
  const app = harness();
  try {
    const outside = app.use('file:///outside/file.sql', 'SELECT 99');
    assert.equal(await newConfiguration(app, 'Outside', [outside]), undefined);
    assert.match(app.errors.pop(), /in this workspace/);
    const first = app.use('file:///workspace/first.sql', 'SELECT 1;');
    const second = app.use('file:///workspace/second.sql', 'SELECT 2;');
    await newConfiguration(app, 'Guarded', [first, second]);
    app.pick = items => items.find(item => item.label === 'Guarded');
    app.row.revision++;
    app.disconnect();
    assert.equal(await app.run(pickRun), undefined);
    assert.match(app.errors.pop(), /configured data source changed/);
    assert.ok(!app.status.includes('activated'));
    app.row.revision--;
    app.onRun = () => { second.version++; };
    assert.equal(await app.run(pickRun), undefined);
    assert.match(app.errors.pop(), /document changed/);
    app.onRun = app.cancel;
    assert.equal(await app.run(pickRun), undefined);
    assert.deepEqual(app.errors, []);
    assert.deepEqual(app.status.filter(value => value.startsWith('run ')), ['run /workspace/first.sql', 'run /workspace/first.sql']);
  } finally { await app.close(); }
});

const configPath = process.env.ROCKETBRAIN_TEST_MYSQL_CONFIG;
test('D143/D144 execute whole, ordered files with typed values on the owned SQL server', { skip: !configPath, timeout: 30000 }, async () => {
  const owner = JSON.parse(fs.readFileSync(path.join(path.dirname(configPath), 'owner.json'), 'utf8'));
  assert.ok(['RocketbrainDisposableMariaDbFixture-v1', 'RocketbrainDisposableOracleMysqlFixture-v1'].includes(owner.kind));
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.database, 'rocketbrain_fixture');
  const mysql = new MysqlService(config);
  const app = harness({ mysql });
  try {
    const first = app.use('file:///workspace/first.sql', 'SELECT :value AS bound; SELECT 7 AS unselected;');
    app.pick = (items, title) => title === 'SQL parameters' ? 'Reuse previous values' : items.find(item => item.kind === 'integer');
    app.input = () => '47';
    const current = await app.run(runContext);
    assert.deepEqual(current.map(item => item.completed), [2]);
    const second = app.use('file:///workspace/second.sql', 'SELECT DATABASE() AS actual_schema, 89 AS second;');
    await newConfiguration(app, 'Both on verified schema', [first, second]);
    app.pick = (items, title) => title === 'SQL parameters' ? 'Reuse previous values' : items.find(item => item.label === 'Both on verified schema');
    const configured = await app.run(pickRun);
    assert.deepEqual(configured.map(item => item.completed), [2, 1]);
    const rows = app.reports.map(report => report.statements.map(statement => statement.result.rows[0].map(String)));
    assert.deepEqual(rows, [[['47'], ['7']], [['47'], ['7']], [['rocketbrain_fixture', '89']]]);

    const preview = app.database.previewSqlScript;
    app.database.previewSqlScript = async (...args) => {
      const review = await preview(...args);
      app.bumpEpoch();
      return review;
    };
    assert.equal(await app.run(pickRun), undefined);
    assert.match(app.errors.pop(), /database connection changed/);
    assert.equal(app.reports.length, 3);
  } finally { await app.close(); await mysql.dispose(); }
});
