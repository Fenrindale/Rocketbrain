'use strict';

const { qualifiedSqlName } = require('./object-reference');
const { generatedDropSql, validateDropSql, generatedDropBatchSql,
  validateDropBatchSql, maxDropTargets } = require('./confirm-drop');
const { validateCreateSql } = require('./confirm-create');
const { generatePojoSource, writePojoSource, validatePojoBatch,
  preflightPojoSources, writePojoSources } = require('./pojo-source');
const { diagnosticFiles, writeIntrospectorFiles } = require('./introspector-diagnostics');
const { serializeDataSourceSnippet } = require('./datagrip-project-files');

const commands = Object.freeze({
  connectSource: 'rocketbrain.db.explorer.connectSource',
  properties: 'rocketbrain.db.explorer.properties',
  duplicateSource: 'rocketbrain.db.explorer.duplicateSource',
  selectSchema: 'rocketbrain.db.explorer.selectSchema',
  disconnectSource: 'rocketbrain.db.explorer.disconnectSource',
  removeSource: 'rocketbrain.db.explorer.removeSource',
  newConsole: 'rocketbrain.db.explorer.newConsole',
  refresh: 'rocketbrain.db.explorer.refresh',
  forceRefresh: 'rocketbrain.db.explorer.forceRefresh',
  copyDdl: 'rocketbrain.db.explorer.copyDdl',
  ddlToConsole: 'rocketbrain.db.explorer.ddlToConsole',
  editData: 'rocketbrain.db.explorer.editData',
  goToDdl: 'rocketbrain.db.explorer.goToDdl',
  runFunction: 'rocketbrain.db.explorer.runFunction',
  runProcedure: 'rocketbrain.db.explorer.runProcedure',
  newObject: 'rocketbrain.db.explorer.newObject',
  newDatabase: 'rocketbrain.db.explorer.newDatabase',
  newSchema: 'rocketbrain.db.explorer.newSchema',
  newView: 'rocketbrain.db.explorer.newView',
  newTable: 'rocketbrain.db.explorer.newTable',
  newColumn: 'rocketbrain.db.explorer.newColumn',
  newIndex: 'rocketbrain.db.explorer.newIndex',
  newPrimaryKey: 'rocketbrain.db.explorer.newPrimaryKey',
  newForeignKey: 'rocketbrain.db.explorer.newForeignKey',
  modifyTable: 'rocketbrain.db.explorer.modifyTable',
  rename: 'rocketbrain.db.explorer.rename',
  drop: 'rocketbrain.db.explorer.drop',
  copyReference: 'rocketbrain.db.explorer.copyReference',
  copyDataSource: 'rocketbrain.db.explorer.copyDataSource',
  importData: 'rocketbrain.db.explorer.importData',
  diagram: 'rocketbrain.db.explorer.diagram',
  diagramPopup: 'rocketbrain.db.explorer.diagramPopup',
  generatePojos: 'rocketbrain.db.explorer.generatePojos',
  sqlGenerator: 'rocketbrain.db.explorer.sqlGenerator',
  exportDdl: 'rocketbrain.db.explorer.exportDdl',
  generateIntrospectorDiagnostics: 'rocketbrain.db.explorer.generateIntrospectorDiagnostics'
});

