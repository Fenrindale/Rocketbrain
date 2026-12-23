'use strict';

const path = require('node:path');
const { qualifiedSqlName } = require('./object-reference');
const { newInDirectory } = require('../desktop-new-resource');
const { generateRows, canGenerateAt, snippetOf } = require('./sql-generate');
const { selectIn: chooseIn } = require('./select-in');
const { isChangedFile } = require('../vcs/changed-file');

const commandIds = {
  selectIn: 'rocketbrain.database.selectIn',
  generate: 'rocketbrain.database.generate',
  generateFromCodeMenu: 'rocketbrain.database.generateFromCodeMenu',
  generateRow: 'rocketbrain.database.generateRow'
};
// The rows of the Generate list at the caret of a SQL editor, as |table|index|; empty inside a statement and in other editors.
const GENERATE_ROWS = 'rocketbrain.sql.generateRows';

const commandChoice = (label, command, args = [], description) => ({ label, command, args, description });
const draftDefinitions = [
  { label: 'Table SQL Draft', prefix: 'CREATE TABLE ', name: 'new_table', suffix: ' (\n  id BIGINT NOT NULL PRIMARY KEY\n) ENGINE=InnoDB;\n' },
  { label: 'View SQL Draft', prefix: 'CREATE VIEW ', name: 'new_view', suffix: ' AS\nSELECT 1 AS value;\n' },
  { label: 'Procedure SQL Draft', prefix: 'CREATE PROCEDURE ', name: 'new_procedure', suffix: '()\nSELECT 1;\n' },
  { label: 'Function SQL Draft', prefix: 'CREATE FUNCTION ', name: 'new_function', suffix: '() RETURNS INT DETERMINISTIC NO SQL\nRETURN 1;\n' },
  { label: 'Database SQL Draft', prefix: 'CREATE DATABASE ', name: 'new_database', suffix: ';\n', unqualified: true },
  { label: 'Role SQL Draft', prefix: 'CREATE ROLE ', name: 'new_role', suffix: ';\n', unqualified: true },
  { label: 'Event SQL Draft', prefix: 'CREATE EVENT ', name: 'new_event',
    suffix: '\nON SCHEDULE EVERY 1 DAY\nDISABLE\nDO SET @event_marker = 1;\n' }
];
const tableDefinitions = [
  { label: 'Trigger SQL Draft', prefix: 'CREATE TRIGGER ', name: 'new_trigger',
    suffix: table => '\nBEFORE INSERT ON ' + table + '\nFOR EACH ROW SET NEW.`column_name` = NEW.`column_name`;\n' },
  { label: 'Column SQL Draft', prefix: table => 'ALTER TABLE ' + table + '\n  ADD COLUMN ',
    name: 'new_column', suffix: ' VARCHAR(255) NULL;\n', unqualified: true },
  { label: 'Index SQL Draft', prefix: 'CREATE INDEX ', name: 'new_index', unqualified: true,
    suffix: table => ' ON ' + table + ' (`column_name`);\n' },
  { label: 'Primary Key SQL Draft', prefix: table => 'ALTER TABLE ' + table + '\n  ADD PRIMARY KEY (',
    name: 'column_name', suffix: ');\n', unqualified: true },
  { label: 'Foreign Key SQL Draft', prefix: table => 'ALTER TABLE ' + table + '\n  ADD CONSTRAINT ',
    name: 'new_foreign_key', suffix: ' FOREIGN KEY (`column_name`) REFERENCES `parent_table` (`parent_column`);\n', unqualified: true }
];

function draftDefinition({ prefix, name, suffix, unqualified }, { schema, table }) {
  const reference = table && qualifiedSqlName('mysql', ...[schema, table].filter(Boolean));
  const head = typeof prefix === 'function' ? prefix(reference) : prefix;
  const tail = typeof suffix === 'function' ? suffix(reference) : suffix;
  const quoted = qualifiedSqlName('mysql', ...(!unqualified && schema ? [schema, name] : [name]));
  return { text: head + quoted + tail, name, start: head.length + quoted.length - name.length - 1 };
}

