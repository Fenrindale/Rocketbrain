'use strict';

const { objectScript, objectNames, referenceAt, tableName, scopesOf, qualifierOf, ownerOf } = require('./sql-object-scope');

/**
 * The table, view or column named by the caret in the file's own catalog.
 * @returns {{ kind: 'table' | 'view' | 'column', schema?: string, table: string, column?: string } | null}
 */
function catalogObjectAt(sql, offset, catalog, parsed = catalog && objectScript(sql, catalog)) {
  if (!catalog || parsed?.text !== sql) return null;
  return resolve(referenceAt(parsed, offset), catalog, parsed.dialect);
}

// Only for the SQLite editor's object commands. Complete a missing tail in
// memory so the parser can identify the target already typed by the user.
// The synthetic part cannot be selected, executed or used in a source edit.
function draftReference(parsed, offset) {
  const statement = parsed.statements.find(s => !s.tree && s.start <= offset && offset <= s.end);
  if (!statement || statement.end - statement.start > 4096) return;
  const { start, end, from, to } = statement, { tokens } = parsed;
  const command = tokens[from].upper, last = tokens[to - 1], previous = tokens[to - 2];
  let tail;
  if (command === 'UPDATE') {
    if (last.upper === 'SET') tail = ' _ = NULL';
    else if (last.value === '=') tail = ' NULL';
    else if (last.value === '(' && previous?.value === '=') tail = 'NULL)';
    else if (to - from === 2 || to - from === 4 && tokens[from + 2].value === '.') tail = ' SET _ = NULL';
  } else if (command === 'DELETE' && last.upper === 'WHERE') tail = ' 1';
  else if (command === 'INSERT' && ['(', ','].includes(last.value)) tail = ' _) DEFAULT VALUES';
  if (!tail) return;
  const filled = objectScript(parsed.text.slice(start, end) + tail, { dialect: parsed.dialect });
  const ref = referenceAt(filled, offset - start);
  if (!ref || ref.part.end > end - start) return;
  if (ref.node.kind === 'table' && (ref.node === ref.tree.target || ref.tree.target?.items?.includes(ref.node))) return ref;
  if (ref.tree.columns?.includes(ref.node) || ref.tree.sets?.some(set => set.target === ref.node)) return ref;
}

/** The editor can navigate to an object even where a source edit would be unsafe. */
function editorObjectAt(sql, offset, catalog, parsed = catalog && objectScript(sql, catalog)) {
  if (!catalog || parsed?.text !== sql) return null;
  const sqlite = parsed.dialect === 'sqlite';
  const ref = referenceAt(parsed, offset) ?? (sqlite && draftReference(parsed, offset));
  return resolve(ref, catalog, parsed.dialect, sqlite);
}

function resolve(ref, catalog, dialect, sqliteEditor = false) {
  if (!ref) return null;
  const { node, part } = ref, names = objectNames(dialect, catalog, sqliteEditor);
  // A query can refer to many relations in a large catalog. Index the catalog
  // only if a second lookup is needed. Ambiguous case variants stay unresolved.
  let looked = false, byName;
  function find(table) {
    if (!looked) {
      looked = true;
      const matches = row => names.stored(row.name) === table;
      const tables = catalog.tables?.filter(matches) ?? [], views = catalog.views?.filter(matches) ?? [];
      if (tables.length + views.length !== 1) return;
      return { row: tables[0] ?? views[0], kind: tables.length ? 'table' : 'view' };
    }
    if (!byName) {
      byName = new Map();
      for (const [kind, rows] of [['table', catalog.tables], ['view', catalog.views]]) for (const row of rows ?? []) {
        const key = names.stored(row.name);
        byName.set(key, byName.has(key) ? undefined : { row, kind });
      }
    }
    return byName.get(table);
  }
  function lookup(item, includeCte = false) {
    const name = tableName(item, names, includeCte);
    if (!name || name.schema !== undefined && catalog.database !== undefined && names.stored(catalog.database) !== names.key(item.parts.at(-2))) return;
    const found = find(names.key(item.parts.at(-1)));
    if (!found) return;
    return { row: found.row, object: { kind: found.kind, ...name.schema === undefined ? {} : { schema: catalog.database ?? name.schema }, table: found.row.name } };
  }
  if (node.kind === 'table') {
    if (part !== node.parts.at(-1)) return null;
    const found = lookup(node);
    if (found) return found.object;
    // F4 and Modify on a CTE reference can open a same-named SQLite table.
    // Shift+F6 still belongs to the CTE, and its columns belong to the query.
    const hidden = sqliteEditor && !node.alias && lookup(node, true);
    return hidden?.object?.kind === 'table' ? { ...hidden.object, local: true } : null;
  }

  const wanted = names.key(part, true);
  const columnOf = ({ row, object }) => {
    // In SQLite the editor offers Modify View on the view itself. Its output
    // columns are not table columns that Modify Column can change.
    if (dialect === 'sqlite' && object.kind === 'view') return null;
    const columns = row.columns?.filter(column => names.stored(column.name, true) === wanted);
    return columns?.length === 1 ? { ...object, kind: 'column', column: columns[0].name } : null;
  };
  const qualifier = qualifierOf(node);
  if (qualifier) {
    const owner = ownerOf(node, catalog.database, names), found = owner && lookup(owner);
    if (!found) return null;
    if (qualifier === part) return owner.alias ? null : found.object;
    return node.kind !== 'star' && node.parts.at(-1) === part ? columnOf(found) : null;
  }
  // A missing or unread inner relation could own this column. Never guess
  // that an outer UPDATE or DELETE owns it instead.
  for (const scope of scopesOf(node, names)) {
    const sources = scope.map(item => lookup(item));
    if (sources.some(source => !source?.row.columns?.length || dialect === 'sqlite' && source.object.kind === 'view')) return null;
    const owners = sources.map(columnOf).filter(Boolean);
    if (owners.length === 1) return owners[0];
    if (owners.length > 1) {
      // Both sides of a self-join may identify the same physical column.
      return sqliteEditor && owners.every(owner => owner.table === owners[0].table) ? owners[0] : null;
    }
  }
  return null;
}

module.exports = { catalogObjectAt, editorObjectAt };
