'use strict';

// Refactor | Inline… as DataGrip 2026.3 does it in a query (docs/desktop-03600-sql-inline.md). At an alias of a table the
// alias goes and its qualifiers name the table. At a CTE that is used once, its WITH entry goes and the place that used it
// gets the subquery, under the alias it had there; a CTE that only picks columns of one table is merged into a query
// that reads nothing else.
const { scanSql, NOT_ALIAS, FROM_END, JOINS } = require('./sql-subquery-cte');

const MAX_SQL_BYTES = 256 * 1024;
const upper = token => token?.kind === 'word' ? token.value.toUpperCase() : '';
const named = token => token?.kind === 'word' || token?.kind === 'quoted';
const key = token => String(token.value).toLowerCase();

// The tokens of the query that holds index: inside the parenthesis around it, or the whole statement.
function scopeOf(tokens, index, statement) {
  const depth = tokens[index].depth;
  if (depth === 0) return statement;
  for (let at = index - 1; at >= statement.start; at--) {
    const token = tokens[at];
    if (token.kind === 'open' && token.depth === depth - 1 && token.closeIndex > index) return { start: at + 1, end: token.closeIndex - 1 };
  }
  return statement;
}

// What one FROM item is: a table with its alias, a parenthesized subquery, or something else.
function describe(tokens, list) {
  const item = { kind: 'other', nameStart: -1, nameEnd: -1, aliasIndex: -1 };
  let at = 0;
  if (named(tokens[list[0]])) {
    while (tokens[list[at + 1]]?.kind === '.' && named(tokens[list[at + 2]])) at += 2;
    item.nameStart = list[0]; item.nameEnd = list[at]; at++;
    item.kind = tokens[list[at]]?.kind === 'open' ? 'call' : 'table';
  } else if (tokens[list[0]].kind === 'open') { item.kind = 'subquery'; at = 2; }
  if (upper(tokens[list[at]]) === 'AS') at++;
  const alias = tokens[list[at]];
  if (named(alias) && !NOT_ALIAS.has(upper(alias))) { item.aliasIndex = list[at]; at++; }
  if (at < list.length && item.kind === 'table') item.kind = 'other';
  return item;
}

// The FROM items of every query of the statement, each with the query it belongs to and the other items of its FROM.
function fromItems(tokens, statement) {
  const items = [];
  for (let from = statement.start; from <= statement.end; from++) {
    if (upper(tokens[from]) !== 'FROM') continue;
    const depth = tokens[from].depth, scope = scopeOf(tokens, from, statement), group = [];
    let list = [], skipping = false;
    const finish = () => { if (list.length) group.push(describe(tokens, list)); list = []; };
    for (let at = from + 1; at <= scope.end; at++) {
      const token = tokens[at];
      if (token.depth < depth || token.kind === ';') break;
      if (token.depth > depth) continue;
      const word = upper(token);
      if (FROM_END.has(word)) break;
      if (token.kind === ',' || JOINS.has(word)) { finish(); skipping = false; continue; }
      if (word === 'ON' || word === 'USING') { finish(); skipping = true; continue; }
      if (!skipping) list.push(at);
    }
    finish();
    for (const item of group) items.push(Object.assign(item, { scope, group }));
  }
  return items;
}

