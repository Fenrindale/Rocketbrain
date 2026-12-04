'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { classpathFingerprint } = require('../src/db/jdbc');
const { registerJdbc } = require('../src/db/jdbc-vscode');

test('saved custom JDBC source is the explorer node and its query result uses the source identity', async () => {
  const driverId = randomUUID(), versionId = randomUUID(), hash = 'a'.repeat(64);
  const version = { id: versionId, name: 'Initial driver', driverClass: 'fixture.sql.Driver',
    jar: 'C:\\drivers\\fixture.jar', sha256: hash, size: 1024, libraries: [],
    classpathFingerprint: classpathFingerprint('fixture.sql.Driver', [{ sha256: hash }]) };
  const stateValues = new Map([['rocketbrain.jdbc.profiles.v1', { version: 2, profiles: [{
    id: driverId, name: 'Approved Fixture Driver', selectedVersion: versionId, versions: [version],
    user: 'reader', urlTemplate: 'jdbc:fixture://{host}/{database}'
  }] }]]);
  const state = { get: key => structuredClone(stateValues.get(key)),
    async update(key, value) { stateValues.set(key, structuredClone(value)); } };
  const registered = new Map();
  let explorer, published;
  const vscode = {
    workspace: { isTrusted: true, getConfiguration: () => ({ get: () => '' }),
      registerTextDocumentContentProvider: () => ({ dispose() {} }) },
    commands: {
      registerCommand(id, callback) { registered.set(id, callback); return { dispose() {} }; },
      async executeCommand(id, ...args) {
        if (id === 'setContext') return;
        return registered.get(id)?.(...args);
      }
    },
    window: {
      activeTextEditor: { selection: { isEmpty: true },
        document: { languageId: 'rocketbrain-jdbc', getText: () => 'SELECT TITLE FROM BOOKS' } },
      async showInputBox() { return ''; },
      async showInformationMessage() {},
      async showErrorMessage(message) { throw Error(message); },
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
  const context = { workspaceState: state, subscriptions: [] };
  const api = registerJdbc(vscode, context, database);
  const saved = await api.dialogSourceAdapter.save({ profile: {
    name: 'Reports Source', driverId, jdbcUrl: 'jdbc:fixture://localhost/reports', user: 'reader'
  } });
  assert.equal(api.dialogSourceAdapter.list()[0].driverStatus, 'ready');
  const roots = explorer.getChildren();
  assert.deepEqual(roots.map(node => node.label), ['Reports Source']);
  assert.equal(roots[0].sourceId, saved.id);
  assert.equal(roots[0].command.command, 'rocketbrain.jdbc.openSource');
  let live = null;
  const catalog = { connection: { product: 'Fixture SQL', catalog: 'reports', version: '1' },
    objects: [{ name: 'BOOKS', schema: 'PUBLIC', kind: 'TABLE' }] };
  api.open = async (id, credential) => {
    assert.equal(id, driverId);
    assert.equal(credential.url, 'jdbc:fixture://localhost/reports');
    assert.equal(credential.user, 'reader');
    assert.equal(credential.password, '');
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
  const openRoot = explorer.getChildren()[0];
  assert.equal(openRoot.collapsibleState, 1);
  const children = explorer.getChildren(openRoot);
  assert.deepEqual(children.map(node => node.label), ['New Query Console', 'BOOKS']);
  assert.equal(children[1].sourceId, saved.id);
  await vscode.commands.executeCommand('rocketbrain.jdbc.run');
  assert.equal(published.source, 'Reports Source');
  assert.deepEqual(published.report.rows, [['observed']]);
});
