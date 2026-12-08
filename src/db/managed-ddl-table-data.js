'use strict';

const { validName } = require('./join-catalog');
const { qualifiedSqlName } = require('./object-reference');

function openManagedDdlTableData({ origin, object, sourceKey, sourceLabel, assertCurrent },
  { withManagedSqlObjectSource, openReadOnlyTableData, openProfileTable }) {
  if (object?.kind !== 'table' || !validName(object.schema) || !validName(object.name) ||
      typeof sourceKey !== 'string' || !sourceKey.startsWith('profile:') ||
      typeof sourceLabel !== 'string' || !sourceLabel || typeof assertCurrent !== 'function') {
    throw Error('Open a current table definition from its managed SQL console.');
  }
  const check = () => {
    if (!assertCurrent()) throw Error('The table definition or its database profile changed. Resolve it again.');
  };
  check();
  const sql = `SELECT * FROM ${qualifiedSqlName('mysql', object.schema, object.name)} LIMIT 201;`;
  const key = `mysql-ddl:${sourceKey}:${JSON.stringify([object.schema, object.name])}`;
  if (openProfileTable) {
    const opened = openProfileTable({ key, sql: `SELECT * FROM ${qualifiedSqlName('mysql', object.schema, object.name)};`, check });
    if (opened !== undefined) return opened;
  }
  return openReadOnlyTableData({ key, table: object.name, sql, source: sourceLabel, async load() {
    check();
    const observed = await withManagedSqlObjectSource(origin, ({ query }) => query(sql), check,
      { allowInactive: true });
    check();
    if (observed.sourceKey !== sourceKey || observed.sourceLabel !== sourceLabel) {
      throw Error('The table data belongs to a different database profile. Resolve the definition again.');
    }
    const rows = observed.result.rows.slice(0, 200);
    return { columns: observed.result.columns.map(column => typeof column === 'string' ? column : column.name),
      rows, rowCount: rows.length, truncated: observed.result.rows.length > 200,
      affectedRows: 0, durationMs: observed.result.durationMs ?? 0 };
  } });
}

module.exports = { openManagedDdlTableData };
