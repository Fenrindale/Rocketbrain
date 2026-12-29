'use strict';

// The editor's database commands and Table alias must agree about which
// occurrence of a table a name belongs to, including in a query inside a write.
const { parseScript, childrenOf } = require('./syntax');
const { identifierFold } = require('./sql-names');

const MAX_SQL_BYTES = 256 * 1024;
const touches = (part, offset) => part && part.start <= offset && offset <= part.end;

function objectScript(sql, { dialect, sqlMode } = {}) {
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > MAX_SQL_BYTES) return null;
  return parseScript(sql, { dialect, ansiQuotes: sqlMode?.includes('ANSI_QUOTES') || sqlMode?.includes('ANSI'),
    plainBackslash: sqlMode?.includes('NO_BACKSLASH_ESCAPES') });
}

// Driver names already have their stored spelling. Only fold identifiers from
// the SQL text on engines that distinguish quoted from unquoted names.
function objectNames(dialect, catalog = {}, includeValues = false) {
  const fold = identifierFold(dialect, catalog.naming);
  const sensitive = catalog.tableNameCaseSensitive === true && ['mysql', 'mariadb'].includes(dialect);
  const stored = (name, column = false) => {
    if (fold || sensitive && !column) return name;
    return dialect === 'sqlite' ? name.replace(/[A-Z]+/gu, part => part.toLowerCase()) : name.toLowerCase();
  };
  function key(token, column = false) {
    if (!fold) return stored(token.value, column);
    if (token.kind === 'name' || fold === 'none') return token.value;
    return fold === 'upper' ? token.value.toUpperCase() : token.value.toLowerCase();
  }
  return { key, stored, includeValues };
}

function referenceAt(parsed, offset) {
  if (!Number.isInteger(offset)) return;
  const tree = parsed?.statements.find(statement => touches(statement, offset))?.tree;
  if (!tree || !['query', 'insert', 'update', 'delete'].includes(tree.kind)) return;
  let node = tree;
  for (;;) {
    const child = childrenOf(node).find(item => touches(item, offset));
    if (!child) break;
    node = child;
  }
  if (!['table', 'name', 'column', 'star'].includes(node.kind)) return;
  const part = node.parts.find(word => touches(word, offset));
  if (part) return { tree, node, part };
}

/** A plain relation of the data source. A CTE of the same name hides it. */
function tableName(node, names, includeCte = false) {
  if (node.kind !== 'table' || node.isRemote || node.parts.length > 2 || node.parts.some(part => !['word', 'name'].includes(part.kind))) return;
  const table = node.parts.at(-1).value, schema = node.parts.at(-2)?.value;
  if (!schema && !includeCte) {
    for (let up = node.parent; up; up = up.parent) {
      if (up.with?.items?.some(item => item.kind === 'cte' && names.key(item.name) === names.key(node.parts.at(-1)))) return;
    }
  }
  return { schema, table };
}

function relations(from) {
  const todo = [...from?.items ?? []], result = [];
  while (todo.length) {
    const node = todo.pop();
    if (node.kind === 'join') todo.push(node.left, node.right);
    else if (node.kind === 'nested' && !node.alias) todo.push(node.inner);
    else result.push(node);
  }
  return result;
}

// The assignment target belongs to the table being updated, even if the FROM
// has a column of the same name. INSERT's source cannot see its destination.
function* scopesOf(node, names) {
  const assignment = node.parent?.kind === 'set-column' && node.parent.target === node;
  for (let child = node, up = node.parent; up; child = up, up = up.parent) {
    if (up.kind === 'with' || up.kind === 'derived' && !up.lateral) return;
    if (up.kind === 'select') yield relations(up.from);
    if (up.kind === 'query' && child !== up.body && up.body.kind === 'select') yield relations(up.body.from);
    if (up.kind === 'insert') {
      // DataGrip's SQLite editor also offers navigation to an existing
      // column inside a VALUES expression. An INSERT SELECT is independent.
      if (up.columns?.includes(child) || child === up.returning || assignment || names.includeValues && up.rows?.includes(child)) yield [up.target];
      return;
    }
    if (up.kind === 'update' || up.kind === 'delete') {
      const targets = relations(up.target);
      yield assignment ? targets : [...targets, ...relations(up.from ?? up.using)];
      return;
    }
  }
}

const qualifierOf = node => node.kind === 'star' ? node.parts.at(-1) :
  node.kind === 'name' || node.kind === 'column' ? node.parts.at(-2) : undefined;
const labelOf = node => node.kind === 'table' ? node.alias ?? node.parts.at(-1) :
  ['derived', 'table-function', 'nested', 'pivot'].includes(node.kind) ? node.alias : undefined;

/** Search from the inside out. A local alias also shadows an outer table. */
function ownerOf(node, database, names) {
  const qualifier = qualifierOf(node);
  if (!qualifier) return;
  const parts = node.parts.slice(0, node.parts.indexOf(qualifier));
  if (parts.length > 1) return;
  const schema = parts[0] && names.key(parts[0]), key = names.key(qualifier);
  for (const scope of scopesOf(node, names)) {
    const matches = scope.filter(item => {
      const name = labelOf(item);
      if (!name || names.key(name) !== key) return false;
      if (!schema) return true;
      if (item.alias) return false;
      const own = item.parts.at(-2);
      return own ? names.key(own) === schema : database !== undefined && names.stored(database) === schema;
    });
    if (matches.length) return matches.length === 1 ? matches[0] : undefined;
  }
}

module.exports = { objectScript, objectNames, referenceAt, tableName, scopesOf, labelOf, qualifierOf, ownerOf };
