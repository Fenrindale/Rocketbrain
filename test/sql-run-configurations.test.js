'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const test = require('node:test');
const { registerSqlRunConfigurations } = require('../src/db/sql-run-configurations-vscode');
const { tableLayoutConnectionKey } = require('../src/db/result-layouts');
const { createTemporaryRunConfigurations } = require('../src/java/temporary-run-configurations');

const runContext = 'rocketbrain.sql.runContextConfiguration';
const modifyContext = 'rocketbrain.sql.modifyContextConfiguration';
const pickRun = 'rocketbrain.sql.pickRunConfiguration';
const runPickedFile = 'rocketbrain.sql.runPickedFile';
const uri = text => {
  const value = new URL(text);
  return { scheme: value.protocol.slice(0, -1), path: value.pathname, ...(value.protocol === 'file:' && value.hostname === '' && /^\/[a-z]:/iu.test(value.pathname) && { fsPath: fileURLToPath(value) }), toString: () => value.toString() };
};

function harness({ state = new Map(), activate = true, folder = '/workspace/' } = {}) {
  const commands = new Map(), errors = [], status = [], savedProfiles = [], dialogs = [];
  // The run configurations of the Java side: temporary ones, the one chosen in the run widget, and their runs.
  const runs = { temporary: createTemporaryRunConfigurations(), selection: { used: async id => status.push('chosen ' + id) }, run: async id => { status.push('run ' + id); return { finished: Promise.resolve(0) }; } };
  const instance = { pick: () => undefined, input: () => undefined, chooseFiles: () => undefined, run: (...args) => commands.get(args.shift())(...args) };
  const row = { id: 'profile-01', revision: 1, profile: { id: 'profile-01', name: 'Fixture database', host: '127.0.0.1',
    port: 3306, user: 'rb_fixture', database: 'rocketbrain_fixture' } };
  const targetConnection = tableLayoutConnectionKey(row.profile, row.profile);
  savedProfiles.push(row);
  let live = activate ? { connection: targetConnection, epoch: 1, database: row.profile.database } : undefined;
  const context = { workspaceState: { get: (key, fallback) => state.get(key) ?? fallback,
    update: async (key, value) => { state.set(key, structuredClone(value)); } } };
  const vscode = {
    Uri: { parse: uri, file: fsPath => ({ scheme: 'file', fsPath }) },
    workspace: {
      isTrusted: true,
      getWorkspaceFolder: resource => resource.path.startsWith(folder) ? { uri: uri('file://' + folder) } : undefined,
      openTextDocument: async resource => ({ uri: resource, version: 1, languageId: resource.path.endsWith('.sql') ? 'sql' : 'plaintext', getText: () => '', isClosed: false })
    },
    commands: {
      registerCommand(id, command) { commands.set(id, command); return { dispose: () => commands.delete(id) }; },
      async executeCommand(id, profileId) {
        if (id === 'rocketbrain.desktop.runConfigurationsDialog') { dialogs.push(profileId); return undefined; }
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
      showErrorMessage: async value => errors.push(value)
    }
  };
  const database = {
    isProfileSql: document => document?.attached === true || document?.source === true,
    isAttachedSql: document => document?.source === true,
    activeConnectionProfile: () => live && { id: row.id },
    liveCatalogIdentity: () => live,
    savedQueryTarget: () => ({ profile: activate || live ? { id: row.id } : undefined, label: row.profile.name })
  };
  // The data sources of Database Explorer, and a service that only tells what it was asked.
  const service = { openSession: async () => { status.push('open ' + row.id); return { autocommit: true }; }, closeSession: async () => { status.push('close'); }, query: async sql => { status.push(sql); return { columns: [], rows: [], rowCount: 0, affectedRows: 0 }; } };
  const places = { runnable: () => savedProfiles.map(({ id, profile }) => ({ id, name: profile.name, schema: profile.database })), ofId: () => ({ names: { dialect: 'mariadb' }, lend: work => work(service) }) };
  const app = registerSqlRunConfigurations(context, vscode, { database, dbConnections: { list: () => savedProfiles }, places,
    runTask: async ({ name, task }) => { status.push('task ' + name); return { finished: task({ write() {}, signal: new AbortController().signal }) }; },
    runs: () => runs, filesSelection: () => instance.filesItem });
  Object.assign(instance, { app, errors, status, vscode, state, row, runs, dialogs,
    use(resource, text, more) {
      const document = { uri: uri(resource), version: 1, languageId: 'sql', getText: () => text, isClosed: false, ...more };
      vscode.window.activeTextEditor = { document, selection: { isEmpty: false } };
      return document;
    },
    disconnect() { live = undefined; }, close() { app.dispose(); }
  });
  return instance;
}

test('a Database Script of Run/Debug Configurations connects its data source first', async t => {
  const h = harness({ activate: false }); t.after(() => h.close());
  const { scriptRuns } = h.app, lines = [], write = text => lines.push(text.slice(26).trimEnd());
  assert.deepEqual(scriptRuns.dataSources(), [{ id: 'profile-01', name: 'Fixture database', namespace: 'rocketbrain_fixture' }]);
  assert.equal(await scriptRuns.run({ targets: [{ id: 'profile-01' }], scriptText: 'DELETE FROM t', write }), 0);
  assert.deepEqual(h.status, ['activated', 'open profile-01', 'use `rocketbrain_fixture`', 'select @@sql_mode', 'DELETE FROM t', 'close']);
  h.status.length = 0; assert.equal(await scriptRuns.run({ targets: [{ id: 'profile-01', namespace: 'other' }], scriptText: 'SELECT 1', write }), 0);
  assert.deepEqual(h.status.slice(0, 2), ['open profile-01', 'use `other`'], 'a connected source is not connected again');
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

/** Files of a project on the disk, and the connection lines every run has. */
function project(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-configured-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const url = name => pathToFileURL(path.join(folder, name)).toString();
  return { folder: new URL(url('')).pathname, write: (name, text) => { fs.writeFileSync(path.join(folder, name), text); return url(name); } };
}
const ran = (...statements) => ['open profile-01', 'use `rocketbrain_fixture`', ...statements, 'close'];

test('D143 runs the whole current file and D144 saves and launches ordered script files', async t => {
  const { folder, write } = project(t), app = harness({ folder }), one = write('first.sql', 'SELECT 1;SELECT 2;'), two = write('second.sql', 'SELECT 3;');
  // Run Current File of a file makes a temporary Database Script configuration named by it, with "Show this page" on. With no data
  // source to run on, it opens in Edit Configuration first, as DataGrip 2026.3 did (docs/desktop-03500-run-current-sql-file.md).
  const first = app.use(one, 'SELECT 1;SELECT 2;'); assert.equal(await app.run(runContext), undefined);
  const [made] = app.runs.temporary.list();
  assert.deepEqual([made.type, made.name, made.values], ['database-script', 'first.sql', { scriptMode: 'files', files: [fileURLToPath(one)], targets: [], showSettings: true }]);
  assert.deepEqual([app.dialogs, app.status], [[{ selectedId: made.id, run: true }], ['chosen ' + made.id]]);
  // A data source chosen there stays with the file: the next run goes to the configuration, which shows its form first while
  // "Show this page" is on (docs/desktop-03500-run-current-sql-file.md).
  app.runs.temporary.change(made.id, { name: made.name, values: { ...made.values, targets: [{ id: app.row.id, namespace: '' }] } });
  app.status.length = 0; assert.equal(await (await app.run(runContext)).finished, 0);
  assert.deepEqual([app.runs.temporary.list().length, app.dialogs.length, app.status], [1, 1, ['chosen ' + made.id, 'run ' + made.id]]);
  // From a tab or a Files row the file is the one of that row, also when another editor is active; the key of Files takes its selection.
  app.use(two, 'SELECT 3;'); app.status.length = 0; await app.run(runContext, app.vscode.Uri.parse(one)); assert.deepEqual(app.status, ['chosen ' + made.id, 'run ' + made.id]);
  app.status.length = 0; await app.run(runContext, { resourceUri: app.vscode.Uri.parse(one) }); assert.deepEqual(app.status, ['chosen ' + made.id, 'run ' + made.id]);
  app.filesItem = { kind: 'file', resourceUri: app.vscode.Uri.parse(one) }; app.status.length = 0; await app.run(runContext, { files: true }); assert.deepEqual(app.status, ['chosen ' + made.id, 'run ' + made.id]);
  app.filesItem = { kind: 'directory', resourceUri: app.vscode.Uri.parse(one) }; app.status.length = 0; await app.run(runContext, { files: true }); assert.deepEqual(app.status, []);
  await app.run(runContext, app.vscode.Uri.parse(one.replace('first.sql', 'notes.txt'))); assert.deepEqual([app.status, app.errors], [[], []], 'a file of another language is not run');
  app.status.length = 0;
  const second = app.use(two, 'SELECT 3;'), configuration = await newConfiguration(app, 'Ordered SQL scripts', [first, second, first]); assert.deepEqual(app.errors, []);
  assert.deepEqual(configuration.files, [one, two]);
  assert.deepEqual(configuration.target, { profileId: app.row.id, revision: 1, schema: 'rocketbrain_fixture', connection: tableLayoutConnectionKey(app.row.profile, app.row.profile) });
  assert.ok(!JSON.stringify([...app.state.values()]).includes('SELECT'));
  const reopened = harness({ state: app.state, activate: false, folder }); t.after(() => { app.close(); reopened.close(); });
  reopened.pick = items => items.find(item => item.label === 'Ordered SQL scripts'); assert.equal(await (await reopened.run(pickRun)).finished, 0);
  assert.deepEqual(reopened.status, ['task Ordered SQL scripts', 'activated', ...ran('select @@sql_mode', 'SELECT 1;', 'SELECT 2;', 'select @@sql_mode', 'SELECT 3;')]);
  // The file a saved configuration has runs with it.
  reopened.use(one, ''); reopened.status.length = 0; assert.equal(await (await reopened.run(runContext)).finished, 0); assert.equal(reopened.status[0], 'task Ordered SQL scripts');
  // SQL that is in no file runs as it stands in the editor; a console has its own way to run.
  reopened.use('untitled:Untitled-1', 'SELECT 9'); reopened.status.length = 0; assert.equal(await (await reopened.run(runContext)).finished, 0); assert.deepEqual(reopened.status, ['task Untitled-1', ...ran('select @@sql_mode', 'SELECT 9')]);
  reopened.use('file:///c:/x/console.sql', 'SELECT 9', { attached: true }); reopened.status.length = 0; assert.equal(await reopened.run(runContext), undefined); assert.match(reopened.errors.pop(), /not a console/u); assert.deepEqual(reopened.status, []);
});

test('Run picker and the Files context run a file in the Run tool window, wherever it is', async t => {
  const app = harness(), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-picked-')), file = path.join(folder, 'from files.sql');
  t.after(async () => { await app.close(); fs.rmSync(folder, { recursive: true, force: true }); });
  fs.writeFileSync(file, 'SELECT 44 AS chosen_file;');
  app.pick = items => items.find(item => item.label === 'Run SQL Script…');
  app.chooseFiles = options => { assert.deepEqual([options.title, options.openLabel], ['Run SQL Script', 'Run']); return [{ scheme: 'file', fsPath: file }]; };
  assert.equal(await (await app.run(pickRun)).finished, 0);
  assert.deepEqual(app.status, ['task from files.sql', 'open profile-01', 'use `rocketbrain_fixture`', 'select @@sql_mode', 'SELECT 44 AS chosen_file;', 'close']);
  app.chooseFiles = () => undefined; app.status.length = 0; assert.equal(await app.run(pickRun), undefined); assert.deepEqual(app.status, []);
  app.chooseFiles = () => assert.fail('A selected SQL file must not open another file picker.');
  assert.equal(await (await app.run(runPickedFile, { scheme: 'file', fsPath: file })).finished, 0); assert.equal(app.status[0], 'task from files.sql');
  // A message nobody closes does not keep the next run from starting.
  app.vscode.window.showErrorMessage = value => { app.errors.push(value); return new Promise(() => {}); }; app.vscode.workspace.isTrusted = false;
  assert.equal(await app.run(runPickedFile, { scheme: 'file', fsPath: file }), undefined); assert.equal(await app.run(runPickedFile, { scheme: 'file', fsPath: file }), undefined); assert.equal(app.errors.length, 2);
});

test('Run SQL Script… of a data source in Database Explorer asks for the files and runs them on that data source', async t => {
  const app = harness(), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-on-source-')), file = path.join(folder, 'on source.sql');
  t.after(async () => { await app.close(); fs.rmSync(folder, { recursive: true, force: true }); });
  fs.writeFileSync(file, 'SELECT 45 AS on_source;');
  app.pick = () => assert.fail('The data source of the row is not asked.');
  app.chooseFiles = options => { assert.equal(options.title, 'Run SQL Script'); return [{ scheme: 'file', fsPath: file }]; };
  assert.equal(await (await app.run('rocketbrain.sql.runScriptOnSource', { profileId: 'profile-01' })).finished, 0);
  assert.deepEqual(app.status, ['task on source.sql', 'open profile-01', 'use `rocketbrain_fixture`', 'select @@sql_mode', 'SELECT 45 AS on_source;', 'close']);
  app.chooseFiles = () => undefined; app.status.length = 0;
  assert.equal(await app.run('rocketbrain.sql.runScriptOnSource', { profileId: 'profile-01' }), undefined, 'Cancel runs nothing');
  assert.deepEqual(app.status, []);
  assert.equal(await app.run('rocketbrain.sql.runScriptOnSource', { profileId: 'gone' }), undefined);
  assert.match(app.errors.pop(), /Select a data source in Database Explorer/u);
});

test('configured runs reject foreign paths and changed data sources', async t => {
  const { folder, write } = project(t), app = harness({ folder }); t.after(() => app.close());
  assert.equal(await newConfiguration(app, 'Outside', [app.use('file:///c:/outside/file.sql', 'SELECT 99')]), undefined); assert.match(app.errors.pop(), /in this workspace/);
  await newConfiguration(app, 'Guarded', [app.use(write('first.sql', 'SELECT 1;'), 'SELECT 1;')]);
  app.pick = items => items.find(item => item.label === 'Guarded'); app.row.revision++; app.disconnect();
  assert.equal(await app.run(pickRun), undefined); assert.match(app.errors.pop(), /configured data source changed/); assert.deepEqual(app.status, []);
});

test('a configuration takes every file that is SQL by its name, and the list of files shows them', async t => {
  const { folder, write } = project(t), app = harness({ folder }), filters = []; t.after(() => app.close());
  const files = [app.use(write('spec.pks', 'SELECT 1;'), 'SELECT 1;'), app.use(write('BODY.PKB', 'SELECT 2;'), 'SELECT 2;')], made = newConfiguration(app, 'Package', files), { chooseFiles } = app; app.chooseFiles = options => { filters.push(options.filters); return chooseFiles(options); };
  assert.deepEqual((await made).files, files.map(document => document.uri.toString())); assert.deepEqual(app.errors, []); assert.deepEqual(Object.keys(filters[0]), ['SQL']); assert.ok(['sql', 'ddl', 'pkb', 'pks', 'vw'].every(name => filters[0].SQL.includes(name)));
  assert.equal(await newConfiguration(app, 'Text', [app.use(write('notes.txt', ''), '')]), undefined); assert.match(app.errors.pop(), /one to sixteen SQL files/);
});

test('Modify Run Configuration… of a SQL file opens its temporary configuration without running it', async t => {
  const { folder, write } = project(t), app = harness({ folder }), one = write('notes.sql', 'SELECT 3;'), two = write('other.sql', 'SELECT 2;');
  t.after(() => app.close());
  // In DataGrip 2026.3 it opened "Edit Run Configuration: 'notes.sql'", made the configuration and kept it after Cancel
  // (docs/desktop-03500-run-current-sql-file.md). The configuration chosen in the run widget stays as it was.
  app.use(one, 'SELECT 3;'); assert.equal(await app.run(modifyContext), undefined);
  const [made] = app.runs.temporary.list();
  assert.deepEqual([made.type, made.name, made.values], ['database-script', 'notes.sql', { scriptMode: 'files', files: [fileURLToPath(one)], targets: [], showSettings: true }]);
  assert.deepEqual([app.dialogs, app.status, app.errors], [[{ selectedId: made.id, modify: true }], [], []]);
  // Again, or from a tab or the Files row of that file, it is the same configuration; what was chosen in it stays.
  app.runs.temporary.change(made.id, { name: made.name, values: { ...made.values, targets: [{ id: app.row.id, namespace: '' }], showSettings: false } });
  app.use(two, 'SELECT 2;'); app.dialogs.length = 0;
  await app.run(modifyContext, app.vscode.Uri.parse(one)); await app.run(modifyContext, { resourceUri: app.vscode.Uri.parse(one) });
  app.filesItem = { kind: 'file', resourceUri: app.vscode.Uri.parse(one) }; await app.run(modifyContext, { files: true });
  assert.deepEqual(app.dialogs, [1, 2, 3].map(() => ({ selectedId: made.id, modify: true })));
  assert.deepEqual([app.runs.temporary.list().length, app.runs.temporary.list()[0].values.targets.length, app.status], [1, 1, []]);
  // Its own file in the editor makes its own configuration; a folder row, another language and a console do not.
  app.dialogs.length = 0; await app.run(modifyContext); assert.equal(app.runs.temporary.list().length, 2); assert.equal(app.dialogs[0].selectedId, app.runs.temporary.list()[0].id);
  app.dialogs.length = 0; app.filesItem = { kind: 'directory', resourceUri: app.vscode.Uri.parse(one) }; await app.run(modifyContext, { files: true });
  await app.run(modifyContext, app.vscode.Uri.parse(one.replace('notes.sql', 'notes.txt'))); assert.deepEqual([app.dialogs, app.errors], [[], []]);
  app.use('file:///c:/x/console.sql', 'SELECT 9', { attached: true }); await app.run(modifyContext); assert.match(app.errors.pop(), /not a console/u);
  assert.deepEqual([app.dialogs, app.status, app.runs.temporary.list().length], [[], [], 2]);
});

test('a SQL file with a data source runs and is modified like one without: its configuration has no data source yet', async t => {
  const { folder, write } = project(t), app = harness({ folder }), file = write('intent.sql', 'SELECT 3;');
  t.after(() => app.close());
  // "Create Run Configuration: 'intent.sql'" of DataGrip 2026.3 listed no data source for a file on observe.sqlite
  // (docs/desktop-04550-documentation-under-mouse.md).
  app.use(file, 'SELECT 3;', { source: true }); await app.run(modifyContext);
  const [made] = app.runs.temporary.list();
  assert.deepEqual([made.name, made.values.files, made.values.targets, app.errors], ['intent.sql', [fileURLToPath(file)], [], []]);
  assert.deepEqual(app.dialogs, [{ selectedId: made.id, modify: true }]);
  app.dialogs.length = 0; await app.run(runContext);
  assert.deepEqual([app.dialogs.length, app.errors, app.runs.temporary.list().length], [1, [], 1], 'Run asks for the data source first');
});
