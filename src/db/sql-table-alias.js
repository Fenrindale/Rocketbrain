'use strict';

// Refactor | Extract/Introduce | Table alias... as DataGrip 2026.3 does it in a query (docs/desktop-04680-table-alias.md): a table of a
// FROM without an alias gets one, the first letter of its name, and the qualifiers that name the table name the alias instead.
// The alias is then written in place in all those places. DataGrip offers it only at a table that its data source knows.
const { walk } = require('./syntax');
const { objectScript, objectNames, referenceAt, tableName, scopesOf, labelOf, qualifierOf, ownerOf } = require('./sql-object-scope');

/** The alias DataGrip wrote: the first letter of the table, or with a number after it when another alias of the statement has it. */
function aliasFor(table, taken) {
  const first = (/[\p{L}_]/u.exec(table)?.[0] ?? 't').toLowerCase();
  if (!taken.has(first)) return first;
  for (let number = 2; ; number++) if (!taken.has(`${first}${number}`)) return `${first}${number}`;
}

/**
 * What Table alias... changes with the caret at offset, or null when the caret is not on a table of a FROM that has no alias.
 * isTable({ schema, table }) says whether the data source knows the table; without it nothing is offered, as in a file of no data source.
 * @returns {{ alias: string, edits: { start: number, end: number, text: string }[], names: [number, number][], primary: number } | null}
 */
function prepareTableAlias(sql, offset, options = {}) {
  const { isTable, database, parsed = objectScript(sql, options) } = options;
  if (typeof isTable !== 'function' || parsed?.text !== sql) return null;
  const ref = referenceAt(parsed, offset);
  if (!ref) return null;
  const rules = objectNames(parsed.dialect, options.catalog), { key } = rules;
  const { tree, node: item, part } = ref, name = tableName(item, rules);
  if (!name || item.alias || item.parts.at(-1) !== part || item.end !== part.end) return null;
  // DELETE FROM and UPDATE ... FROM are not a SELECT's FROM.
  let from = item.parent;
  while (from?.kind === 'join' || from?.kind === 'nested' && !from.alias) from = from.parent;
  if (from?.kind !== 'from' || from.parent?.kind !== 'select') return null;
  const group = scopesOf(item, rules).next().value;
  if (!group?.includes(item) || group.some(other => other !== item && labelOf(other) && key(labelOf(other)) === key(part))) return null;
  if (!isTable(name)) return null;

  // Resolve repeated references to this table once per query and schema.
  // A long SELECT can mention the same table in thousands of expressions.
  const taken = new Set(), places = [], owners = new Map();
  let unsafe = false;
  walk(tree, node => {
    if (unsafe) return false;
    const label = labelOf(node);
    if (node !== item && label) taken.add(key(label).toLowerCase());
    const qualifier = qualifierOf(node);
    if (!qualifier || key(qualifier) !== key(part)) return;
    let scope = node.parent;
    while (scope && scope.kind !== 'select' && scope.kind !== 'query') scope = scope.parent;
    if (!scope) return;
    const first = node.parts[0], schema = first === qualifier ? '' : key(first);
    if (node.parts.indexOf(qualifier) > 1 || schema && !name.schema && !database) { unsafe = true; return false; }
    if (!owners.has(scope)) owners.set(scope, new Map());
    const own = owners.get(scope);
    if (!own.has(schema)) own.set(schema, ownerOf(node, database, rules));
    if (own.get(schema) === item) {
      // Never remove a comment embedded in the reference as a side effect.
      if (first !== qualifier && !/^\s*\.\s*$/u.test(sql.slice(first.end, qualifier.start))) unsafe = true;
      places.push([first.start, qualifier.end]);
    }
  });
  if (unsafe) return null;
  const alias = aliasFor(name.table, taken), after = part.end;
  const edits = [{ start: after, end: after, text: ` ${alias}` }, ...places.map(([start, end]) => ({ start, end, text: alias }))].sort((a, b) => a.start - b.start);
  // The places of the alias in the changed text, in the order of the text.
  const names = [];
  let moved = 0;
  for (const edit of edits) {
    const start = edit.start + moved + (edit.start === after && edit.end === after ? 1 : 0);
    names.push([start, start + alias.length]);
    moved += edit.text.length - (edit.end - edit.start);
  }
  const primary = edits.findIndex(edit => edit.start === after && edit.end === after);
  return { alias, edits, names, primary };
}

module.exports = { aliasFor, prepareTableAlias };
