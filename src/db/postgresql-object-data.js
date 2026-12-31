'use strict';

const { isAsked } = require('./jdbc-schema-names');
const allowedKinds = new Set(['TABLE', 'BASE TABLE', 'PARTITIONED TABLE', 'VIEW', 'MATERIALIZED VIEW', 'SYSTEM TABLE', 'SYSTEM VIEW']);
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_JDBC_OBJECT' });

function quoteIdentifier(value) {
  if (typeof value !== 'string' || !value || Buffer.byteLength(value, 'utf8') > 256 || value.includes('\0')) {
    throw Error('Choose an observed PostgreSQL table or view.');
  }
  return '"' + value.replaceAll('"', '""') + '"';
}

/**
 * The table or view that a row of Database Explorer stands for, as the open connection lists it, for every driver. `row` is the row or its
 * `objectTarget`. A row counts the objects of the connection it was read with, so one of an earlier connection is refused: the same number
 * can be another table now. `engine` stands in the messages.
 */
function observedJdbcObject(api, row, engine = '') {
  const target = row?.objectTarget ?? row, sourceId = target?.sourceId ?? target?.profileId;
  const active = api.active(sourceId), connectionId = api.connectionId?.(sourceId), of = engine && engine + ' ';
  if (!active || target?.profileId !== active.id || !Number.isInteger(target.objectIndex) || target.objectIndex < 0) {
    throw fail(`Select a table or view from the connected ${of}data source.`);
  }
  const object = target.connectionId === undefined || target.connectionId === connectionId ? api.catalog(sourceId).objects[target.objectIndex] : undefined;
  if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key => target.object[key] !== object[key])) {
    throw fail(`The ${of}catalog changed. Refresh and select the object again.`);
  }
  return { active, object, connectionId, sourceId };
}

function observedPostgreSqlObject(api, row) {
  const { active, object, connectionId, sourceId } = observedJdbcObject(api, row, 'PostgreSQL');
  const profile = api.list().find(item => item.id === active.id && item.postgresql), catalog = api.catalog(sourceId);
  if (!profile || !allowedKinds.has(object.kind) ||
      object.schema !== profile.postgresql.schema && !isAsked(catalog, object.schema) || object.catalog !== profile.postgresql.database) {
    throw fail('The PostgreSQL catalog changed. Refresh and select the object again.');
  }
  return { active, object, connectionId,
    sql: 'SELECT * FROM ' + quoteIdentifier(object.schema) + '.' + quoteIdentifier(object.name) + ' LIMIT 500' };
}

async function openPostgreSqlObjectData({ api, target, progress, publish, openTable }) {
  const selected = observedPostgreSqlObject(api, target);
  const assertCurrent = () => {
    if (api.active(selected.active.id)?.id !== selected.active.id || api.connectionId?.(selected.active.id) !== selected.connectionId) {
      throw Error('The PostgreSQL connection changed. Select the object again.');
    }
    observedPostgreSqlObject(api, target);
  };
  const load = async () => {
    assertCurrent();
    const started = performance.now();
    const report = await progress('Loading PostgreSQL Data', signal => api.query(selected.sql, { maxRows: 500, signal, sourceId: selected.active.id }));
    assertCurrent();
    return { ...report, durationMs: performance.now() - started };
  };
  if (openTable) return openTable({ table: selected.object.name, sql: selected.sql,
    source: selected.active.name, key: JSON.stringify(['postgresql', selected.active.id,
      selected.connectionId, selected.object.catalog, selected.object.schema, selected.object.name]), load });
  const report = await load();
  await publish({ sql: selected.sql, source: selected.active.name, report });
  return report;
}

module.exports = { observedJdbcObject, observedPostgreSqlObject, openPostgreSqlObjectData };
