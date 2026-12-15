'use strict';

// The query of a view as the DDL editor shows it. MySQL and MariaDB keep it as one line; this gives each clause a line of its own,
// as DataGrip 2026.3 does (_local/qa-0313/ddl). Nothing but blanks and line ends changes.

const PIECES = /`(?:[^`]|``)*`|'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*"|[\p{L}\p{N}_$]+|\s+|./gsu;
const CLAUSES = ['union all', 'union', 'except', 'intersect', 'select', 'from', 'where', 'group by', 'having', 'order by', 'limit', 'procedure', 'for update', 'window'];
const WIDTH = 120;

/** The parts of a clause between the marks that stand outside of brackets. */
function split(words, mark) {
  const found = [[]];
  let depth = 0;
  for (const word of words) {
    if (word === '(') depth++; else if (word === ')') depth--;
    if (!depth && word.toLowerCase() === mark) found.push([]); else found.at(-1).push(word);
  }
  return found.map(item => item.join('').trim());
}

function viewQuery(text) {
  const words = (text.trim().replace(/;$/u, '').match(PIECES) ?? []).map(word => /^\s+$/u.test(word) ? ' ' : word), clauses = [];
  let depth = 0;
  for (let at = 0; at < words.length; at++) {
    const next = words.slice(at, at + 3).join('').toLowerCase(), clause = depth ? undefined : CLAUSES.find(name => name.includes(' ') ? next === name : words[at].toLowerCase() === name);
    if (clause) { clauses.push({ name: words.slice(at, at + (clause.includes(' ') ? 3 : 1)).join(''), words: [] }); at += clause.includes(' ') ? 2 : 0; continue; }
    if (!clauses.length) return text;
    if (words[at] === '(') depth++; else if (words[at] === ')') depth--;
    clauses.at(-1).words.push(words[at]);
    // The server writes no blank behind a comma.
    if (words[at] === ',' && words[at + 1] !== ' ') clauses.at(-1).words.push(' ');
  }
  return clauses.map(({ name, words: own }) => {
    const body = own.join('').trim(), kind = name.toLowerCase();
    if (!body) return name;
    if (kind === 'select') {
      const line = `${name} ${body}`;
      if (line.length <= WIDTH) return line;
      const start = /^(?:distinct|all|sql_[a-z_]+) /iu.exec(body)?.[0] ?? '', pad = ' '.repeat(name.length + 1);
      const items = split(own.slice(start ? own.indexOf(' ', own.findIndex(word => word !== ' ')) + 1 : 0), ',').map(item => /^(.*\S) (as) (`(?:[^`]|``)*`|\S+)$/isu.exec(item) ?? [item, item]);
      const width = Math.max(...items.map(item => item[1].length));
      return `${name} ${start}${items.map(([, what, as, label]) => as ? `${what.padEnd(width)} ${as} ${label}` : what).join(`,\n${pad}`)}`;
    }
    // Conditions that must all hold stand on a line each. The "and" of a BETWEEN is none of them.
    if (kind === 'where' && split(own, 'between').length === 1) return `${name} ${split(own, 'and').join(`\n${'and'.padStart(name.length)} `)}`;
    if (kind === 'from') return `${name} ${body.replace(/ on ?\(/giu, found => `\n      ${found.trim().slice(0, 2)} (`)}`;
    return `${name} ${body}`;
  }).join('\n');
}

module.exports = { viewQuery };
