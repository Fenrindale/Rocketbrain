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
  const selection = { active: { line: 0, character: 0 }, isEqual(other) { return other === selection; } };
  const uri = { scheme: 'file', toString: () => 'file:///workspace/query.sql' };
  const text = { value: '', offset: 0 };
  const editor = { selection, document: { uri, languageId: 'sql', version: 1, getText: () => text.value, offsetAt: () => text.offset },
    async insertSnippet(snippet, at) { calls.push({ snippet: snippet.value, at }); return true; } };
  let pick = () => undefined, popup = () => undefined, inStructure = false;
  const vscode = {
    Range: class { constructor(start, end) { Object.assign(this, { start, end }); } },
    SnippetString: class { constructor(value) { this.value = value; } },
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
      async executeCommand(...args) { if (args[0] === 'rocketbrain.desktop.refactoring.choose') return popup(args[1]); if (args[0] === 'rocketbrain.desktop.structure.hasFocus') return inStructure; calls.push(args); }
    }
  };
  return { vscode, editor, calls, errors, text, run: (...args) => commands.get(args.shift())(...args), choose(next) { pick = next; }, popup(next) { popup = next; }, structure(next) { inStructure = next; } };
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
    dbAuthoring: { async openDesigner(request) { request.assertSqlSourceCurrent(); calls.push({ table: request.table }); } },
    dialectOf: custom.dialectOf
  };
  return registerDesktopDbKeymap(vscode, services);
}

const place = label => ({ rows }) => { const index = rows.findIndex(row => row.label === label); assert.equal(rows[index].off, false, label); return index; };
test('Select In lists the places of the original at the caret and goes to the chosen one', async () => {
  const h = harness(), object = { schema: defaultCatalog.database, name: 'orders', kind: 'table' }, asked = [];
  const app = startActions(h, {
    database: { captureSqlConsoleOrigin: () => ({ revealCatalog() {}, assertCurrent() {} }) },
    sqlAnalysis: { captureExplorerTarget: async () => ({ object, column: 'id', document: h.editor.document, assertCurrent() {} }) }
  });
  h.popup(request => { asked.push(request); return place('Files View')(request); });
  await h.run('rocketbrain.database.selectIn');
  assert.equal(asked[0].title, 'Select In'); assert.equal(asked[0].row, false);
  assert.deepEqual(asked[0].rows.filter(row => !row.off).map(row => row.label), ['Files View', 'File Structure', 'Database Explorer', 'Navigation Bar', 'Show in Explorer', 'Terminal']);
  assert.deepEqual(h.calls[0], ['rocketbrain.db.files.selectOpenedFile']);
  h.popup(place('Database Explorer'));
  await h.run('rocketbrain.database.selectIn');
  assert.deepEqual(h.calls[1], { object, column: 'id', document: h.editor.document });
  assert.deepEqual(h.errors, []);
  app.dispose();
});

test('Select In from Structure is the same list, below its row', async () => {
  const h = harness(), asked = [], app = startActions(h, { database: { captureSqlConsoleOrigin: () => ({ revealCatalog() {}, assertCurrent() {} }) } });
  h.popup(request => { asked.push(request); return place('Navigation Bar')(request); });
  await h.run('rocketbrain.database.selectIn'); h.structure(true); await h.run('rocketbrain.database.selectIn');
  assert.deepEqual(asked.map(request => request.row), [false, true]); assert.deepEqual(asked[1].rows, asked[0].rows);
  assert.deepEqual(h.calls, [['rocketbrain.desktop.focusNavigationBar'], ['rocketbrain.desktop.focusNavigationBar']]); assert.deepEqual(h.errors, []);
  app.dispose();
});

test('Select In uses retained source identity, the data source of a console, and rejects a stale editor', async () => {
  const h = harness();
  const routine = { schema: 'custom', name: 'shared_name', kind: 'procedure' };
  let retained = { object: routine, assertCurrent() {} };
  const app = startActions(h, {
    database: { captureSqlConsoleOrigin: () => ({ profileId, sessionId: 'profile-console-2', assertCurrent() {} }) },
    objectSources: { captureNavigationTarget: () => retained }
  });
  h.editor.document.uri.scheme = 'rocketbrain-object-source';
  h.popup(place('Database Explorer'));
  await h.run('rocketbrain.database.selectIn');
  assert.deepEqual(h.calls[0], { object: routine, column: undefined, document: undefined });
  retained = undefined;
  h.editor.document.uri.scheme = 'rocketbrain-profile-sql';
  await h.run('rocketbrain.database.selectIn');
  assert.deepEqual(h.calls[1], { profile: profileId, sessionId: undefined });
  h.popup(request => { h.editor.document.version++; return place('Database Explorer')(request); });
  await h.run('rocketbrain.database.selectIn');
  assert.equal(h.calls.length, 2);
  assert.match(h.errors[0], /current editor changed/);
  app.dispose();
});

test('Select In leaves Database Explorer off for a file without a data source', async () => {
  const h = harness(), app = startActions(h); let rows;
  h.popup(request => { rows = request.rows; });
  await h.run('rocketbrain.database.selectIn');
  assert.equal(rows.find(row => row.label === 'Database Explorer').off, true); assert.deepEqual(h.calls, []); app.dispose();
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
  h.choose(items => items.find(item => item.label === 'Query Console'));
  await h.run('rocketbrain.database.generate', 'connections');
  assert.deepEqual(h.calls[2], ['rocketbrain.connections.openDedicatedConsole', profileId]);
  assert.deepEqual(h.errors, []);
  app.dispose();
});

