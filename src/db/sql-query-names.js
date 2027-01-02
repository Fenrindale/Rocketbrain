'use strict';

// What a name stands for that the statement makes itself: a WITH query, a subquery behind FROM, and a column that comes through one of them
// or that several tables of FROM have. Quick Documentation of a SQL editor tells of them.
const { objectScript, objectNames, referenceAt, tableName, scopesOf, labelOf, qualifierOf } = require('./sql-object-scope');
const { childrenOf } = require('./syntax');

const MOST = 24, touches = (part, offset) => Boolean(part) && part.start <= offset && offset <= part.end;

/** The WITH query a table of FROM names, if one is in sight of it. */
function commonOf(node, names) {
  if (node.kind !== 'table' || node.parts.length !== 1) return undefined;
  const key = names.key(node.parts[0]);
  for (let up = node.parent; up; up = up.parent) {
    const found = up.with?.items?.find(item => item.kind === 'cte' && names.key(item.name) === key);
    if (found) return found;
  }
  return undefined;
}

/** The relations of FROM as they stand in the text. scopesOf gives them from the end. */
const scopes = function* (node, names) { for (const scope of scopesOf(node, names)) yield [...scope].reverse(); };

/** The WITH query or the subquery named at a place, as { name, text }. */
function queryAliasAt(parsed, offset, catalog = {}) {
  if (!parsed || !Number.isInteger(offset)) return undefined;
  const names = objectNames(parsed.dialect, catalog), page = (token, node) => ({ name: token.value, text: parsed.text.slice(node.start, node.end) });
  let node = parsed.statements.find(statement => touches(statement, offset))?.tree; if (!node) return undefined;
  for (let child; (child = childrenOf(node).find(item => touches(item, offset)));) node = child;
  if (node.kind === 'cte') return touches(node.name, offset) ? page(node.name, node) : undefined;
  if (node.kind === 'derived') return touches(node.alias, offset) ? page(node.alias, node) : undefined;
  const ref = referenceAt(parsed, offset); if (!ref) return undefined;
  if (ref.node.kind === 'table') { const found = commonOf(ref.node, names); return found && page(found.name, found); }
  // The name before the dot of a column.
  if (qualifierOf(ref.node) !== ref.part || ref.node.parts.length > 2) return undefined;
  for (const scope of scopes(ref.node, names)) {
    const owners = scope.filter(item => labelOf(item) && names.key(labelOf(item)) === names.key(ref.part)); if (!owners.length) continue;
    if (owners.length > 1) return undefined;
    if (owners[0].kind === 'derived') return page(owners[0].alias, owners[0]);
    const found = owners[0].alias ? undefined : commonOf(owners[0], names); return found && page(found.name, found);
  }
  return undefined;
}

/**
 * The column of the data source behind a name that catalogObjectAt leaves open, as { kind: 'column', table, column, isView }. Of several tables
 * with such a column the first one of FROM has it. Nothing is guessed: with a table in front that was not read there is no answer.
 */
function queryColumnAt(parsed, offset, catalog) {
  const ref = catalog && referenceAt(parsed, offset); if (!ref || !['name', 'column'].includes(ref.node.kind) || ref.node.parts.at(-1) !== ref.part) return undefined;
  const names = objectNames(parsed.dialect, catalog);
  // Each answers the column, null where it is known that there is none, and undefined where nobody knows.
  function inRelation(item, key, depth) {
    if (depth > MOST) return undefined;
    if (item.kind === 'derived') return inQuery(item.query, item.columns, key, depth);
    if (item.kind !== 'table') return undefined;
    const common = commonOf(item, names); if (common) return inQuery(common.query, common.columns, key, depth);
    const name = tableName(item, names), own = name?.schema === undefined || catalog.database !== undefined && names.stored(catalog.database) === names.key(item.parts.at(-2)); if (!name || !own) return undefined;
    const same = row => names.stored(row.name) === names.key(item.parts.at(-1)), tables = (catalog.tables ?? []).filter(same), views = (catalog.views ?? []).filter(same), row = tables[0] ?? views[0];
    if (tables.length + views.length !== 1 || !row.columns?.length) return undefined;
    const found = row.columns.filter(column => names.stored(column.name, true) === key);
    return found.length === 1 ? { kind: 'column', table: row.name, column: found[0].name, isView: !tables.length || row.kind === 'view' } : found.length ? undefined : null;
  }
  function inQuery(query, columns, key, depth) {
    let body = query?.body; for (let i = 0; body && body.kind !== 'select'; i++) { if (i > MOST) return undefined; body = body.kind === 'union' ? body.left : body.kind === 'group' ? body.query?.body : undefined; }
    if (!body) return undefined;
    const items = body.items ?? [];
    if (columns?.length) {
      const at = columns.findIndex(column => names.key(column, true) === key); if (at < 0) return null;
      return items.slice(0, at + 1).some(item => item.expression?.kind === 'star') ? undefined : items[at] && behind(items[at].expression, depth + 1);
    }
    for (const { alias, expression } of items) {
      if (expression?.kind === 'star') {
        const own = qualifierOf(expression), list = [...scopes(expression, names)][0] ?? [], chosen = own ? list.filter(item => labelOf(item) && names.key(labelOf(item)) === names.key(own)) : list;
        if (!chosen.length) return undefined;
        for (const item of chosen) { const found = inRelation(item, key, depth + 1); if (found !== null) return found; }
        continue;
      }
      const label = alias ?? (['name', 'column'].includes(expression?.kind) ? expression.parts.at(-1) : undefined);
      if (label && names.key(label, true) === key) return behind(expression, depth + 1);
    }
    return null;
  }
  function behind(node, depth) {
    if (depth > MOST || !['name', 'column'].includes(node?.kind) || node.parts.length > 2) return undefined;
    const key = names.key(node.parts.at(-1), true), own = qualifierOf(node);
    for (const scope of scopes(node, names)) {
      const list = own ? scope.filter(item => labelOf(item) && names.key(labelOf(item)) === names.key(own)) : scope;
      if (own && list.length > 1) return undefined;
      for (const item of list) { const found = inRelation(item, key, depth); if (found !== null) return found; if (own) return undefined; }
    }
    return undefined;
  }
  return behind(ref.node, 0) ?? undefined;
}

/** The window of a WITH query or a subquery: its name, and its text as it stands in the editor. */
function aliasPage(text, offset, catalog = {}) {
  const found = queryAliasAt(objectScript(text, catalog), offset, catalog);
  return found && { title: found.name, heading: ['alias', found.name], rows: [], contents: [], code: found.text };
}

module.exports = { aliasPage, queryAliasAt, queryColumnAt };