function createDatabaseExplorerActions(vscode, { database, dbConnections, schemaCatalog,
  getMode = () => 'datagrip', diagnosticsStorage }) {
  const list = () => dbConnections?.list?.() || [];
  const execute = (command, ...args) => vscode.commands.executeCommand(command, ...args);
  function trusted() {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
  }
  function kindOf(item) {
    if (item?.kind === 'column' || item?.contextValue === 'rocketbrain.tableColumn') return 'column';
    return item?.kind;
  }
  function savedSource(item) {
    const id = kindOf(item) === 'profile' ? item.profileId : item.catalogProfileId;
    if (!id) return null;
    const row = list().find(entry => entry.id === id);
    if (!row) throw Error('This data source was removed. Choose an existing data source.');
    if (kindOf(item) === 'profile' && (item.profileRevision !== row.revision ||
        item.profileDatabase !== row.profile.database)) {
      throw Error('This data source changed. Select it again.');
    }
    if (kindOf(item) !== 'profile' && item.catalogProfileRevision !== undefined &&
        item.catalogProfileRevision !== row.revision) {
      throw Error('This data source changed. Refresh and select it again.');
    }
    return row;
  }
  function capture(item, { live = false, object = false, writable = false, allowStaleObject = false } = {}) {
    const kind = kindOf(item);
    if (kind === 'catalogSchema' || kind === 'catalogObject') {
      if (writable && kind === 'catalogObject') throw Error('Choose the active schema for database changes.');
      trusted();
      const row = savedSource(item);
      const catalog = database.liveCatalogIdentity?.();
      if (!catalog || !database.liveCatalogSnapshot?.() || item.catalogConnection !== catalog.connection ||
          item.catalogEpoch !== catalog.epoch || item.catalogDatabase !== catalog.database ||
          !schemaCatalog?.selection?.()?.schemas.includes(item.schemaName)) {
        throw Error('The selected schema is no longer shown in this connection. Select it again.');
      }
      if (kind === 'catalogObject' && (item.object?.schema !== item.schemaName ||
          !item.object?.name || !item.object?.kind)) throw Error('Choose a current catalog object.');
      if (writable && database.activeConnectionProfile?.()?.writeProtection?.connectionReadOnly) {
        throw Error('The selected data source is read only.');
      }
      return { kind, row, catalog, assertSource: () => capture(item, { live: true, writable }) };
    }
    if (!['profile', 'database', 'schema', 'table', 'column'].includes(kind)) {
      throw Error('Select a data source, schema, table, view, or column in Database Explorer.');
    }
    const row = savedSource(item);
    if (kind === 'profile' && !live) return { kind, row };
    if (kind === 'database' && !item.catalogConnection) {
      throw Error('Select a connected MySQL or MariaDB data source.');
    }
    trusted();
    const catalog = database.liveCatalogIdentity?.();
    if (kind === 'profile') {
      if (!catalog || !database.liveCatalogSnapshot?.() || row.id !== database.activeConnectionProfile?.()?.id) {
        throw Error('This data source is disconnected or no longer active. Connect and select it again.');
      }
      if (writable && database.activeConnectionProfile?.()?.writeProtection?.connectionReadOnly) {
        throw Error('The selected data source is read only.');
      }
      return { kind, row, catalog, assertSource: () => capture(item, { live: true, writable }) };
    }
    if (!catalog || !database.liveCatalogSnapshot?.() || item.catalogOffline ||
        item.catalogConnection !== catalog.connection || item.catalogEpoch !== catalog.epoch ||
        item.catalogDatabase !== catalog.database ||
        item.catalogProfileId !== (database.activeConnectionProfile?.()?.id ?? undefined)) {
      throw Error('The selected database catalog is disconnected or changed. Refresh and select it again.');
    }
    if (kind === 'schema' && item.schemaName !== catalog.database) {
      throw Error('The selected schema changed. Select it again.');
    }
    let table, column;
    if (object || kind === 'table' || kind === 'column') {
      const tables = database.schema?.() || [];
      table = tables.find(entry => entry.name === item.table?.name && entry.kind === item.table?.kind);
      if (!table || JSON.stringify(table) !== item.catalogTableFingerprint) {
        throw Error('The selected table or view changed. Refresh and select it again.');
      }
      if (!allowStaleObject && (database.liveCatalogSnapshot()?.refresh?.staleObjects || [])
        .some(entry => entry.name === table.name)) {
        throw Error('The selected object has last-known metadata. Refresh it before using this action.');
      }
      if (kind === 'column') {
        column = table.columns.find(entry => entry.name === item.column?.name);
        if (!column || JSON.stringify(column) !== item.catalogColumnFingerprint) {
          throw Error('The selected column changed. Refresh and select it again.');
        }
      }
    }
    const active = database.activeConnectionProfile?.();
    if (writable && active?.writeProtection?.connectionReadOnly) {
      throw Error('The selected data source is read only.');
    }
    const assertSource = () => capture(item, { live: true, object: Boolean(table),
      writable, allowStaleObject });
    return { kind, row, catalog, table, column, assertSource };
  }
  function requireKind(context, ...expected) {
    if (!expected.includes(context.kind)) throw Error('Choose the correct Database Explorer node for this action.');
    return context;
  }
  function active(item, options = {}) { return capture(item, { live: true, ...options }); }
  // A data source whose engine is neither MySQL nor MariaDB, also from a row inside it.
  const otherSource = item => vscode.workspace.isTrusted ? dbConnections?.liveConsoles?.ofNode(item ?? database.selectedDatabaseExplorerItem?.()) : undefined;
  // DuckDB and DynamoDB have consoles of their own.
  const ownConsole = item => vscode.workspace.isTrusted && Boolean(dbConnections?.otherSourceOf?.(item ?? database.selectedDatabaseExplorerItem?.()));
  const dataSources = options => execute('rocketbrain.desktop.dataSourcesDialog', options);
  async function sourceCommand(item, command) {
    requireKind(capture(item), 'profile');
    trusted();
    return execute(command, item);
  }
  const connectSource = async item => { const other = otherSource(item); return other ? dbConnections.liveConsoles.refresh(other) : sourceCommand(item, 'rocketbrain.connections.connect'); };
  const properties = async item => { const other = otherSource(item); return other ? dataSources({ selectedId: other.id }) : sourceCommand(item, 'rocketbrain.connections.edit'); };
  const duplicateSource = async item => { const other = otherSource(item); return other ? dataSources({ selectedId: other.id, startDuplicate: true }) : sourceCommand(item, 'rocketbrain.connections.duplicate'); };
  async function selectSchema(item) {
    const context = requireKind(capture(item), 'profile');
    trusted();
    const live = database.liveCatalogIdentity?.();
    if (schemaCatalog && live && database.activeConnectionProfile?.()?.id === context.row.id) {
      return execute('rocketbrain.schemaCatalog.select');
    }
    return execute('rocketbrain.connections.selectSchema', item);
  }
  const disconnectSource = async item => otherSource(item) || ownConsole(item) ? execute('rocketbrain.connections.disconnectSelectedSource', item) : sourceCommand(item, 'rocketbrain.connections.disconnectSelectedSource');
  async function removeSource(item) {
    const other = otherSource(item);
    return other ? execute('rocketbrain.connections.remove', { profileId: other.id }) : sourceCommand(item ?? database.selectedDatabaseExplorerItem?.(), 'rocketbrain.connections.remove');
  }
  async function newConsole(item) {
    const other = otherSource(item);
    if (other) return execute('rocketbrain.db.files.newConsole', { profileId: other.id });
    if (ownConsole(item)) return execute('rocketbrain.connections.openSelectedConsole', item);
    const context = capture(item);
    trusted();
    const row = context.row;
    if (row) return execute(getMode() === 'datagrip' ? 'rocketbrain.db.files.newConsole' :
      'rocketbrain.connections.openDedicatedConsole', { profileId: row.id });
    requireKind(active(item), 'database', 'schema', 'table', 'column');
    return execute('rocketbrain.openConsole');
  }
  async function refresh(item) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    if (!selected) return execute('rocketbrain.db.refreshIncrementalMetadata');
    const other = otherSource(selected);
    if (other) return dbConnections.liveConsoles.refresh(other);
    if (kindOf(selected) === 'uninspectedSchema') {
      trusted();
      const row = savedSource(selected);
      const catalog = database.liveCatalogIdentity?.();
      if (!row || !catalog || !database.liveCatalogSnapshot?.() || selected.catalogOffline ||
          selected.catalogConnection !== catalog.connection || selected.catalogEpoch !== catalog.epoch ||
          selected.catalogDatabase !== catalog.database || row.id !== database.activeConnectionProfile?.()?.id) {
        throw Error('The selected schema is no longer shown in this connection. Select it again.');
      }
      if (!schemaCatalog?.introspectSchema) throw Error('Schema selection is unavailable.');
      return schemaCatalog.introspectSchema(selected);
    }
    // DataGrip's Refresh also connects a source that has no connection (orig-dg/pages-0305/refreshed.png).
    if (kindOf(selected) === 'profile' && (!database.liveCatalogIdentity?.() || !database.liveCatalogSnapshot?.() ||
        database.activeConnectionProfile?.()?.id !== selected.profileId)) return connectSource(selected);
    if (selected.connectCommand && kindOf(selected) !== 'profile') {
      trusted();
      return execute(selected.connectCommand.command, ...(selected.connectCommand.arguments || []));
    }
    const context = active(selected, { allowStaleObject: true });
    if (context.kind === 'catalogSchema' || context.kind === 'catalogObject') {
      return execute('rocketbrain.schemaCatalog.refresh');
    }
    if (context.kind === 'table' || context.kind === 'column') {
      return execute('rocketbrain.db.refreshObjectMetadata', { table: selected.table });
    }
    return execute('rocketbrain.db.refreshIncrementalMetadata');
  }
  async function forceRefresh(item) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    requireKind(active(selected), 'profile', 'database', 'schema', 'table', 'column');
    return execute('rocketbrain.db.forceRefreshMetadata');
  }
  function ddlTarget(item) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    const context = requireKind(active(selected, { object: kindOf(selected) === 'table' }),
      'profile', 'database', 'schema', 'table');
    if (!context.row) throw Error('Choose the active saved data source before generating DDL.');
    return { item: selected, profileId: context.row.id, assertSource: context.assertSource };
  }
  const copyDdl = item => execute('rocketbrain.schema.copyDdl', ddlTarget(item));
  const ddlToConsole = item => execute('rocketbrain.schema.ddlToConsole', ddlTarget(item));
  async function editData(item) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    if (selected && otherSource(selected) && kindOf(selected) !== 'table') return execute('rocketbrain.connections.openFocusedDatabaseObject');
    requireKind(active(item), 'table');
    return execute('rocketbrain.openTable', item);
  }
  async function goToDdl(item) {
    if (kindOf(item) === 'catalogObject') {
      capture(item);
      return schemaCatalog.open(item.object);
    }
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    if (selected?.kind === 'sqlite-object') return execute('rocketbrain.sqlite.openSavedDefinition', { ...selected.objectTarget, ...selected.objectTarget.object });
    requireKind(active(item), 'table', 'column');
    return execute('rocketbrain.db.openObjectSource', item);
  }
  async function runRoutine(item, kind) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    const context = requireKind(active(selected), 'catalogObject');
    if (selected.object?.kind !== kind || selected.object.schema !== selected.schemaName ||
        selected.schemaName !== context.catalog.database) {
      throw Error('Select a current ' + kind + ' in Database Explorer.');
    }
    context.assertSource();
    return execute('rocketbrain.db.executeRoutineFromExplorer', structuredClone(selected.object));
  }
  const runFunction = item => runRoutine(item, 'function');
  const runProcedure = item => runRoutine(item, 'procedure');
  async function newTable(item) {
    const context = requireKind(active(item, { writable: true }), 'schema');
    return execute('rocketbrain.schema.createTable', { assertSource: context.assertSource });
  }
  async function createNamedObject(item, kind) {
    const context = requireKind(active(item, { writable: true }),
      ...(kind === 'view' ? ['schema'] : kind === 'schema' ? ['profile', 'database', 'schema', 'catalogSchema'] :
        ['profile', 'database']));
    if (!['mysql', 'mariadb', 'mysql-family'].includes(String(context.row?.profile?.provider ||
      context.row?.engine || 'mysql-family').toLowerCase())) {
      throw Error('Create Database, Schema, and View currently require a MySQL or MariaDB source.');
    }
    const response = await execute('rocketbrain.desktop.createDatabaseObjectDialog', {
      kind, schema: context.catalog.database, provider: 'mysql/mariadb'
    });
    if (!response || response.action !== 'ok') return { state: 'cancelled' };
    validateCreateSql(response.sql, { kind, name: response.name, schema: context.catalog.database });
    context.assertSource();
    const report = await database.applyCatalogCreate({
      kind, name: response.name, schema: context.catalog.database, sql: response.sql,
      profileId: context.row?.id ?? database.activeConnectionProfile?.()?.id,
      connectionEpoch: context.catalog.epoch,
      catalogConnection: context.catalog.connection, assertSource: context.assertSource
    });
    if (report.state === 'applied' && kind !== 'view' && schemaCatalog?.select) {
      try {
        const shown = schemaCatalog.selection?.()?.schemas || [];
        if (!shown.includes(response.name)) await schemaCatalog.select([...shown, response.name]);
        report.shownInExplorer = true;
      } catch (error) {
        report.shownInExplorer = false;
        report.displayMessage = 'Created and verified on the server. Select the new schema in Manage Shown Schemas to display it.';
        await vscode.window.showInformationMessage?.(report.displayMessage);
      }
    }
    return report;
  }
  const newDatabase = item => createNamedObject(item, 'database');
  const newSchema = item => createNamedObject(item, 'schema');
  const newView = item => createNamedObject(item, 'view');
  async function newTablePart(item, seedNew) {
    const context = requireKind(active(item, { writable: true }),
      ...(seedNew === 'index' ? ['table', 'column'] : ['table']));
    if (context.table.kind !== 'table') throw Error('Choose a base table to add a column, index, or key.');
    if (seedNew === 'primaryKey' && context.table.indexes?.some(index =>
      index.primaryKey || index.name?.toUpperCase() === 'PRIMARY')) {
      throw Error('This table already has a primary key. Modify the existing key instead.');
    }
    return execute('rocketbrain.schema.editTable', { table: item.table, seedNew,
      seedColumn: context.column?.name, assertSource: context.assertSource });
  }
  const newColumn = item => newTablePart(item, 'column');
  const newIndex = item => newTablePart(item, 'index');
  const newPrimaryKey = item => newTablePart(item, 'primaryKey');
  const newForeignKey = item => newTablePart(item, 'foreignKey');
  async function newObject(item) {
    trusted();
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    const kind = kindOf(selected);
    const live = database.liveCatalogIdentity?.() && database.liveCatalogSnapshot?.();
    const context = selected && (kind === 'profile' || (live &&
      ['database', 'schema', 'catalogSchema', 'table', 'column'].includes(kind)))
      ? capture(selected) : null;
    const choices = [];
    const add = (label, action) => choices.push({ label, action });
    const writable = !database.activeConnectionProfile?.()?.writeProtection?.connectionReadOnly;
    if (live && writable && context?.kind === 'profile' &&
        context.row?.id === database.activeConnectionProfile?.()?.id) {
      add('Database', newDatabase); add('Schema', newSchema);
    }
    if (writable && context?.kind === 'database') {
      add('Database', newDatabase); add('Schema', newSchema);
    }
    if (context?.kind === 'schema' && writable) {
      add('Schema', newSchema); add('Table', newTable); add('View', newView);
    }
    if (context?.kind === 'catalogSchema' && writable) add('Schema', newSchema);
    if (writable && context?.kind === 'table' && context.table?.kind === 'table') {
      add('Column', newColumn);
      add('Index', newIndex);
      if (!context.table.indexes?.some(index => index.primaryKey || index.name?.toUpperCase() === 'PRIMARY')) {
        add('Primary Key', newPrimaryKey);
      }
      add('Foreign Key', newForeignKey);
    } else if (writable && context?.kind === 'column' && context.table?.kind === 'table') {
      add('Index', newIndex);
    }
    if (context ? !['column', 'catalogSchema'].includes(context.kind) : selected && otherSource(selected)) add('Query Console', newConsole);
    add('Data Source', () => execute('rocketbrain.connections.add'));
    if (getMode() === 'datagrip') {
      add('Import from Clipboard', () => execute('rocketbrain.desktop.importDataSourceFromClipboard'));
      add('Workspace Data Source', () => execute('rocketbrain.db.workspace.create'));
    }
    add('JDBC Driver', () => execute('rocketbrain.jdbc.addDriver'));
    const picked = await vscode.window.showQuickPick(choices, { title: 'New', placeHolder: 'Choose an object to create' });
    return picked?.action(selected);
  }
  async function modifyTable(item) {
    const context = requireKind(active(item, { writable: true }), 'table', 'column');
    if (context.table.kind !== 'table') throw Error('Choose a table to modify.');
    return execute('rocketbrain.schema.editTable', item);
  }
  async function rename(item) {
    const context = requireKind(active(item, { writable: true }), 'table', 'column');
    if (context.table.kind !== 'table') throw Error('Choose a table or table column to rename.');
    return context.kind === 'column'
      ? execute('rocketbrain.schema.renameColumn', { table: item.table, column: item.column.name,
        database: context.catalog.database, assertSource: context.assertSource })
      : execute('rocketbrain.schema.renameTable', { table: item.table,
        database: context.catalog.database, assertSource: context.assertSource });
  }
  async function drop(item) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    const selection = database.selectedDatabaseExplorerItems?.();
    const items = Array.isArray(selection) && selection.length > 1 &&
      (!item || selection.includes(item)) ? [...selection] : [selected];
    if (items.length > maxDropTargets) throw Error('Choose at most 16 objects for Confirm Drop.');
    const contexts = items.map(node => requireKind(active(node, { object: true, writable: true }), 'table'));
    const context = contexts[0];
    const targets = contexts.map(entry => {
      if (!['table', 'view'].includes(entry.table.kind)) throw Error('Choose current tables or views.');
      const target = { schema: entry.catalog.database, name: entry.table.name, kind: entry.table.kind };
      if (entry.table.schema && entry.table.schema !== target.schema) {
        throw Error('The selected object belongs to another schema. Refresh Database Explorer.');
      }
      if (entry.row.id !== context.row.id || entry.row.revision !== context.row.revision ||
          entry.catalog.connection !== context.catalog.connection || entry.catalog.epoch !== context.catalog.epoch ||
          entry.catalog.database !== context.catalog.database) {
        throw Error('Confirm Drop requires objects from one current data source.');
      }
      return target;
    });
    const multi = targets.length > 1;
    const assertSource = () => {
      if (multi) {
        const current = database.selectedDatabaseExplorerItems?.();
        if (!Array.isArray(current) || current.length !== items.length ||
            items.some((node, index) => current[index] !== node)) {
          throw Error('The Confirm Drop selection changed. Open the dialog again.');
        }
      }
      for (const entry of contexts) entry.assertSource();
    };
    const response = await execute('rocketbrain.desktop.confirmDropDialog', multi ? {
      targets, sql: generatedDropBatchSql(targets), provider: context.row.profile.engine || 'mysql'
    } : { ...targets[0], sql: generatedDropSql(targets[0]),
      provider: context.row.profile.engine || 'mysql' });
    if (!response || response.action === 'cancel') return { state: 'cancelled' };
    if (!['ok', 'console'].includes(response.action)) throw Error('Confirm Drop returned an unsupported action.');
    if (multi) validateDropBatchSql(response.sql, targets);
    else validateDropSql(response.sql, targets[0]);
    assertSource();
    if (response.action === 'console') {
      const uri = await execute('rocketbrain.db.files.newConsole', { profileId: context.row.id });
      if (!uri) return { state: 'cancelled' };
      assertSource();
      const document = await vscode.workspace.openTextDocument(uri);
      if (document.getText() !== '') throw Error('The new query console is not empty. Review it before inserting SQL.');
      const editor = await vscode.window.showTextDocument(document, { preview: false });
      if (!await editor.edit(builder => builder.insert(new vscode.Position(0, 0), response.sql + '\n'))) {
        throw Error('The DROP statement could not be inserted into the query console.');
      }
      return { state: 'opened-in-console', executedSql: false, uri: uri.toString() };
    }
    const request = { sql: response.sql,
      connectionEpoch: context.catalog.epoch, catalogConnection: context.catalog.connection,
      assertSource };
    const result = multi ? await database.applyCatalogDropBatch({ ...request, targets }) :
      await database.applyCatalogDrop({ ...request, ...targets[0] });
    if (result.state === 'applied') await vscode.window.showInformationMessage(multi ?
      `${targets.length} objects dropped.` : `${context.table.kind === 'view' ? 'View' : 'Table'} dropped.`);
    else await vscode.window.showWarningMessage(multi && result.state === 'partial' ?
      `Only ${result.verifiedRemoved} of ${targets.length} selected objects were verified removed. Refresh Database Explorer and inspect the remaining objects before retrying.` :
      'The server outcome is not verified. Refresh Database Explorer and inspect the objects before retrying.');
    return result;
  }
  async function copyReference(item) {
    const other = otherSource(item);
    if (other && !item?.objectTarget) return vscode.env.clipboard.writeText(other.name);
    const context = capture(item, { allowStaleObject: true });
    if (context.kind === 'profile') return vscode.env.clipboard.writeText(context.row.profile.name);
    if (context.kind === 'catalogSchema' || context.kind === 'catalogObject') {
      return vscode.env.clipboard.writeText(qualifiedSqlName('mysql', item.schemaName,
        ...(context.kind === 'catalogObject' ? [item.object.name] : [])));
    }
    const activeContext = active(item, { allowStaleObject: true });
    const parts = [activeContext.catalog.database];
    if (activeContext.table) parts.push(activeContext.table.name);
    if (activeContext.column) parts.push(activeContext.column.name);
    return vscode.env.clipboard.writeText(qualifiedSqlName('mysql', ...parts));
  }
  async function copyDataSource(item) {
    if (getMode() !== 'datagrip') throw Error('Copy Data Source is available in Database mode.');
    trusted();
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    const context = requireKind(capture(selected), 'profile');
    const xml = serializeDataSourceSnippet(context.row);
    const latest = requireKind(capture(selected), 'profile');
    if (latest.row.revision !== context.row.revision) {
      throw Error('This data source changed while copying. Select it again.');
    }
    return vscode.env.clipboard.writeText(xml);
  }
  async function importData(item) {
    const context = requireKind(active(item, { writable: true }), 'table');
    if (context.table.kind !== 'table') throw Error('Choose a table to import rows.');
    return execute('rocketbrain.import.stream', { table: context.table.name,
      connectionEpoch: context.catalog.epoch });
  }
  async function diagram(item) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    const context = active(selected);
    requireKind(context, 'profile', 'database', 'schema', 'table', 'column');
    return execute('rocketbrain.schema.diagram', selected);
  }
  async function diagramPopup(item) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    const context = active(selected);
    requireKind(context, 'profile', 'database', 'schema', 'table', 'column');
    return execute('rocketbrain.schema.diagramPopup', selected);
  }
  async function sqlGenerator(item) {
    requireKind(active(item), 'table');
    return execute('rocketbrain.db.sqlGenerator', item);
  }
  async function generatePojos(item, selectedItems) {
    if (Array.isArray(selectedItems) && selectedItems.length && !selectedItems.includes(item)) {
      throw Error('Choose the selected tables or views in Database Explorer.');
    }
    const items = Array.isArray(selectedItems) && selectedItems.length ? selectedItems : item ? [item] :
      database.selectedDatabaseExplorerItems?.() || [database.selectedDatabaseExplorerItem?.()].filter(Boolean);
    if (!items.length) throw Error('Select current tables or views in Database Explorer.');
    if (items.length > 32) throw Error('Select between 1 and 32 current tables or views.');
    if (items.some(selected => kindOf(selected) !== 'table')) {
      throw Error('Select only current tables or views.');
    }
    const contexts = items.map(selected => requireKind(active(selected, { object: true }), 'table'));
    const source = contexts[0];
    for (const context of contexts) {
      if (!['table', 'view'].includes(context.table.kind)) {
        throw Error('Select only current tables or views.');
      }
      if (context.row?.id !== source.row?.id ||
          context.catalog.connection !== source.catalog.connection ||
          context.catalog.epoch !== source.catalog.epoch ||
          context.catalog.database !== source.catalog.database) {
        throw Error('Select tables and views from one current data source.');
      }
    }
    const assertCurrent = () => contexts.forEach(context => context.assertSource());
    const pojos = validatePojoBatch(contexts.map(context => generatePojoSource(context.table)));
    const chosen = await vscode.window.showOpenDialog({
      title: 'Choose Java output directory', canSelectFiles: false, canSelectFolders: true, canSelectMany: false
    });
    if (!chosen?.length) return { state: 'cancelled' };
    if (chosen.length !== 1 || chosen[0].scheme !== 'file' || chosen[0].authority || !chosen[0].fsPath) {
      throw Error('Choose one local Java output directory.');
    }
    assertCurrent();
    if (pojos.length > 1) await preflightPojoSources(chosen[0].fsPath, pojos, assertCurrent);
    const preview = await vscode.workspace.openTextDocument(pojos.length === 1
      ? { language: 'java', content: pojos[0].source }
      : { language: 'plaintext', content: pojos.map(pojo =>
        `// ${pojo.fileName}\n${pojo.source}`).join('\n') });
    await vscode.window.showTextDocument(preview, { preview: true });
    const decision = await vscode.window.showInformationMessage(
      pojos.length === 1 ? `Create ${pojos[0].fileName} in ${chosen[0].fsPath}?` :
        `Create ${pojos.length} Java files in ${chosen[0].fsPath}?\n${pojos.map(pojo => pojo.fileName).join('\n')}`,
      { modal: true }, 'Create');
    if (decision !== 'Create') return { state: 'cancelled' };
    assertCurrent();
    if (pojos.length === 1) {
      const destination = await writePojoSource(chosen[0].fsPath, pojos[0], assertCurrent);
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(destination)),
        { preview: false });
      return { state: 'created', file: destination };
    }
    const result = await writePojoSources(chosen[0].fsPath, pojos, assertCurrent);
    if (result.files.length) await vscode.window.showTextDocument(
      await vscode.workspace.openTextDocument(vscode.Uri.file(result.files[0])), { preview: false });
    if (result.state === 'partial') await vscode.window.showWarningMessage(
      `Created ${result.files.length} of ${pojos.length} Java files. ${result.failedFile}: ${result.message}`);
    return result;
  }
  async function exportDdl(item) {
    requireKind(active(item, { object: kindOf(item) === 'table' }), 'schema', 'table');
    return execute('rocketbrain.schema.exportDdl', item);
  }
  async function generateIntrospectorDiagnostics(item) {
    const selected = item ?? database.selectedDatabaseExplorerItem?.();
    const context = requireKind(active(selected), 'profile');
    if (!diagnosticsStorage) throw Error('A local diagnostics storage directory is unavailable.');
    const metadata = database.liveCatalogSnapshot();
    const files = diagnosticFiles({ profile: context.row.profile, database: context.catalog.database,
      dialect: metadata?.dialect, schema: database.schema(), refresh: metadata?.refresh });
    const assertCurrent = () => {
      const current = context.assertSource();
      if (current.catalog.connection !== context.catalog.connection ||
          current.catalog.epoch !== context.catalog.epoch ||
          current.catalog.database !== context.catalog.database) {
        throw Error('The selected data source changed. Select it again.');
      }
    };
    assertCurrent();
    const directory = await writeIntrospectorFiles(diagnosticsStorage, files, assertCurrent);
    const response = await vscode.window.showInformationMessage('Diagnostic information collected.', 'Open Directory');
    if (response === 'Open Directory') await execute('revealFileInOS', vscode.Uri.file(directory));
    return { state: 'created', directory };
  }
  return { capture, connectSource, properties, duplicateSource, selectSchema, disconnectSource,
    removeSource, newConsole, refresh, forceRefresh, copyDdl, ddlToConsole, editData, goToDdl,
    runFunction, runProcedure, newObject,
    newDatabase, newSchema, newView, newTable,
    newColumn, newIndex, newPrimaryKey, newForeignKey, modifyTable, rename, drop,
    copyReference, copyDataSource, importData, diagram, diagramPopup, generatePojos, sqlGenerator, exportDdl,
    generateIntrospectorDiagnostics };
}

function registerDatabaseExplorerActions(context, vscode, dependencies) {
  const actions = createDatabaseExplorerActions(vscode, dependencies);
  const subscriptions = [];
  if (typeof dependencies.database?.onDidChangeDatabaseTreeSelection === 'function') {
    const publishProfileSelection = () => {
      const selected = dependencies.database.selectedDatabaseExplorerItem?.();
      void vscode.commands.executeCommand('setContext', 'rocketbrain.db.explorer.profileSelected',
        selected?.kind === 'profile');
    };
    subscriptions.push(dependencies.database.onDidChangeDatabaseTreeSelection(publishProfileSelection));
    publishProfileSelection();
  }
  for (const [key, command] of Object.entries(commands)) {
    subscriptions.push(vscode.commands.registerCommand(command, async (item, selectedItems) => {
      try { return await actions[key](item, ...(key === 'generatePojos' ? [selectedItems] : [])); }
      catch (error) { await vscode.window.showErrorMessage('Database Explorer: ' + error.message); }
    }));
  }
  const disposable = { dispose: () => subscriptions.forEach(item => item.dispose()) };
  context.subscriptions.push(disposable);
  return disposable;
}

module.exports = { commands, createDatabaseExplorerActions, registerDatabaseExplorerActions };
