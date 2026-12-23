'use strict';

// Surround With of DataGrip 2026.3 in SQL: which rows a selection gets and what each of them writes. The rows go around text as it stands,
// so the code is read only as far as that takes: where a word begins and ends, where a statement ends, which bracket closes which. A text
// that no analysis can read, with an open quote or the double quotes of a mode nobody told, still gets its brackets.

const { statementBounds } = require('./query-execution-settings');
const { TRAITS, lexemeAt } = require('./sql-lexis');
const { plainName } = require('./sql-names');
const { aliasFor } = require('./sql-table-alias');

const SQL_LABELS = { brackets: '(expr)', call: 'fun(expr)', quote: 'Quote', query: 'select * from ...' };
/** The dialects of SQL files that go by another name here (sql-dialect-mappings.js). */
const ALSO = { tsql: 'sqlserver', azure: 'sqlserver', mssql: 'sqlserver', oraclesqlplus: 'oracle', postgres: 'postgresql', greenplum: 'postgresql', redshift: 'postgresql' };
/** Words of two letters that some databases keep for themselves, though a column may well be called so. */
const KEPT = new Set(['at', 'go', 'no']);
const WORD = /[\p{L}_][\p{L}\p{N}_$]*|\d[\p{L}\p{N}_.]*/uy;

/** The dialect whose quotes and comments a text has. A console without a known engine is one of MySQL or MariaDB. */
function readAs(dialect) { const name = String(dialect || 'mysql').toLowerCase(), own = ALSO[name] ?? name; return Object.hasOwn(TRAITS, own) ? own : 'generic'; }
const isMysql = dialect => dialect === 'mysql' || dialect === 'mariadb';

/**
 * The pieces of a SQL text without the blanks between them: { kind, start, end, value }. kind is "comment", "text" for anything in quotes
 * and for the comments that MySQL runs, "word" for a name, a keyword or a number, and "sign" for one other character. What is left open
 * ends where the text does. The body of a function between $$ and $$ is code with pieces of its own. ends: where the statements end. A
 * name can have a $ in it, but behind DELIMITER $$ the signs of `end$$` are none of its letters.
 */
function pieces(text, dialect, ends = []) {
  const list = [], add = (kind, start, end) => { list.push({ kind, start, end, value: text.slice(start, end) }); return end; };
  for (let at = 0; at < text.length;) {
    if (/\s/u.test(text[at])) { at++; continue; }
    const found = lexemeAt(text, at, dialect);
    if (!found) { WORD.lastIndex = at; if (!WORD.test(text)) at = add('sign', at, at + 1); else { const stop = WORD.lastIndex; at = add('word', at, text.slice(at, stop).includes('$') ? ends.find(end => end > at && end < stop) ?? stop : stop); } continue; }
    const { end, closed } = found, isComment = found.kind === 'comment' && !(isMysql(dialect) && /^\/\*M?!/u.test(text.slice(at, at + 4)));
    if (text[at] === '$') {
      const inside = text.indexOf('$', at + 1) + 1, stop = closed ? end - (inside - at) : end; add('text', at, inside);
      for (const piece of pieces(text.slice(inside, stop), dialect)) list.push({ ...piece, start: piece.start + inside, end: piece.end + inside });
      if (closed) add('text', stop, end);
    } else add(isComment ? 'comment' : 'text', at, isComment && text[end - 1] === '\r' ? end - 1 : end);
    at = end;
  }
  return list;
}

const isSign = (piece, value) => piece?.kind === 'sign' && piece.value === value, isWord = (piece, value) => piece?.kind === 'word' && piece.value.toLowerCase() === value;
/**
 * The statements of a text, each from its first piece of code to its last, which can be the semicolon: { start, end }. The console says
 * where they end: a function has semicolons of its own, and a script lines with GO or DELIMITER. From an open quote on it can't read the
 * text, and every semicolon ends one.
 */
