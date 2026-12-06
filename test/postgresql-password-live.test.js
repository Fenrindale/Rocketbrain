'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { registerJdbc } = require('../src/db/jdbc-vscode');

const { ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar,
  ROCKETBRAIN_POSTGRES_JAVA_HOME: javaHome } = process.env;

test('owned PostgreSQL server: Forever saves a secret for a real reconnect and Never removes it',
  { skip: !bin || !jar || !javaHome, timeout: 180000 }, async t => {
    const fixture = await startPostgreSqlFixture(bin);
    const state = new Map(), secrets = new Map(), commands = new Map();
    const disposable = { dispose() {} };
    const context = {
      workspaceState: { get: key => structuredClone(state.get(key)),
        async update(key, value) { state.set(key, structuredClone(value)); } },
      secrets: { get: key => secrets.get(key), async store(key, value) { secrets.set(key, value); },
        async delete(key) { secrets.delete(key); } }, subscriptions: []
    };
    const vscode = {
      workspace: { isTrusted: true, getConfiguration: () => ({ get: () => javaHome }),
        registerTextDocumentContentProvider: () => disposable },
      commands: { registerCommand(id, handler) { commands.set(id, handler); return disposable; },
        async executeCommand(id, ...args) {
          if (id === 'setContext') return;
          assert.ok(commands.has(id), 'Missing command ' + id);
          return commands.get(id)(...args);
        } },
      window: {
        async showWarningMessage(_message, _options, choice) { return choice; },
        async showInputBox({ title }) {
          if (title === 'JDBC User Name') return fixture.auth.user;
          assert.fail('A stored PostgreSQL password must not prompt on reconnect: ' + title);
        },
        async showInformationMessage() {},
        async showErrorMessage(message) { assert.fail(message); },
        async withProgress(_options, action) {
          return action(null, { isCancellationRequested: false, onCancellationRequested: () => disposable });
        }
      },
      ProgressLocation: { Notification: 1 }, TreeItemCollapsibleState: { Collapsed: 1, None: 0 },
      ThemeIcon: class {}, TreeItem: class {}
    };
    const database = { attachJdbcSource() {}, refreshDatabaseExplorer() {} };
    const manager = { list: () => [], test() { assert.fail('Wrong provider'); },
      save() { assert.fail('Wrong provider'); }, remove() { assert.fail('Wrong provider'); } };
    let api, dialog, profileId;
    try {
      api = registerJdbc(vscode, context, database);
      dialog = createDataSourceDialogSession(manager, { engine: 'PostgreSQL', isTrusted: () => true,
        jdbcAdapter: api.dialogAdapter });
      let snapshot = dialog.snapshot();
      const draftId = snapshot.selected.profile.id;
      snapshot = await dialog.dispatch({ action: 'edit', values: {
        name: 'Owned PostgreSQL Forever', host: fixture.route.host, port: fixture.route.port,
        database: fixture.route.database, schema: fixture.route.schema,
        user: fixture.auth.user, jar } });
      await dialog.dispatch({ action: 'passwordPolicy', value: 'forever' });
      snapshot = await dialog.dispatch({ action: 'test', password: fixture.auth.password });
      assert.equal(snapshot.selected.test.ok, true, JSON.stringify(snapshot.selected.problems));
      assert.equal(api.list().length, 0, 'Test Connection does not save the draft');
      assert.equal(secrets.size, 0, 'Test Connection does not save a password');
      snapshot = await dialog.dispatch({ action: 'apply', credentialsById: {
        [draftId]: { password: fixture.auth.password } } });
      assert.equal(snapshot.lastApply.applied, 1, JSON.stringify(snapshot.problem));
      assert.equal(snapshot.selected.hasSavedPassword, true);
      profileId = api.list()[0].id;
      assert.equal(secrets.size, 1);
      assert.equal(JSON.stringify([...state]).includes(fixture.auth.password), false);

      dialog.dispose(); api.dispose();
      api = registerJdbc(vscode, context, database);
      const row = api.dialogAdapter.list()[0];
      assert.equal(row.id, profileId);
      assert.equal(row.hasSavedPassword, true);
      const checked = await api.dialogAdapter.test({ profile: row.profile });
      assert.equal(checked.database, fixture.route.database);
      await vscode.commands.executeCommand('rocketbrain.jdbc.openProfile', profileId);
      assert.match(api.catalog().connection.product, /PostgreSQL/i);

      dialog = createDataSourceDialogSession(manager, { selectedId: profileId, isTrusted: () => true,
        jdbcAdapter: api.dialogAdapter });
      await dialog.dispatch({ action: 'passwordPolicy', value: 'never' });
      snapshot = await dialog.dispatch({ action: 'apply' });
      assert.equal(snapshot.selected.hasSavedPassword, false);
      assert.equal(secrets.size, 0);
      assert.equal(JSON.stringify([...state]).includes(fixture.auth.password), false);
      t.diagnostic(fixture.version.split(' on ')[0] + ': Test, Forever Apply, saved reconnect and Never passed');
    } finally {
      dialog?.dispose(); api?.dispose();
      await fixture.close();
      await assert.rejects(fs.stat(fixture.folder), { code: 'ENOENT' });
    }
  });
