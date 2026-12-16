'use strict';

// What differs between the SQL dialects before any grammar: quotes, comments, and where a statement with a body ends.
const TRAITS = Object.freeze({
  mysql: { backslash: true, backtick: true, hash: true, dashSpace: true },
  mariadb: { backslash: true, backtick: true, hash: true, dashSpace: true },
  sqlite: { backtick: true, bracket: true },
  duckdb: { dollar: true, escapeString: true },
  postgresql: { dollar: true, escapeString: true, nestedComment: true },
  cockroach: { dollar: true, escapeString: true, nestedComment: true },
  sqlserver: { bracket: true, nestedComment: true, batch: true },
  oracle: { alternativeQuote: true, programs: true, slash: true },
  clickhouse: { backslash: true, backtick: true },
  h2: { dollar: true },
  hsqldb: {},
  derby: {},
  firebird: { alternativeQuote: true },
  generic: {}
});
const traitsOf = dialect => TRAITS[dialect] ?? TRAITS.generic;
const wordPart = /[A-Za-z0-9_$]/u;
const CLOSERS = { '[': ']', '(': ')', '{': '}', '<': '>' };

/** The comment or quoted text that starts at `i`, as { kind, end, closed }, or undefined. `end` is the offset after it. */
function lexemeAt(text, i, dialect) {
  const traits = traitsOf(dialect), c = text[i], next = text[i + 1];
  const until = (kind, mark, from) => { const at = text.indexOf(mark, from); return at < 0 ? { kind, end: text.length, closed: false } : { kind, end: at + mark.length, closed: true }; };
  const line = () => { const at = text.indexOf('\n', i); return { kind: 'comment', end: at < 0 ? text.length : at, closed: true }; };
  if (c === '-' && next === '-' && (!traits.dashSpace || /\s/u.test(text[i + 2] ?? ' '))) return line();
  if (c === '#' && traits.hash) return line();
  if (c === '/' && next === '*') {
    if (!traits.nestedComment) return until('comment', '*/', i + 2);
    let depth = 1;
    for (let at = i + 2; at < text.length; at++) {
      if (text[at] === '/' && text[at + 1] === '*') { depth++; at++; }
      else if (text[at] === '*' && text[at + 1] === '/') { at++; if (!--depth) return { kind: 'comment', end: at + 1, closed: true }; }
    }
    return { kind: 'comment', end: text.length, closed: false };
  }
  if (c === '$' && traits.dollar && !wordPart.test(text[i - 1] ?? '')) {
    const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/u.exec(text.slice(i, i + 66))?.[0];
    if (tag) return until('quote', tag, i + tag.length);
  }
  if (c === "'" && traits.alternativeQuote && /[qQ]/u.test(text[i - 1] ?? '') && (!wordPart.test(text[i - 2] ?? '') || /[nN]/u.test(text[i - 2]) && !wordPart.test(text[i - 3] ?? '')) && next && !/\s/u.test(next)) {
    return until('quote', (CLOSERS[next] ?? next) + "'", i + 2);
  }
  if (c === "'" || c === '"' || c === '`' && traits.backtick || c === '[' && traits.bracket) {
    const close = c === '[' ? ']' : c;
    const escaped = traits.backslash && c !== '`' || c === "'" && traits.escapeString && /[eE]/u.test(text[i - 1] ?? '') && !wordPart.test(text[i - 2] ?? '');
    for (let at = i + 1; at < text.length; at++) {
      if (escaped && text[at] === '\\') { at++; continue; }
      if (text[at] !== close) continue;
      if (text[at + 1] === close) { at++; continue; }
      return { kind: 'quote', end: at + 1, closed: true };
    }
    return { kind: 'quote', end: text.length, closed: false };
  }
  return undefined;
}

