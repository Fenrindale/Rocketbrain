'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerDesktopDbKeymap } = require('../src/db/desktop-db-keymap-vscode');
const { registerDbSessionTools } = require('../src/db/session-tools-vscode');

const profileId = '00000000-0000-4000-8000-000000000001';
const defaultCatalog = { database: 'default_schema', connection: 'active', epoch: 1 };
const defaultDestination = { label: 'Database fixture', key: 'a'.repeat(64), connectionEpoch: 1,
  profile: { id: profileId, database: defaultCatalog.database } };
function harness() {
  const commands = new Map(), calls = [], errors = [];
  const selection = { isEqual(other) { return other === selection; } };
  const uri = { scheme: 'file', toString: () => 'file:///workspace/query.sql' };
  const editor = { selection, document: { uri, languageId: 'sql', version: 1 } };
  let pick = () => undefined;
  const vscode = {
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    QuickPickItemKind: { Separator: -1 },
    workspace: {
      isTrusted: true, workspaceFolders: [{}], getWorkspaceFolder: resource => resource === uri ? {} : undefined,
      async openTextDocument({ content, language }) {
        return { text: content, languageId: language, positionAt: offset => offset };
      }
    },
    window: {
      activeTextEditor: editor,
      async showQuickPick(items, options) { return pick(items, options); },
      async showTextDocument(document, options) { calls.push({ document, options }); },
      async showErrorMessage(error) { errors.push(error); }
    },
    commands: {
      registerCommand(id, action) { commands.set(id, action); return { dispose: () => commands.delete(id) }; },
      async executeCommand(...args) { calls.push(args); }
    }
  };
  return { vscode, editor, calls, errors, run: (...args) => commands.get(args.shift())(...args), choose(next) { pick = next; } };
}

function startActions(h, custom = {}) {
  const { vscode, calls } = h;
  const services = {
    database: {
      liveCatalogIdentity: () => defaultCatalog,
      captureDatabaseTreeTarget: () => ({ schema: defaultCatalog.database, table: 'orders', assertCurrent() {} }),
      captureSqlConsoleOrigin: () => undefined,
      async revealDatabaseObject(object, column, document, guard) {
        guard();
        calls.push({ object, column, document });
      },
      ...custom.database
    },
    objectSources: { captureNavigationTarget: () => undefined, ...custom.objectSources },
    dbConnections: {
      list: () => [],
      captureSource: () => ({ schema: defaultCatalog.database, profileId, assertCurrent() {} }),
      async revealSource(profile, sessionId, guard) { guard(); calls.push({ profile, sessionId }); },
      ...custom.dbConnections
    },
    schemaCatalog: { captureFocusedSchema: () => undefined, ...custom.schemaCatalog },
    sqlAnalysis: { captureExplorerTarget: async () => undefined, ...custom.sqlAnalysis },
    dbAuthoring: { async openDesigner(request) { request.assertSqlSourceCurrent(); calls.push({ table: request.table }); } }
  };
  return registerDesktopDbKeymap(vscode, services);
}

test('Select In opens Files and the selected live database source through separate decisions', async () => {
  const h = harness();
  const object = { schema: defaultCatalog.database, name: 'orders', kind: 'table' };
  const app = startActions(h, {
    database: { captureSqlConsoleOrigin: () => ({ revealCatalog() {}, assertCurrent() {} }) },
    sqlAnalysis: { captureExplorerTarget: async () => ({ object, column: 'id', document: h.editor.document, assertCurrent() {} }) }
  });
  h.choose((items, options) => {
    assert.equal(options.title, 'Select In');
    assert.deepEqual(items.map(item => item.label), ['Files View', 'Database Explorer']);
    return items[0];
  });
  await h.run('rocketbrain.database.selectIn');
  assert.deepEqual(h.calls[0], ['workbench.files.action.showActiveFileInExplorer']);
  h.choose(items => items[1]);
  await h.run('rocketbrain.database.selectIn');
  assert.deepEqual(h.calls[1], { object, column: 'id', document: h.editor.document });
  assert.deepEqual(h.errors, []);
  app.dispose();
});

