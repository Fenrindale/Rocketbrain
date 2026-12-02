'use strict';

const { qualifiedSqlName } = require('./object-reference');

const commands = Object.freeze({
  connectSource: 'rocketbrain.db.explorer.connectSource',
  properties: 'rocketbrain.db.explorer.properties',
  duplicateSource: 'rocketbrain.db.explorer.duplicateSource',
  selectSchema: 'rocketbrain.db.explorer.selectSchema',
  disconnectSource: 'rocketbrain.db.explorer.disconnectSource',
  removeSource: 'rocketbrain.db.explorer.removeSource',
  newConsole: 'rocketbrain.db.explorer.newConsole',
  refresh: 'rocketbrain.db.explorer.refresh',
  editData: 'rocketbrain.db.explorer.editData',
  goToDdl: 'rocketbrain.db.explorer.goToDdl',
  newTable: 'rocketbrain.db.explorer.newTable',
  modifyTable: 'rocketbrain.db.explorer.modifyTable',
  rename: 'rocketbrain.db.explorer.rename',
  copyReference: 'rocketbrain.db.explorer.copyReference',
  importData: 'rocketbrain.db.explorer.importData',
  diagram: 'rocketbrain.db.explorer.diagram',
  sqlGenerator: 'rocketbrain.db.explorer.sqlGenerator',
  exportDdl: 'rocketbrain.db.explorer.exportDdl'
});

function createDatabaseExplorerActions(vscode, { database, dbConnections, getMode = () => 'datagrip' }) {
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
      return { kind, row, catalog, assertSource: () => capture(item, { live: true }) };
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
  async function sourceCommand(item, command) {
    requireKind(capture(item), 'profile');
    trusted();
    return execute(command, item);
  }
  const connectSource = item => sourceCommand(item, 'rocketbrain.connections.connect');
  const properties = item => sourceCommand(item, 'rocketbrain.connections.edit');
  const duplicateSource = item => sourceCommand(item, 'rocketbrain.connections.duplicate');
  const selectSchema = item => sourceCommand(item, 'rocketbrain.connections.selectSchema');
  const disconnectSource = item => sourceCommand(item, 'rocketbrain.connections.disconnectSelectedSource');
  const removeSource = item => sourceCommand(item, 'rocketbrain.connections.remove');
  async function newConsole(item) {
    const context = capture(item);
    trusted();
    const row = context.row;
    if (row) return execute(getMode() === 'datagrip' ? 'rocketbrain.db.files.newConsole' :
      'rocketbrain.connections.openDedicatedConsole', { profileId: row.id });
    requireKind(active(item), 'database', 'schema', 'table', 'column');
    return execute('rocketbrain.openConsole');
  }
  async function refresh(item) {
    const context = active(item, { allowStaleObject: true });
    if (context.kind === 'table' || context.kind === 'column') {
      return execute('rocketbrain.db.refreshObjectMetadata', { table: item.table });
    }
    return execute('rocketbrain.db.refreshIncrementalMetadata');
  }
  async function editData(item) {
    requireKind(active(item), 'table');
    return execute('rocketbrain.openTable', item);
  }
  async function goToDdl(item) {
    requireKind(active(item), 'table', 'column');
    return execute('rocketbrain.db.openObjectSource', item);
  }
  async function newTable(item) {
    requireKind(active(item, { writable: true }), 'schema');
    return execute('rocketbrain.schema.createTable');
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
  async function copyReference(item) {
    const context = capture(item, { allowStaleObject: true });
    if (context.kind === 'profile') return vscode.env.clipboard.writeText(context.row.profile.name);
    const activeContext = active(item, { allowStaleObject: true });
    const parts = [activeContext.catalog.database];
    if (activeContext.table) parts.push(activeContext.table.name);
    if (activeContext.column) parts.push(activeContext.column.name);
    return vscode.env.clipboard.writeText(qualifiedSqlName('mysql', ...parts));
  }
  async function importData(item) {
    const context = requireKind(active(item, { writable: true }), 'table');
    if (context.table.kind !== 'table') throw Error('Choose a table to import rows.');
    return execute('rocketbrain.import.stream', { table: context.table.name,
      connectionEpoch: context.catalog.epoch });
  }
  async function diagram(item) {
    const context = active(item);
    requireKind(context, 'profile', 'database', 'schema', 'table', 'column');
    return execute('rocketbrain.schema.diagram', item);
  }
  async function sqlGenerator(item) {
    requireKind(active(item), 'table');
    return execute('rocketbrain.db.sqlGenerator', item);
  }
  async function exportDdl(item) {
    requireKind(active(item, { object: kindOf(item) === 'table' }), 'schema', 'table');
    return execute('rocketbrain.schema.exportDdl', item);
  }
  return { capture, connectSource, properties, duplicateSource, selectSchema, disconnectSource,
    removeSource, newConsole, refresh, editData, goToDdl, newTable, modifyTable, rename,
    copyReference, importData, diagram, sqlGenerator, exportDdl };
}

function registerDatabaseExplorerActions(context, vscode, dependencies) {
  const actions = createDatabaseExplorerActions(vscode, dependencies);
  const subscriptions = [];
  for (const [key, command] of Object.entries(commands)) {
    subscriptions.push(vscode.commands.registerCommand(command, async item => {
      try { return await actions[key](item); }
      catch (error) { await vscode.window.showErrorMessage('Database Explorer: ' + error.message); }
    }));
  }
  const disposable = { dispose: () => subscriptions.forEach(item => item.dispose()) };
  context.subscriptions.push(disposable);
  return disposable;
}

module.exports = { commands, createDatabaseExplorerActions, registerDatabaseExplorerActions };