/** Follows the words of one statement and tells whether a semicolon ends it. */
function createBody(dialect) {
  const traits = traitsOf(dialect);
  let words = [], depth = 0, seen = false, last = '', program = false, pack = false;
  return {
    word(value) {
      const word = value.toUpperCase(), before = last;
      last = word;
      if (words.length < 9) words.push(word);
      const first = words[0], head = first === 'CREATE' || first === 'ALTER' || first === 'RECREATE';
      if (words.length < 9 || !program) {
        if (head && ['PROCEDURE', 'PROC', 'FUNCTION', 'TRIGGER', 'PACKAGE', 'EVENT'].includes(word) && words.length < 9) { program = true; pack ||= word === 'PACKAGE'; if (pack && !seen) { depth = 1; seen = true; } }
        if (traits.programs && (word === 'BODY' && before === 'TYPE')) { program = pack = seen = true; depth = 1; }
        if (traits.programs && words.length === 1 && (word === 'DECLARE' || word === 'BEGIN')) program = true;
      }
      const blocks = program || traits.batch;
      if (!blocks) return;
      // END IF, END LOOP and their like close what was never counted.
      if (before === 'END' && ['IF', 'LOOP', 'WHILE', 'REPEAT', 'FOR'].includes(word)) { depth++; return; }
      if (before === 'END' && word === 'CASE') return;
      if (before === 'BEGIN' && ['TRAN', 'TRANSACTION', 'DISTRIBUTED'].includes(word)) { depth--; return; }
      if (word === 'BEGIN' || word === 'CASE') { depth++; if (word === 'BEGIN') seen = true; }
      else if (word === 'END') depth = Math.max(0, depth - 1);
    },
    /** Between a program's head and its body Oracle ends declarations with semicolons of their own. */
    open() { return depth > 0 || Boolean(program && !seen && traits.programs) || Boolean(program && traits.batch); },
    isProgram: () => program,
    reset() { words = []; depth = 0; seen = program = pack = false; last = ''; }
  };
}

/** A line of its own that ends a batch: GO in SQL Server, / in Oracle. Returns the offset after it, or 0. */
function batchEnd(text, i, dialect) {
  const traits = traitsOf(dialect);
  if (!traits.batch && !traits.slash || i > 0 && text[i - 1] !== '\n') return 0;
  const found = (traits.batch ? /^[ \t]*GO(?:[ \t]+\d+)?[ \t]*(?:\r?\n|$)/iu : /^[ \t]*\/[ \t]*(?:\r?\n|$)/u).exec(text.slice(i, i + 200));
  return found ? i + found[0].length : 0;
}

/** The text a driver takes: no closing semicolon, but for a program, whose own END needs it. */
function driverText(sql, dialect) {
  const body = createBody(dialect);
  let end = 0, word = '';
  const close = () => { if (word) { body.word(word); word = ''; } };
  for (let i = 0; i < sql.length; i++) {
    const skip = lexemeAt(sql, i, dialect);
    if (skip) { close(); if (skip.kind === 'quote') end = skip.end; i = skip.end - 1; continue; }
    if (wordPart.test(sql[i])) { word += sql[i]; end = i + 1; continue; }
    close();
    if (!/\s|﻿/u.test(sql[i])) end = i + 1;
  }
  close();
  const code = sql.slice(0, end);
  return body.isProgram() && traitsOf(dialect).programs ? code : code.replace(/(?:\s*;)+$/u, '');
}

/** The words, quoted names and signs outside comments, for checks that need no grammar. */
function words(sql, dialect) {
  const found = [];
  let depth = 0;
  for (let i = 0; i < sql.length; i++) {
    const skip = lexemeAt(sql, i, dialect);
    if (skip) { i = skip.end - 1; continue; }
    const c = sql[i];
    if (c === '(') depth++; else if (c === ')') depth--;
    else if (/[A-Za-z_]/u.test(c)) { let end = i + 1; while (end < sql.length && wordPart.test(sql[end])) end++; found.push({ word: sql.slice(i, end).toUpperCase(), depth, start: i, end }); i = end - 1; }
    else if (/\d/u.test(c)) { while (i + 1 < sql.length && wordPart.test(sql[i + 1])) i++; }
  }
  return found;
}

/** UPDATE and DELETE outside parentheses, and whether a WHERE follows: what Unsafe query warns about. */
function unfilteredChange(sql, dialect) {
  const top = words(sql, dialect).filter(item => item.depth === 0);
  const command = top[0]?.word === 'WITH' ? top.slice(1).find(item => ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(item.word)) : top[0];
  if (!command || !['UPDATE', 'DELETE'].includes(command.word)) return undefined;
  const after = top.filter(item => item.start > command.start);
  return { command: command.word, start: command.start, end: command.end, hasWhere: after.some(item => item.word === 'WHERE'), hasLimit: after.some(item => item.word === 'LIMIT') };
}

/** The placeholders of a statement: `?`, `:name` and `${name}` are asked for, as DataGrip does. */
function parameters(sql, dialect) {
  const found = [];
  let positional = 0;
  for (let i = 0; i < sql.length; i++) {
    const skip = lexemeAt(sql, i, dialect);
    if (skip) { i = skip.end - 1; continue; }
    const c = sql[i], next = sql[i + 1] ?? '';
    if (c === ':' && next === ':') { i++; continue; }
    if (c === ':' && /[A-Za-z_]/u.test(next) && !wordPart.test(sql[i - 1] ?? '')) {
      let end = i + 2; while (end < sql.length && /[A-Za-z0-9_]/u.test(sql[end])) end++;
      found.push({ kind: 'named', key: sql.slice(i + 1, end), start: i, end }); i = end - 1;
    } else if (c === '?' && !/[?|&]/u.test(next) && sql[i - 1] !== '?') found.push({ kind: 'positional', key: String(++positional), start: i, end: i + 1 });
  }
  return found;
}

