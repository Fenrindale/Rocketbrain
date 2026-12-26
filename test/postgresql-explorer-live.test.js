'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture');
const { rowsBelow } = require('./helpers/tree-rows');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { registerJdbc } = require('../src/db/jdbc-vscode');

const { ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar,
  ROCKETBRAIN_POSTGRES_JAVA_HOME: javaHome } = process.env;
const profileKey = 'rocketbrain.jdbc.profiles.v1';

test('owned PostgreSQL server: central Test and Apply lead to explorer, console and result rows',
  { skip: !bin || !jar || !javaHome, timeout: 180000 }, async t => {
    const fixture = await startPostgreSqlFixture(bin);
    const commands = new Map(), results = [], consoles = [], disposable = { dispose() {} };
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
          if (options.title.startsWith('JDBC Password')) return fixture.auth.password;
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
    // The password store keeps which source it has a password for in the same place, and never the password.
    const kept = new Map(), context = { workspaceState: { get(key, other) { return kept.has(key) ? kept.get(key) : other; },
      async update(key, value) {
        assert.equal(JSON.stringify(value ?? null).includes(fixture.auth.password), false);
        kept.set(key, structuredClone(value));
        if (key === profileKey) stored = kept.get(key);
      } },
      subscriptions: [] };
    // The console of a file belongs to the workbench. Here its place is an editor of the JDBC language.
    commands.set('rocketbrain.db.files.newConsole', async ({ profileId }) => {
      consoles.push(profileId);
      return vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'rocketbrain-jdbc', content: 'SELECT 1' }));
    });
    const api = registerJdbc(vscode, context, { attachJdbcSource(value) { explorer = value; },
      refreshDatabaseExplorer() {}, async publishJdbcResult(value) { results.push(value); } });
    const manager = { list: () => [], test() { assert.fail('Wrong provider'); },
      save() { assert.fail('Wrong provider'); }, remove() { assert.fail('Wrong provider'); } };
    const session = createDataSourceDialogSession(manager, { engine: 'PostgreSQL', isTrusted: () => true,
      jdbcAdapter: api.dialogAdapter });
    try {
      await fixture.ownerQuery('CREATE TABLE pilot."Orders 1"("Id" int PRIMARY KEY, "메모" text); INSERT INTO pilot."Orders 1" VALUES (7, \'하나\'); GRANT SELECT ON pilot."Orders 1" TO rb_fixture;');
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
      await vscode.commands.executeCommand('rocketbrain.jdbc.newQuery');
      assert.deepEqual(consoles, [api.list()[0].id]);
      const one = await vscode.commands.executeCommand('rocketbrain.jdbc.run');
      assert.deepEqual(one.rows, [['1']]);
      const children = await rowsBelow(explorer, connected);
      const table = children.find(item => item.object?.name === 'events');
      assert.equal(table.contextValue, 'rocketbrain.jdbcObjectTable');
      const report = await vscode.commands.executeCommand('rocketbrain.jdbc.openObjectData', table);
      assert.equal(report.rows.length, 2);
      assert.equal(results.at(-1).report.rows[0][0], '9007199254740994');
      assert.equal(results.at(-1).sql, 'SELECT * FROM "pilot"."events" LIMIT 500');
      const named = children.find(item => item.object?.name === 'Orders 1');
      assert.deepEqual((await vscode.commands.executeCommand('rocketbrain.jdbc.openObjectData', named)).rows, [['7', '하나']]);
      assert.equal(results.at(-1).sql, 'SELECT * FROM "pilot"."Orders 1" LIMIT 500');
      t.diagnostic(fixture.version.split(' on ')[0] + ', pgJDBC ' +
        api.catalog().connection.driverVersion + ': central Test/Apply, explorer, console, result rows passed');
    } finally {
      session.dispose();
      api.dispose();
      await fixture.close();
      await assert.rejects(fs.stat(fixture.folder), { code: 'ENOENT' });
    }
  });
