'use strict';

const { driverText, lexemeAt, words } = require('./sql-lexis');

const SETS = new Set(['UNION', 'INTERSECT', 'EXCEPT', 'MINUS']), ENDS = new Set(['WHERE', 'GROUP', 'HAVING', 'WINDOW', 'ORDER', 'LIMIT', 'OFFSET', 'FETCH', 'FOR', ...SETS]);
const NAME = /[\p{L}\p{N}_$#@]/u;
const same = (left, right) => String(left).toLowerCase() === String(right).toLowerCase();

/** A chain of names at `at`, as in "main"."crate", with its end. */
function nameAt(text, at, dialect) {
  const parts = [];
  for (;;) {
    while (/\s/u.test(text[at] ?? '')) at++;
    const quoted = lexemeAt(text, at, dialect);
    if (quoted?.kind === 'quote' && text[at] !== "'") {
      const close = text[quoted.end - 1];
      parts.push(text.slice(at + 1, quoted.end - 1).replaceAll(close + close, close)); at = quoted.end;
    } else {
      const from = at;
      while (NAME.test(text[at] ?? '')) at++;
      if (at === from) return undefined;
      parts.push(text.slice(from, at));
    }
    let next = at;
    while (/\s/u.test(text[next] ?? '')) next++;
    if (text[next] !== '.') return { parts, end: at };
    at = next + 1;
  }
}

/** The parts of a text between commas outside parentheses, quotes and comments. */
function listed(text, dialect) {
  const parts = [];
  let depth = 0, part = '';
  for (let i = 0; i < text.length; i++) {
    const skip = lexemeAt(text, i, dialect);
    if (skip) { part += skip.kind === 'comment' ? ' ' : text.slice(i, skip.end); i = skip.end - 1; continue; }
    if (text[i] === '(') depth++; else if (text[i] === ')') depth--;
    if (text[i] === ',' && !depth) { parts.push(part); part = ''; } else part += text[i];
  }
  return [...parts, part].map(item => item.trim());
}

/** Whether an item of the select list is a column under its own name, or every column. */
function ownColumn(item, dialect) {
  const star = /^(?:(.*?)\s*\.\s*)?\*$/su.exec(item);
  if (star) return star[1] === undefined || nameAt(star[1], 0, dialect)?.end === star[1].length;
  const name = nameAt(item, 0, dialect);
  if (!name) return false;
  const rest = item.slice(name.end).trim();
  if (!rest) return true;
  const alias = nameAt(rest.replace(/^as\s/iu, ''), 0, dialect);
  return Boolean(alias) && alias.parts.length === 1 && same(alias.parts[0], name.parts.at(-1));
}

const isStar = item => item.endsWith('*');
/** The select list without the words before its first column. */
function bareList(list, dialect) {
  const on = /^\s*DISTINCT\s+ON\s*(?=\()/iu.exec(list);
  if (!on) return list.replace(/^\s*(?:ALL|DISTINCT)\b/iu, '').replace(/^\s*TOP\s*(?:\(\s*\d+\s*\)|\d+)(?:\s+PERCENT)?\s/iu, ' ');
  for (let at = on[0].length, depth = 0; at < list.length; at++) {
    const skip = lexemeAt(list, at, dialect);
    if (skip) { at = skip.end - 1; continue; }
    if (list[at] === '(') depth++; else if (list[at] === ')' && !--depth) return list.slice(at + 1);
  }
  return list;
}
// These give the name in the table as well as the one the result shows (test/grid-alias.test.js). Those of PostgreSQL and Derby give the other name of
// a column for both, and another column of the table may have it: in `select shelf_id as id` the id is no key.
const TELLS = new Set(['sqlite', 'h2', 'hsqldb']), LOWER = new Set(['postgresql', 'cockroach', 'redshift', 'greenplum']);
const tells = (fields, dialect) => TELLS.has(dialect) || fields.every(field => field.jdbcType === undefined);
// Their names may be written in any case, and the driver gives the one of the table.
const ANY_CASE = new Set(['mysql', 'mariadb', 'duckdb', 'sqlserver']);
/** The name a column has in its table, as the statement says it, or as `said` writes the same one. */
function statedName(item, said, dialect) {
  const name = nameAt(item, 0, dialect);
  if (!name || !plainColumn(item, dialect)) return undefined;
  const last = name.parts.at(-1), isQuoted = !NAME.test(item.slice(0, name.end).trimEnd().at(-1));
  return isQuoted ? last : LOWER.has(dialect) ? last.toLowerCase() : !ANY_CASE.has(dialect) ? last.toUpperCase() : same(last, said) ? said : last;
}
/** The names of the columns in their tables, or nothing where a doubt is left. */
function ownNames(list, fields, dialect) {
  const said = field => field.originalName || field.name;
  if (tells(fields, dialect)) return fields.map(said);
  const items = listed(bareList(list, dialect), dialect), first = items.findIndex(isStar), last = items.findLastIndex(isStar), behind = items.length - 1 - last;
  if (first < 0 ? items.length !== fields.length : fields.length < first + behind) return undefined;
  // What stands between two stars has no certain place.
  if (items.slice(Math.max(first, 0), Math.max(last, 0)).some(item => !isStar(item) && !ownColumn(item, dialect))) return undefined;
  const names = fields.map((field, at) => {
    const item = first < 0 || at < first ? items[at] : at >= fields.length - behind ? items[items.length - fields.length + at] : undefined;
    return item === undefined ? said(field) : statedName(item, said(field), dialect);
  });
  return names.every(name => name !== undefined) ? names : undefined;
}

// The words that may stand behind the table of a join, where otherwise its other name stands.
const BEHIND = new Set(['ON', 'USING', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'NATURAL', 'OUTER', 'STRAIGHT_JOIN', 'ASOF', 'ANTI', 'SEMI', 'POSITIONAL']);

/** The tables of a FROM clause, and nothing when one of them is more than a name. */
function plainTables(relations, dialect) {
  const found = [];
  for (const relation of relations) {
    const joins = words(relation, dialect).filter(item => item.depth === 0 && item.word === 'JOIN' && item.sign !== '.');
    for (const start of [0, ...joins.map(item => item.end)]) {
      const name = nameAt(relation, start, dialect), rest = name && relation.slice(name.end).trimStart();
      if (!name || rest.startsWith('(')) return undefined;
      const other = nameAt(rest.replace(/^as\b\s*/iu, ''), 0, dialect)?.parts, [table, schema, catalog] = name.parts.toReversed();
      found.push({ table, schema, catalog, alias: other?.length === 1 && !BEHIND.has(other[0].toUpperCase()) ? other[0] : undefined });
    }
  }
  return found;
}
/** Whether an item of the select list is a column, under its own or another name, or every column. */
function plainColumn(item, dialect) {
  if (item.endsWith('*')) return ownColumn(item, dialect);
  const name = nameAt(item, 0, dialect), rest = name && item.slice(name.end).trim().replace(/^as\b\s*/iu, ''), other = rest && nameAt(rest, 0, dialect);
  return Boolean(name) && (!rest || other?.parts.length === 1 && other.end === rest.length);
}
/**
 * The tables of a join with their columns in the result, as far as the statement leaves no doubt which row of which table a value is from:
 * { parts: [{ table, schema, columns: [{ at, name }] }], others: the tables without a column }, or { why }.
 */
function joinParts({ columns, fields }, { list, relations, top, dialect }) {
  const often = columns.find((name, at) => columns.findIndex(other => same(other, name)) !== at);
  if (often !== undefined) return { why: `Two columns of this result are named ${often}. Give one of them another name to change its rows.` };
  if (/^\s*DISTINCT\b/iu.test(list) || top.some(item => item.word === 'GROUP')) return { why: 'This query puts several rows into one, so they cannot be changed here.' };
  const tables = plainTables(relations, dialect);
  const names = ownNames(list, fields, dialect);
  if (!tables || !names || !listed(bareList(list, dialect), dialect).every(item => plainColumn(item, dialect))) return { why: 'Only a join of plain tables with plain columns can be changed here.' };
  const twice = tables.find((item, at) => tables.some((other, place) => place !== at && (same(other.table, item.table) || other.alias !== undefined && same(other.alias, item.table))));
  if (twice) return { why: `${twice.table} is in this query more than once, so it is not sure which row a value came from.` };
  const parts = [];
  for (const [at, field] of fields.entries()) {
    const origin = field.originalTable || field.table, table = tables.find(item => same(item.table, origin));
    // The driver looked through a view or a synonym.
    if (!table) return { why: 'The rows of this query do not come from its tables directly, so they cannot be changed here.' };
    let part = parts.find(item => item.own === table);
    if (!part) parts.push(part = { own: table, table: origin, schema: field.schema || table.schema, catalog: table.catalog, columns: [] });
    part.columns.push({ at, name: names[at] });
  }
  return { parts: parts.map(({ own, ...part }) => part), others: tables.filter(table => !parts.some(part => part.own === table)).map(({ alias, ...table }) => table) };
}

/**
 * Where the rows of a result come from. DataGrip lets one change a result whose columns all belong to one table, shows the
 * buttons without letting one press them when there are several tables, and leaves them out when a column is an expression.
 *
 * Answers undefined, { joined: true } with what joinParts says of a join, or { table, schema, catalog, columns: [name in the table], checked }. `checked` is false when
 * the driver did not say where the columns come from; the caller compares them with the columns of the table.
 */
function gridSource(result, sql, dialect) {
  const fields = result?.columns?.length ? result.fields : undefined;
  if (!fields?.length) return undefined;
  const text = driverText(sql, dialect), all = words(text, dialect), top = all.filter(item => item.depth === 0);
  const from = top.find(item => item.word === 'FROM');
  if (!['SELECT', 'TABLE'].includes(top[0]?.word) || top[0].word === 'SELECT' && !from || top.some(item => SETS.has(item.word) || item.word === 'INTO')) return undefined;
  const origins = fields.map(field => field.originalTable || field.table || ''), known = origins.some(Boolean);
  if (known && !origins.every(Boolean)) return undefined;
  const start = from?.end ?? top[0].end, end = top.find(item => item.start > start && ENDS.has(item.word))?.start ?? text.length;
  const relations = listed(text.slice(start, end), dialect), joined = relations.length > 1 || top.some(item => item.start >= start && item.start < end && item.word === 'JOIN');
  if (joined || known && new Set(fields.map((field, at) => JSON.stringify([field.schema ?? '', origins[at]]))).size > 1) return !known ? undefined :
    { joined: true, ...(joined && top[0].word === 'SELECT' && joinParts(result, { list: text.slice(top[0].end, from.start), relations, top, dialect })) };
  const name = nameAt(text, start, dialect);
  if (!name) return undefined;
  const [table, schema, catalog] = name.parts.toReversed();
  if (known) {
    // The driver looks through a view to its table; the view is what was asked for.
    if (!same(origins[0], table)) return { joined: true };
    const names = top[0].word === 'SELECT' ? ownNames(text.slice(top[0].end, from.start), fields, dialect) : fields.map(field => field.originalName || field.name);
    return names ? { table: origins[0], schema: fields[0].schema || schema, catalog, columns: names, checked: true } : { joined: true };
  }
  if (top[0].word === 'SELECT') {
    const list = bareList(text.slice(top[0].end, from.start), dialect);
    if (top.some(item => item.word === 'GROUP') || !listed(list, dialect).every(item => ownColumn(item, dialect))) return undefined;
  }
  return { table, schema, catalog, columns: fields.map(field => field.name), checked: false };
}

module.exports = { gridSource };
