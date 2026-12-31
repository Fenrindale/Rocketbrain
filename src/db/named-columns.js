'use strict';

// A data source can hold more tables than anybody wants to wait for. Its catalog has the names of all of them, and the columns of as many as
// are read at once (live/console-service.js); a table without them is marked `unread`. Its columns are read when a statement names the table.

const names = new WeakMap();
/** The unread tables of a catalog by their names in lower case. Undefined where all columns are there. */
function unreadOf(catalog) {
  if (catalog?.coverage?.columns !== 'partial') return undefined;
  let found = names.get(catalog);
  if (!found) {
    names.set(catalog, found = new Map());
    for (const table of [...catalog.tables ?? [], ...catalog.views ?? []]) if (table.unread) { const key = table.name.toLowerCase(), same = found.get(key); if (same) same.push(table.name); else found.set(key, [table.name]); }
  }
  return found;
}

/** The tables of a catalog that a text names and whose columns were not read. Any word counts, as it costs little to read one table too many. */
function unreadTables(catalog, text) {
  const unread = unreadOf(catalog), found = new Set();
  if (!unread?.size) return [];
  const take = name => { for (const table of unread.get(name.toLowerCase()) ?? []) found.add(table); };
  for (const [word] of text.matchAll(/[\p{L}_][\p{L}\p{M}\p{N}_$#@]*/gu)) take(word);
  for (const [, double, back, square] of text.matchAll(/"((?:[^"]|"")+)"|`((?:[^`]|``)+)`|\[([^\]]+)\]/gu)) take(double?.replaceAll('""', '"') ?? back?.replaceAll('``', '`') ?? square);
  return [...found];
}

/** Another catalog, with the columns that were read since: a Map of the tables with their columns, or with all of the table as MySQL has it. The one before stays as it is, as others may still read it. */
function withColumns(catalog, columns) {
  const given = table => { if (!columns.has(table.name)) return table; const { unread, ...rest } = table, own = columns.get(table.name); return Array.isArray(own) ? { ...rest, columns: own } : own; };
  const tables = catalog.tables.map(given), views = (catalog.views ?? []).map(given), isLeft = [...tables, ...views].some(table => table.unread);
  return { ...catalog, tables, views, coverage: { ...catalog.coverage, columns: isLeft ? 'partial' : 'loaded' }, complete: !isLeft && catalog.coverage.tables === 'loaded' };
}

module.exports = { unreadTables, withColumns };
