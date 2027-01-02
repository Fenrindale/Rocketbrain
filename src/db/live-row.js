'use strict';

// How an action of Database Explorer gets from a row to the object on the server. A row of a MySQL or MariaDB source is there without a connection,
// so an action connects first, and then takes the row as it is now. Whatever it does goes to the source, the schema and the object of the row the
// user sees: an id nobody knows is an error and never the source in front, five chosen rows stay five, and an object that is gone is told by its name.

const { defaultOf, isReadOnly } = require('./kept-rows');
const { hasRetainedObjects } = require('./catalog-origin');
const { endedByUser } = require('./source-failure');
const { upwards } = require('./tree-place');

/**
 * What an action does to a row before it runs. Every command that takes a row of Database Explorer stands here once.
 *   kept   works with what was read or with the source alone, or goes to the source by itself as Connect, Refresh and New Console do. Nothing is connected for it, and it gets the rows as they are.
 *   read   asks the server by the id of the source. That one is connected, and the one in front stays.
 *   write  changes the server by the id of the source. The schema of the row is read again unless that happened over this connection already, and a read-only source is refused.
 *   front  still asks for the source in front and hands on the bare name of a table: the source comes to the front, and only rows of its default schema are taken.
 *   front write   a change that still asks for the source in front: both together.
 * An action that asks `state`, or calls the database without an id, belongs to the last two. It goes over to read or write when it goes by `sourceId` and `schemaName` of its row.
 */
