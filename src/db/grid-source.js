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

/**
 * Where the rows of a result come from. DataGrip lets one change a result whose columns all belong to one table, shows the
 * buttons without letting one press them when there are several tables, and leaves them out when a column is an expression.
 *
 * Answers undefined, { joined: true }, or { table, schema, catalog, columns: [name in the table], checked }. `checked` is false when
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
  if (joined || known && new Set(fields.map((field, at) => JSON.stringify([field.schema ?? '', origins[at]]))).size > 1) return known ? { joined: true } : undefined;
  const name = nameAt(text, start, dialect);
  if (!name) return undefined;
  const [table, schema, catalog] = name.parts.toReversed();
  if (known) {
    // The driver looks through a view to its table; the view is what was asked for.
    if (!same(origins[0], table)) return { joined: true };
    return { table: origins[0], schema: fields[0].schema || schema, catalog, columns: fields.map(field => field.originalName || field.name), checked: true };
  }
  if (top[0].word === 'SELECT') {
    const list = text.slice(top[0].end, from.start).replace(/^\s*(?:ALL|DISTINCT)\b/iu, '').replace(/^\s*TOP\s*(?:\(\s*\d+\s*\)|\d+)(?:\s+PERCENT)?\s/iu, ' ');
    if (top.some(item => item.word === 'GROUP') || !listed(list, dialect).every(item => ownColumn(item, dialect))) return undefined;
  }
  return { table, schema, catalog, columns: fields.map(field => field.name), checked: false };
}

module.exports = { gridSource };
