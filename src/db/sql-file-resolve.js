'use strict';

// In an unattached project file DataGrip offers names declared in the same file in either mode,
// including tables declared below the caret. Reuse the inspections' grammar and name resolution.
// No local table, column or type is added to a data source or to the saved completion catalog.
const { SqlModel } = require('../inspections/sql/model');
const { parseSteps } = require('./syntax');

function modelOf(text, dialect) {
  if (text.length > 128 * 1024 || !/\b(?:create|use)\b/i.test(text) || Buffer.byteLength(text) > 128 * 1024) return;
  if (dialect && !/^(?:mysql|mariadb|sqlite|generic(?:sql)?)$/i.test(dialect)) return;
  const steps = parseSteps(text, { dialect });
  for (let count = 0; count <= 100; count++) {
    const { value, done } = steps.next();
    if (done) return !value.open && value.tokens.length <= 4096 ? new SqlModel(text, { read: value }) : undefined;
    if (value.to > 4096) return;
  }
}

const local = table => table?.origin === 'file' && !table.within && !table.databaseKey &&
  table.node?.kind === 'create-table' && !table.node.parent && !table.node.query && !table.node.like && !table.node.isPartial;
const usable = name => typeof name === 'string' && name.length > 0 && name.length <= 256 && !/[\0-\x1f\x7f]/u.test(name);

/** A table or column reference with one unambiguous declaration in the editor. */
function fileDeclaration(text, offset, dialect) {
  try {
    const model = modelOf(text, dialect);
    if (!model) return;
    for (const node of model.all('name', 'column', 'table')) {
      const name = node.parts?.at(-1);
      if (!name || offset < name.start || offset > name.end || model.routineAround(node)) continue;
      const answer = model.resolve(node), column = answer?.is === 'column' ? answer.column : undefined;
      const table = node.kind === 'table' ? answer?.relation?.table : column?.table;
      if (!local(table) || table.others || table.isOpen || table.node.target !== table.target) continue;
      if (model.schema.tables.get(table.key)?.some(other => other !== table && local(other) &&
        (other.schemaKey ?? model.schema.defaultSchema) === (table.schemaKey ?? model.schema.defaultSchema))) continue;
      if (column && (answer.relation?.table !== table || table.columns.filter(c => c.key === column.key).length !== 1)) continue;
      const target = column ? column.node : table.target.parts.at(-1);
      if (target && target.start !== name.start && model.same(target, name)) return { start: target.start, end: target.end };
    }
  } catch { /* A partial definition has no safe destination. */ }
}

/** The catalogs for the list at the caret, with each file-local schema separate. */
function fileCatalogs(text, offset, { dialect, known, source, forEdit = false }) {
  try {
    const model = modelOf(text, dialect);
    if (!model) return known;
    // The list may include historical columns. A snippet must never project such a list.
    if (forEdit && model.statements.some(s => !(s.start <= offset && offset <= s.end) &&
      !['query', 'create-table'].includes(s.tree?.kind))) return known;
    const use = model.isMysql && model.statements.findLast(s => s.end <= offset && s.tree?.kind === 'use')?.tree.name;
    const current = use ? model.key(use) : model.schema.defaultSchema;
    const catalogs = new Map();
    const schema = key => {
      if (!catalogs.has(key)) catalogs.set(key, { dialect, database: key ?? '', tables: [] });
      return catalogs.get(key);
    };
    let count = 0;
    for (const list of model.schema.tables.values()) for (const table of list) {
      if (!local(table) || !usable(table.name) || table.schemaKey && !usable(table.schemaKey)) continue;
      if (forEdit && (table.node.end >= offset || table.others || list.length !== 1 ||
          new Set(table.columns.map(col => col.key)).size !== table.columns.length)) continue;
      const columns = [], dropped = [];
      for (const part of [table, ...table.others ?? []]) {
        if (!local(part) || part.isOpen) continue;
        for (const column of part.columns) {
          if (++count > 2000 || !usable(column.name)) return known;
          const row = { name: column.name, type: column.definition?.type?.name ?? '' };
          (column.until !== undefined && column.until <= offset ? dropped : columns).push(row);
        }
      }
      if (columns.length || dropped.length) {
        const { tables } = schema(table.schemaKey ?? model.schema.defaultSchema);
        const existing = tables.find(t => model.keyOf(t.name) === table.key);
        if (existing) existing.columns.push(...columns, ...dropped);
        else tables.push({ name: table.name, columns: columns.concat(dropped) });
      }
    }
    if (!catalogs.size && !use) return known;
    // USE narrows unqualified names, while schema.table still sees the named schema.
    const result = use ? known.map(item => model.keyOf(item.catalog.database ?? '') === current ? item :
      { ...item, catalog: { dialect, database: use.value, tables: [] }, others: [item.catalog] }) : [...known];
    if (catalogs.size) {
      const catalog = schema(current);
      result.unshift({ source, catalog, others: [...catalogs.values()].filter(item => item !== catalog) });
    }
    return result;
  } catch { return known; }
}

function filePostfixCatalog(text, offset) {
  return fileCatalogs(text, offset, { dialect: 'sqlite', known: [], forEdit: true })[0]?.catalog;
}

module.exports = { fileCatalogs, fileDeclaration, filePostfixCatalog };
