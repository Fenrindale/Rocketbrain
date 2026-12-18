'use strict';

// Refactor | Subquery as CTE as DataGrip 2026.3 does it (docs/desktop-03580-subquery-as-cte.md). The parenthesized
// SELECT at the caret becomes a common table expression of the query that holds it: "with <name> as (<subquery>)" goes
// before that query's SELECT, or after its last CTE when it already has a WITH, and the subquery with its alias gives way
// to the name. The name is the alias, or the initials of the subquery's tables and columns. The editor then lets the name
// be typed over in every place that names it, the alias qualifiers included.
const MAX_SQL_BYTES = 256 * 1024;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_$]{0,63}$/u;
// Words that follow an expression without naming it.
const NOT_ALIAS = new Set(('AND AS ASC BY CROSS DESC ELSE END EXCEPT FETCH FOR FROM FULL GROUP HAVING IN INNER INTERSECT IS ' +
  'JOIN LATERAL LEFT LIKE LIMIT MINUS NATURAL NOT OFFSET ON OR ORDER OUTER QUALIFY RETURNING RIGHT SELECT SET STRAIGHT_JOIN ' +
  'THEN UNION USING WHEN WHERE WINDOW WITH').split(' '));
const CLAUSES = new Set('SELECT FROM JOIN WHERE ON HAVING GROUP ORDER LIMIT USING SET VALUES INTO WINDOW QUALIFY RETURNING'.split(' '));
const FROM_END = new Set('WHERE GROUP HAVING ORDER LIMIT OFFSET FETCH UNION EXCEPT INTERSECT MINUS WINDOW FOR QUALIFY'.split(' '));
const JOINS = new Set('JOIN INNER LEFT RIGHT FULL CROSS OUTER NATURAL STRAIGHT_JOIN LATERAL'.split(' '));
const upper = token => token?.kind === 'word' ? token.value.toUpperCase() : '';
const named = token => token?.kind === 'word' || token?.kind === 'quoted';

function scan(sql) {
  const tokens = [], stack = [];
  let depth = 0;
  for (let at = 0; at < sql.length;) {
    const start = at, char = sql[at], next = sql[at + 1];
    if (/\s/u.test(char)) { at++; continue; }
    if (char === '#' || char === '-' && next === '-') {
      const end = sql.indexOf('\n', at + (char === '#' ? 1 : 2));
      at = end < 0 ? sql.length : end + 1;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = sql.indexOf('*/', at + 2);
      if (end < 0) return null;
      at = end + 2;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      at++;
      let closed = false, value = '';
      while (at < sql.length) {
        const current = sql[at++];
        if (current === char) {
          if (sql[at] === char) { value += char; at++; continue; }
          closed = true; break;
        }
        if (current === '\\' && at < sql.length) { value += sql[at++]; continue; }
        value += current;
      }
      if (!closed) return null;
      tokens.push({ kind: char === "'" ? 'literal' : 'quoted', value, start, end: at, depth });
      continue;
    }
    if (/[A-Za-z_]/u.test(char)) {
      at++;
      while (at < sql.length && /[A-Za-z0-9_$]/u.test(sql[at])) at++;
      tokens.push({ kind: 'word', value: sql.slice(start, at), start, end: at, depth });
      continue;
    }
    if (char === '(') {
      if (depth >= 32) return null;
      tokens.push({ kind: 'open', start, end: ++at, depth });
      stack.push(tokens.length - 1); depth++;
      continue;
    }
    if (char === ')') {
      if (!stack.length) return null;
      depth--; tokens.push({ kind: 'close', start, end: ++at, depth });
      tokens[stack.pop()].closeIndex = tokens.length - 1;
      continue;
    }
    tokens.push({ kind: char, start, end: ++at, depth });
    if (tokens.length > 50000) return null;
  }
  return stack.length ? null : tokens;
}

// The words of a name, split at underscores and where a small letter meets a capital: big_box_items, crateItems.
const words = name => String(name).split('_').flatMap(part => part.split(/(?<=[a-z0-9])(?=[A-Z])/u)).filter(Boolean);
const initials = names => names.flatMap(words).map(word => word[0]).join('');

// Splits the tokens of one level at its commas.
function split(tokens, depth) {
  const parts = [[]];
  for (const token of tokens) {
    if (token.kind === ',' && token.depth === depth) parts.push([]);
    else parts.at(-1).push(token);
  }
  return parts.filter(part => part.length);
}

// A name the reference a.b.c ends with, when the tokens are only such a reference.
function referenceName(tokens) {
  if (!tokens.length || tokens.length % 2 === 0) return null;
  for (let at = 0; at < tokens.length; at++) {
    if (at % 2 ? tokens[at].kind !== '.' : !named(tokens[at])) return null;
  }
  return tokens.at(-1).value;
}

