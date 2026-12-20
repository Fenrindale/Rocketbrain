'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createSqliteDialogAdapter } = require('../src/db/sqlite-dialog-adapter');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { registerSqliteFile } = require('../src/db/sqlite-file-vscode');
const { rowsBelow } = require('./helpers/tree-rows');

const noop = () => ({ dispose() {} });

test('SQLite F4 consoles never execute on another selected or reopened owned file', async t => {
  const temporaryRoot = await fs.realpath(os.tmpdir());
  const folder = await fs.mkdtemp(path.join(temporaryRoot, 'rocketbrain-sqlite-console-'));
  const file = label => path.join(folder, label + '.sqlite');
  const createFile = (name, value) => {
    const db = new DatabaseSync(file(name));
    try {
      db.exec('CREATE TABLE probe(value_text TEXT);');
      db.prepare('INSERT INTO probe VALUES (?)').run(value);
    } finally { db.close(); }
  };
  createFile('source-a', 'from-a');
  createFile('source-b', 'from-b');
  const digest = data => createHash('sha256').update(data).digest('hex');
  const originalA = digest(await fs.readFile(file('source-a')));
  const originalB = digest(await fs.readFile(file('source-b')));

  const values = new Map(), state = {
    get: key => structuredClone(values.get(key)),
    async update(key, value) { values.set(key, structuredClone(value)); }
  };
  const adapter = createSqliteDialogAdapter({ state });
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const commands = new Map(), providers = new Map(), documents = new Map(), errors = [], results = [];
  const closeListeners = [];
  let nextDocument = 0, confirmation = 'Run Reviewed Query', activeTextEditor;
  const uri = value => ({ scheme: value.slice(0, value.indexOf(':')),
    toString: () => value });
  const document = (name, languageId, content) => ({
    uri: uri(name), languageId, text: content, version: 1, isClosed: false,
    getText() { return this.text; }, offsetAt() { return 0; },
    setText(value) { this.text = value; this.version++; }
  });
  const vscode = {
    Uri: { parse: uri }, ViewColumn: { Beside: 2 },
    ProgressLocation: { Notification: 15 },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: {
      registerCommand(name, handler) { commands.set(name, handler); return noop(); },
      executeCommand(name, ...args) { return commands.get(name)?.(...args); }
    },
    workspace: {
      isTrusted: true,
      registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return noop(); },
      onDidCloseTextDocument(listener) { closeListeners.push(listener); return noop(); },
      async openTextDocument(value) {
        if (value.language) {
          const fresh = document('untitled:sqlite-' + ++nextDocument, value.language, value.content);
          documents.set(fresh.uri.toString(), fresh); return fresh;
        }
        const key = value.toString(), source = providers.get(value.scheme);
        if (!source) throw Error('No document provider for ' + key);
        const fresh = document(key, 'rocketbrain-sqlite-review', source.provideTextDocumentContent(value));
        documents.set(key, fresh); return fresh;
      }
    },
    window: {
      get activeTextEditor() { return activeTextEditor; },
      async showTextDocument(opened) {
        activeTextEditor = { document: opened, selection: { isEmpty: true, active: { line: 0, character: 0 } } };
        return activeTextEditor;
      },
      withProgress(_options, action) {
        return action({}, { isCancellationRequested: false, onCancellationRequested: noop });
      },
      async showInformationMessage() { return confirmation; },
      async showErrorMessage(message) { errors.push(message); }
    }
  };
  const context = { subscriptions: [] };
  const database = {
    refreshDatabaseExplorer() {},
    scriptResultBegin(sql, source) { const id = results.length + 1; results.push({ id, sql, source }); return id; },
    scriptResultFinish(id, report, error) { Object.assign(results.find(item => item.id === id), { report, error }); },
    async showResults() {}
  };
  const sqlite = registerSqliteFile(context, vscode, database);
  t.after(async () => {
    await sqlite.close();
    for (const disposable of context.subscriptions) disposable.dispose?.();
    assert.ok(path.resolve(folder).startsWith(path.resolve(temporaryRoot) + path.sep));
    await fs.rm(folder, { recursive: true, force: true });
  });

  const first = createDataSourceDialogSession(manager, { sqliteAdapter: adapter });
  await first.dispatch({ action: 'add', provider: 'SQLite' });
  await first.dispatch({ action: 'edit', values: { name: 'Owned A', file: file('source-a') } });
  assert.equal((await first.dispatch({ action: 'test' })).selected.test.ok, true);
  assert.equal(adapter.list().length, 0);
  await first.dispatch({ action: 'apply' });
  assert.equal(adapter.list().length, 1);
  await first.dispatch({ action: 'cancel' });
  const reopened = createDataSourceDialogSession(manager, { sqliteAdapter: adapter });
  assert.equal(reopened.snapshot().selected.profile.file, file('source-a'));
  await reopened.dispatch({ action: 'cancel' });

  const second = createDataSourceDialogSession(manager, { sqliteAdapter: adapter });
  await second.dispatch({ action: 'add', provider: 'SQLite' });
  await second.dispatch({ action: 'edit', values: { name: 'Owned B', file: file('source-b') } });
  await second.dispatch({ action: 'apply' });
  await second.dispatch({ action: 'cancel' });
  const bad = createDataSourceDialogSession(manager, { sqliteAdapter: adapter });
  await bad.dispatch({ action: 'add', provider: 'SQLite' });
  // A file that is not there yet is made, empty (0.413.0); one in a folder that is not there cannot be.
  await bad.dispatch({ action: 'edit', values: { name: 'Missing', file: path.join(folder, 'gone', 'missing.sqlite') } });
  assert.equal((await bad.dispatch({ action: 'test' })).selected.test.ok, false);
  await bad.dispatch({ action: 'cancel' });
  assert.equal(adapter.list().length, 2);

  await sqlite.open(file('source-a'));
  assert.deepEqual(sqlite.intentionCatalog(), { dialect: 'sqlite', database: 'main', tables: [{ name: 'probe', schema: 'main', columns: [{ name: 'value_text' }] }], views: [] },
    'Alt+Enter in the console knows the tables of the opened snapshot');
  const tree = createSqliteProfileTree(vscode, { adapter, sqlite });
  const root = tree.getChildren().find(item => item.label === 'Owned A');
  const children = await rowsBelow(tree, root);
  assert.equal(children.some(item => item.label === 'probe'), true);

  // The consoles of the opened copy, which Open SQLite File still has.
  const aUri = await vscode.commands.executeCommand('rocketbrain.sqlite.newQuery');
  const aDocument = documents.get(aUri);
  aDocument.setText('SELECT value_text FROM probe;');
  await vscode.window.showTextDocument(aDocument);
  assert.deepEqual((await vscode.commands.executeCommand('rocketbrain.sqlite.run')).rows, [['from-a']]);
  assert.equal(results.length, 1);

  await sqlite.open(file('source-b'));
  await vscode.window.showTextDocument(aDocument);
  assert.equal(await vscode.commands.executeCommand('rocketbrain.sqlite.run'), undefined);
  assert.equal(results.length, 1, 'the old console must not run against B');
  assert.match(errors.at(-1), /another SQLite snapshot|selected data source/);

  const bUri = await vscode.commands.executeCommand('rocketbrain.sqlite.newQuery');
  const bDocument = documents.get(bUri);
  bDocument.setText('SELECT value_text FROM probe;');
  await vscode.window.showTextDocument(bDocument);
  // The console runs at once, without a review to confirm.
  confirmation = undefined;
  assert.deepEqual((await vscode.commands.executeCommand('rocketbrain.sqlite.run')).rows, [['from-b']]);
  assert.equal(results.length, 2);

  const previousGeneration = sqlite.sessionGeneration();
  const previousSha = sqlite.source().snapshotSha256;
  await sqlite.close();
  assert.equal(sqlite.sessionGeneration(), null);
  await sqlite.open(file('source-b'));
  assert.equal(sqlite.source().snapshotSha256, previousSha);
  assert.ok(sqlite.sessionGeneration() > previousGeneration,
    'reopening the same file must give a new session generation even when its SHA is unchanged');
  await vscode.window.showTextDocument(bDocument);
  assert.equal(await vscode.commands.executeCommand('rocketbrain.sqlite.run'), undefined);
  assert.equal(results.length, 2, 'a reopened snapshot must require a new console');
  const freshUri = await vscode.commands.executeCommand('rocketbrain.sqlite.newQuery');
  const freshDocument = documents.get(freshUri);
  freshDocument.setText('SELECT value_text FROM probe;');
  await vscode.window.showTextDocument(freshDocument);
  assert.deepEqual((await vscode.commands.executeCommand('rocketbrain.sqlite.run')).rows, [['from-b']]);
  assert.equal(results.length, 3);
  freshDocument.isClosed = true;
  closeListeners.forEach(listener => listener(freshDocument));
  assert.equal(await vscode.commands.executeCommand('rocketbrain.sqlite.run'), undefined);
  assert.equal(results.length, 3);
  assert.equal(digest(await fs.readFile(file('source-a'))), originalA);
  assert.equal(digest(await fs.readFile(file('source-b'))), originalB);
});
