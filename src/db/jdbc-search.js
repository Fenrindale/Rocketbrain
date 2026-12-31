'use strict';

// Search the same catalog as Database Explorer. A keystroke must not connect,
// prompt for a password, or read the columns of every table in the list.
const { kindOf } = require('./source-tree');
const { driverDetail } = require('./engine-tree');
const { jdbcTable, jdbcView } = require('./jdbc-ddl');
const { createJdbcOutlines, identity, same, changed, canOpen } = require('./jdbc-outlines');

const { isAsked } = require('./jdbc-schema-names');
const noText = '-- The JDBC driver gives no definition of this object.';
const schemaOf = (object, connection) => object.schema || object.catalog || connection?.schema || connection?.catalog || '';

function createJdbcSearch({ live, jdbc, execute, trusted, contents }) {
  // PostgreSQL and user drivers use one catalog per source. Adapters that
  // still hold a single connection only need one snapshot per provider.
  function snapshot(row, taken) {
    if (row.kind === 'jdbc-profile') {
      if (!row.active()) return;
      const connectionId = jdbc.connectionId(row.id);
      if (connectionId) return { ...jdbc.catalog(row.id), connectionId };
      return;
    }
    const key = row.adapter.status ? row.id : row.adapter;
    if (!taken.has(key)) taken.set(key, row.adapter.session?.(row.id) ?? row.adapter.active?.(row.id));
    const session = taken.get(key);
    if (!session?.connectionId || (session.profileId ?? session.id) !== row.id || session.revision !== row.revision) return;
    return session.catalog ? { ...session.catalog, connectionId: session.connectionId } : session;
  }

  const connectionOf = row => row.kind === 'jdbc-profile' ? jdbc.connectionId(row.id) : row.adapter.status?.(row.id)?.connectionId;
  const kept = contents && createJdbcOutlines({ live, contents, execute, trusted, snapshot, connectionOf });
  async function searchAll(term, kinds) {
    if (!kept || !trusted() || kinds && !kinds.some(kind => ['table', 'view', 'schema'].includes(kind))) return search(term, kinds);
    const saved = new Map(), taken = new Map();
    for (const row of live.rows()) {
      if (!trusted()) return [];
      if (row.engine === 'sqlite') continue;
      try {
        if (row.kind === 'jdbc-profile' || row.adapter.status ? row.active() : snapshot(row, taken)) continue;
      } catch { continue; }
      const catalog = await kept.read(row);
      if (catalog) saved.set(row.id, { row, catalog });
    }
    return search(term, kinds, saved);
  }

  function search(term, kinds = ['table', 'view'], saved) {
    const word = term.trim().toLowerCase(), wanted = new Set(kinds), taken = new Map(), found = [];
    if (!word || !trusted() || !['table', 'view', 'schema'].some(kind => wanted.has(kind))) return [];
    for (const row of live.rows()) {
      if (row.engine === 'sqlite') continue;
      let session;
      try { session = snapshot(row, taken); } catch { continue; }
      const last = saved?.get(row.id);
      if (!session && last && row.engine === last.row.engine && row.revision === last.row.revision && row.server === last.row.server) session = last.catalog;
      if (!session) continue;
      const { connection, objects, connectionId } = session, schemas = new Set();
      const target = { jdbc: true, profileId: row.id, ...(session.ticket ? { ticket: session.ticket } : { connectionId }) };
      const current = connection?.schema || connection?.catalog;
      if (current && (!objects?.length || session.routines?.length || session.types?.length || session.sequences?.length)) schemas.add(current);
      for (const { name } of session.others ?? []) schemas.add(name);
      for (const [objectIndex, object] of (objects ?? []).entries()) {
        if (typeof object?.name !== 'string' || !object.name) continue;
        const schema = schemaOf(object, connection);
        if (schema) schemas.add(schema);
        if (!object.name.toLowerCase().includes(word)) continue;
        const type = kindOf(object.kind), kind = type.endsWith('view') ? 'view' : 'table';
        if (!canOpen(object) || !wanted.has(kind)) continue;
        // A PostgreSQL revision includes the connection settings. Neither it nor
        // the object comments belong in a preview URI.
        found.push({ name: object.name, kind, schema, source: row.name,
          target: { ...target, objectIndex, object: identity(object) } });
      }
      if (wanted.has('schema')) for (const schema of schemas) if (schema.toLowerCase().includes(word)) {
        found.push({ name: schema, kind: 'schema', schema: row.name, source: row.name, target: { ...target, schema } });
      }
    }
    return found;
  }

  // Use the current row's data and its own Open Data command after checking
  // that a refresh has not reassigned this number to a different object.
  function resolve(target) {
    if (!trusted() || target?.jdbc !== true || typeof target.profileId !== 'string') throw Error(changed);
    const row = live.find(target.profileId);
    const session = row && row.engine !== 'sqlite' && snapshot(row, new Map());
    if (!session || target.connectionId !== session.connectionId) throw Error(changed);
    if (target.schema !== undefined) {
      const { objects, connection } = session;
      if (typeof target.schema !== 'string' || !target.schema ||
        target.schema !== (connection?.schema || connection?.catalog) && !isAsked(session, target.schema) &&
        !objects?.some(object => object && schemaOf(object, connection) === target.schema)) throw Error(changed);
      return { row };
    }
    const { objectIndex } = target;
    const object = Number.isSafeInteger(objectIndex) && objectIndex >= 0 && session.objects[objectIndex];
    if (!same(object, target.object) || !canOpen(object)) throw Error(changed);
    const at = { connectionId: session.connectionId, objectIndex, object, profileId: row.driverId ?? row.id,
      ...(row.driverId && { sourceId: row.id }), ...(row.kind !== 'jdbc-profile' && { revision: row.revision }) };
    return { row, at, naming: session.connection?.names };
  }

  function open(target) {
    if (target?.jdbc === true && typeof target.ticket === 'string' && kept) return kept.reconnect(target).then(next => next && open(next));
    const { row, at } = resolve(target);
    if (!at) return execute('rocketbrain.db.files.openDefaultConsole', { profileId: row.id });
    if (row.kind === 'jdbc-profile') return execute('rocketbrain.jdbc.openObjectData', at);
    const engine = row.engine === 'sqlserver' ? 'sqlServer' : row.engine;
    return execute(`rocketbrain.${engine}.openObject`, at);
  }

  // Only the connection that supplied this object may describe it.
  async function describe(target, token) {
    const { row, at, naming } = resolve(target);
    const data = row.kind === 'jdbc-profile' ? await jdbc.describeObserved(at, token) : await row.adapter.describeObject(at);
    if (token?.isCancellationRequested) return;
    resolve(target);
    if (data && !data.gone) return { row, at, naming, detail: driverDetail(data, row.dialect) };
  }

  async function definitionText(target, token) {
    if (token?.isCancellationRequested) return '';
    if (target?.schema !== undefined) return '-- A schema has no definition';
    if (target?.ticket) return '-- Connect to read the current definition.';
    try {
      const found = await describe(target, token);
      if (token?.isCancellationRequested) return '';
      if (!found) return noText;
      const { row, at, naming, detail } = found;
      const { name, schema, catalog, kind } = at.object, type = kindOf(kind);
      const write = type.endsWith('view') ? jdbcView : jdbcTable;
      return write({ name, type, dialect: row.dialect, naming, schema: schema || catalog, qualified: true, detail });
    } catch (error) {
      // A database error may quote a host or a login. Never put it into a document.
      if (token?.isCancellationRequested) return '';
      return error?.message === changed ? `-- ${changed}` : noText;
    }
  }
  return { search, searchAll, open, describe, definitionText, kept, catalog: row => snapshot(row, new Map()),
    connectionId: row => connectionOf(row) ?? snapshot(row, new Map())?.connectionId };
}

module.exports = { createJdbcSearch };
