'use strict';

// Refactor | Extract/Introduce | Table alias... as DataGrip 2026.3 does it in a query (docs/desktop-04680-table-alias.md): a table of a
// FROM without an alias gets one, the first letter of its name, and the qualifiers that name the table name the alias instead.
// The alias is then written in place in all those places. DataGrip offers it only at a table that its data source knows.
const { scanSql } = require('./sql-subquery-cte');
const { fromItems } = require('./sql-inline');

const MAX_SQL_BYTES = 256 * 1024;
const upper = token => token?.kind === 'word' ? token.value.toUpperCase() : '';
const named = token => token?.kind === 'word' || token?.kind === 'quoted';
const key = token => String(token.value).toLowerCase();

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
function prepareTableAlias(sql, offset, { isTable } = {}) {
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > MAX_SQL_BYTES || !Number.isInteger(offset) || typeof isTable !== 'function') return null;
  const tokens = scanSql(sql);
  if (!tokens) return null;
  const at = tokens.findIndex(token => named(token) && token.start <= offset && offset <= token.end);
  if (at < 0) return null;
  const statement = { start: at, end: at };
  while (statement.start > 0 && !(tokens[statement.start - 1].kind === ';' && tokens[statement.start - 1].depth === 0)) statement.start--;
  while (statement.end < tokens.length - 1 && !(tokens[statement.end + 1].kind === ';' && tokens[statement.end + 1].depth === 0)) statement.end++;
  if (!['SELECT', 'WITH'].includes(upper(tokens[statement.start]))) return null;
  const items = fromItems(tokens, statement);
  const item = items.find(candidate => candidate.kind === 'table' && candidate.nameStart <= at && at <= candidate.nameEnd);
  if (!item || item.aliasIndex >= 0) return null;
  const name = tokens[item.nameEnd], schema = item.nameEnd - item.nameStart >= 2 ? tokens[item.nameEnd - 2] : undefined;
  // A CTE of the statement is not a table of the data source.
  const isCte = tokens.some((token, index) => index >= statement.start && index <= statement.end && named(token) && key(token) === key(name) &&
    upper(tokens[index + 1]) === 'AS' && tokens[index + 2]?.kind === 'open' && (index === statement.start + 1 || tokens[index - 1].kind === ',' || upper(tokens[index - 1]) === 'WITH' || upper(tokens[index - 1]) === 'RECURSIVE'));
  if (isCte || !isTable({ schema: schema?.value, table: name.value })) return null;
  // Another table of the same name in that FROM leaves its qualifiers unclear.
  if (item.group.some(other => other !== item && other.kind === 'table' && other.aliasIndex < 0 && key(tokens[other.nameEnd]) === key(name))) return null;
  const taken = new Set(items.flatMap(other => other.aliasIndex >= 0 ? [key(tokens[other.aliasIndex])] : other.kind === 'table' && other !== item ? [key(tokens[other.nameEnd])] : []));
  const alias = aliasFor(name.value, taken);
  const within = (index, scope) => scope.start <= index && index <= scope.end;
  // Queries inside this one that have a table or an alias of the same name keep their own qualifiers.
  const hidden = items.filter(other => other.scope !== item.scope && within(other.scope.start, item.scope) &&
    (other.aliasIndex >= 0 ? key(tokens[other.aliasIndex]) === key(name) : other.kind === 'table' && key(tokens[other.nameEnd]) === key(name))).map(other => other.scope);
  const places = [];
  for (let index = item.scope.start; index <= item.scope.end; index++) {
    if (index >= item.nameStart && index <= item.nameEnd || hidden.some(range => within(index, range)) || tokens[index - 1]?.kind === '.') continue;
    // crate.id, and main.crate.id when the table is written with its schema.
    if (named(tokens[index]) && key(tokens[index]) === key(name) && tokens[index + 1]?.kind === '.') places.push([tokens[index].start, tokens[index].end]);
    else if (schema && named(tokens[index]) && key(tokens[index]) === key(schema) && tokens[index + 1]?.kind === '.' && named(tokens[index + 2]) &&
      key(tokens[index + 2]) === key(name) && tokens[index + 3]?.kind === '.') { places.push([tokens[index].start, tokens[index + 2].end]); index += 2; }
  }
  const after = tokens[item.nameEnd].end;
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
