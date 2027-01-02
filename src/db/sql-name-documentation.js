'use strict';

const { objectNames, objectScript } = require('./sql-object-scope');
const { catalogObjectAt } = require('./sql-catalog-object');
const { queryColumnAt } = require('./sql-query-names');
const { childrenOf } = require('./syntax');
const { isBuiltIn } = require('../inspections/sql/types-arguments');
const { catalogLookup, usageTarget } = require('./sql-usages');
const { contextOf, loadSource } = require('./object-source');
const { renderDefinition, mysqlScript } = require('./managed-table-definition');

const unique = rows => rows?.length === 1 ? rows[0] : undefined;
const labels = { table: 'Table', view: 'View', function: 'Routine', procedure: 'Routine' };

// SQL analysis can supply views mixed in with the tables. Keep only the schema
// of this editor. A relation from another schema cannot stand in for a missing one.
function localCatalog(catalog) {
  const { database, tables = [], views = [] } = catalog;
  const local = row => !row.schema || row.schema === database;
  return { ...catalog, tables: tables.filter(row => row.kind !== 'view' && local(row)),
    views: [...views.filter(local), ...tables.filter(row => row.kind === 'view' && local(row))] };
}

function routineAt(node, last, schema, catalog, procedure) {
  const kind = procedure ? 'procedure' : 'function';
  if (!procedure && !schema && last.kind === 'word' && isBuiltIn(catalog.dialect ?? 'mysql', last.upper)) return;
  if (catalog.coverage?.routines !== 'loaded') return;
  const routine = unique(catalog.routines?.filter(row => row.type?.toLowerCase() === kind && (!row.schema || row.schema === catalog.database) &&
    row.name.toLowerCase() === last.value.toLowerCase()));
  if (routine && !node.over && !node.of && !node.isRemote) return { kind, schema: catalog.database, name: routine.name };
}

/** Resolve the name in this statement without invoking a function or following an alias to a different source. */
function namedObject(text, offset, catalog) {
  if (typeof text !== 'string' || !Number.isInteger(offset) || offset < 0 || offset > text.length || !catalog ||
      !['mysql', 'mariadb'].includes(catalog.dialect ?? 'mysql')) return;
  const parsed = objectScript(text, catalog);
  if (!parsed || parsed.open) return;
  const at = item => item && item.start <= offset && offset <= item.end;
  const statement = parsed.statements.find(at);
  if (!statement) return;
  const { tree } = statement, { database } = catalog, names = objectNames(parsed.dialect, catalog);
  const own = part => database && names.stored(database) === names.key(part);
  const schemaPage = { kind: 'schema', schema: database, name: database };
  if (tree?.kind === 'use') return at(tree.name) && own(tree.name) ? schemaPage : undefined;
  if (['query', 'insert', 'update', 'delete', 'call-statement'].includes(tree?.kind)) {
    let node = tree;
    for (let child; (child = childrenOf(node).find(at));) node = child;
    const procedure = tree.kind === 'call-statement' && node === tree.call;
    if (procedure || node.kind === 'call' || node.kind === 'table') {
      if (!node.parts?.length || node.parts.length > 2 || node.of || node.isRemote) return;
      const schema = node.parts.at(-2), last = node.parts.at(-1);
      if (schema && !own(schema)) return;
      if (at(schema)) return schemaPage;
      if (procedure || node.kind === 'call') return database && at(last) ? routineAt(node, last, schema, catalog, procedure) : undefined;
    }
    const model = localCatalog(catalog), target = catalogObjectAt(text, offset, model, parsed) ?? queryColumnAt(parsed, offset, model);
    if (!target) return;
    const { kind, table, column } = target;
    if (kind !== 'column') return { kind, schema: database, name: table };
    return { kind, schema: database, table, tableKind: model.views.some(row => row.name === table) ? 'view' : 'table', name: column };
  }
  // Keep the existing Find Usages recognition for names in DDL.
  if (!/^(?:CREATE|ALTER|DROP|DESCRIBE|DESC|TRUNCATE)$/u.test(parsed.tokens[statement.from]?.upper) ||
      catalog.sqlMode?.includes('NO_BACKSLASH_ESCAPES') || catalog.tableNameCaseSensitive) return;
  const target = usageTarget(text, offset, { dialect: parsed.dialect, ansiQuotes: catalog.sqlMode?.includes('ANSI_QUOTES') || catalog.sqlMode?.includes('ANSI'), lookup: catalogLookup(localCatalog(catalog)) });
  if (target && ['table', 'view', 'column'].includes(target.kind)) return target;
}

/** Only metadata and SHOW CREATE are read, even for a routine named in a CALL. */
async function objectStatement(target, query) {
  if (target.kind === 'schema' || target.kind === 'column' && target.tableKind === 'view') return;
  const context = await contextOf(query), load = object => loadSource(query, context, object);
  const text = target.kind === 'column' ? await mysqlScript({ kind: 'column', schema: target.schema, table: target.table, name: target.name }, query, load)
    : await renderDefinition(await load({ schema: target.schema, name: target.name, kind: target.kind }), query);
  if (Buffer.byteLength(text) <= 256 * 1024) return text.trimEnd();
}

function commentOf(target, catalog) {
  if (!catalog) return;
  const { kind, name, table } = target;
  let item;
  if (kind === 'function' || kind === 'procedure') {
    item = unique(catalog.routines?.filter(row => row.name === name && row.type?.toLowerCase() === kind && (!row.schema || row.schema === target.schema)));
  } else if (kind === 'table' || kind === 'column') {
    const owner = unique([...(catalog.tables ?? []), ...(catalog.views ?? [])].filter(row =>
      row.name === (table ?? name) && (!row.schema || row.schema === target.schema)));
    item = table ? unique(owner?.columns?.filter(column => column.name === name)) : owner;
  }
  if (typeof item?.comment === 'string' && item.comment.trim() && item.comment.length <= 16384) return item.comment;
}

/** What the window shows: { title, rows, contents, code? }. `source` is the name of the data source and `code` the statement, where one was read. */
function namePage(target, source, code, catalog) {
  const comment = commentOf(target, catalog);
  const part = target.kind === 'schema' ? [] : target.kind === 'column' ? [[labels[target.tableKind], target.table], ['Column', target.name]]
    : [[labels[target.kind], target.name]];
  return { title: target.name, rows: [...source ? [['Data Source', source]] : [], ...target.schema ? [['Schema', target.schema]] : [],
    ...part], contents: [], ...comment && { lines: [comment] }, ...code !== undefined && { code } };
}

module.exports = { namedObject, objectStatement, namePage, commentOf };
