'use strict';

const { keptTableDdl } = require('./kept-table-ddl');
const { addressOf } = require('./live-row');
const { commentOf, objectStatement } = require('./sql-name-documentation');
const { mysqlDetail } = require('./mysql-tree-detail');
const { sourceIdOfRow } = require('./row-action');
const { sourceDocumentation } = require('./source-documentation');
const { treePlace } = require('./tree-place');

// Quick Documentation of the rows of a MySQL or MariaDB source in Database Explorer, in the form of the window for the rows of a SQLite file
// (docs/desktop-04380-data-source-documentation.md and those after it): where the object is, and below it the statement that makes it. It comes
// from what was read last. A server is asked only where its source is connected, and nothing is connected for it.

const NOT_KEPT = 'The definition is shown while the data source is connected.';
const STATEMENTS = new Set(['table', 'view', 'routine', 'column', 'trigger']);

const parts = new Map([['column', 'columns'], ['key', 'keys'], ['foreignKey', 'foreignKeys'], ['index', 'indexes'], ['check', 'checks'], ['trigger', 'triggers']]);
const labels = { column: 'Column', key: 'Key', foreignKey: 'Foreign Key', index: 'Index', check: 'Check', trigger: 'Trigger' };

// Resolve against the current schema, including the part of a table under
// the cursor. A refresh can reuse a name for another kind of object.
function locate(catalog, { kind, name, table }, place) {
  if (place === 'routine') {
    if (catalog.coverage?.routines !== 'loaded' ||
        catalog.routines?.filter(row => row.name === name && row.type.toLowerCase() === kind).length !== 1) return;
    return [['Routine', name]];
  }
  const owners = [...catalog.tables, ...catalog.views].filter(row => row.name === (table ?? name));
  if (owners.length !== 1) return;
  const owner = owners[0], where = [owner.kind === 'view' ? 'View' : 'Table', owner.name];
  if (table === undefined) return owner.kind === kind && ['table', 'view'].includes(place) ? [where] : undefined;
  if (!parts.has(place) || mysqlDetail(owner, catalog.triggers)[parts.get(place)].filter(row => row.name === name).length !== 1) return;
  return [where, [labels[place], name]];
}
/** The same out of what was read. The server keeps the texts of views, routines and triggers only for itself. */
function keptStatement(catalog, { kind, table, name }) {
  if (kind === 'table') return keptTableDdl(catalog, name)?.text.trimEnd();
  return kind === 'column' ? keptTableDdl(catalog, table, { heading: false, only: { kind, name } })?.text.trimEnd() : undefined;
}

/** `wait`: how long the window waits for the statement from a connected server before it shows what was read. */
function createRowDocumentation({ sources, wait = 1000, previews }) {
  async function fromServer(id, address, current, reader) {
    if (!sources.record(id).db || !current()) return;
    sources.assertPlace(id);
    let timer;
    const reading = sources.lend(id, ({ db, guard }) => objectStatement(address, async (sql, values) => {
      if (!guard() || !current()) throw Error('The data source changed.');
      return reader ? reader.query(sql, values) : db._metadataQuery(sql, values);
    }), { quiet: true }).catch(() => undefined);
    try { return await Promise.race([reading, new Promise(resolve => { timer = setTimeout(resolve, wait); timer.unref?.(); })]); }
    finally { clearTimeout(timer); }
  }
  async function pageOfSource(id, title) {
    // A source that was just connected has read its schemas; what the server says of itself comes with the first Refresh.
    let head = await sources.head(id); const schemas = [];
    for (const schema of sources.shown(id)) { const found = await sources.load(id, schema); if (found?.dialect) head ??= found; if (found) schemas.push({ objects: [...found.tables, ...found.views, ...(found.routines ?? []).map(() => ({ kind: 'routine' }))] }); }
    if (!head) return undefined;
    const name = head.dialect === 'mariadb' ? 'MariaDB' : 'MySQL'; return sourceDocumentation({ title, dialect: name, product: name, version: head.serverVersion, outline: { schemas } });
  }

  /** The page of a row: { title, rows, contents, ... } as sourceHtml() of documentation-html.js takes it. Undefined for a folder, for what was never read, and for the rows of other engines. */
  return async function rowDocumentation(row, selected = () => true) {
    const address = row?.kind && addressOf(row); if (!address) return undefined;
    const id = sourceIdOfRow(sources, row), record = sources.record(id), { schema, name } = address;
    const { epoch, revision, db, key } = record, source = record.profile?.name;
    const same = () => selected() && sources.has(id) && sources.record(id) === record && record.epoch === epoch && record.db === db &&
      record.key === key && record.revision === revision && record.profile?.name === source && !record.closing;
    if (address.kind === 'source') {
      const page = await pageOfSource(id, name);
      return same() ? page : undefined;
    }
    if (row.serverObject) return same() ? { title: String(row.label), rows: [...source ? [['Data Source', source]] : [], [row.serverKind === 'user' ? 'User' : 'Collation', name], ...row.serverObject.host === undefined ? [] : [['Host', row.serverObject.host]]], contents: [] } : undefined;
    const { place } = treePlace(row) ?? {};
    if (!place || address.kind === 'folder') return;
    const catalog = await sources.load(id, schema);
    const reader = db?.documentationSession?.();
    const current = () => same() && sources.peek(id, schema) === catalog && (!reader || reader.current());
    if (!catalog || !current()) return;
    const page = (rows, more) => ({ title: name, rows: [...source ? [['Data Source', source]] : [], ['Schema', schema], ...rows], contents: [], ...more });
    if (place === 'schema') return { title: name, heading: ['Schema', name], rows: [], contents: [], ...catalog.loadedAt && { lines: [`Introspected at ${new Date(catalog.loadedAt).toLocaleString()}`] } };
    const rows = locate(catalog, address, place);
    if (!rows) return;
    const lines = [], comment = commentOf(address, catalog);
    if (comment) lines.push(comment);
    let code, preview;
    if (STATEMENTS.has(place) && !(place === 'column' && rows[0][0] === 'View')) {
      if (reader || !db?.documentationSession) code = await fromServer(id, address, current, reader);
      if (!current()) return;
      if (code) preview = previews?.offer(reader, address, catalog, code, current);
      code ??= keptStatement(catalog, address);
      if (!code && !db && ['view', 'routine', 'trigger'].includes(place)) lines.push(NOT_KEPT);
    }
    return page(rows, { ...code && Buffer.byteLength(code) <= 256 * 1024 && { code }, ...lines.length && { lines }, ...preview && { preview } });
  };
}

module.exports = { createRowDocumentation };
