'use strict';

const { LiveConsoleService } = require('./console-service');
const { runStatements } = require('../run-statements');
const { createSqliteSource, changeSqliteSchema } = require('./sqlite-source');
const { notConnected } = require('../row-source');
const { sharedAttempt } = require('../source-queue');
const { dialectOf } = require('./jdbc-source');

// Engine, the name DataGrip gives it, the kind of its row in Database Explorer, and the command that asks for its password.
const ENGINES = {
  sqlserver: { label: 'Microsoft SQL Server', kind: 'sqlserver-profile', open: 'rocketbrain.sqlServer.openSaved' },
  oracle: { label: 'Oracle', kind: 'oracle-profile', open: 'rocketbrain.oracle.openSaved' },
  h2: { label: 'H2', kind: 'h2-profile', open: 'rocketbrain.h2.openSaved' },
  hsqldb: { label: 'HSQLDB', kind: 'hsqldb-profile', open: 'rocketbrain.hsqldb.openSaved' },
  derby: { label: 'Apache Derby', kind: 'derby-profile', open: 'rocketbrain.derby.openSaved' },
  cockroach: { label: 'CockroachDB', kind: 'cockroach-profile', open: 'rocketbrain.cockroach.openSaved' },
  firebird: { label: 'Firebird', kind: 'firebird-profile', open: 'rocketbrain.firebird.openSaved' },
  clickhouse: { label: 'ClickHouse', kind: 'clickhouse-profile', open: 'rocketbrain.clickhouse.openSaved' }
};

/**
 * The query consoles of the data sources that are neither MySQL nor MariaDB. A console needs a connection of its own, made with
 * the driver and the password its data source was connected with in Database Explorer. `active` says whether that one is open.
 *
 * `adapters` holds the saved data sources by engine, `sources` is createJdbcSources. `sourceOptions` (source-options.js) says how their connections are,
 * and `onStartupError(id, name, messages)` hears which statements of a startup script failed.
 */