function registerDesktopDbKeymap(vscode, { database, objectSources, dbConnections, schemaCatalog, sqlAnalysis, dbAuthoring, dialectOf = () => undefined }) {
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
    const isFile = document.uri.scheme === 'file', execute = (id, ...args) => Promise.resolve(vscode.commands.executeCommand(id, ...args));
    const explorer = target ? () => database.revealDatabaseObject(target.object, target.column, target.document, () => {
        frame.assertCurrent();
        target.assertCurrent();
      })
      : origin?.profileId && dbConnections.revealSource ? () => dbConnections.revealSource(origin.profileId, undefined, origin.assertCurrent) : origin?.revealCatalog;
    const current = run => run && (() => { frame.assertCurrent(); return run(); });
    return chooseIn(execute, {
      files: isFile ? current(() => execute('rocketbrain.db.files.selectOpenedFile')) : undefined, structure: current(() => execute('rocketbrain.desktop.focusStructureToolWindow')), explorer: current(explorer),
      navigation: current(() => execute('rocketbrain.desktop.focusNavigationBar')), commit: isFile && isChangedFile(vscode, document.uri) ? current(() => execute('rocketbrain.vcs.commit.show')) : undefined,
      system: isFile ? current(() => execute('revealFileInOS', document.uri)) : undefined, terminal: isFile ? current(() => execute('workbench.action.terminal.newWithCwd', { cwd: path.dirname(document.uri.fsPath) })) : undefined
    }, false);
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
    const fileUri = frame.document.uri.scheme === 'file' ? frame.document.uri : undefined;
    return { schema: retained?.object.schema ?? origin?.schema ?? profileSchema, fileUri,
      table: retained?.object.kind === 'table' ? retained.object.name : undefined,
      activeCatalog: Boolean(origin?.revealCatalog), assertCurrent() {
      frame.assertCurrent();
      origin?.assertCurrent();
      retained?.assertCurrent();
    } };
  }

  async function newQueryFile(target) {
    const folders = (vscode.workspace.workspaceFolders ?? []).filter(entry => entry.uri?.scheme === 'file');
    if (!folders.length) return;
    let folder;
    if (target?.fileUri && vscode.workspace.getWorkspaceFolder(target.fileUri)) {
      folder = vscode.Uri.joinPath(target.fileUri, '..');
    } else if (folders.length === 1) {
      folder = folders[0].uri;
    } else {
      folder = (await vscode.window.showQuickPick(folders.map(entry => ({ label: entry.name, uri: entry.uri })),
        { title: 'Choose the Workspace Folder' }))?.uri;
    }
    return newInDirectory(vscode, folder, () => {
      try { trusted(); target?.assertCurrent(); return true; }
      catch { return false; }
    }, undefined, { queryFile: true });
  }

  // Generate in a SQL editor is the list of DataGrip: what the dialect can create, or Nothing here inside a statement
  // (docs/desktop-04740-sql-generate.md). The chosen row is written at the caret with its names as fields.
  async function generateInEditor(frame) {
    const editor = vscode.window.activeTextEditor, { document } = frame, at = editor.selection.active;
    const rows = canGenerateAt(document.getText(), document.offsetAt(at), dialectOf(document)) ? generateRows(dialectOf(document)) : [];
    const chosen = await vscode.commands.executeCommand('rocketbrain.desktop.refactoring.choose', { title: 'Generate', plain: true, uri: document.uri.toString(),
      rows: rows.length ? rows.map(row => ({ label: row.label })) : [{ label: 'Nothing here', off: true }] });
    const row = typeof chosen === 'number' ? rows[chosen] : undefined;
    if (!row) return false;
    frame.assertCurrent();
    return editor.insertSnippet(new vscode.SnippetString(snippetOf(row.text)), at);
  }

  // The same rows stand at the top of Edit ▸ Generate… where the list has them (docs/desktop-04790-generate-menu-rows.md).
  async function generateRow(label) {
    const frame = editorFrame(), editor = vscode.window.activeTextEditor;
    if (frame?.document.languageId !== 'sql') throw Error('Open a SQL editor to generate a statement.');
    frame.assertCurrent();
    const { document } = frame, at = editor.selection.active, dialect = dialectOf(document);
    const row = canGenerateAt(document.getText(), document.offsetAt(at), dialect) ? generateRows(dialect).find(item => item.label === label) : undefined;
    return row ? editor.insertSnippet(new vscode.SnippetString(snippetOf(row.text)), at) : false;
  }
  let rowsShown, rowsTimer;
  const rowsAt = () => {
    const editor = vscode.window.activeTextEditor, document = editor?.document;
    if (document?.languageId !== 'sql' || document.isClosed || editor.selections?.length > 1) return '';
    const dialect = dialectOf(document);
    return canGenerateAt(document.getText(), document.offsetAt(editor.selection.active), dialect) ? `|${generateRows(dialect).map(row => row.label.toLowerCase().replace(/\s+/gu, '-')).join('|')}|` : '';
  };
  const showRows = () => {
    clearTimeout(rowsTimer);
    rowsTimer = setTimeout(() => {
      let value = '';
      try { value = rowsAt(); } catch { /* A closed or changing editor has no rows. */ }
      if (value === rowsShown) return;
      rowsShown = value;
      Promise.resolve(vscode.commands.executeCommand('setContext', GENERATE_ROWS, value)).catch(() => {});
    }, 100);
  };

  async function generate(scope = 'editor') {
    trusted();
    if (scope === 'editor') {
      const frame = editorFrame();
      if (frame?.document.languageId === 'sql') return generateInEditor(frame);
    }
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
      items.push(commandChoice('JDBC Driver', 'rocketbrain.jdbc.addDriver'));
    }
    if (vscode.workspace.workspaceFolders?.some(folder => folder.uri?.scheme === 'file')) {
      items.push({ label: 'SQL Query File', createQueryFile: true });
    }
    if (target) {
      for (const definition of draftDefinitions) {
        items.push({ label: definition.label, description: definition.unqualified ? undefined : target.schema, definition });
      }
      if (target.table) {
        for (const definition of tableDefinitions) {
          items.push({ label: definition.label, description: target.table, definition });
        }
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
    if (picked.createQueryFile) return newQueryFile(target);
    const draft = draftDefinition(picked.definition, target);
    const document = await vscode.workspace.openTextDocument({ language: 'sql', content: draft.text });
    target.assertCurrent();
    const selection = new vscode.Range(document.positionAt(draft.start), document.positionAt(draft.start + draft.name.length));
    return vscode.window.showTextDocument(document, { preview: false, selection });
  }

  async function generateFromCodeMenu() {
    const frame = editorFrame();
    if (frame?.document.languageId !== 'sql') throw Error('Open a SQL editor to use Code > Generate.');
    frame.assertCurrent();
    return generate('editor');
  }

  const subscriptions = Object.entries({ selectIn, generate, generateFromCodeMenu, generateRow }).map(([name, action]) =>
    vscode.commands.registerCommand(commandIds[name], async (...args) => {
      try { return await action(...args); }
      catch (error) { if (!disposed) await vscode.window.showErrorMessage('Rocketbrain Database: ' + error.message); }
    }));
  if (vscode.window.onDidChangeTextEditorSelection) {
    subscriptions.push(vscode.window.onDidChangeTextEditorSelection(showRows), vscode.window.onDidChangeActiveTextEditor(showRows), { dispose: () => clearTimeout(rowsTimer) });
    showRows();
  }
  return { dispose() {
    if (disposed) return;
    disposed = true;
    for (const subscription of subscriptions) subscription.dispose();
  } };
}

module.exports = { registerDesktopDbKeymap };