const KINDS = {
  kept: `db.explorer.connectSource db.explorer.disconnectSource db.explorer.properties db.explorer.duplicateSource db.explorer.removeSource db.explorer.selectSchema db.explorer.newConsole db.explorer.openSelectedDefaultConsole
    db.explorer.diagram db.explorer.diagramPopup db.tree.diagram db.tree.diagramPopup schema.diagram schema.diagramPopup
    db.explorer.copyReference db.explorer.copyDataSource db.explorer.newObject db.explorer.refresh db.explorer.forceRefresh
    db.tree.newConsole db.tree.selectSchema db.tree.hideSchemas db.tree.refresh db.tree.documentation db.tree.copyNames db.tree.copyReference db.tree.findUsages db.tree.showUsages db.tree.selectAll db.tree.selectFirst
    db.tree.insertRows db.tree.updateRows db.tree.deleteRows db.tree.runScript db.tree.key.definition db.tree.key.newWindow db.tree.key.selectIn db.tree.key.refactorThis db.tree.key.properties db.tree.key.jump db.tree.key.usageSettings
    db.tree.key.bookmark db.tree.key.assignBookmark db.tree.key.bookmarkWith db.tree.key.openBookmark db.tree.key.showSource db.searchRows
    db.virtual.modify db.virtual.drop db.virtual.editData db.virtual.goToDdl db.virtual.copyReference db.virtual.refresh db.virtual.newConsole db.tree.newVirtualView db.tree.externalFile
    db.names.newConsole db.names.runScript db.names.copyReference db.names.goToDdl db.names.copyDdl db.names.ddlToConsole db.names.findUsages db.names.showUsages db.names.drop db.names.rename
    db.server.goToDdl db.server.copyReference db.server.copyDdl db.server.ddlToConsole db.server.newConsole db.server.newSchema db.server.selectSchema db.server.runScript
    db.copyObjectReference db.forceRefreshMetadata sql.rowDocumentation sql.documentationFromExplorer desktop.sourceDocumentation desktop.newQueryFile openTable openSelectedTable
    db.explorer.editData db.explorer.goToDdl db.tree.editData db.tree.goToDdl db.openObjectSource sql.findUsages sql.showUsages sql.findUsages.settings sql.runScriptOnSource
    connections.setColor connections.customColor connections.applyColorToChildren connections.introspectionLevel connections.renameSelectedSource connections.moveUp connections.moveDown connections.moveToTopLevel connections.moveToFolder
    connections.newFolder connections.renameFolder connections.connect connections.edit connections.copyReference connections.duplicate connections.duplicateSelectedSource connections.editSelectedSource connections.remove connections.test connections.reviewTlsTrust connections.selectSchema
    connections.disconnect connections.disconnectSelectedSource connections.selectSourceConsole connections.createSourceConsole connections.openSelectedConsole connections.openDedicatedConsole connections.openFocusedDatabaseObject connections.refresh
    schemaCatalog.select schemaCatalog.refresh schemaCatalog.introspectSchema schemaCatalog.loadMoreNamespaces`,
  read: `db.tree.newVirtualColumn db.tree.newVirtualForeignKey db.tree.openVirtual db.tree.viewDefinition db.tree.copyDdl db.tree.copyOriginalDdl db.tree.ddlToConsole db.tree.sqlGenerator
    db.tree.exportData db.tree.copyTable db.tree.dumpDdl db.inspectViewImpact db.findCatalogUsages`,
  write: `db.explorer.newView db.explorer.newSchema db.explorer.newDatabase db.tree.newTable db.tree.newView db.tree.newMaterializedView db.tree.newSchema db.tree.newColumn db.tree.newKey db.tree.newForeignKey db.tree.newIndex db.tree.newCheck
    db.tree.newTrigger db.tree.modify db.tree.rename db.tree.drop db.tree.dropPrimaryKey db.tree.truncate db.tree.refreshView db.tree.importFiles db.tree.dropInto`,
  front: `db.explorer.copyDdl db.explorer.ddlToConsole db.explorer.exportDdl db.explorer.sqlGenerator db.explorer.generatePojos db.explorer.runFunction db.explorer.runProcedure
    db.explorer.generateIntrospectorDiagnostics db.tree.generatePojos db.tree.runRoutine db.tree.diagnosticFiles db.sqlGenerator db.refreshObjectMetadata
    openTableSnapshot schema.exportDdl schema.compareOriginProfile jpa.generateEntity data.captureTransferSource`,
  'front write': `db.explorer.newTable db.explorer.newColumn db.explorer.newIndex db.explorer.newPrimaryKey db.explorer.newForeignKey db.explorer.modifyTable db.explorer.rename db.explorer.importData db.tree.importData
    data.transfer`
};
/** Commands of the view, its menus and its keys that take no row of a MySQL or MariaDB source: they are about the whole view, the source in front, a name in an editor, a window that is open, or rows of another engine. */
const OTHER_COMMANDS = `connectMysql openConsole refresh showQueryResults schemaCatalog.viewOptions connections.import connections.export db.searchSources db.files.newConsole desktop.dataSourcesDialog desktop.importDataSourceFromClipboard desktop.databaseNew desktop.newDriver desktop.hideActiveToolWindow
  desktop.dataSourceTemplates desktop.newSourceFromFile desktop.newSourceFromUrl desktop.newDdlSource desktop.tree.databaseQuickActions schema.openObjectSource schema.createTable
  db.browseObjectNames db.systemCatalog db.cacheMetadata db.openCachedMetadata db.closeCachedMetadata db.removeCachedMetadata schema.saveSnapshot schema.saveSnapshotWithStoredObjects schema.compareSnapshotWithOptions
  schema.compareSavedSnapshots schema.programs schema.programsWithInputs jdbc.addDriver jdbc.showLogSettings
  sqlite.open sqlite.browse sqlite.chooseEditRuntime sqlite.reviewCellEdit sqlite.forgetCachedSchemas sqlite.clearStoredSources
  jdbc.openObjectData jdbc.openObjectGrid oracle.openObject h2.openObject hsqldb.openObject derby.openObject cockroach.openObject
  firebird.openObject clickhouse.openObject db.ddl.open db.ddl.copyDdl db.ddl.properties db.ddl.duplicate db.ddl.remove db.workspace.create db.workspace.newConsole db.workspace.remove
  db.tree.transfer db.tree.newNamed db.tree.refreshNamed db.tree.modifyNamed db.tree.renameNamed db.tree.renamePreview db.tree.editDataNamed db.tree.importIntoEditor db.tree.editorPreview db.tree.editorApply connections.revealSession connections.inspectSessionCatalog connections.closeSession`;
const idsOf = text => text.split(/\s+/u).map(id => `rocketbrain.${id}`);
const ROW_COMMANDS = Object.freeze(Object.fromEntries(Object.entries(KINDS).flatMap(([kind, text]) => idsOf(text).map(id => [id, kind]))));

// These ask the server for one object, or show what is kept of it. Where the source is connected and only the name of the object was read, it is read in full first, as in the original.
const DETAILED = new Set(idsOf('db.explorer.goToDdl db.tree.goToDdl db.tree.key.definition db.explorer.editData db.tree.editData db.tree.documentation desktop.sourceDocumentation sql.rowDocumentation sql.documentationFromExplorer'));