// The WITH lists of the statement: each CTE with its name, its parentheses and the end of the query it serves.
function withLists(tokens, statement) {
  const lists = [];
  for (let at = statement.start; at <= statement.end; at++) {
    if (upper(tokens[at]) !== 'WITH' || at !== statement.start && tokens[at - 1].kind !== 'open') continue;
    const list = { withIndex: at, defs: [], scopeEnd: at === statement.start ? statement.end : tokens[at - 1].closeIndex - 1 };
    let next = at + 1;
    if (upper(tokens[next]) === 'RECURSIVE') { list.recursive = true; next++; }
    for (;;) {
      if (!named(tokens[next])) return null;
      const def = { nameIndex: next, list };
      next++;
      if (tokens[next]?.kind === 'open') { def.columns = true; next = tokens[next].closeIndex + 1; }
      if (upper(tokens[next]) !== 'AS') return null;
      next++;
      if (upper(tokens[next]) === 'NOT') next++;
      if (upper(tokens[next]) === 'MATERIALIZED') next++;
      if (tokens[next]?.kind !== 'open') return null;
      def.open = next; def.close = tokens[next].closeIndex; next = def.close + 1;
      list.defs.push(def);
      if (tokens[next]?.kind !== ',') break;
      next++;
    }
    list.queryIndex = next;
    lists.push(list);
  }
  return lists;
}

// A CTE that only picks plain columns, or all of them, from one table: select id, label from crate.
function plainBody(tokens, def) {
  const inner = tokens.slice(def.open + 1, def.close);
  if (upper(inner[0]) !== 'SELECT' || inner.some(token => token.depth !== tokens[def.open].depth + 1)) return null;
  let at = 1;
  for (;;) {
    if (!named(inner[at]) && inner[at]?.kind !== '*' || NOT_ALIAS.has(upper(inner[at]))) return null;
    at++;
    if (inner[at]?.kind !== ',') break;
    at++;
  }
  if (upper(inner[at]) !== 'FROM' || !named(inner[at + 1])) return null;
  const tableStart = at + 1;
  at++;
  while (inner[at + 1]?.kind === '.' && named(inner[at + 2])) at += 2;
  return at === inner.length - 1 ? { start: inner[tableStart].start, end: inner[at].end } : null;
}

/**
 * What Inline… changes with the caret at offset, or null when nothing there can be inlined.
 * @returns {{ kind: 'alias' | 'cte', name: string, changes: { start: number, end: number, text: string }[] } | null}
 */
