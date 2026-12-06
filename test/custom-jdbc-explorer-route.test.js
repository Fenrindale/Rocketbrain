'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { classpathFingerprint } = require('../src/db/jdbc');
const { registerJdbc } = require('../src/db/jdbc-vscode');
const { STORAGE_KEY: JDBC_LOG_SETTINGS_KEY } = require('../src/db/jdbc-log-settings-state');
const manifest = require('../package.json');

test('saved custom JDBC source is the explorer node and its query result uses the source identity', async t => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-jdbc-default-'));
  t.after(() => fs.rm(storage, { recursive: true, force: true }));
  const driverId = randomUUID(), versionId = randomUUID(), hash = 'a'.repeat(64);
  const version = { id: versionId, name: 'Initial driver', driverClass: 'org.mariadb.jdbc.Driver',
    jar: 'C:\\drivers\\fixture.jar', sha256: hash, size: 1024, libraries: [],
    classpathFingerprint: classpathFingerprint('org.mariadb.jdbc.Driver', [{ sha256: hash }]) };
  const stateValues = new Map([['rocketbrain.jdbc.profiles.v1', { version: 2, profiles: [{
    id: driverId, name: 'Approved Fixture Driver', selectedVersion: versionId, versions: [version],
    user: 'reader', urlTemplate: 'jdbc:fixture://{host}/{database}'
  }] }]]);
  const state = { get: key => structuredClone(stateValues.get(key)),
    async update(key, value) { stateValues.set(key, structuredClone(value)); } };
  const registered = new Map();
  let explorer, published, provider, virtualText;
  const fileDocuments = new Map();
  const modalQueue = [], modalRequests = [];
  const vscode = {
    workspace: { isTrusted: true, getConfiguration: () => ({ get: () => '' }),
      registerTextDocumentContentProvider: (_scheme, value) => { provider = value; return { dispose() {} }; },
      openTextDocument: async uri => {
        if (uri.scheme === 'file') {
          let document = fileDocuments.get(uri.fsPath);
          if (!document) {
            document = { uri, languageId: 'sql',
              getText: () => fsSync.readFileSync(uri.fsPath, 'utf8') };
            fileDocuments.set(uri.fsPath, document);
          }
          return document;
        }
        return { uri };
      } },
    Uri: { from: value => value,
      file: file => ({ scheme: 'file', fsPath: file, toString: () => 'file:' + file }) },
    languages: { async setTextDocumentLanguage(document, languageId) {
      document.languageId = languageId; return document;
    } },
    commands: {
      registerCommand(id, callback) { registered.set(id, callback); return { dispose() {} }; },
      async executeCommand(id, ...args) {
        if (id === 'setContext') return;
        if (id === 'rocketbrain.desktop.promptForm') {
          modalRequests.push(args[0]);
          return modalQueue.shift();
        }
        return registered.get(id)?.(...args);
      }
    },
    window: {
      activeTextEditor: { selection: { isEmpty: true },
        document: { languageId: 'rocketbrain-jdbc', getText: () => 'SELECT TITLE FROM BOOKS' } },
      async showInputBox() { return 'fixture-secret'; },
      async showInformationMessage() {},
      async showErrorMessage(message) { throw Error(message); },
      async showTextDocument(document) {
        if (document.uri.scheme === 'file') {
          this.activeTextEditor = { document, selection: { isEmpty: true } }; return;
        }
        virtualText = provider.provideTextDocumentContent(document.uri);
      },
      withProgress(_options, run) {
        return run({}, { isCancellationRequested: false,
          onCancellationRequested: () => ({ dispose() {} }) });
      }
    },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    ProgressLocation: { Notification: 1 }
  };
  const database = { attachJdbcSource(value) { explorer = value; },
    refreshDatabaseExplorer() {}, async publishJdbcResult(value) { published = value; } };
  const context = { workspaceState: state, subscriptions: [], globalStorageUri: vscode.Uri.file(storage) };
  const api = registerJdbc(vscode, context, database);
  const saved = await api.dialogSourceAdapter.save({ profile: {
    name: 'Reports Source', driverId, jdbcUrl: 'jdbc:fixture://localhost/reports', user: 'reader'
  } });
  assert.equal(api.dialogSourceAdapter.list()[0].driverStatus, 'ready');
  const roots = explorer.getChildren();
  assert.deepEqual(roots.map(node => node.label), ['Reports Source']);
  assert.equal(roots[0].sourceId, saved.id);
  assert.equal(roots[0].sourceRevision, saved.revision);
  assert.equal(roots[0].command.command, 'rocketbrain.jdbc.openSource');
  modalQueue.push({ action: 'cancel', values: { captureSummary: true } });
  await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', roots[0]);
  modalQueue.push({ action: 'ok', values: { captureSummary: true } });
  assert.deepEqual(await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', roots[0]),
    { driverLogging: false, captureSummary: true });
  assert.deepEqual(modalRequests[1].fields.slice(0, 4).map(field => field.disabled),
    [false, false, true, true]);
  assert.match(modalRequests[1].description, /JUL event metadata/u);
  modalQueue.push({ action: 'ok', values: { enabled: true, level: 'FINE', captureSummary: true } });
  assert.deepEqual(await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', roots[0]),
    { driverLogging: true, level: 'FINE', captureSummary: true });
  modalQueue.push({ action: 'cancel', values: { enabled: false, captureSummary: false } });
  await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', roots[0]);
  const savedLogSettings = stateValues.get(JDBC_LOG_SETTINGS_KEY);
  assert.equal(savedLogSettings.version, 1);
  assert.deepEqual(savedLogSettings.entries.map(entry => Object.keys(entry).sort()),
    [['captureSummary', 'key', 'level', 'scope']]);
  assert.equal(savedLogSettings.entries[0].level, 'FINE');
  assert.equal(savedLogSettings.entries[0].captureSummary, true);
  assert.doesNotMatch(JSON.stringify(savedLogSettings), /fixture-secret|jdbc:fixture|localhost|reader/u);
  let live = null;
  const catalog = { connection: { product: 'Fixture SQL', catalog: 'reports', version: '1' },
    objects: [{ name: 'BOOKS', schema: 'PUBLIC', kind: 'TABLE' }] };
  api.open = async (id, credential, options) => {
    assert.equal(id, driverId);
    assert.equal(credential.url, 'jdbc:fixture://localhost/reports');
    assert.equal(credential.user, 'reader');
    assert.equal(credential.password, 'fixture-secret');
    assert.equal(options.logLevel, 'FINE');
    options.onDriverLog({ provider: 'mariadb', level: 'FINE' });
    live = randomUUID(); return catalog;
  };
  api.connectionId = () => live;
  api.active = () => live ? { id: driverId, name: 'Approved Fixture Driver' } : null;
  api.catalog = () => catalog;
  api.query = async sql => {
    assert.equal(sql, 'SELECT TITLE FROM BOOKS');
    return { rows: [['observed']] };
  };
  api.close = () => { live = null; };
  await vscode.commands.executeCommand('rocketbrain.jdbc.openSource', { sourceId: saved.id });
  modalQueue.push({ action: 'view', values: {} });
  const attempt = await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', roots[0]);
  assert.equal(attempt.outcome, 'connected');
  assert.match(virtualText, /not a JDBC driver log/u);
  assert.match(virtualText, /Provider: mariadb[\s\S]*Records: 1/u);
  assert.doesNotMatch(virtualText, /fixture-secret|jdbc:fixture/u);
  const openRoot = explorer.getChildren()[0];
  assert.equal(openRoot.collapsibleState, 1);
  const children = explorer.getChildren(openRoot);
  assert.deepEqual(children.map(node => node.label), ['New Query Console', 'BOOKS']);
  assert.equal(children[1].sourceId, saved.id);
  await vscode.commands.executeCommand('rocketbrain.jdbc.run');
  assert.equal(published.source, 'Reports Source');
  assert.deepEqual(published.report.rows, [['observed']]);
  const firstDefault = await vscode.commands.executeCommand('rocketbrain.jdbc.openDefaultQuery',
    { sourceId: saved.id, revision: saved.revision });
  const secondDefault = await vscode.commands.executeCommand('rocketbrain.jdbc.openDefaultQuery',
    { sourceId: saved.id, revision: saved.revision });
  assert.equal(secondDefault, firstDefault);
  assert.equal(fileDocuments.size, 1);
  assert.equal(vscode.window.activeTextEditor.document.languageId, 'rocketbrain-jdbc');

  const visibleErrors = [];
  vscode.window.showErrorMessage = async message => { visibleErrors.push(message); };
  api.releaseDefaultConsoleBinding(vscode.window.activeTextEditor.document.uri);
  assert.equal(await vscode.commands.executeCommand('rocketbrain.jdbc.run'), undefined);
  assert.match(visibleErrors.at(-1), /data source changed/u);
  api.open = async () => { throw Error('fixture-secret jdbc:fixture://private-host'); };
  await vscode.commands.executeCommand('rocketbrain.jdbc.openSource', { sourceId: saved.id });
  modalQueue.push({ action: 'view', values: {} });
  const failed = await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', roots[0]);
  assert.equal(failed.outcome, 'failed');
  assert.equal(failed.category, 'source');
  assert.doesNotMatch(virtualText + visibleErrors.join(' '), /fixture-secret|private-host/u);

  const restarted = registerJdbc(vscode, { workspaceState: state, subscriptions: [] }, database);
  const restartedNode = explorer.getChildren()[0];
  modalQueue.push({ action: 'cancel', values: {} });
  await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', restartedNode);
  assert.equal(modalRequests.at(-1).fields.find(field => field.name === 'enabled').value, true);
  assert.equal(modalRequests.at(-1).fields.find(field => field.name === 'level').value, 'FINE');
  assert.equal(modalRequests.at(-1).fields.find(field => field.name === 'captureSummary').value, true);
  restarted.open = async (_id, _credential, options) => {
    assert.equal(options.logLevel, 'FINE');
    options.onDriverLog({ provider: 'mariadb', level: 'FINE' });
    return catalog;
  };
  restarted.connectionId = () => 'restarted-connection';
  restarted.active = () => ({ id: driverId });
  restarted.close = () => {};
  await vscode.commands.executeCommand('rocketbrain.jdbc.openSource', { sourceId: saved.id });
  modalQueue.push({ action: 'view', values: {} });
  assert.equal((await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', restartedNode)).outcome,
    'connected');
  const previousUpdate = state.update;
  state.update = async (key, value) => {
    if (key === JDBC_LOG_SETTINGS_KEY) throw Error('fixture-secret failed to write');
    return previousUpdate(key, value);
  };
  modalQueue.push({ action: 'ok', values: { enabled: false, captureSummary: false } });
  assert.equal(await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', restartedNode), undefined);
  state.update = previousUpdate;
  assert.deepEqual(stateValues.get(JDBC_LOG_SETTINGS_KEY), savedLogSettings);
  assert.match(visibleErrors.at(-1), /Could not save JDBC log settings/u);
  assert.doesNotMatch(visibleErrors.join(' '), /fixture-secret/u);
  modalQueue.push({ action: 'cancel', values: {} });
  await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', restartedNode);
  assert.equal(modalRequests.at(-1).fields.find(field => field.name === 'enabled').value, true);

  const changed = await restarted.dialogSourceAdapter.save({
    profile: { ...saved.profile, name: 'Reports Source Revised' }, expectedRevision: saved.revision
  });
  assert.equal(await vscode.commands.executeCommand('rocketbrain.jdbc.openSource',
    { sourceId: saved.id, revision: saved.revision }), undefined);
  assert.match(visibleErrors.at(-1), /data source changed/u);
  const changedNode = explorer.getChildren()[0];
  assert.equal(changedNode.sourceId, changed.id);
  modalQueue.push({ action: 'view', values: {} });
  assert.equal(await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', changedNode), null);
  assert.equal(modalRequests.at(-1).fields.find(field => field.name === 'enabled').value, false);
  assert.equal(modalRequests.at(-1).fields.find(field => field.name === 'captureSummary').value, false);
  assert.match(virtualText, /No connection attempt has been captured/u);

  let finishDialog;
  modalQueue.push(new Promise(resolve => { finishDialog = resolve; }));
  const staleDialog = vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', changedNode);
  await restarted.dialogSourceAdapter.remove({ id: changed.id, expectedRevision: changed.revision });
  finishDialog({ action: 'ok', values: { enabled: true, level: 'FINEST', captureSummary: true } });
  assert.equal(await staleDialog, undefined);
  assert.deepEqual(stateValues.get(JDBC_LOG_SETTINGS_KEY), savedLogSettings);
  assert.match(visibleErrors.at(-1), /data source changed/u);

  modalQueue.push({ action: 'cancel', values: {} });
  assert.deepEqual(await vscode.commands.executeCommand('rocketbrain.jdbc.showLogSettings', {
    contextValue: 'rocketbrain.connectionProfile', profileId: randomUUID()
  }), { driverLogging: false, captureSummary: false });
  assert.deepEqual(modalRequests.at(-1).fields.map(field => field.disabled), [true, true, true, true]);
});

test('DataGrip data source context exposes Diagnostics then JDBC Log Settings', () => {
  const menus = manifest.contributes.menus;
  const route = menus['view/item/context'].find(item => item.submenu === 'rocketbrain.db.explorer.diagnosticsMenu');
  assert.match(route.when, /jdbc.*Profile/u);
  assert.match(route.when, /connection/u);
  assert.equal(menus['rocketbrain.db.explorer.diagnosticsMenu'][0].command, 'rocketbrain.jdbc.showLogSettings');
});