const CHANGED = 'The settings of this data source were changed since this row was read. Refresh the data source in Database Explorer first.';

/**
 * Where a row of a MySQL or MariaDB source stands, in names only, so it means the same object after another connection, a Refresh and a restart:
 *   { sourceId, schema, kind, name, table, part, within }
 * kind: 'source', 'schema', 'uninspected schema', 'folder', 'query file', 'table', 'view', 'procedure', 'function' and the other kinds of objects, 'column', 'key', 'foreign key',
 * 'index', 'check', 'trigger', and below Server Objects 'server folder', 'collation' and 'user', whose part is his host. table: the table around a part or a folder. part: what tells a part from the others of its table, also where two have one name. within: the folder
 * around a folder of names that begin alike. What a row does not have is not there. Undefined for rows of other engines and for those above the sources. Needs no connection.
 */
function addressOf(row) {
  const rows = [...upwards(row)], source = rows.find(at => at.kind === 'profile'); if (!source?.profileId) return undefined;
  const { label: name } = row, schema = rows.find(at => at.schemaName !== undefined)?.schemaName, table = rows.slice(1).find(at => at.kind === 'table')?.table.name;
  const at = (kind, more) => ({ sourceId: source.profileId, ...schema !== undefined && { schema }, kind, name, ...more });
  switch (row.kind) {
    case 'profile': return at('source');
    case 'schema': case 'catalogSchema': return at('schema');
    case 'uninspectedSchema': return at('uninspected schema');
    case 'table': return at(row.table.kind);
    case 'catalogObject': return at(row.object.kind);
    case 'column': case 'source-element': return at(row.elementKind, { table: row.owner ?? table, part: row.part });
    case 'activeKind': case 'catalogKind': case 'source-folder': return at('folder', { ...table !== undefined && { table }, ...row.prefixFolder && ['activeKind', 'catalogKind'].includes(row.parent.kind) && { within: row.parent.label } });
    case 'serverFolder': return at('server folder');
    case 'serverObject': return at(row.serverKind, row.serverObject.host !== undefined && { part: row.serverObject.host });
    case 'source-query-file': return at('query file', { name: String(row.resourceUri ?? name) });
    default: return undefined;
  }
}
/** An address in words, for a message: the column "note" of "orders" in "shop". */
function wordsOf({ kind, name, schema, table }) {
  if (kind === 'source') return `the data source "${name}"`;
  const of = table === undefined ? '' : ` of "${table}"`, where = schema === undefined || ['schema', 'uninspected schema'].includes(kind) ? '' : ` in "${schema}"`;
  return `the ${kind === 'uninspected schema' ? 'schema' : kind} "${name}"${of}${where}`;
}

/**
 * sources: those of db/mysql-sources.js. tree: the SchemaTree with these sources, for rowOf(address), rowsOf(addresses) and chosenRows(). toldFailures(): the failures a balloon showed
 * already (mark, isTold of db/source-states.js), or undefined.
 */
