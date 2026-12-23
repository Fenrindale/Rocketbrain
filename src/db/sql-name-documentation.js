'use strict';

const { LIMITS } = require('./sql-tree');
const { catalogLookup, usageTarget } = require('./sql-usages');
const { contextOf, loadSource } = require('./object-source');
const { renderDefinition, mysqlScript } = require('./managed-table-definition');

// Quick Documentation of a table, a view or a column that SQL of a MySQL or MariaDB data source names. The window has the form of the one
// for a name of a SQLite file (docs/desktop-04430-editor-documentation.md): where the object is, and below it the statement that makes it,
// as the DDL editor writes it.

/** The table, the view or the column the name at a place of a text stands for, by what the data source holds: usageTarget of ./sql-usages. A name the text makes itself, such as an alias, has no window. */
function namedObject(text, offset, catalog) {
  if (typeof text !== 'string' || !Number.isInteger(offset) || offset < 0 || offset > text.length || !catalog || Buffer.byteLength(text) > LIMITS.bytes) return undefined;
  const target = usageTarget(text, offset, { dialect: catalog.dialect ?? 'mysql', ansiQuotes: catalog.sqlMode?.includes?.('ANSI_QUOTES') === true, lookup: catalogLookup(catalog) });
  return target && ['table', 'view', 'column'].includes(target.kind) ? target : undefined;
}

/** The statement of an object, read with `query` on its server: a table or a view as the DDL editor shows it, and a column of a table as the statement that adds it. The server keeps none for a column of a view. */
async function objectStatement(target, query) {
  if (target.kind === 'column' && target.tableKind === 'view') return undefined;
  const context = await contextOf(query), load = object => loadSource(query, context, object);
  const text = target.kind === 'column' ? await mysqlScript({ kind: 'column', schema: target.schema, table: target.table, name: target.name }, query, load)
    : await renderDefinition(await load({ schema: target.schema, name: target.name, kind: target.kind }), query);
  return text.trimEnd();
}

/** What the window shows: { title, rows, contents, code? }. `source` is the name of the data source and `code` the statement, where one was read. */
function namePage(target, source, code) {
  const owner = kind => kind === 'view' ? 'View' : 'Table';
  return { title: target.name, rows: [...source ? [['Data Source', source]] : [], ...target.schema ? [['Schema', target.schema]] : [],
    ...target.kind === 'column' ? [[owner(target.tableKind), target.table], ['Column', target.name]] : [[owner(target.kind), target.name]]], contents: [], ...code !== undefined && { code } };
}

module.exports = { namedObject, objectStatement, namePage };
