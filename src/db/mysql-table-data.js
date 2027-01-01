'use strict';

const { targetOf } = require('./source-contents');
const { failureOf } = require('./source-failure');

const CHANGED = 'The settings of this data source were changed since this row was read. Refresh the data source in Database Explorer first.';
const ELSEWHERE = 'The settings of this data source were changed since this tab was opened. Open the table from Database Explorer again.';
/** Where the connection of a source leads. The profile of a connection names neither its user nor its tunnel, so the saved one it was made from goes before it. */
const treeServer = record => record.place?.target ?? (record.savedKey === record.key ? record.target : undefined) ?? targetOf(record.connectedProfile);

/**
 * Opens the rows of MySQL and MariaDB tables. `state` is what Database Explorer is connected to and `sources` has every source by its id
 * (mysql-sources.js), `liveTables` has the data tabs and `mysqlTables` lends them their connections. The tab of a source without a connection is there
 * at once and connects it. `unannounced(id, work)` keeps the balloon of a failure away that the tab shows itself (source-states.js).
 */
function createMysqlTableData({ state, sources, desktop, liveTables, mysqlTables, openSql, runSql, openMysqlTable, openConsoleDefinition, unannounced = (_id, work) => work() }) {
  // The tabs that connect their source for nobody at the moment, by the keys of their tables: { isWanted }.
  const quietly = new Map();
  /**
   * The rows of a table: the one of a row of Database Explorer, or { sourceId, schema, name, kind }, goes to the source, the schema and the name given there, whichever source
   * is in front. A name alone is a table of the source in front.
   */
  async function openTable(target, assertSource = () => {}) {
    if (desktop && target?.sourceId !== undefined && sources.record(target.sourceId).profile) return openRow(target);
    if (state.offlineMetadata) throw Error('Connect to preview table rows while using cached metadata.');
    if (state.mysql && sources.front()) sources.assertPlace(sources.front().id);
    const name = typeof target === 'string' ? target : target?.table?.name;
    const table = typeof name === 'string' && state.schema.find(item => item.name === name);
    if (!table) return;
    if (typeof target !== 'string' && target.table !== table) throw Error('The catalog changed. Choose the table again.');
    const { db, epoch } = state;
    function assertTable() {
      assertSource();
      if (state.disposed || state.switching || state.db !== db || state.epoch !== epoch || !state.schema.includes(table)) {
        throw Error('The catalog changed. Choose the table again.');
      }
    }
    const quoted = state.mysql ? '`' + name.replace(/`/g, '``') + '`' : '"' + name.replace(/"/g, '""') + '"';
    const sql = `SELECT * FROM ${quoted} LIMIT ${state.mysql ? 200 : 100};`;
    if (!state.mysql) {
      const editor = await openSql(sql, assertTable);
      assertTable();
      return runSql(sql, editor.document);
    }
    if (desktop && state.profile?.id) return openMysqlData({ db, profile: state.profile }, { name, schema: state.metadata?.database, kind: table.kind });
    const key = JSON.stringify([epoch, state.metadata?.database || state.profile?.database || '', name]);
    return openMysqlTable({ db, epoch, name, key, sql, assertTable });
  }
  function openRow({ sourceId, catalogConnection, table, schemaName, schema = schemaName, name = table?.name, kind = table?.kind }) {
    const record = sources.record(sourceId); sources.assertPlace(record.id);
    // A row that was read before the settings were changed shows the tables of another server.
    if (catalogConnection !== undefined && ![record.key, record.tableLayoutConnection].includes(catalogConnection)) throw Error(CHANGED);
    if (typeof name !== 'string' || !name) throw Error('Choose a table or a view.');
    return openMysqlObjectData({ name, schema, kind }, undefined, { sourceId });
  }

  /** Connects the source of a tab that is there already, and keeps the connection in `owner`. What goes wrong the tab says, in the words of the balloon. */
  async function connectOwner(owner, how) {
    const { profile: { id }, server } = owner, assertServer = () => { if (sources.record(id).target !== server) throw Error(ELSEWHERE); };
    try {
      // The settings may have been changed since the tab was opened, also while the connection is being made.
      assertServer();
      const { db } = await unannounced(id, () => sources.connect(id, { ...how, front: false }));
      if (!db) throw Error('The data source was disconnected meanwhile.');
      sources.assertPlace(id); assertServer();
      return owner.db = db;
    } catch (error) {
      const { kind, text, detail } = failureOf(error);
      throw Object.assign(Error(kind === 'cancelled' ? text : detail ?? text), { code: error?.code });
    }
  }
  /**
   * The data of a MySQL or MariaDB table in the tab every other engine has too. `owner`: { db, profile, server, place }, the connection it is read from; without `db` the source
   * is connected when the tab is there. `server`, or `place` of db/source-contents.js, is where that one leads: the settings of the data source may lead elsewhere by now.
   * `quiet`: nobody asked for this tab, so the first attempt opens no window and takes no connection from another source. `tab`: { panel, waits } of a tab that was brought back
   * (restored-tables.js). `address` is what the page keeps for that; the table of an unsaved connection has none.
   */
  function openMysqlData({ db, profile, ...given }, { name, schema, kind, query }, where, { column, quiet = false, tab, checkOpening } = {}) {
    const place = schema || profile.database, now = sources.has(profile.id) ? sources.record(profile.id) : undefined, isTree = Boolean(now?.db) && now.db === db;
    const server = isTree ? treeServer(now) : given.place?.target ?? (Object.hasOwn(given, 'server') ? given.server : targetOf(profile)), owner = { db, profile, server };
    // A source that is connected in Database Explorer by now is the one to read from, while that connection leads to the same server.
    if (now?.db && server !== undefined && treeServer(now) === server) owner.db = now.db;
    // A tab that waits is asked for by the press on Load Data.
    let isAsked = !quiet || tab?.waits === true; const isVirtual = query !== undefined, key = JSON.stringify(['mysql', profile.id, place, name, ...isVirtual ? ['virtual'] : []]);
    const connect = async signal => {
      if (isAsked) return connectOwner(owner, { signal });
      const own = { isWanted: false }; isAsked = true; quietly.set(key, own);
      try { return await connectOwner(owner, { quiet: true, signal }); } catch (error) { if (!own.isWanted || signal.aborted) throw error; }
      finally { if (quietly.get(key) === own) quietly.delete(key); }
      return connectOwner(owner, { signal });
    };
    // The user opens the table himself while its tab still tries without asking anything: that attempt may end without rows, but not his.
    if (!quiet && quietly.has(key)) quietly.get(key).isWanted = true;
    return liveTables.open({ ...tab, key, server, source: { id: profile.id, name: now?.profile?.name ?? profile.name }, table: name, schema: place, kind, dialect: 'mysql', where, column, checkOpening,
      ...(isVirtual && { query }), address: now?.profile && !isVirtual ? { sourceId: now.id, schema: place, name, kind } : undefined,
      createService: () => owner.db ? mysqlTables.service(owner.db) : mysqlTables.later(connect),
      openDefinition: isVirtual ? undefined : () => openConsoleDefinition(profile, { schema: place, name }, server), openRelated: (object, filter) => openMysqlData(owner, object, filter) });
  }
  /** The rows of any table or view of a source, by default the one Database Explorer shows. A source without a connection gets one behind the tab. */
  function openMysqlObjectData(object, where, { sourceId, ...options } = {}) {
    const record = sourceId === undefined ? sources.front() : sources.record(sourceId), profile = record?.db ? record.connectedProfile : record?.profile;
    if (!profile?.id) throw Error('Connect the data source in Database Explorer first.');
    sources.assertPlace(record.id);
    return openMysqlData({ db: record.db, profile, server: record.db ? treeServer(record) : record.target }, object, where, options);
  }
  return { openTable, openMysqlData, openMysqlObjectData };
}

module.exports = { createMysqlTableData };
