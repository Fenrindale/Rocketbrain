'use strict';

const { linkedCatalog } = require('./schema-erd');
const { kindOf } = require('./source-tree');
const { identity } = require('./jdbc-outlines');
const { switchOf } = require('./live/jdbc-source');

// The saved JDBC table list may include several schemas. A detail is present
// only for a table expanded in Explorer. Missing columns are never fetched here.
function outlineDiagram(item, outline, schema, catalog) {
  if (!outline) return;
  const { jdbc, loadedAt, connection } = outline;
  const sqlServer = jdbc && item.dialect === 'sqlserver';
  const byCatalog = jdbc && !sqlServer && switchOf(item.dialect) === 'catalog';
  const place = row => byCatalog ? row?.catalog || row?.schema : row?.schema || row?.catalog;
  const database = schema || (jdbc ? place(connection) || 'default' : 'main');
  if (sqlServer && catalog && connection?.catalog !== catalog) throw Error('Choose a schema in the saved SQL Server database.');
  const rows = jdbc ? outline.objects : outline.schemas.find(one => one.name === database)?.objects;
  if (!rows || jdbc && !outline.ticket) return;
  const tables = [], views = [], links = Object.create(null), targets = new Map();
  let partial = !!outline.truncated;
  for (const [objectIndex, object] of rows.entries()) {
    if (!jdbc && object.system) continue;
    if (jdbc && (place(object) || place(connection) || 'default') !== database) continue;
    if (sqlServer && object.catalog !== connection?.catalog) { partial = true; continue; }
    const type = kindOf(object.kind);
    if (type === 'dictionary') continue;
    const kind = type.endsWith('view') ? 'view' : 'table', detail = jdbc ? object.detail : object;
    const { name } = object;
    if (targets.has(name)) throw Error('The saved schema has ambiguous object names. Connect and refresh the data source.');
    if (!detail?.columns?.length || detail.columnsTruncated) partial = true;
    const node = { name, kind, columns: detail?.columns ?? [] };
    (kind === 'view' ? views : tables).push(node);
    // Older JDBC outlines did not preserve the referenced schema. An equal
    // table name in this schema is insufficient evidence for a relationship.
    const keys = detail?.foreignKeys ?? [];
    links[name] = keys.filter(link => !jdbc || link.schema);
    if (links[name].length !== keys.length) partial = true;
    targets.set(name, jdbc ? { jdbc: true, profileId: item.id, ticket: outline.ticket, objectIndex, object: identity(object) } : undefined);
  }
  if (!tables.length && !views.length) return;
  return { catalog: linkedCatalog({ database, loadedAt, tables, views, dialect: item.dialect, ...(sqlServer && { catalog: connection?.catalog }) }, links),
    targets: jdbc ? targets : undefined, lastKnown: true, partial };
}

module.exports = { outlineDiagram };