function createLiveConsoles({ execute, database, sources, sqliteTree, sqliteAdapter, jdbc, adapters = {}, isTrusted = () => true, onRefreshError, sourceOptions, onStartupError }) {
  // `server` tells where a source leads from where it led before: everything of its settings but what only names or groups it.
  const row = (engine, { id, revision, profile: { name, group, color, comment, ...way } }, more) => ({ engine, id, revision, name, server: JSON.stringify(way), ...(way.readOnly === true && { readOnly: true }), ...more });
  function rows() {
    if (!isTrusted()) return [];
    const found = [];
    for (const item of sqliteAdapter?.list() ?? []) found.push(row('sqlite', item, { label: 'SQLite', kind: 'sqlite-profile', dialect: 'sqlite', database: 'main',
      endpoint: item.profile.file, open: 'rocketbrain.sqlite.openSaved', target: { profileId: item.id, revision: item.revision }, adapter: sqliteAdapter,
      active: () => true, route: () => ({ file: item.profile.file }), close: () => {} }));
    for (const item of jdbc?.dialogAdapter?.list() ?? []) if (item.engine === 'postgresql') found.push(row('postgresql', item, { label: 'PostgreSQL', kind: 'jdbc-profile', dialect: 'postgresql',
      // A profile approved for read-only queries cannot be an Import destination.
      // A profile that allows reviewed edits still needs the Import confirmation.
      importAllowed: item.profile.postgresqlGridEditing === true,
      database: item.profile.schema || item.profile.database, adapter: jdbc.dialogAdapter, open: 'rocketbrain.jdbc.openProfile', target: { profileId: item.id, revision: item.revision },
      active: () => jdbc.active(item.id)?.id === item.id, route: () => jdbc.consoleRoute(item.id), told: () => jdbc.catalog(item.id).connection, close: () => jdbc.close(item.id) }));
    for (const item of jdbc?.dialogSourceAdapter?.list() ?? []) found.push(row('custom-jdbc', item, { label: 'Custom JDBC', kind: 'jdbc-profile', driverId: item.profile.driverId, dialect: dialectOf(item.profile.jdbcUrl),
      adapter: jdbc.dialogSourceAdapter, open: 'rocketbrain.jdbc.openSource', target: { sourceId: item.id, revision: item.revision },
      active: () => { const now = jdbc.dialogSourceAdapter.active(item.id); return now?.id === item.id && now.revision === item.revision; }, route: () => jdbc.consoleRoute(item.id), told: () => jdbc.catalog(item.id).connection,
      close: () => jdbc.dialogSourceAdapter.close(item.id) }));
    for (const [engine, about] of Object.entries(ENGINES)) for (const item of adapters[engine]?.list() ?? []) found.push(row(engine, item, { ...about, dialect: engine, adapter: adapters[engine],
      database: item.profile.schema || item.profile.database || '', target: { profileId: item.id, revision: item.revision },
      active: () => {
        const adapter = adapters[engine], now = adapter.status?.(item.id) ?? adapter.session?.(item.id) ?? adapter.active?.(item.id);
        return Boolean(now) && (now.profileId ?? now.id) === item.id && now.revision === item.revision;
      },
      route: () => adapters[engine].consoleRoute({ id: item.id, revision: item.revision }), told: () => adapters[engine].session?.(item.id)?.connection,
      close: () => adapters[engine].closeSaved(item.id) }));
    return found.map(item => ({ ...item, profile: { name: item.name } }));
  }
  const find = id => typeof id === 'string' ? rows().find(item => item.id.toLowerCase() === id.toLowerCase()) : undefined;
  /** The data source of a row of Database Explorer, also from a table or a folder inside it. */
  function ofNode(node) {
    for (let at = node; at; at = at.parent) {
      const found = find(at.sourceId ?? at.objectTarget?.sourceId) ?? find(at.profileId);
      if (found) return found;
    }
    return undefined;
  }
  /** What the driver said of the names of a data source, once it is connected (quoteName in src/db/grid-statements.js). */
  const namingOf = item => item.told && item.active() ? item.told()?.names : undefined;
  /** The schema a new connection works in. One the profile names nothing for is only known once it is connected. */
  const workingSchema = item => item.told && item.active() ? item.told()?.schema || undefined : undefined;
  const assertSaved = item => { if (find(item.id)?.revision !== item.revision) throw Error('The data source changed. Open its console again.'); };
  /** What makes a connection to a data source. Undefined when its user gave no password. */
  async function connector(item) {
    if (item.engine === 'sqlite') {
      const { file } = item.route();
      if (await sqliteTree?.beforeUse?.(item.id, item.revision)) database.refreshDatabaseExplorer?.();
      assertSaved(item);
      return () => createSqliteSource({ file, existing: true });
    }
    if (!item.active()) { await execute(item.open, item.target); if (!item.active()) return undefined; }
    assertSaved(item);
    const route = item.route();
    // Two consoles of a source share its process, so closing one leaves the other.
    return () => ({ ...sources.source({ engine: item.engine, dialect: item.dialect, profile: route.profile, credential: route.credential, database: route.database }), close: async () => {} });
  }
  // A file has one connection. A statement that runs while its console still connects goes on with that one, as in the original.
  const openings = new Map();
  const openConsole = (item, options) => options?.fileUri === undefined ? connectConsole(item, options) :
    sharedAttempt(openings, JSON.stringify([item.id, item.revision, options.fileUri]), { ...options }, () => connectConsole(item, options));
  /** Opens the console file of a data source with a connection of its own. */
  async function connectConsole(item, options) {
    const connect = await connector(item);
    if (!connect) return undefined;
    return database.openLiveConsole({ profile: { id: item.id, name: item.name }, label: item.name, endpoint: item.endpoint ?? item.label, routeKey: `${item.engine}:${item.id}:${item.revision}`,
      dialect: item.dialect, createService: reporters => serviceOf(item, connect, { ...reporters, begins: true }), changed: change => changed(item, change),
      ...(item.engine === 'sqlite' && { openDefinition: ({ name }) => openDefinition(item, name) }), openRelated: (object, where) => openTable(item, object, where) }, options);
  }
  /** The sessions of a data source, with its options. `begins`: they are those of a console, which begins with its transaction mode. */
  const serviceOf = (item, connect, more) => new LiveConsoleService(connect(), { ...more, options: sourceOptions?.of(item.id), reportStartup: messages => onStartupError?.(item.id, item.name, messages) });
  const openDefinition = (item, name, kind) => execute('rocketbrain.sqlite.openSavedDefinition', { profileId: item.id, revision: item.revision, name, kind });
  /**
   * Opens the data of a table or view with a connection of its own. `object`: { name, schema, catalog, kind } as Database Explorer read it, `where`: the filter to show it with,
   * `column`: the column whose first cell is chosen, as a column row of Search Everywhere does.
   */
  async function openTable(item, object, where, { column } = {}) {
    if (typeof object?.name !== 'string' || !object.name) throw Error('Select a table or view in Database Explorer.');
    const connect = await connector(item), schema = object.schema || object.catalog || (item.engine === 'sqlite' ? 'main' : undefined);
    if (!connect) return undefined;
    return database.openLiveTable({ key: JSON.stringify([item.engine, item.id, schema ?? '', object.name, ...object.query === undefined ? [] : ['virtual']]), ...(object.query !== undefined && { query: object.query }), server: item.server, source: { id: item.id, name: item.name }, table: object.name, schema, kind: object.kind,
      dialect: item.dialect, createService: reporters => serviceOf(item, connect, reporters), changed: change => changed(item, change), where, column, openRelated: (other, filter) => openTable(item, other, filter),
      ...(item.engine === 'sqlite' && object.query === undefined && { openDefinition: () => openDefinition(item, object.name, object.kind) }) });
  }
  // What a data source holds, for its consoles that have no connection yet; read again after a change that was made here.
  const changes = new Map(), pending = new Map();
  const owner = item => item.kind === 'jdbc-profile' ? jdbc : item.adapter;
  const token = item => item.kind === 'jdbc-profile' ? jdbc.connectionId(item.id) : item.adapter.status?.(item.id)?.connectionId;
  const loginId = item => owner(item)?.loginId?.(item.id);
  function catalogKey(id) {
    const item = find(id);
    return item?.active() ? JSON.stringify([item.engine, item.id, item.revision, token(item), changes.get(item.id) ?? 0]) : undefined;
  }
  function invalidate(id) {
    changes.set(id, (changes.get(id) ?? 0) + 1);
    database.consoleObjectsChanged?.(id);
  }
  const connected = id => { const item = find(id); if (!item?.active()) throw notConnected(item?.name); return item; };
  /** The catalog of a very large source has the columns of some tables only, and those of `named`. */
  const catalog = async (id, named) => lend(connected(id), service => service.metadata(undefined, { named }));
  /** The columns of tables that the catalog came without: a Map of the tables with their columns. */
  const columnsOf = async (id, names) => lend(connected(id), service => service.columnsOf(names));
  /** The names of its schemas, and what one of them holds. */
  const schemaNames = async id => lend(connected(id), service => service.schemaNames()), schemaOf = async (id, name) => lend(connected(id), service => service.metadata(name));
  // Combine a burst of DDL in several consoles into one catalog read. A
  // statement completed during a read needs one more pass. Never reconnect
  // from a background task or replace a newer login's list.
  function schedule(item) {
    const id = item.id, adapter = owner(item);
    if (!adapter?.refreshCatalog || !isTrusted() || !item.active()) return;
    const connectionId = token(item);
    if (!connectionId) return;
    const before = pending.get(id);
    if (before?.connectionId === connectionId) { before.again = true; return before.done; }
    const job = { connectionId };
    pending.set(id, job);
    const current = () => pending.get(id) === job && isTrusted() && find(id)?.revision === item.revision && item.active() && token(item) === job.connectionId;
    job.done = (async () => {
      do {
        await new Promise(resolve => setTimeout(resolve, 150));
        if (!current()) return;
        job.again = false;
        const next = await adapter.refreshCatalog(id, job.connectionId);
        if (!next) return;
        job.connectionId = next;
      } while (job.again && current());
    })().catch(error => {
      if (error?.code !== 'ROCKETBRAIN_JDBC_CANCELLED' && current()) onRefreshError?.(item.name);
    }).finally(() => { if (pending.get(id) === job) pending.delete(id); });
    return job.done;
  }
  function changed(item, change) {
    if (!change.schema || !isTrusted()) return;
    // Without Auto sync the tree and completion stay as they were read until Refresh.
    if (change.isStatement && sourceOptions?.get(item.id).autoSync === false) return;
    invalidate(item.id);
    if (item.engine !== 'sqlite') return change.inTransaction ? undefined : schedule(item);
    sqliteTree?.forget(item.id);
    database.refreshDatabaseExplorer?.();
  }
  /** Lends a connection of the data source to work on its rows. After work that `writes`, Database Explorer reads the source again. */
  async function lend(item, work, { writes = false, afterTransfer } = {}) {
    const connect = await connector(item);
    if (!connect) throw Error(`Connect ${item.name} in Database Explorer first.`);
    const service = serviceOf(item, connect);
    try { return await work(service); } finally {
      await service.dispose();
      if (writes) {
        if (item.engine === 'sqlite') changed(item, { schema: true });
        else if (afterTransfer) {
          // A completed commit must not be reported as a failure if the subsequent
          // refresh fails. Disconnecting during Import must not start a new login.
          try {
            const current = find(item.id);
            if (current?.active() && current.revision === item.revision && current.server === item.server) await refresh(item);
          } catch { afterTransfer(); }
        } else await refresh(item);
      }
    }
  }
  /** Runs statements that change the objects of a data source, then reads it again for Database Explorer. */
  async function run(item, statements, options) {
    database.assertNoOpenWork?.(item.id, statements);
    const connect = await connector(item);
    if (!connect) throw Error(`Connect ${item.name} in Database Explorer first.`);
    let outcome;
    if (options?.checkSqlite) {
      if (item.engine !== 'sqlite') throw Error('Select a SQLite source.');
      outcome = await changeSqliteSchema(connect(), statements, options);
    } else {
      const service = serviceOf(item, connect);
      try { outcome = await runStatements(service, statements, options); } finally { await service.dispose(); }
    }
    if (item.engine === 'sqlite') changed(item, { schema: true }); else if (outcome.attempted) await refresh(item);
    return outcome;
  }
  /** Reads a data source again for Database Explorer, with the password it was connected with. One without a connection connects. */
  function refresh(item) {
    assertSaved(item); invalidate(item.id);
    if (item.engine === 'sqlite' || !item.active()) return execute(item.open, item.target);
    const adapter = owner(item);
    if (adapter.refreshCatalog) return adapter.refreshCatalog(item.id, token(item));
    return item.adapter.openSaved({ id: item.id, revision: item.revision, password: item.route().credential.password });
  }
  const remove = item => { assertSaved(item); return item.adapter.remove({ id: item.id, expectedRevision: item.revision }); };
  /** The data source of a console file. */
  const ofFile = uri => find(database.describeEditorFile?.(uri)?.profileId);
  /** Ends the connection of Database Explorer. The consoles end theirs in the workbench. */
  const close = async item => { item.adapter?.stopConnecting?.(item.id); if (item.active()) await item.close(); };
  return { rows, find, ofNode, ofFile, namingOf, workingSchema, loginId, catalogKey, catalog, columnsOf, schemaNames, schemaOf, openConsole, openTable, lend, run, refresh, remove, close, kinds: new Set(['sqlite-profile', 'jdbc-profile', ...Object.values(ENGINES).map(item => item.kind)]) };
}

module.exports = { createLiveConsoles, ENGINES };
