'use strict';

const { keptTableDdl } = require('./kept-table-ddl');
const { addressOf } = require('./live-row');
const { renderDefinition, mysqlScript } = require('./managed-table-definition');
const { contextOf, loadSource } = require('./object-source');
const { sourceIdOfRow } = require('./row-action');
const { sourceDocumentation } = require('./source-documentation');
const { treePlace } = require('./tree-place');

// Quick Documentation of the rows of a MySQL or MariaDB source in Database Explorer, in the form of the window for the rows of a SQLite file
// (docs/desktop-04380-data-source-documentation.md and those after it): where the object is, and below it the statement that makes it. It comes
// from what was read last. A server is asked only where its source is connected, and nothing is connected for it.

const NOT_KEPT = 'The definition is shown while the data source is connected.';
const STATEMENTS = new Set(['table', 'view', 'routine', 'column', 'trigger']);

/** The statement of an object from its server, as the DDL editor writes it, or a column as the statement that adds it. */
async function statementOf({ kind, schema, table, name }, query) {
  const context = await contextOf(query), load = object => loadSource(query, context, object);
  const text = kind === 'column' ? await mysqlScript({ kind, schema, table, name }, query, load) : await renderDefinition(await load({ schema, name, kind }), query);
  return text.trimEnd();
}
/** The same out of what was read. The server keeps the texts of views, routines and triggers only for itself. */
function keptStatement(catalog, { kind, table, name }) {
  if (kind === 'table') return keptTableDdl(catalog, name)?.text.trimEnd();
  return kind === 'column' ? keptTableDdl(catalog, table, { heading: false, only: { kind, name } })?.text.trimEnd() : undefined;
}

/** `wait`: how long the window waits for the statement from a connected server before it shows what was read. */
function createRowDocumentation({ sources, wait = 1000 }) {
  async function fromServer(id, address) {
    if (!sources.record(id).db) return undefined;
    let timer; const reading = sources.lend(id, ({ db }) => statementOf(address, (sql, values) => db._metadataQuery(sql, values)), { quiet: true }).catch(() => undefined);
    try { return await Promise.race([reading, new Promise(resolve => { timer = setTimeout(resolve, wait); timer.unref?.(); })]); }
    finally { clearTimeout(timer); }
  }
  async function pageOfSource(id, title) {
    const head = await sources.head(id), schemas = []; if (!head) return undefined;
    for (const schema of sources.shown(id)) { const found = await sources.load(id, schema); if (found) schemas.push({ objects: [...found.tables, ...found.views, ...(found.routines ?? []).map(() => ({ kind: 'routine' }))] }); }
    const name = head.dialect === 'mariadb' ? 'MariaDB' : 'MySQL'; return sourceDocumentation({ title, dialect: name, product: name, version: head.serverVersion, outline: { schemas } });
  }

  /** The page of a row: { title, rows, contents, ... } as sourceHtml() of documentation-html.js takes it. Undefined for a folder, for what was never read, and for the rows of other engines. */
  return async function rowDocumentation(row) {
    const address = row?.kind && addressOf(row); if (!address) return undefined;
    const id = sourceIdOfRow(sources, row), source = sources.record(id).profile?.name, { schema, name, table } = address;
    if (address.kind === 'source') return pageOfSource(id, name);
    const { place } = treePlace(row) ?? {}, catalog = place && await sources.load(id, schema); if (!catalog) return undefined;
    const page = (rows, more) => ({ title: name, rows: [...source ? [['Data Source', source]] : [], ['Schema', schema], ...rows], contents: [], ...more });
    if (place === 'schema') return { title: name, heading: ['Schema', name], rows: [], contents: [], ...catalog.loadedAt && { lines: [`Introspected at ${new Date(catalog.loadedAt).toLocaleString()}`] } };
    const tables = [...catalog.tables, ...catalog.views], isView = table !== undefined && tables.find(item => item.name === table)?.kind === 'view', owner = [isView ? 'View' : 'Table', table];
    // A row that is older than what is known by now.
    if (table !== undefined ? !tables.some(item => item.name === table) : place !== 'routine' && !tables.some(item => item.name === name)) return undefined;
    let code; if (STATEMENTS.has(place) && !(place === 'column' && isView)) code = await fromServer(id, address) ?? keptStatement(catalog, address);
    const statement = { ...code !== undefined ? { code } : ['view', 'routine', 'trigger'].includes(place) && !sources.record(id).db && { lines: [NOT_KEPT] } };
    switch (place) {
      case 'table': return page([['Table', name]], statement);
      case 'view': return page([['View', name]], statement);
      case 'routine': return page([['Routine', name]], statement);
      case 'column': return page([owner, ['Column', name]], statement);
      case 'trigger': return page([owner, ['Trigger', name]], statement);
      case 'index': return page([owner, ['Index', name]]);
      case 'key': case 'foreignKey': case 'check': return page([owner]);
      default: return undefined;
    }
  };
}

module.exports = { createRowDocumentation };