test('Select In uses retained source identity, attached console identity, and rejects a stale editor', async () => {
  const h = harness();
  const routine = { schema: 'custom', name: 'shared_name', kind: 'procedure' };
  let retained = { object: routine, assertCurrent() {} };
  const app = startActions(h, {
    database: { captureSqlConsoleOrigin: () => ({ profileId, sessionId: 'profile-console-2', assertCurrent() {} }) },
    objectSources: { captureNavigationTarget: () => retained }
  });
  h.editor.document.uri.scheme = 'rocketbrain-object-source';
  h.choose(items => items.find(item => item.label === 'Database Explorer'));
  await h.run('rocketbrain.database.selectIn');
  assert.deepEqual(h.calls[0], { object: routine, column: undefined, document: undefined });
  retained = undefined;
  h.editor.document.uri.scheme = 'rocketbrain-profile-sql';
  h.choose(items => items.find(item => item.label === 'Query Consoles'));
  await h.run('rocketbrain.database.selectIn');
  assert.deepEqual(h.calls[1], { profile: profileId, sessionId: 'profile-console-2' });
  h.choose(items => { h.editor.document.version++; return items[0]; });
  await h.run('rocketbrain.database.selectIn');
  assert.equal(h.calls.length, 2);
  assert.match(h.errors[0], /current editor changed/);
  app.dispose();
});

test('Generate opens a reviewed table designer or a database-specific draft without changing the SQL source', async () => {
  const h = harness();
  const app = startActions(h, {
    schemaCatalog: { captureFocusedSchema: () => ({ schema: 'schema`other', table: 'other', assertCurrent() {} }) },
    database: { captureSqlConsoleOrigin: () => ({ schema: defaultCatalog.database, profileId, assertCurrent() {} }) }
  });
  h.choose((items, options) => {
    assert.equal(options.title, 'Generate');
    return items.find(item => item.label === 'Columns, Indexes and Keys');
  });
  await h.run('rocketbrain.database.generate', 'explorer');
  assert.deepEqual(h.calls[0], { table: 'orders' });
  h.choose(items => {
    assert.equal(items.some(item => item.designer), false);
    return items.find(item => item.label === 'Procedure SQL Draft');
  });
  await h.run('rocketbrain.database.generate', 'catalog');
  const { document, options } = h.calls[1];
  assert.equal(document.text, 'CREATE PROCEDURE `schema``other`.`new_procedure`()\nSELECT 1;\n');
  assert.equal(document.text.slice(options.selection.start, options.selection.end), 'new_procedure');
  await h.run('rocketbrain.database.generate', 'editor');
  assert.match(h.calls[2].document.text, /^CREATE PROCEDURE `default_schema`\./);
  h.choose(items => items.find(item => item.label === 'Query Console'));
  await h.run('rocketbrain.database.generate', 'connections');
  assert.deepEqual(h.calls[3], ['rocketbrain.connections.openDedicatedConsole', profileId]);
  assert.deepEqual(h.errors, []);
  app.dispose();
});

test('Generate offers connection setup without a selected source and scoped entity templates from an exact table', async () => {
  const h = harness();
  const app = startActions(h, {
    dbConnections: { captureSource: () => undefined },
    database: { captureSqlConsoleOrigin: () => ({ schema: defaultCatalog.database, assertCurrent() {} }) },
    objectSources: { captureNavigationTarget: () => ({
      object: { schema: 'retained`schema', name: 'employee`log', kind: 'table' }, assertCurrent() {}
    }) }
  });
  h.choose(items => {
    assert.deepEqual(items.map(item => item.label), ['Data Source', 'JDBC Driver']);
    return items[1];
  });
  await h.run('rocketbrain.database.generate', 'connections');
  assert.deepEqual(h.calls[0], ['rocketbrain.jdbc.addDriver']);

  h.choose(items => items.find(item => item.label === 'Trigger SQL Draft'));
  await h.run('rocketbrain.database.generate', 'editor');
  const trigger = h.calls[1];
  assert.match(trigger.document.text, /^CREATE TRIGGER `retained``schema`\.`new_trigger`\nBEFORE INSERT ON `retained``schema`\.`employee``log`/);
  assert.equal(trigger.document.text.slice(trigger.options.selection.start, trigger.options.selection.end), 'new_trigger');
  h.choose(items => items.find(item => item.label === 'Foreign Key SQL Draft'));
  await h.run('rocketbrain.database.generate', 'editor');
  assert.match(h.calls[2].document.text, /^ALTER TABLE `retained``schema`\.`employee``log`\n  ADD CONSTRAINT `new_foreign_key`/);
  assert.deepEqual(h.errors, []);
  app.dispose();
});

