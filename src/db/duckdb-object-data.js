'use strict';

function quoteIdentifier(name) {
  if (typeof name !== 'string' || !name || name.length > 512 || name.includes('\0')) {
    throw Error('Choose a current DuckDB table or view.');
  }
  return '"' + name.replaceAll('"', '""') + '"';
}

function currentSavedSession(adapter, duckdb, target) {
  const row = adapter?.list().find(item => item.id === target?.profileId && item.revision === target.revision);
  const session = duckdb?.savedSession?.();
  if (!row || !session || session.profileId !== row.id || session.revision !== row.revision ||
      session.sessionToken !== target.sessionToken || session.profileClient !== row.profile.client ||
      session.profileFile !== row.profile.file) {
    throw Error('The DuckDB data source changed. Reopen Database Explorer.');
  }
  return { row, session };
}

async function currentDuckDbObject({ adapter, duckdb, target }) {
  currentSavedSession(adapter, duckdb, target);
  if (!Number.isSafeInteger(target.objectIndex) || target.objectIndex < 0 ||
      !['table', 'view'].includes(target.object?.kind) ||
      typeof target.object.schema !== 'string' || typeof target.object.name !== 'string') {
    throw Error('Choose an observed DuckDB table or view.');
  }
  const catalog = await duckdb.catalog();
  const { row, session } = currentSavedSession(adapter, duckdb, target);
  const object = catalog.objects?.[target.objectIndex];
  if (!object || object.schema !== target.object.schema || object.name !== target.object.name ||
      object.kind !== target.object.kind) {
    throw Error('The DuckDB object changed. Refresh Database Explorer.');
  }
  return { object, row, session };
}

async function duckDbObjectTableRequest({ adapter, duckdb, target }) {
  const { object, row, session } = await currentDuckDbObject({ adapter, duckdb, target });
  const sql = `SELECT * FROM ${quoteIdentifier(object.schema)}.${quoteIdentifier(object.name)} LIMIT 501`;
  const key = JSON.stringify(['duckdb', row.id, row.revision, session.sessionToken,
    object.schema, object.kind, object.name]);
  return {
    key, table: object.name, kind: object.kind, sql, source: row.profile.name,
    async load() {
      await currentDuckDbObject({ adapter, duckdb, target });
      const started = performance.now();
      const result = await duckdb.query(sql, { maxRows: 500 });
      currentSavedSession(adapter, duckdb, target);
      return { columns: result.columns.map(column => column.name), rows: result.rows,
        rowCount: result.rows.length, truncated: result.truncated, ...(result.cut?.length && { cut: result.cut }),
        durationMs: performance.now() - started, affectedRows: 0 };
    }
  };
}

module.exports = { quoteIdentifier, currentSavedSession, currentDuckDbObject, duckDbObjectTableRequest };