function createLiveRows({ sources, tree, toldFailures = () => undefined }) {
  // The schemas that were read over the present connection of a source: { epoch, schemas }. All others are older than it.
  const read = new Map(), idOf = id => String(id).toLowerCase();
  function readOf(record) {
    let own = read.get(idOf(record.id)); if (own?.epoch !== record.epoch) read.set(idOf(record.id), own = { epoch: record.epoch, schemas: new Set() });
    return own.schemas;
  }
  const watching = sources.onDidChange(({ sourceId, kind, schema, from }) => {
    if (!sources.has(sourceId)) { read.delete(idOf(sourceId)); return; }
    const record = sources.record(sourceId); if (!record.db) return;
    // The default schema was read before the connection took its place, unless only the last known contents are there.
    if (kind === 'connected' && record.metadata && !sources.staleReason(sourceId)) readOf(record).add(record.metadata.database);
    if (kind === 'contents' && schema !== undefined && from === 'read') readOf(record).add(schema);
    if (kind === 'contents' && from === 'stale') readOf(record).delete(schema);
  });
  const nameOf = record => record.profile?.name ?? 'This data source';
  /** A row that shows another server than the settings lead to by now says nothing about an object there. The row of the source itself means the source as it is set now. */
  function assertSamePlace(row, record) {
    const own = [...upwards(row)].find(at => at.catalogConnection !== undefined)?.catalogConnection; if (own === undefined) return;
    sources.assertPlace(record.id); if (![record.key, record.tableLayoutConnection].includes(own)) throw Error(CHANGED);
  }
  function assertDefault(record, { schema }) {
    const own = defaultOf(record); if (schema !== undefined && schema !== own) throw Error(`This works in the default schema of the data source only. ${own ? `That is "${own}" of ${nameOf(record)}.` : `${nameOf(record)} has none.`}`);
  }
  /** A server gives an empty schema for a name it does not have. */
  async function assertSchema(record, schema) {
    if (schema === defaultOf(record)) return;
    const { rows } = await sources.lend(record.id, ({ db }) => db._metadataQuery('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [schema]), { quiet: true });
    const isSame = name => name === schema || sources.peek(record.id)?.tableNameCaseSensitive === false && name.toLowerCase() === schema.toLowerCase();
    if (!rows.some(([name]) => isSame(String(name)))) throw Error(`${nameOf(record)}: the schema "${schema}" is not on the server any more. Refresh the data source.`);
  }

  /** The tables and views these addresses are about, read in full where only their names were (Introspection Level). */
  async function fill(addresses) {
    const bySchema = new Map();
    for (const { sourceId, schema, kind, name, table = ['table', 'view'].includes(kind) ? name : undefined } of addresses) if (table !== undefined && schema !== undefined) {
      const key = JSON.stringify([sourceId, schema]); if (!bySchema.has(key)) bySchema.set(key, new Set()); bySchema.get(key).add(table);
    }
    let isNew = false; for (const [key, names] of bySchema) isNew = await sources.fill?.(...JSON.parse(key), [...names]) || isNew;
    return isNew;
  }
  /** Connects the source of these rows, and reads their schemas where that has to be. Every row was looked at before the first question goes to the server. */
  async function prepare(rows, { fresh = false, front = false }) {
    const addresses = rows.map(addressOf), record = sources.record(addresses[0].sourceId), { id } = record, schemas = new Set(addresses.filter(({ kind }) => kind !== 'uninspected schema').map(({ schema }) => schema).filter(schema => schema !== undefined));
    const check = () => {
      if (fresh && isReadOnly(record)) throw Error('The selected data source is read only.');
      rows.forEach((row, at) => { assertSamePlace(row, record); if (front) assertDefault(record, addresses[at]); });
    };
    check(); await sources.connect(id, { front }); check();
    const { epoch } = record;
    for (const schema of schemas) {
      // A selected-table refresh can connect the source without inspecting
      // any other table. A write cannot rely on that older structure.
      const catalog = await sources.load(id, schema);
      if (catalog && (!fresh || readOf(record).has(schema) && !hasRetainedObjects(catalog))) continue;
      await assertSchema(record, schema);
      const { failed } = await sources.refresh(id, { schemas: [schema], front }); if (failed.length) throw Error(`${nameOf(record)}: ${failed[0].text}`);
      if (fresh && hasRetainedObjects(sources.peek(id, schema))) throw Error(`${nameOf(record)}: refresh the schema before editing it.`);
    }
    await fill(addresses);
    return () => {
      if (!record.db || record.epoch !== epoch) throw Error(`${nameOf(record)}: the data source was disconnected meanwhile. Try again.`);
      if (front && sources.front() !== record) throw Error(`${nameOf(record)}: another data source came to the front meanwhile. Try again.`);
    };
  }
  /** The rows at these addresses, in their order and none left out. Where some are gone the error names them. */
  async function existing(addresses) {
    const found = await tree.rowsOf(addresses), gone = addresses.filter((_, at) => !found[at]); if (!gone.length) return found;
    const names = [...new Set(gone.map(({ sourceId }) => nameOf(sources.record(sourceId))))].join(', '), more = gone.length > 5 ? ` and ${gone.length - 5} more` : '';
    throw Object.assign(Error(`${names}: ${gone.slice(0, 5).map(wordsOf).join(', ')}${more} ${gone.length === 1 ? 'is' : 'are'} not there any more. Refresh Database Explorer.`), { code: 'ROCKETBRAIN_ROW_GONE', gone });
  }

  /**
   * Connects the source of a row and gives the row as it is now: with the connection it stands on, and out of the contents as they are after that. A row of another engine comes
   * back as it is. What can go wrong is an error, and then nothing was done: a source nobody knows; a row that shows another server than the settings of the source lead to by
   * now; a connection that fails (with `failure`, and the code ROCKETBRAIN_CANCELLED when the user gave no password); an object that is gone, told by its name.
   *   fresh   for an action that writes: refuses a read-only source, and reads the schema of the row again unless that was done over this connection.
   *   front   brings the source to the front, and refuses a row outside its default schema.
   */
  async function ready(row, how = {}) { return addressOf(row) ? (await readyAll([row], how))[0] : row; }
  /** The same for rows of one source, in their order. All of them are there, or the error names those that are gone. */
  async function readyAll(rows, how = {}) {
    const assertConnected = await prepare(rows, how), found = await existing(rows.map(addressOf)); assertConnected(); return found;
  }
  const HOW = { read: {}, write: { fresh: true }, front: { front: true }, 'front write': { fresh: true, front: true } };

  /**
   * Makes a command out of an action (item, items, ...more) that is written for rows of a connected source. The command takes what the editor gives it: a row, and all chosen rows
   * where the row is one of several. Without a row it takes the chosen ones. The action then gets the rows as ready() gives them for this kind: `items` are all of them in their
   * order, and `item` is one of these very objects. Rows of other engines, and arguments that are no rows, are handed on as they came.
   *   kept    connects nothing. The rows are handed on as they are.
   *   read    rows of several sources are not connected one after the other, as only some can be at once: the action gets them unconnected and lends itself what it needs.
   *   write, front, front write   take rows of one source only.
   * The action does not run when a source could not be connected or an object is gone: that is the error of the command. When the user gave no password, or a balloon told the
   * failure already, the command ends without an error and answers undefined.
   */
  function adapt(kind, action, isDetailed = false) {
    if (kind !== 'kept' && !HOW[kind]) throw Error(`Unknown kind of a row action: ${kind}`);
    return async (given, givenItems, ...more) => {
      // The view may still be reading its rows again.
      const back = given === undefined && !tree.chosenRows().item ? tree.rowBack?.() : undefined; if (back) await back;
      const chosen = given === undefined ? tree.chosenRows() : undefined, item = chosen ? chosen.item : given, items = chosen ? chosen.items : givenItems;
      const rows = [...new Set([item, ...Array.isArray(items) ? items : []])].filter(row => row?.kind && addressOf(row)), sourceIds = new Set(rows.map(row => idOf(addressOf(row).sourceId)));
      const same = async found => { const now = new Map(rows.map((row, at) => [row, found[at]])), nowOf = row => now.get(row) ?? row; return action(nowOf(item), Array.isArray(items) ? items.map(nowOf) : items, ...more); };
      if (isDetailed && rows.length) {
        // What could not be read is what the action tells by itself.
        const addresses = rows.map(addressOf), found = await fill(addresses).then(isNew => isNew ? tree.rowsOf(addresses) : undefined).catch(() => undefined);
        if (found?.every(Boolean)) return same(found);
      }
      if (kind === 'kept' || !rows.length) return action(item, items, ...more);
      if (sourceIds.size > 1 && kind !== 'read') throw Error('Choose rows of one data source.');
      const before = toldFailures()?.mark(); let found;
      try { found = await (sourceIds.size > 1 ? existing(rows.map(row => { const address = addressOf(row); assertSamePlace(row, sources.record(address.sourceId)); return address; })) : readyAll(rows, HOW[kind])); }
      catch (error) { if (endedByUser(error) || toldFailures()?.isTold(error, before)) return undefined; throw error; }
      return same(found);
    };
  }
  /** The same for a command of ROW_COMMANDS, by its kind there. An error for one that is missing. */
  function command(id, action) {
    if (!Object.hasOwn(ROW_COMMANDS, id)) throw Error(`${id} has no kind in ROW_COMMANDS (db/live-row.js).`);
    return adapt(ROW_COMMANDS[id], action, DETAILED.has(id));
  }

  /** rowOf(address): the row at an address as it is now, or undefined when it is gone. It connects nothing. */
  return { address: addressOf, rowOf: address => tree.rowOf(address), ready, readyAll, adapt, command, dispose() { watching.dispose(); read.clear(); } };
}

module.exports = { ROW_COMMANDS, OTHER_COMMANDS: Object.freeze(idsOf(OTHER_COMMANDS)), addressOf, createLiveRows, wordsOf };
