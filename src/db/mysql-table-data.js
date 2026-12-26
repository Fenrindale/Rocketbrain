'use strict';

const { targetOf } = require('./source-contents');

/**
 * Opens the rows of MySQL and MariaDB tables. `state` is what Database Explorer is connected to, `liveTables` has the data tabs and
 * `mysqlTables` lends them their connections.
 */
function createMysqlTableData({ state, desktop, liveTables, mysqlTables, openSql, runSql, openMysqlTable, openConsoleDefinition }) {
  async function openTable(target, assertSource = () => {}) {
    if (state.offlineMetadata) throw Error('Connect to preview table rows while using cached metadata.');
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
  /**
   * The data of a MySQL or MariaDB table in the tab every other engine has too. `owner`: { db, profile, server }, the connection it is read from. `server` is
   * where that one leads (targetOf), needed where `profile` has no address: the settings of the data source may lead elsewhere by now.
   */
  function openMysqlData({ db, profile, server = targetOf(profile) }, { name, schema, kind }, where, { column } = {}) {
    const place = schema || profile.database;
    return liveTables.open({ key: JSON.stringify(['mysql', profile.id, place, name]), server, source: { id: profile.id, name: profile.name }, table: name, schema: place, kind, dialect: 'mysql', where, column,
      // A source that is connected in Database Explorer by now is the one to read from, while that connection leads to the same server.
      createService: () => mysqlTables.service(state.mysql && state.profile?.id === profile.id && (server === undefined || targetOf(state.profile) === server) ? state.db : db),
      openDefinition: () => openConsoleDefinition(profile, { schema: place, name }), openRelated: (object, filter) => openMysqlData({ db, profile, server }, object, filter) });
  }
  /** The rows of any table or view of the source Database Explorer shows. */
  function openMysqlObjectData(object, where, options) {
    if (!state.mysql || !state.profile?.id) throw Error('Connect the data source in Database Explorer first.');
    return openMysqlData({ db: state.db, profile: state.profile }, object, where, options);
  }
  return { openTable, openMysqlData, openMysqlObjectData };
}

module.exports = { createMysqlTableData };