function statementsOf(text, code, { starts, ends, failure }) {
  const found = []; let at = 0;
  const add = (from, to) => { const own = []; for (; code[at]?.end <= to; at++) if (code[at].start >= from) own.push(code[at]); if (own.length > 1 || own.length && !isSign(own[0], ';')) found.push({ start: own[0].start, end: own.at(-1).end }); };
  starts.forEach((start, index) => add(start, ends[index]));
  if (failure) { let from = ends.at(-1) ?? 0; for (const piece of code) if (piece.start >= from && isSign(piece, ';')) { add(from, piece.end); from = piece.end; } add(from, text.length); }
  return found;
}
/** Whether a statement in the body of a function can begin behind a piece of code. */
const isOpening = piece => isSign(piece, ';') || piece?.kind === 'text' && piece.value[0] === '$' || ['begin', 'then', 'else', 'do', 'loop', 'repeat'].some(word => isWord(piece, word));
/** The last name of `stock.box` or of one written in quotes, from a place of the pieces on: { name, next }. Nothing where no name stands. */
function nameAt(code, at) {
  for (;; at += 2) {
    const piece = code[at], name = piece?.kind === 'word' && /^[\p{L}_]/u.test(piece.value) ? piece.value : piece?.kind === 'text' && /^["`[]/u.test(piece.value) ? piece.value.slice(1, -1) : ''; if (!name) return undefined;
    if (!isSign(code[at + 1], '.')) return { name, next: at + 1 };
  }
}
/**
 * The name `select * from (…)` gives a query in brackets: the first letter of its first table, then the first letter of its first column
 * where that is a plain name. Where the two make a word of SQL or begin with a digit, it is the letter Table alias... gives the table.
 * Nothing for a query that reads no table.
 */
function aliasOf(code, first, last) {
  let table; for (let at = first, depth = 0; at <= last && !table; at++) { if (isSign(code[at], '(')) depth++; else if (isSign(code[at], ')')) depth--; else if (!depth && isWord(code[at], 'from')) { while (isSign(code[at + 1], '#')) at++; table = nameAt(code, at + 1); } }
  if (!table || table.next > last + 1) return undefined;
  let at = first + 1; if (isWord(code[at], 'distinct') || isWord(code[at], 'all')) at++;
  const column = nameAt(code, at), isPlain = column && column.next <= last && (isSign(code[column.next], ',') || code[column.next].kind !== 'sign') && !isWord(code[at], 'from');
  const letters = (table.name[0] + (isPlain ? column.name[0] : '')).toLowerCase(); return plainName(letters) && !KEPT.has(letters) ? letters : aliasFor(table.name, new Set());
}

/**
 * What Surround With works on between two places of a SQL text: { start, end, codeEnd, rows, alias }, or nothing. A selection is taken
 * without the blanks around it, has to begin and end where a word, a sign, a quoted text or a comment does, and has to hold more than
 * comments. codeEnd is where its code ends when comments follow. With only the caret, the statement around it is taken with its semicolon,
 * unless the caret stands in a comment. The rows are the keys of the labels, with "fold" and "region" for the comments around whole
 * statements.
 */
function sqlPlace(text, from, to, options = {}) {
  const dialect = readAs(options.dialect), bounds = statementBounds(text, { dialect, noBackslashEscapes: false }), list = pieces(text, dialect, bounds.ends), code = list.filter(piece => piece.kind !== 'comment'), statements = statementsOf(text, code, bounds), rows = ['brackets', 'call', 'quote'], whole = [...rows, 'fold', 'region'];
  if (from === to) {
    const own = statements.find(item => item.start <= from && from < item.end) ?? statements.find(item => item.end === from);
    if (!own || list.some(piece => piece.kind === 'comment' && piece.start < from && (from < piece.end || from === piece.end && !piece.value.startsWith('/*')))) return undefined;
    return { start: own.start, end: own.end, codeEnd: own.end, rows: whole };
  }
  const chosen = text.slice(from, to), start = from + chosen.length - chosen.trimStart().length, end = to - (chosen.length - chosen.trimEnd().length);
  if (start >= end || !list.some(piece => piece.start === start) || !list.some(piece => piece.end === end)) return undefined;
  const first = code.findIndex(piece => piece.start >= start), last = code.findLastIndex(piece => piece.end <= end); if (first < 0 || last < first) return undefined;
  const codeStart = code[first].start, codeEnd = code[last].end, around = offset => statements.find(item => item.start < offset && offset < item.end), outer = around(codeStart);
  // Whole statements may have comments around them, and lines with GO or DELIMITER. The ones in a body end with their semicolons.
  if (outer === around(codeEnd) && (outer ? isOpening(code[first - 1]) && isSign(code[last], ';') : statements.some(item => codeStart <= item.start && item.end <= codeEnd))) return { start, end, codeEnd, rows: whole };
  // A query that fills a pair of brackets can become the table of another one.
  if (first > 0 && isWord(code[first], 'select') && isSign(code[first - 1], '(') && isSign(code[last + 1], ')')) {
    let depth = 0; const isOne = code.slice(first, last + 1).every(piece => (depth += isSign(piece, '(') ? 1 : isSign(piece, ')') ? -1 : 0) >= 0) && !depth, alias = isOne ? aliasOf(code, first, last) : undefined;
    if (alias) return { start, end, codeEnd, rows: [...rows, 'query'], alias };
  }
  return { start, end, codeEnd, rows };
}

/** What a row writes: { edits: [[start, end, text]], select: [from, to] }, where select is the place of the caret in the text afterwards. */
function sqlForm(text, place, id) {
  // A bracket behind a comment would belong to the comment, so comments at the end stay outside.
  const { start, end, codeEnd } = place, code = text.slice(start, codeEnd), rest = text.slice(codeEnd, end);
  // The name of a function is typed in front of its brackets, and the name of the new table can be changed behind the old query.
  const [before, after] = { brackets: [`(${code})`, rest], call: ['', `(${code})${rest}`], quote: [`"${code}${rest}"`, ''], query: [`select * from (${code}) ${place.alias}`, rest] }[id];
  return { edits: [[start, end, before + after]], select: [start + before.length, start + before.length] };
}

module.exports = { SQL_LABELS, sqlForm, sqlPlace };
