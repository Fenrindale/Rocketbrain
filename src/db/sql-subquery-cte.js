'use strict';

const MAX_SQL_BYTES = 256 * 1024;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u;
const RESERVED = new Set(('AS BY CROSS DELETE EXCEPT FETCH FOR FROM GROUP HAVING INNER INSERT INTERSECT JOIN LEFT LIMIT NATURAL OFFSET ON ORDER OUTER RIGHT SELECT UNION UPDATE WHERE WITH').split(' '));
const ALIAS_END = new Set(('AS BY CROSS EXCEPT FETCH FOR GROUP HAVING INNER INTERSECT JOIN LEFT LIMIT OFFSET ON ORDER OUTER RIGHT UNION WHERE').split(' '));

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

function prepareSubqueryAsCte(sql, range) {
  if (typeof sql !== 'string' || Buffer.byteLength(sql, 'utf8') > MAX_SQL_BYTES ||
      !range || !Number.isInteger(range.start) || !Number.isInteger(range.end) ||
      range.start < 0 || range.end > sql.length || range.end < range.start) return null;
  const tokens = scan(sql);
  if (!tokens?.length || tokens[0].kind !== 'word' || tokens[0].value.toUpperCase() !== 'SELECT') return null;
  const semicolons = tokens.filter(token => token.kind === ';');
  if (semicolons.length > 1 || semicolons.length === 1 && semicolons[0] !== tokens.at(-1)) return null;
  const candidates = [];
  for (let index = 1; index < tokens.length; index++) {
    const open = tokens[index], before = tokens[index - 1];
    if (open.kind !== 'open' || open.depth !== 0 || before.kind !== 'word' ||
        !['FROM', 'JOIN'].includes(before.value.toUpperCase()) || open.closeIndex === undefined) continue;
    const close = tokens[open.closeIndex], first = tokens[index + 1];
    if (first?.kind !== 'word' || first.value.toUpperCase() !== 'SELECT' || first.depth !== 1) continue;
    let after = tokens[open.closeIndex + 1];
    if (after?.kind === 'word' && after.value.toUpperCase() === 'AS') after = tokens[open.closeIndex + 2];
    if (after?.kind !== 'word' || ALIAS_END.has(after.value.toUpperCase())) continue;
    const selected = sql.slice(range.start, range.end).trim();
    const pair = sql.slice(open.start, close.end).trim();
    const inner = sql.slice(open.end, close.start).trim();
    if (range.start === range.end ? range.start >= open.start && range.start < close.end :
        selected === pair || selected === inner) candidates.push({ open, close });
  }
  if (candidates.length !== 1) return null;
  const { open, close } = candidates[0];
  const occupied = new Set(tokens.filter(token => ['word', 'quoted'].includes(token.kind))
    .map(token => token.value.toUpperCase()));
  let suggested = 'extracted_cte', number = 2;
  while (occupied.has(suggested.toUpperCase())) suggested = 'extracted_cte_' + number++;
  return {
    suggested,
    plan(name) {
      if (typeof name !== 'string' || !IDENTIFIER.test(name) || RESERVED.has(name.toUpperCase()) ||
          occupied.has(name.toUpperCase())) throw Error('Choose a new SQL identifier of at most 64 characters.');
      const prefix = `WITH ${name} AS ${sql.slice(open.start, close.end)}\n`;
      const changes = [{ start: tokens[0].start, end: tokens[0].start, text: prefix },
        { start: open.start, end: close.end, text: name }];
      const preview = sql.slice(0, tokens[0].start) + prefix +
        sql.slice(tokens[0].start, open.start) + name + sql.slice(close.end);
      return { name, changes, preview };
    }
  };
}

module.exports = { prepareSubqueryAsCte };
