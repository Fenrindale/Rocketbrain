'use strict';

// Related Symbol in SQL: what a table, a view or a column of the data source has to do with others, by its foreign keys.

const tablesOf = catalog => (catalog?.tables ?? []).filter(table => table.kind !== 'view');
const named = (list, name) => list.find(item => item.name === name) ?? list.find(item => item.name?.toLowerCase() === name?.toLowerCase());
const columnsOf = key => key.columns.map(column => typeof column === 'string' ? column : column.name);
const isNamed = key => Boolean(key.name) && !/^\d+$/u.test(key.name);

/**
 * Where a name can lead: [{ label, detail, icon, object, constraint }], the keys first and what the name itself stands for last. `target` is what usageTarget of sql-usages.js says
 * of it, and `object` is of the same form. `constraint` is the name to look for in the definition of the object.
 */
function relatedSymbols(catalog, target) {
  if (!target || !['table', 'view', 'column'].includes(target.kind)) return [];
  const { kind, name, schema, table, tableKind } = target, tables = tablesOf(catalog), own = { kind, name, schema, ...(table && { table, tableKind }) }, home = catalog?.schema ?? catalog?.database, isHere = other => other == null || home == null || other === home;
  const keyRow = (owner, key) => ({ ...isNamed(key) ? { label: key.name, detail: `(${owner.name})`, constraint: key.name } : { label: `${owner.name} (${columnsOf(key).join(', ')})`, detail: '' }, icon: 'key', object: { kind: 'column', name: columnsOf(key)[0], schema, table: owner.name, tableKind: 'table' } });
  const rows = [];
  // A table of another schema has keys that nobody read.
  if (kind === 'table' && isHere(schema)) { const meant = named(tables, name); if (meant) for (const owner of tables) for (const key of owner.foreignKeys ?? []) if (isHere(key.referencedSchema) && named([meant], key.referencedTable)) rows.push(keyRow(owner, key)); }
  if (kind === 'column' && tableKind !== 'view' && isHere(schema)) {
    const owner = named(tables, table); for (const key of owner?.foreignKeys ?? []) {
      const at = key.columns.findIndex(column => named([typeof column === 'string' ? { name: column } : column], name)); if (at < 0) continue; rows.push(keyRow(owner, key));
      const referenced = key.columns[at].referencedColumn ?? key.referencedColumns?.[at] ?? named(tables, key.referencedTable)?.columns?.find(column => column.primaryKey)?.name;
      if (referenced) rows.push({ label: referenced, detail: `(${key.referencedTable})`, icon: 'symbol-field', object: { kind: 'column', name: referenced, schema: key.referencedSchema ?? schema, table: key.referencedTable, tableKind: 'table' } });
    }
  }
  rows.push({ label: name, detail: table ? `(${table})` : schema ? `(${schema})` : '', icon: kind === 'column' ? 'symbol-field' : kind === 'view' ? 'open-preview' : 'table', object: own }); return rows;
}

/** Where a constraint stands in the definition of its table: { start, end }, or undefined where it has no name there. */
function constraintIn(text, name) {
  if (!name) return undefined; const escaped = name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), found = new RegExp(`\\bconstraint\\s+["\`[]?(${escaped})["\`\\]]?(?=\\s)`, 'iu').exec(text);
  if (!found) return undefined; const start = found.index + found[0].lastIndexOf(found[1]); return { start, end: start + found[1].length };
}

module.exports = { constraintIn, relatedSymbols };
