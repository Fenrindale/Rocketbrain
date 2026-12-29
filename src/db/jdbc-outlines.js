'use strict';

const { randomUUID } = require('node:crypto');
const { jdbcTarget, sameJdbcObject: same } = require('./kept-outline');
const { schemaRows, schemasOf } = require('./engine-tree');
const { kindOf } = require('./source-tree');

const fields = ['catalog', 'schema', 'name', 'kind'];
const identity = object => Object.fromEntries(fields.map(key => [key, object[key]]));
const changed = 'The JDBC connection changed. Search again.';
const canOpen = object => kindOf(object.kind) !== 'dictionary';

/** Only names and structure survive Disconnect. The opaque ticket identifies an outline in
 * this window, without putting a profile revision or a route into a document. */
function createJdbcOutlines({ contents, live, trusted, snapshot, connectionOf, execute }) {
  const sources = new Map();
  function remember() {
    if (!trusted()) return;
    const taken = new Map(), seen = new Set();
    for (const row of live.rows()) {
      if (row.engine === 'sqlite') continue;
      const source = jdbcTarget(row);
      seen.add(source.id);
      let entry = sources.get(source.id);
      if (entry?.source.target !== source.target) {
        if (entry) void contents.forget(source.id);
        sources.set(source.id, entry = { source });
      }
      // An event of another source must not copy this entire catalog again.
      if (entry.connectionId && connectionOf?.(row) === entry.connectionId) continue;
      // Do not save what a one-off sign-in as another PostgreSQL user saw.
      if (row.engine === 'postgresql' && row.active()) {
        const { profile, credential } = row.route();
        if (credential.user !== profile.user) continue;
      }
      const catalog = snapshot(row, taken);
      if (!catalog || entry.connectionId === catalog.connectionId) continue;
      entry.connectionId = catalog.connectionId;
      entry.started = contents.begin();
      void contents.putOutline(source, { ...catalog, jdbc: true, loadedAt: new Date().toISOString() }, entry.started);
    }
    for (const id of sources.keys()) if (!seen.has(id)) {
      sources.delete(id);
      void contents.forget(id);
    }
  }

  function detail(id, target, value) {
    const entry = sources.get(`jdbc:${id}`);
    if (trusted() && entry?.connectionId && entry.connectionId === target.connectionId)
      void contents.putJdbcDetail(entry.source, entry.started, target, value);
  }

  async function read(row) {
    const source = jdbcTarget(row), catalog = await contents.outline(source);
    if (!catalog?.jdbc || !trusted()) return;
    let entry = sources.get(source.id);
    if (!entry) sources.set(source.id, entry = { source });
    if (entry.source.target !== source.target) return;
    if (entry.catalog !== catalog) Object.assign(entry, { catalog, ticket: randomUUID() });
    return { ...catalog, ticket: entry.ticket };
  }

  async function children(parent, rows) {
    const row = trusted() && live.find(parent.sourceId ?? parent.profileId);
    if (!row || row.active() || row.revision !== (parent.sourceRevision ?? parent.profileRevision)) return [];
    const catalog = await read(row);
    const now = trusted() && live.find(row.id);
    if (!catalog || !now || now.active() || jdbcTarget(now).target !== jdbcTarget(row).target) return [];
    const schemas = schemasOf(catalog.objects, catalog.connection, (object, objectIndex) => {
      const target = { jdbc: true, profileId: row.id, ticket: catalog.ticket, objectIndex, object: identity(object) };
      return { ...(object.detail && { details: () => object.detail }),
        row: { description: 'last known', diagramTarget: target, tooltip: 'Connect to read the current definition.',
        ...(canOpen(object) && { contextValue: 'rocketbrain.jdbcOutline', command: { command: 'rocketbrain.db.openJdbcSearchResult', title: 'Open Data', arguments: [target] } }) } };
    }, catalog);
    for (const schema of schemas) schema.lastKnown = true;
    return schemaRows(rows, parent, { schemas, truncated: catalog.truncated, loadedAt: catalog.loadedAt, ticket: catalog.ticket });
  }

  // A refresh can change object numbers. Confirm identity in the old list
  // before prompting, then look up the number in the new list by exact name.
  async function reconnect(target) {
    const row = trusted() && live.find(target.profileId);
    if (!row || row.engine === 'sqlite') throw Error(changed);
    const source = jdbcTarget(row), entry = sources.get(source.id);
    if (!entry?.catalog || entry.source.target !== source.target || entry.ticket !== target.ticket) throw Error(changed);
    if (!row.active() && contents.peekOutline && contents.peekOutline(source) !== entry.catalog) throw Error(changed);
    const { schema, object, objectIndex } = target;
    if (schema !== undefined) {
      if (!schema || !schemasOf(entry.catalog.objects, entry.catalog.connection, () => ({}), entry.catalog).some(item => !item.nameless && item.name === schema)) throw Error(changed);
    } else if (!Number.isSafeInteger(objectIndex) || !same(entry.catalog.objects[objectIndex], object) || !canOpen(object)) throw Error(changed);
    if (!row.active()) await execute(row.open, row.target);
    const now = trusted() && live.find(row.id);
    if (!now || jdbcTarget(now).target !== source.target) throw Error(changed);
    const session = snapshot(now, new Map());
    if (!session) return;
    const result = { jdbc: true, profileId: row.id, connectionId: session.connectionId };
    if (schema !== undefined) return { ...result, schema };
    const index = session.objects.findIndex(item => same(item, object));
    if (index < 0) throw Error(changed);
    return { ...result, object, objectIndex: index };
  }
  return { read, remember, children, reconnect, detail };
}

module.exports = { createJdbcOutlines, identity, same, changed, canOpen };