const EDGES = new Set(['SELECT', 'DISTINCT', 'FROM', 'WHERE', 'AND', 'OR', 'ON', 'USING', 'HAVING', 'BY', 'ORDER', 'GROUP', 'LIMIT', 'OFFSET', 'FETCH', 'SET', 'VALUES', 'WHEN', 'THEN', 'ELSE', 'END',
  'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'UNION', 'INTERSECT', 'EXCEPT', 'RETURNING', 'INTO', 'CALL', 'WITH', 'AS']);
/** The expression a placeholder stands in, with _ in its place, as in `label = _`. Empty where it stands alone. */
function parameterContext(sql, at, dialect) {
  let from = 0, to = sql.length;
  for (let i = 0; i < sql.length; i++) {
    const skip = lexemeAt(sql, i, dialect);
    if (skip) { if (skip.kind === 'comment') { if (skip.end <= at.start) from = skip.end; else if (i >= at.end) to = Math.min(to, i); } i = skip.end - 1; continue; }
    if (!'(),;'.includes(sql[i])) continue;
    if (i < at.start) from = i + 1; else if (i >= at.end) to = Math.min(to, i);
  }
  for (const item of words(sql, dialect)) if (EDGES.has(item.word)) {
    if (item.end <= at.start) from = Math.max(from, item.end); else if (item.start >= at.end) to = Math.min(to, item.start);
  }
  const context = (sql.slice(from, at.start) + '_' + sql.slice(at.end, to)).replace(/\s+/gu, ' ').trim();
  return context === '_' ? '' : context.slice(0, 80);
}

/** What a console has to know of a statement that it sends as its user wrote it. Its server alone judges it. */
function describeStatement(sql, dialect) {
  const all = words(sql, dialect), first = all[0]?.word ?? '', scope = unfilteredChange(sql, dialect);
  const reads = ['SELECT', 'WITH', 'TABLE', 'VALUES', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN'].includes(first) &&
    !all.some(item => ['INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'OUTFILE', 'DUMPFILE'].includes(item.word));
  return { sql, first, mayWrite: !reads, ...(scope && !scope.hasWhere && { unboundedDml: scope }) };
}

/** Whether a statement gives rows and changes nothing, so that it can be run once more. REPLACE(…) and INSERT(…) are functions there. */
function readsRows(sql, dialect) {
  const all = words(sql, dialect), writes = ({ word, end }, at) => ['OUTFILE', 'DUMPFILE'].includes(word) ||
    ['INSERT', 'UPDATE', 'DELETE', 'REPLACE', 'MERGE'].includes(word) && all[at - 1]?.word !== 'FOR' && !/^\s*\(/u.test(sql.slice(end));
  return ['SELECT', 'WITH', 'TABLE', 'VALUES', 'SHOW', 'DESCRIBE', 'DESC'].includes(all[0]?.word) && !all.some(writes);
}

/** Puts the text given for each placeholder in its place as it is; one without a text becomes NULL. */
function withParameters(sql, dialect, value) {
  let out = '', from = 0;
  for (const item of parameters(sql, dialect)) {
    out += sql.slice(from, item.start) + (value(item) ?? 'NULL'); from = item.end;
  }
  return out + sql.slice(from);
}

/** The statement that Count Rows runs, or null where the statement is not a query. */
function countRows(sql, dialect) {
  const text = driverText(sql, dialect), top = words(text, dialect).filter(item => item.depth === 0);
  if (!['SELECT', 'WITH'].includes(top[0]?.word) || dialect === 'sqlserver' && top[0].word === 'WITH' || top.some(item => item.word === 'INTO')) return null;
  // An inner query may not be ordered everywhere, and the order does not change the count.
  const order = top.findLastIndex((item, at) => item.word === 'ORDER' && top[at + 1]?.word === 'BY');
  const limited = order >= 0 && top.slice(order).some(item => ['LIMIT', 'OFFSET', 'FETCH', 'FOR'].includes(item.word));
  return `SELECT COUNT(*) FROM (${(order >= 0 && !limited ? text.slice(0, top[order].start) : text).trim()}) t`;
}

module.exports = { TRAITS, countRows, lexemeAt, createBody, batchEnd, driverText, words, unfilteredChange, describeStatement, readsRows, parameters, parameterContext, withParameters };