function prepareInline(sql, offset) {
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > MAX_SQL_BYTES || !Number.isInteger(offset)) return null;
  const tokens = scanSql(sql);
  if (!tokens) return null;
  const at = tokens.findIndex(token => named(token) && token.start <= offset && offset <= token.end);
  if (at < 0) return null;
  const statement = { start: at, end: at };
  while (statement.start > 0 && !(tokens[statement.start - 1].kind === ';' && tokens[statement.start - 1].depth === 0)) statement.start--;
  while (statement.end < tokens.length - 1 && !(tokens[statement.end + 1].kind === ';' && tokens[statement.end + 1].depth === 0)) statement.end++;
  if (!['SELECT', 'WITH'].includes(upper(tokens[statement.start]))) return null;
  const items = fromItems(tokens, statement), lists = withLists(tokens, statement);
  if (!lists) return null;
  const defs = lists.flatMap(list => list.defs);
  const within = (index, scope) => scope.start <= index && index <= scope.end;
  // The CTE a name at index stands for: the nearest one before it that serves the query it is in.
  const cteAt = (index, name) => defs.filter(def => key(tokens[def.nameIndex]) === key(name) && def.close < index && index <= def.list.scopeEnd)
    .sort((a, b) => b.nameIndex - a.nameIndex)[0];
  const isCte = item => item.kind === 'table' && item.nameStart === item.nameEnd && Boolean(cteAt(item.nameStart, tokens[item.nameStart]));
  const qualifier = index => named(tokens[index]) && tokens[index + 1]?.kind === '.' && tokens[index - 1]?.kind !== '.';
  // The qualifiers name. in scope, leaving out the queries inside it that give the same name to something of their own.
  const qualifiers = (name, scope, owner) => {
    const hidden = items.filter(item => item.scope !== scope && within(item.scope.start, scope) && item.scope !== owner.scope &&
      (item.aliasIndex >= 0 ? key(tokens[item.aliasIndex]) === key(name) : item.nameEnd >= 0 && key(tokens[item.nameEnd]) === key(name))).map(item => item.scope);
    const found = [];
    for (let index = scope.start; index <= scope.end; index++) {
      if (qualifier(index) && key(tokens[index]) === key(name) && !hidden.some(range => within(index, range))) found.push(index);
    }
    return found;
  };
  const token = tokens[at];
  const inlineAlias = item => {
    const table = sql.slice(tokens[item.nameStart].start, tokens[item.nameEnd].end);
    if (item.group.some(other => other !== item && other.nameEnd >= 0 && key(tokens[other.nameEnd]) === key(tokens[item.nameEnd]))) return null;
    const alias = tokens[item.aliasIndex];
    const changes = [{ start: tokens[item.nameEnd].end, end: alias.end, text: '' },
      ...qualifiers(alias, item.scope, item).map(index => ({ start: tokens[index].start, end: tokens[index].end, text: table }))];
    return { kind: 'alias', name: alias.value, changes: changes.sort((a, b) => a.start - b.start) };
  };
  const inlineCte = def => {
    if (!def || def.columns) return null;
    const name = tokens[def.nameIndex], { list } = def;
    const uses = items.filter(item => isCte(item) && cteAt(item.nameStart, tokens[item.nameStart]) === def);
    if (uses.length !== 1 || items.some(item => item.nameEnd >= 0 && def.open < item.nameEnd && item.nameEnd < def.close &&
      key(tokens[item.nameEnd]) === key(name))) return null;
    const [use] = uses, place = tokens[use.nameStart], index = list.defs.indexOf(def);
    const changes = [list.defs.length === 1 ? { start: tokens[list.withIndex].start, end: tokens[list.queryIndex].start, text: '' }
      : index === 0 ? { start: name.start, end: tokens[list.defs[1].nameIndex].start, text: '' }
        : { start: tokens[def.nameIndex - 1].start, end: tokens[def.close].end, text: '' }];
    const table = use.aliasIndex < 0 && use.group.length === 1 ? plainBody(tokens, def) : null;
    const marks = qualifiers(name, use.scope, use);
    if (table) {
      changes.push({ start: place.start, end: place.end, text: sql.slice(table.start, table.end) },
        ...marks.map(index => ({ start: tokens[index].start, end: tokens[index + 1].end, text: '' })));
    } else {
      const body = sql.slice(tokens[def.open].end, tokens[def.close].start);
      changes.push({ start: place.start, end: place.end, text: `(${body})${use.aliasIndex < 0 ? ` ${name.value}` : ''}` });
      if (use.aliasIndex >= 0) changes.push(...marks.map(index => ({ start: tokens[index].start, end: tokens[index].end, text: tokens[use.aliasIndex].value })));
    }
    return { kind: 'cte', name: name.value, changes: changes.sort((a, b) => a.start - b.start) };
  };

  const defined = defs.find(def => def.nameIndex === at);
  if (defined) return inlineCte(defined);
  const aliased = items.find(item => item.aliasIndex === at);
  if (aliased) return aliased.kind === 'table' && !isCte(aliased) ? inlineAlias(aliased) : null;
  const used = items.find(item => item.kind === 'table' && item.nameStart === at && item.nameEnd === at);
  if (used) return isCte(used) ? inlineCte(cteAt(at, token)) : null;
  if (!qualifier(at)) return null;
  const owners = items.filter(item => within(at, item.scope)).sort((a, b) => b.scope.start - a.scope.start);
  const owner = owners.find(item => item.aliasIndex >= 0 ? key(tokens[item.aliasIndex]) === key(token)
    : item.kind === 'table' && key(tokens[item.nameEnd]) === key(token));
  if (owner?.aliasIndex >= 0) return owner.kind === 'table' && !isCte(owner) ? inlineAlias(owner) : null;
  if (owner && !isCte(owner)) return null;
  const def = cteAt(at, token);
  return def ? inlineCte(def) : null;
}

module.exports = { prepareInline, fromItems };
