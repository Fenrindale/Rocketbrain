'use strict';

const { qualifiedSqlName } = require('./object-reference');

const commandIds = {
  selectIn: 'rocketbrain.database.selectIn',
  generate: 'rocketbrain.database.generate'
};

const commandChoice = (label, command, args = [], description) => ({ label, command, args, description });
const draftDefinitions = [
  { label: 'Table SQL Draft', prefix: 'CREATE TABLE ', name: 'new_table', suffix: ' (\n  id BIGINT NOT NULL PRIMARY KEY\n) ENGINE=InnoDB;\n' },
  { label: 'View SQL Draft', prefix: 'CREATE VIEW ', name: 'new_view', suffix: ' AS\nSELECT 1 AS value;\n' },
  { label: 'Procedure SQL Draft', prefix: 'CREATE PROCEDURE ', name: 'new_procedure', suffix: '()\nSELECT 1;\n' },
  { label: 'Function SQL Draft', prefix: 'CREATE FUNCTION ', name: 'new_function', suffix: '() RETURNS INT DETERMINISTIC NO SQL\nRETURN 1;\n' },
  { label: 'Database SQL Draft', prefix: 'CREATE DATABASE ', name: 'new_database', suffix: ';\n', database: true }
];

function draftDefinition({ prefix, name, suffix, database }, schema) {
  const quoted = qualifiedSqlName('mysql', ...(!database && schema ? [schema, name] : [name]));
  return { text: prefix + quoted + suffix, name, start: prefix.length + quoted.length - name.length - 1 };
}

function registerDesktopDbKeymap(vscode, { database, objectSources, dbConnections, schemaCatalog, sqlAnalysis, dbAuthoring }) {
  let disposed = false;
  function trusted() {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace to use database shortcuts.');
  }
  function editorFrame() {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (!document || document.isClosed) return;
    const { version } = document;
    const { selection } = editor;
    return { document, assertCurrent() {
      trusted();
      if (document.isClosed || document.version !== version || vscode.window.activeTextEditor !== editor ||
          !editor.selection.isEqual(selection)) throw Error('The current editor changed. Open the database shortcut again.');
    } };
  }

  async function selectIn() {
    trusted();
    const frame = editorFrame();
    if (!frame) return false;
    const { document } = frame;
    let target = objectSources.captureNavigationTarget(document);
    const origin = database.captureSqlConsoleOrigin(document);
    if (!target && document.languageId === 'sql' && origin?.revealCatalog) {
      try { target = await sqlAnalysis.captureExplorerTarget(document.uri); }
      catch { /* A plain SQL location can still reveal its file and data source. */ }
    }
    frame.assertCurrent();
    const items = [];
    if (document.uri.scheme === 'file' && vscode.workspace.getWorkspaceFolder(document.uri)) {
      items.push(commandChoice('Files View', 'workbench.files.action.showActiveFileInExplorer'));
    }
    if (target) items.push({ label: 'Database Explorer', description: target.object.schema + '.' + target.object.name,
      action: () => database.revealDatabaseObject(target.object, target.column, target.document, () => {
        frame.assertCurrent();
        target.assertCurrent();
      }) });
    else if (origin?.profileId && dbConnections.revealSource) {
      items.push({ label: 'Database Explorer', action: () => dbConnections.revealSource(origin.profileId, undefined, origin.assertCurrent) });
    } else if (origin?.revealCatalog) items.push({ label: 'Database Explorer', action: origin.revealCatalog });
    if (origin?.profileId && origin.sessionId && dbConnections.revealSource) {
      items.push({ label: 'Query Consoles', action: () => dbConnections.revealSource(origin.profileId, origin.sessionId, origin.assertCurrent) });
    }
    if (!items.length) return false;
    const picked = await vscode.window.showQuickPick(items, { title: 'Select In', matchOnDescription: true });
    if (!picked) return false;
    frame.assertCurrent();
    return picked.action ? picked.action() : vscode.commands.executeCommand(picked.command, ...picked.args);
  }

  function generationContext(scope) {
    if (scope === 'explorer') return database.captureDatabaseTreeTarget();
    if (scope === 'catalog') return schemaCatalog.captureFocusedSchema();
    if (scope === 'connections') return dbConnections.captureSource?.();
    const frame = editorFrame();
    if (scope !== 'editor' || frame?.document.languageId !== 'sql') return;
    const origin = database.captureSqlConsoleOrigin(frame.document);
    const retained = objectSources.captureNavigationTarget(frame.document);
    const profileSchema = origin?.profileId && dbConnections.list().find(row => row.id === origin.profileId)?.profile.database;
    return { schema: origin?.schema ?? profileSchema ?? retained?.object.schema, activeCatalog: Boolean(origin?.revealCatalog), assertCurrent() {
      frame.assertCurrent();
      origin?.assertCurrent();
      retained?.assertCurrent();
    } };
  }

  async function generate(scope = 'editor') {
    trusted();
    const target = generationContext(scope);
    const items = [];
    const live = database.liveCatalogIdentity();
    if (live && target?.schema === live.database && scope !== 'connections' && (scope !== 'editor' || target.activeCatalog)) {
      items.push({ label: 'Table', description: live.database, designer: true });
      if (target.table) items.push({ label: 'Columns, Indexes and Keys', description: target.table, designer: true, table: target.table });
      if (scope === 'explorer') items.push(commandChoice('Query Console', 'rocketbrain.openConsole', [], live.database));
    }
    if (scope === 'connections' && target?.profileId) {
      items.push(commandChoice('Query Console', 'rocketbrain.connections.openDedicatedConsole', [target.profileId], target.schema));
    }
    if (scope === 'connections' || scope === 'explorer') {
      items.push(commandChoice('Data Source', 'rocketbrain.connections.add'));
    }
    if (target) {
      for (const definition of draftDefinitions) {
        items.push({ label: definition.label, description: definition.database ? undefined : target.schema, definition });
      }
    }
    if (!items.length) return false;
    const picked = await vscode.window.showQuickPick(items, { title: 'Generate', matchOnDescription: true });
    if (!picked) return false;
    trusted();
    target?.assertCurrent();
    if (picked.designer) {
      const assertSqlSourceCurrent = () => {
        const now = database.liveCatalogIdentity();
        target.assertCurrent();
        if (now?.database !== live.database || now?.connection !== live.connection || now?.epoch !== live.epoch) {
          throw Error('The database connection changed. Open Generate again.');
        }
      };
      assertSqlSourceCurrent();
      return dbAuthoring.openDesigner({ ...(picked.table && { table: picked.table }), assertSqlSourceCurrent });
    }
    if (picked.command) return vscode.commands.executeCommand(picked.command, ...picked.args);
    const draft = draftDefinition(picked.definition, target.schema);
    const document = await vscode.workspace.openTextDocument({ language: 'sql', content: draft.text });
    target.assertCurrent();
    const selection = new vscode.Range(document.positionAt(draft.start), document.positionAt(draft.start + draft.name.length));
    return vscode.window.showTextDocument(document, { preview: false, selection });
  }

  const subscriptions = Object.entries({ selectIn, generate }).map(([name, action]) =>
    vscode.commands.registerCommand(commandIds[name], async (...args) => {
      try { return await action(...args); }
      catch (error) { if (!disposed) await vscode.window.showErrorMessage('Rocketbrain Database: ' + error.message); }
    }));
  return { dispose() {
    if (disposed) return;
    disposed = true;
    for (const subscription of subscriptions) subscription.dispose();
  } };
}

module.exports = { registerDesktopDbKeymap };