// What a select item is called: its alias, the last part of a reference, or the function it calls. A literal or any
// other expression has no name.
function itemName(tokens) {
  const last = tokens.at(-1), before = tokens.at(-2);
  if (tokens.length >= 2 && named(last) && upper(before) === 'AS') return last.value;
  const reference = referenceName(tokens);
  if (reference !== null) return reference;
  if (tokens.length >= 2 && named(last) && before.kind !== '.' && !NOT_ALIAS.has(upper(last))) return last.value;
  if (tokens[0].kind === 'word' && tokens[1]?.kind === 'open') return tokens[0].value;
  return null;
}

// The name DataGrip gives a subquery without an alias: for one result column the initials of each FROM item (its alias
// when it has one) and then of the column; for several columns the initials of the columns.
function suggestedName(tokens, open, close) {
  const depth = tokens[open].depth + 1, inner = tokens.slice(open + 1, close);
  const level = inner.filter(token => token.depth === depth);
  const end = level.findIndex((token, index) => index > 0 && (FROM_END.has(upper(token)) || upper(token) === 'FROM'));
  const from = level.findIndex(token => upper(token) === 'FROM');
  let start = 1;
  while (['DISTINCT', 'ALL'].includes(upper(level[start]))) start++;
  const selectEnd = end < 0 ? level.length : end, selectFrom = level[start], selectTo = level[selectEnd];
  const selectTokens = inner.filter(token => token.start >= (selectFrom?.start ?? Infinity) && (!selectTo || token.start < selectTo.start));
  const columns = split(selectTokens, depth).map(itemName);
  if (columns.length !== 1) return initials(columns.filter(Boolean));
  const tables = [];
  if (from >= 0) {
    const stop = level.slice(from + 1).find(token => FROM_END.has(upper(token)));
    const fromTokens = inner.filter(token => token.start > level[from].start && (!stop || token.start < stop.start));
    let item = [];
    const finish = () => {
      if (!item.length) return;
      const first = item[0];
      let at = 1, name = null;
      if (named(first)) {
        while (item[at]?.kind === '.' && named(item[at + 1])) at += 2;
        name = item[at - 1].value;
      } else if (first.kind === 'open') at = item.indexOf(tokens[first.closeIndex]) + 1;
      if (upper(item[at]) === 'AS') at++;
      const alias = item[at];
      if (named(alias) && !NOT_ALIAS.has(upper(alias)) && !['ON', 'USING'].includes(upper(alias))) name = alias.value;
      if (name) tables.push(name);
      item = [];
    };
    for (const token of fromTokens) {
      if (token.depth === depth && (token.kind === ',' || JOINS.has(upper(token)))) { finish(); continue; }
      if (token.depth === depth && ['ON', 'USING'].includes(upper(token))) { finish(); item = [null]; continue; }
      if (item[0] === null) continue;
      item.push(token);
    }
    if (item[0] !== null) finish();
  }
  return initials([...tables, ...columns.filter(Boolean)]);
}

// The parenthesized SELECT at the caret, the innermost when they nest; a selection has to lie within it.
function subqueryAt(tokens, range) {
  let found = -1;
  tokens.forEach((token, index) => {
    if (token.kind !== 'open' || token.closeIndex === undefined || upper(tokens[index + 1]) !== 'SELECT') return;
    const close = tokens[token.closeIndex];
    const inside = range.start === range.end ? token.start <= range.start && range.start < close.end
      : token.start <= range.start && range.end <= close.end;
    if (inside && (found < 0 || token.start > tokens[found].start)) found = index;
  });
  return found;
}

// The SELECT or WITH that starts the query holding the subquery: after the nearest enclosing parenthesis that opens a
// query, or at the start of the statement. Other statements are left alone.
function queryStart(tokens, open) {
  const close = tokens[open].closeIndex;
  for (let at = open - 1; at >= 0; at--) {
    const token = tokens[at];
    if (token.kind === ';' && token.depth === 0) break;
    if (token.kind === 'open' && token.closeIndex > close && ['SELECT', 'WITH'].includes(upper(tokens[at + 1]))) {
      return { index: at + 1, end: tokens[token.closeIndex].start };
    }
  }
  let first = open;
  while (first > 0 && !(tokens[first - 1].kind === ';' && tokens[first - 1].depth === 0)) first--;
  if (!['SELECT', 'WITH'].includes(upper(tokens[first]))) return null;
  const semicolon = tokens.slice(open).find(token => token.kind === ';' && token.depth === 0);
  return { index: first, end: semicolon ? semicolon.start : Infinity };
}