test('DataGrip Code Generate matches Alt+Insert in SQL editors and explains non-SQL context', async () => {
  const h = harness();
  const app = startActions(h, { database: {
    captureSqlConsoleOrigin: () => ({ schema: defaultCatalog.database, profileId, revealCatalog() {}, assertCurrent() {} })
  } });
  h.choose((items, options) => {
    assert.equal(options.title, 'Generate');
    return items.find(item => item.label === 'Procedure SQL Draft');
  });
  await h.run('rocketbrain.database.generateFromCodeMenu');
  assert.match(h.calls[0].document.text, /^CREATE PROCEDURE `default_schema`\./u);
  app.dispose();

  const withoutSource = harness();
  const next = startActions(withoutSource);
  const choices = [];
  withoutSource.choose(items => { choices.push(items.map(item => item.label)); return undefined; });
  await withoutSource.run('rocketbrain.database.generate', 'editor');
  await withoutSource.run('rocketbrain.database.generateFromCodeMenu');
  assert.ok(choices[0].length > 0);
  assert.deepEqual(choices[1], choices[0]);
  assert.equal(withoutSource.calls.length, 0);
  assert.deepEqual(withoutSource.errors, []);
  withoutSource.editor.document.languageId = 'java';
  await withoutSource.run('rocketbrain.database.generateFromCodeMenu');
  assert.match(withoutSource.errors[0], /Open a SQL editor/u);
  next.dispose();
});

test('Database Run Anything runs the chosen saved query read-only and refuses changed targets or editor selections', async () => {
  const h = harness(), values = new Map();
  let target = defaultDestination, sql = 'SELECT 24 AS current_probe';
  const database = {
    selectedSql: () => sql,
    savedQueryTarget: () => target,
    async openSavedQuery(value, destination, { beforeRun }) {
      beforeRun();
      h.calls.push({ value, destination });
    }
  };
  const context = { workspaceState: { get: (key, initial) => values.get(key) ?? initial,
    async update(key, value) { values.set(key, value); } } };
  const app = registerDbSessionTools(context, h.vscode, { database, desktop: true });
  try {
    await app.saveQuery('Saved SQL marker');
    sql = 'SELECT 25';
    await app.saveQuery('Other connection', h.editor, { binding: {
      id: '00000000-0000-4000-8000-000000000002', database: 'other', key: 'b'.repeat(64)
    } });
    h.choose((items, options) => {
      assert.equal(options.title, 'Run Anything');
      assert.deepEqual(items.map(item => item.label), [
        'Open SQL Console', 'Run Current Statement in Read-Only Console', 'Saved Read-Only Queries', 'Saved SQL marker'
      ]);
      return items.at(-1);
    });
    await h.run('rocketbrain.sql.runAnything');
    assert.deepEqual(h.calls[0], { value: 'SELECT 24 AS current_probe', destination: defaultDestination });
    h.choose(items => { target = { ...target, connectionEpoch: 2 }; return items.at(-1); });
    await h.run('rocketbrain.sql.runAnything');
    assert.equal(h.calls.length, 1);
    assert.match(h.errors[0], /active database changed/);
    h.choose(items => { sql = 'SELECT 26'; return items[1]; });
    await h.run('rocketbrain.sql.runAnything');
    assert.equal(h.calls.length, 1);
    assert.match(h.errors[1], /SQL selection changed/);
  } finally {
    await app.dispose();
  }
});
