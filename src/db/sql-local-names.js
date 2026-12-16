'use strict';

// Names that only one statement knows: the name of a table in it (its alias) and the name of a query in WITH. They are followed in the
// statement alone, so this works for every database, with or without a connection.

const { parseSql, childrenOf, walk } = require('./sql-tree');
const { Names } = require('./sql-intentions');
const { sameName, writeName } = require('./sql-names');

class SqlLocalNameError extends Error {}

const lastOf = list => list[list.length - 1], touches = (token, caret) => !!token && token.start <= caret && caret <= token.end;
/** The word that says which table a column or a star belongs to. */
const qualifierOf = node => node.kind === 'star' ? lastOf(node.parts) : node.kind === 'column' ? node.parts[node.parts.length - 2] : undefined;
const isTable = node => ['table', 'derived'].includes(node.kind) || !!node.alias && node.kind !== 'select' && !node.expression;

/**
 * The local name at a place: its kind, its text and every place of it, in order. Throws when there is none, or when a word of the
 * same name can't be followed.
 */
function localName(text, caret, options = {}) {
  const { statements, open } = options.parsed ?? parseSql(text, options), statement = statements.find(item => item.tree && item.start <= caret && caret <= item.end), { tree } = statement ?? {};
  if (!tree || open) throw new SqlLocalNameError('Complete this statement before its names are changed.');
  const names = new Names(() => undefined), path = [tree];
  for (;;) { const next = childrenOf(lastOf(path)).find(child => child.start <= caret && caret <= child.end); if (!next) break; path.push(next); }
  let query, table;
  for (const node of path.toReversed()) {
    if (node.kind === 'cte' && touches(node.name, caret)) query = node;
    else if (node.kind === 'table' && touches(node.parts[0], caret)) query = names.cte(node);
    else if (isTable(node) && touches(node.alias, caret)) table = node;
    else if (touches(qualifierOf(node), caret)) { const own = names.qualifier(node)?.node; if (own?.alias) table = own; else query = own && own.kind === 'table' ? names.cte(own) : undefined; }
    if (query || table) break;
  }
  if (!query && !table) throw new SqlLocalNameError('Only the alias of a table and the name of a query in WITH can be changed here.');
  const token = query ? query.name : table.alias, places = [token], unknown = [];
  walk(tree, node => {
    if (query && node.kind === 'table' && names.cte(node) === query) places.push(node.parts[0]);
    const word = qualifierOf(node); if (!word) return;
    const own = names.qualifier(node)?.node;
    if (own && (own === table || query && !own.alias && own.kind === 'table' && names.cte(own) === query)) places.push(word); else if (!own && sameName(word.value, token.value)) unknown.push(word);
  });
  if (unknown.length) throw new SqlLocalNameError(`It isn't clear what '${token.value}' stands for in another place of this statement.`);
  return { kind: query ? 'query' : 'alias', name: token.value, places: [...new Map(places.map(({ start, end }) => [start, { start, end }])).values()].sort((a, b) => a.start - b.start), statement, names, table, query };
}
/** The edits that give a local name another one. */
function renameLocal(text, caret, next, options = {}) {
  if (typeof next !== 'string' || !next.trim() || /[\u0000-\u001f]/u.test(next)) throw new SqlLocalNameError('A name is missing.');
  const { name, places, statement } = localName(text, caret, options);
  if (next === name) return [];
  const taken = new Set();
  walk(statement.tree, node => { for (const token of [node.kind === 'cte' ? node.name : undefined, isTable(node) ? node.alias ?? (node.parts && lastOf(node.parts)) : undefined]) if (token) taken.add(token.value.toLowerCase()); });
  if (!sameName(next, name) && taken.has(next.toLowerCase())) throw new SqlLocalNameError(`'${next}' already names a table of this statement.`);
  const written = writeName(next, options.dialect);
  return places.map(({ start, end }) => ({ start, end, text: written }));
}

module.exports = { SqlLocalNameError, localName, renameLocal };
