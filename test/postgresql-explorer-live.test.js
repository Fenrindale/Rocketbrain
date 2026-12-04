'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { registerJdbc } = require('../src/db/jdbc-vscode');

const { ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar,
  ROCKETBRAIN_POSTGRES_JAVA_HOME: javaHome } = process.env;
const profileKey = 'rocketbrain.jdbc.profiles.v1';

test('owned PostgreSQL server: central Test and Apply lead to explorer, console and result rows',
  { skip: !bin || !jar || !javaHome, timeout: 180000 }, async t => {
    const fixture = await startPostgreSqlFixture(bin);
    const commands = new Map(), results = [], disposable = { dispose() {} };
    let stored, explorer, activeTextEditor;
    const vscode = {
      workspace: {
        isTrusted: true,
        getConfiguration: () => ({ get: () => javaHome }),
        registerTextDocumentContentProvider: () => disposable,
        async openTextDocument({ language, content }) {
          return { languageId: language, getText: () => content, uri: { toString: () => 'untitled:postgresql-console' } };
        }
      },
      commands: {
        registerCommand(id, handler) { commands.set(id, handler); return disposable; },
        async executeCommand(id, ...args) {
          if (id === 'setContext') return;
          assert.ok(commands.has(id), 'Missing command ' + id);
          return commands.get(id)(...args);
        }
      },
      window: {
        get activeTextEditor() { return activeTextEditor; },
        async showWarningMessage(_message, _options, button) { return button; },
        async showInputBox(options) {
          if (options.title === 'JDBC User Name') return fixture.auth.user;
          if (options.title === 'JDBC Password') return fixture.auth.password;
          assert.fail('Unexpected input ' + options.title);
        },
        async showInformationMessage() {},
        async showErrorMessage(message) { assert.fail(message); },
        async showTextDocument(document) {
          activeTextEditor = { document, selection: { isEmpty: true }, viewColumn: 1 };
          return activeTextEditor;
        },
        async withProgress(_options, action) {
          return action(null, { isCancellationRequested: false, onCancellationRequested: () => disposable });
        }
      },
      ProgressLocation: { Notification: 1 },
      TreeItemCollapsibleState: { Collapsed: 1, None: 0 },
      ThemeIcon: class {},
      TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
    };
    const context = { workspaceState: { get(key) { return key === profileKey ? stored : undefined; },
      async update(key, value) {
        assert.equal(key, profileKey);
        stored = structuredClone(value);
      } },
      subscriptions: [] };
    const api = registerJdbc(vscode, context, { attachJdbcSource(value) { explorer = value; },
      refreshDatabaseExplorer() {}, async publishJdbcResult(value) { results.push(value); } });
    const manager = { list: () => [], test() { assert.fail('Wrong provider'); },
      save() { assert.fail('Wrong provider'); }, remove() { assert.fail('Wrong provider'); } };
    const session = createDataSourceDialogSession(manager, { engine: 'PostgreSQL', isTrusted: () => true,
      jdbcAdapter: api.dialogAdapter });
    try {
      let state = session.snapshot();
      assert.equal(state.selected.engine, 'postgresql');
      state = await session.dispatch({ action: 'edit', values: { name: 'Owned PostgreSQL', host: fixture.route.host,
        port: fixture.route.port, database: fixture.route.database, schema: fixture.route.schema,
        user: fixture.auth.user, jar } });
      assert.equal(state.selected.profile.port, fixture.route.port);
      state = await session.dispatch({ action: 'test', password: fixture.auth.password });
      assert.equal(state.selected.test.ok, true, JSON.stringify(state.selected.problems));
      assert.equal(api.list().length, 0, 'Test must not save the profile');
      state = await session.dispatch({ action: 'apply' });
      assert.equal(state.lastApply.applied, 1, JSON.stringify(state.problem));
      assert.equal(api.list().length, 1);
      assert.equal(JSON.stringify(stored).includes(fixture.auth.password), false);
      const disconnected = explorer.getChildren()[0];
      assert.equal(disconnected.command.command, 'rocketbrain.jdbc.openProfile');
      await vscode.commands.executeCommand(disconnected.command.command, ...disconnected.command.arguments);
      const connected = explorer.getChildren()[0];
      assert.equal(connected.contextValue, 'rocketbrain.jdbcProfileActive');
      const children = explorer.getChildren(connected);
      assert.equal(children[0].command.command, 'rocketbrain.jdbc.newQuery');
      await vscode.commands.executeCommand(children[0].command.command);
      const one = await vscode.commands.executeCommand('rocketbrain.jdbc.run');
      assert.deepEqual(one.rows, [['1']]);
      const table = children.find(item => item.object?.name === 'events');
      assert.equal(table.contextValue, 'rocketbrain.jdbcObjectTable');
      const report = await vscode.commands.executeCommand('rocketbrain.jdbc.openObjectData', table);
      assert.equal(report.rows.length, 2);
      assert.equal(results.at(-1).report.rows[0][0], '9007199254740994');
      assert.equal(results.at(-1).sql, 'SELECT * FROM "pilot"."events" LIMIT 500');
      t.diagnostic(fixture.version.split(' on ')[0] + ', pgJDBC ' +
        api.catalog().connection.driverVersion + ': central Test/Apply, explorer, console, result rows passed');
    } finally {
      session.dispose();
      api.dispose();
      await fixture.close();
      await assert.rejects(fs.stat(fixture.folder), { code: 'ENOENT' });
    }
  });
