'use strict';

const allowedKinds = new Set(['TABLE', 'BASE TABLE', 'VIEW', 'MATERIALIZED VIEW']);

function quoteIdentifier(value) {
  if (typeof value !== 'string' || !value || Buffer.byteLength(value, 'utf8') > 256 || value.includes('\0')) {
    throw Error('Choose an observed PostgreSQL table or view.');
  }
  return '"' + value.replaceAll('"', '""') + '"';
}

function observedPostgreSqlObject(api, target) {
  const active = api.active();
  if (!active || target?.kind !== 'jdbc-object' || target.profileId !== active.id ||
      !Number.isInteger(target.objectIndex) || target.objectIndex < 0) {
    throw Error('Select a table or view from the connected PostgreSQL data source.');
  }
  const profile = api.list().find(item => item.id === active.id && item.postgresql);
  const object = api.catalog().objects[target.objectIndex];
  if (!profile || !object || !allowedKinds.has(object.kind) ||
      object.schema !== profile.postgresql.schema || object.catalog !== profile.postgresql.database ||
      !target.object || ['catalog', 'schema', 'name', 'kind'].some(key => target.object[key] !== object[key])) {
    throw Error('The PostgreSQL catalog changed. Refresh and select the object again.');
  }
  return { active, object, connectionId: api.connectionId?.(),
    sql: 'SELECT * FROM ' + quoteIdentifier(object.schema) + '.' + quoteIdentifier(object.name) + ' LIMIT 500' };
}

async function openPostgreSqlObjectData({ api, target, progress, publish, openTable }) {
  const selected = observedPostgreSqlObject(api, target);
  const assertCurrent = () => {
    if (api.active()?.id !== selected.active.id || api.connectionId?.() !== selected.connectionId) {
      throw Error('The PostgreSQL connection changed. Select the object again.');
    }
    observedPostgreSqlObject(api, target);
  };
  const load = async () => {
    assertCurrent();
    const started = performance.now();
    const report = await progress('Loading PostgreSQL Data', signal => api.query(selected.sql, { maxRows: 500, signal }));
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

module.exports = { observedPostgreSqlObject, openPostgreSqlObjectData };