test('Generate offers connection setup without a selected source', async () => {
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
  assert.deepEqual(h.errors, []);
  app.dispose();
});

// Generate in a SQL editor, as DataGrip 2026.3 shows it (docs/desktop-04740-sql-generate.md).
test('Code Generate and Alt+Insert in a SQL editor list what the dialect can create and write the chosen one at the caret', async () => {
  const h = harness();
  const app = startActions(h, { dialectOf: () => 'sqlite' });
  const lists = [];
  h.popup(request => { lists.push(request); return 0; });
  h.text.value = 'select 1;\n\n';
  h.text.offset = 10;
  await h.run('rocketbrain.database.generateFromCodeMenu');
  assert.equal(lists[0].title, 'Generate');
  assert.equal(lists[0].plain, true);
  assert.deepEqual(lists[0].rows.map(row => row.label), ['Table', 'Index', 'Trigger', 'View', 'Virtual Table']);
  assert.deepEqual(h.calls[0], { snippet: 'create table ${1:table_name}\n(\n    ${2:column_name} ${3:integer}\n);', at: h.editor.selection.active });
  // Inside a statement there is nothing to write.
  h.text.offset = 3;
  await h.run('rocketbrain.database.generate', 'editor');
  assert.deepEqual(lists[1].rows, [{ label: 'Nothing here', off: true }]);
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.errors, []);
  app.dispose();

  const other = harness();
  const next = startActions(other, { dialectOf: () => 'MariaDB' });
  other.popup(request => { lists.push(request); return undefined; });
  await other.run('rocketbrain.database.generate', 'editor');
  assert.deepEqual(lists[2].rows.map(row => row.label), ['Package', 'Package Body', 'Function', 'Procedure', 'Table', 'Trigger', 'View', 'Schema', 'User', 'Role', 'Sequence', 'Event']);
  assert.equal(other.calls.length, 0);
  other.editor.document.languageId = 'java';
  await other.run('rocketbrain.database.generateFromCodeMenu');
  assert.match(other.errors[0], /Open a SQL editor/u);
  next.dispose();
});

// Edit ▸ Generate… of DataGrip 2026.3 on 2026-12-22 (docs/desktop-04790-generate-menu-rows.md): the rows of the Generate list stand above the
// three rows that are off, only where that list has rows.
test('Edit Generate shows the rows of the dialect at the caret and writes the chosen one there', async () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
  const line = source.split('\n').find(text => text.startsWith('export const datagripMainMenuSpec'));
  const rows = JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1)).find(menu => menu.title === 'Edit').items.find(row => row.t === 'Generate…').s;
  const off = ['XML Tag…', 'Implement Methods…', 'Generate Table Of Contents'];
  const h = harness(), moved = [];
  let dialect = 'sqlite';
  for (const name of ['onDidChangeTextEditorSelection', 'onDidChangeActiveTextEditor']) h.vscode.window[name] = run => { moved.push(run); return { dispose() {} }; };
  const app = startActions(h, { dialectOf: () => dialect });
  let key = '';
  const shownAt = async (text, offset, next = dialect) => {
    Object.assign(h.text, { value: text, offset }); dialect = next; h.calls.length = 0; moved[0]();
    await new Promise(resolve => setTimeout(resolve, 160));
    // The key is written again only when it changes.
    for (const call of h.calls) { assert.deepEqual(call.slice(0, 2), ['setContext', 'rocketbrain.sql.generateRows']); key = call[2]; }
    return rows.filter(row => !row.w || new RegExp(row.w.match(/^rocketbrain\.sql\.generateRows =~ \/(.+)\/$/u)[1], 'u').test(key)).map(row => row.t);
  };
  const crate = 'select id, label from crate;\n', sqlite = ['Table', 'Index', 'Trigger', 'View', 'Virtual Table'];
  assert.deepEqual(await shownAt(crate, 29), [...sqlite, ...off]);
  assert.deepEqual(await shownAt(crate, 3), off, 'nothing can be written inside a statement');
  assert.deepEqual(await shownAt('\n', 0), [...sqlite, ...off]);
  assert.deepEqual(await shownAt('-- TODO add an index on name\nSELECT 3;\n-- second\nselect 2;\n', 59, 'mysql'), ['Function', 'Procedure', 'Table', 'Trigger', 'View', 'Schema', 'User', 'Role', 'Event', ...off]);
  assert.deepEqual(await shownAt('', 0, 'generic'), ['Function', 'Procedure', 'Table', 'Index', 'Trigger', 'View', 'Schema', 'Database', 'Sequence', ...off]);
  h.editor.document.languageId = 'java';
  assert.deepEqual(await shownAt('', 0), off);
  h.editor.document.languageId = 'sql';
  Object.assign(h.text, { value: crate, offset: 29 }); dialect = 'sqlite'; h.calls.length = 0;
  const table = rows.find(row => row.t === 'Table');
  await h.run(table.c, table.a);
  assert.deepEqual(h.calls, [{ snippet: 'create table ${1:table_name}\n(\n    ${2:column_name} ${3:integer}\n);', at: h.editor.selection.active }]);
  h.text.offset = 3;
  assert.equal(await h.run(table.c, table.a), false);
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.errors, []);
  app.dispose();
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
