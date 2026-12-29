'use strict';

const { defaultOf } = require('./kept-rows');
const { sourceIdOfRow } = require('./row-action');
const { scopeKey, digest, tableInventory } = require('./schema-erd');
const { hasRetainedObjects } = require('./catalog-origin');

// Keep a diagram tied to the saved source and schema, even when the user
// disconnects it or chooses another source with identical table names.
function mysqlDiagrams(database) {
  const { sources } = database;
  const changed = () => Error('The data source or schema changed. Reopen the diagram.');
  function recordFor({ id, target }) {
    const record = sources.record(id);
    sources.assertPlace(id);
    if (!record.profile || !target || record.target !== target) throw changed();
    return record;
  }
  function snapshot(address) {
    const { id, schema } = address, { profile, db } = recordFor(address);
    const catalog = sources.peek(id, schema);
    if (!catalog || catalog.database !== schema) throw changed();
    const profileScope = scopeKey(catalog, { ...profile, database: schema });
    const lastKnown = !db || db.isCurrentCatalog?.(catalog) === false || Boolean(sources.staleReason(id, schema));
    return { id, name: profile.name, catalog, mysql: address, profileScope, lastKnown, partial: hasRetainedObjects(catalog) && Boolean(db),
      key: digest(['mysql-diagram', id, address.target, schema]) };
  }
  function check(source) {
    if (source?.mysql) {
      const next = snapshot(source.mysql);
      if (next.catalog !== source.catalog || next.lastKnown !== source.lastKnown) throw changed();
    }
  }
  async function reload(address) {
    recordFor(address);
    const { failed } = await sources.refresh(address.id, { schemas: [address.schema], front: false, force: true });
    if (failed.length) throw Error(failed[0].text);
    return snapshot(address);
  }
  async function read(id, schema) {
    const record = sources.record(id);
    const address = { id: record.id, target: record.target, schema: schema || defaultOf(record) };
    recordFor(address);
    if (!address.schema) throw Error('Choose a schema in Database Explorer.');
    return await sources.load(id, address.schema) ? snapshot(address) : reload(address);
  }
  async function row(item, at) {
    const id = sourceIdOfRow(sources, item);
    const source = await read(id, at.schema);
    if (at.kind === 'source' || at.kind === 'schema') return { source, title: at.schema };
    const name = at.table ?? at.name, kind = at.table ? item.table?.kind : at.kind;
    if (!['table', 'view'].includes(kind)) throw Error('Select a table, view or schema for the diagram.');
    const table = tableInventory(source.catalog).find(object => object.name === name && object.kind === kind);
    if (!table || at.table && !table.columns?.some(column => column.name === at.name)) {
      throw Error(`${source.name}: the ${at.kind} "${at.name}" in "${source.catalog.database}" is not there any more. Refresh Database Explorer.`);
    }
    return { source, focus: table.name };
  }
  return { check, read, reload, row, snapshot };
}

module.exports = { mysqlDiagrams };