// Where a new CTE goes after the CTEs of a WITH: the end of the last one.
function cteListEnd(tokens, withIndex) {
  let at = withIndex + 1;
  if (upper(tokens[at]) === 'RECURSIVE') at++;
  for (;;) {
    if (!named(tokens[at])) return null;
    at++;
    if (tokens[at]?.kind === 'open') at = tokens[at].closeIndex + 1;
    if (upper(tokens[at]) !== 'AS') return null;
    at++;
    if (upper(tokens[at]) === 'NOT') at++;
    if (upper(tokens[at]) === 'MATERIALIZED') at++;
    if (tokens[at]?.kind !== 'open' || tokens[at].closeIndex === undefined) return null;
    const end = tokens[tokens[at].closeIndex].end;
    at = tokens[at].closeIndex + 1;
    if (tokens[at]?.kind !== ',') return end;
    at++;
  }
}

function prepareSubqueryAsCte(sql, range, { keywordCase } = {}) {
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > MAX_SQL_BYTES ||
      !range || !Number.isInteger(range.start) || !Number.isInteger(range.end) ||
      range.start < 0 || range.end > sql.length || range.end < range.start) return null;
  const tokens = scan(sql);
  if (!tokens?.length) return null;
  const open = subqueryAt(tokens, range);
  if (open < 0) return null;
  const close = tokens[open].closeIndex, query = queryStart(tokens, open);
  if (!query) return null;
  const opening = tokens[open], closing = tokens[close], before = tokens[open - 1];
  let clause = '';
  for (let at = open - 1; at >= 0 && tokens[at].depth >= opening.depth; at--) {
    if (tokens[at].depth === opening.depth && (CLAUSES.has(upper(tokens[at])) || JOINS.has(upper(tokens[at])))) { clause = upper(tokens[at]); break; }
  }
  const table = ['FROM', 'JOIN', 'LATERAL'].includes(upper(before)) || before?.kind === ',' && (clause === 'FROM' || JOINS.has(clause));
  let alias = null, start = opening.start, end = closing.end;
  if (upper(before) === 'EXISTS') {
    start = tokens[open + 1].start; end = tokens[close - 1].end;
  } else if (upper(before) !== 'IN') {
    const after = tokens[close + 1];
    if (upper(after) === 'AS' && named(tokens[close + 2])) alias = tokens[close + 2];
    else if (named(after) && !NOT_ALIAS.has(upper(after)) && !JOINS.has(upper(after)) && (table || clause === 'SELECT')) alias = after;
    if (alias) end = alias.end;
  }
  let name = alias ? sql.slice(alias.start, alias.end) : suggestedName(tokens, open, close);
  // A subquery whose tables and columns give no letters: a name of Rocketbrain's own, as DataGrip's was not recorded.
  if (!IDENTIFIER.test(name) && !alias) name = 'cte';
  // The qualifiers that named the alias now name the CTE.
  const qualifiers = alias ? tokens.filter((token, index) => named(token) && tokens[index + 1]?.kind === '.' &&
    token.start >= tokens[query.index].start && token.end <= query.end && (token.end <= opening.start || token.start >= closing.end) &&
    (alias.kind === 'quoted' || token.kind === 'quoted' ? token.value === alias.value : token.value.toUpperCase() === alias.value.toUpperCase()))
    .map(token => ({ start: token.start, end: token.end })) : [];
  const [withWord, asWord] = keywordCase === 'upper' ? ['WITH', 'AS'] : ['with', 'as'];
  const subquery = sql.slice(opening.start, closing.end), first = tokens[query.index];
  let insertAt, lead, tail;
  if (upper(first) === 'WITH') {
    insertAt = cteListEnd(tokens, query.index);
    if (insertAt === null) return null;
    [lead, tail] = [', ', ` ${asWord} ${subquery}`];
  } else [insertAt, lead, tail] = [first.start, `${withWord} `, ` ${asWord} ${subquery}\n`];
  const last = Math.max(end, ...qualifiers.map(item => item.end));
  // The text from the new CTE to the last place that names it, as parts: text, and the places of the name.
  function segments() {
    const places = [...qualifiers, { start, end }].sort((a, b) => a.start - b.start);
    const result = [{ text: lead }, { name: true }, { text: tail }];
    let at = insertAt;
    for (const place of places) {
      result.push({ text: sql.slice(at, place.start) }, { name: true });
      at = place.end;
    }
    result.push({ text: sql.slice(at, last) });
    return result.filter(part => part.name || part.text);
  }
  return {
    name, start: insertAt, end: last, segments,
    plan(chosen) {
      if (typeof chosen !== 'string' || !IDENTIFIER.test(chosen) || NOT_ALIAS.has(chosen.toUpperCase())) {
        throw Error('Choose an SQL identifier of at most 64 characters.');
      }
      const text = segments().map(part => part.name ? chosen : part.text).join('');
      return { name: chosen, changes: [{ start: insertAt, end: last, text }],
        preview: sql.slice(0, insertAt) + text + sql.slice(last) };
    }
  };
}

// The tokens and word sets are shared with Inline… (sql-inline.js), which reads the same SQL.
module.exports = { prepareSubqueryAsCte, scanSql: scan, NOT_ALIAS, FROM_END, JOINS };
