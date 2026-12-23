'use strict';

// Surround With of DataGrip 2026.3 in SQL: which rows a selection gets and what each of them writes. The rows go around text as it stands,
// so the code is read only as far as that takes: where a word begins and ends, where a statement ends, which bracket closes which. A text
// that no analysis can read, with an open quote or the double quotes of a mode nobody told, still gets its brackets.

const SQL_LABELS = { brackets: '(expr)', call: 'fun(expr)', quote: 'Quote', query: 'select * from ...' };
const QUOTED = /'(?:''|[^'])*(?:'|$)|"(?:""|[^"])*(?:"|$)|`(?:``|[^`])*(?:`|$)/uy, ESCAPED = /'(?:''|\\[\s\S]|[^'\\])*(?:'|$)|"(?:""|\\[\s\S]|[^"\\])*(?:"|$)|`(?:``|[^`])*(?:`|$)/uy, WORD = /[\p{L}_][\p{L}\p{N}_$]*|\d[\p{L}\p{N}_.]*/uy;

/**
 * The pieces of a SQL text without the blanks between them: { kind, start, end, value }. kind is "comment", "text" for anything in quotes,
 * "word" for a name, a keyword or a number, and "sign" for one other character. What is left open ends where the text does.
 */
function pieces(text, { dialect } = {}) {
  // MySQL and MariaDB begin a comment with # and escape a quote with a backslash. A console without a known engine is one of theirs.
  const isMysql = !dialect || dialect === 'mysql' || dialect === 'mariadb', quoted = isMysql ? ESCAPED : QUOTED, list = [];
  for (let at = 0; at < text.length;) {
    let end, kind;
    if (/\s/u.test(text[at])) { at++; continue; }
    if (text.startsWith('--', at) || isMysql && text[at] === '#') { end = text.indexOf('\n', at); if (end < 0) end = text.length; if (text[end - 1] === '\r') end--; kind = 'comment'; }
    else if (text.startsWith('/*', at)) { end = text.indexOf('*/', at + 2); end = end < 0 ? text.length : end + 2; kind = 'comment'; }
    else if ((quoted.lastIndex = at, quoted.test(text))) { end = quoted.lastIndex; kind = 'text'; }
    else if ((WORD.lastIndex = at, WORD.test(text))) { end = WORD.lastIndex; kind = 'word'; }
    else { end = at + 1; kind = 'sign'; }
    list.push({ kind, start: at, end, value: text.slice(at, end) }); at = end;
  }
  return list;
}

/**
 * The statements of the pieces: { lead, start, end }. start is where the code begins and lead where a comment in front of it does; end
 * is behind the semicolon, or behind the last piece of code where the text ends without one.
 */
function statementsOf(list) {
  const found = []; let first, code, last;
  for (const piece of list) {
    first ??= piece; if (piece.kind === 'comment') continue;
    if (piece.kind !== 'sign' || piece.value !== ';') { code ??= piece; last = piece; continue; }
    if (code) found.push({ lead: first.start, start: code.start, end: piece.end }); first = code = undefined;
  }
  if (code) found.push({ lead: first.start, start: code.start, end: last.end });
  return found;
}

const isSign = (piece, value) => piece?.kind === 'sign' && piece.value === value, isWord = (piece, value) => piece?.kind === 'word' && piece.value.toLowerCase() === value;
/** The last name of `stock.box` or of one written in quotes, from a place of the pieces on: { name, next }. Nothing where no name stands. */
function nameAt(code, at) {
  for (;; at += 2) {
    const piece = code[at], name = piece?.kind === 'word' && /^[\p{L}_]/u.test(piece.value) ? piece.value : piece?.kind === 'text' && /^["`]/u.test(piece.value) ? piece.value.slice(1, -1) : ''; if (!name) return undefined;
    if (!isSign(code[at + 1], '.')) return { name, next: at + 1 };
  }
}
/**
 * The name `select * from (…)` gives a query in brackets: the first letter of its first table, then the first letter of its first column
 * where that is a plain name. Nothing for a query that reads no table.
 */
function aliasOf(code, first, last) {
  let table; for (let at = first, depth = 0; at <= last && !table; at++) { if (isSign(code[at], '(')) depth++; else if (isSign(code[at], ')')) depth--; else if (!depth && isWord(code[at], 'from')) table = nameAt(code, at + 1); }
  if (!table || table.next > last + 1) return undefined;
  let at = first + 1; if (isWord(code[at], 'distinct') || isWord(code[at], 'all')) at++;
  const column = nameAt(code, at), isPlain = column && column.next <= last && (isSign(code[column.next], ',') || code[column.next].kind !== 'sign') && !isWord(code[at], 'from');
  return (table.name[0] + (isPlain ? column.name[0] : '')).toLowerCase();
}

/**
 * What Surround With works on between two places of a SQL text: { start, end, rows, alias }, or nothing. A selection is taken without
 * the blanks around it and has to begin and end where a word, a sign, a quoted text or a comment does. With only the caret, the statement
 * around it is taken with its semicolon, unless the caret stands in a comment. The rows are the keys of the labels, with "fold" and
 * "region" for the comments around whole statements.
 */
function sqlPlace(text, from, to, options = {}) {
  const list = pieces(text, options), statements = statementsOf(list), rows = ['brackets', 'call', 'quote'];
  if (from === to) {
    const own = statements.find(item => item.start <= from && from < item.end) ?? statements.find(item => item.end === from);
    if (!own || list.some(piece => piece.kind === 'comment' && piece.start < from && (from < piece.end || from === piece.end && !piece.value.startsWith('/*')))) return undefined;
    return { start: own.start, end: own.end, rows: [...rows, 'fold', 'region'] };
  }
  const chosen = text.slice(from, to), start = from + chosen.length - chosen.trimStart().length, end = to - (chosen.length - chosen.trimEnd().length);
  if (start >= end || !list.some(piece => piece.start === start) || !list.some(piece => piece.end === end)) return undefined;
  const begun = statements.find(item => item.start === start || item.lead === start), ended = statements.find(item => item.end === end);
  if (begun && ended && begun.start <= ended.start) return { start, end, rows: [...rows, 'fold', 'region'] };
  // A query that fills a pair of brackets can become the table of another one.
  const code = list.filter(piece => piece.kind !== 'comment'), first = code.findIndex(piece => piece.start === start), last = code.findIndex(piece => piece.end === end);
  if (first > 0 && last >= first && isWord(code[first], 'select') && isSign(code[first - 1], '(') && isSign(code[last + 1], ')')) {
    let depth = 0; const isOne = code.slice(first, last + 1).every(piece => (depth += isSign(piece, '(') ? 1 : isSign(piece, ')') ? -1 : 0) >= 0) && !depth, alias = isOne ? aliasOf(code, first, last) : undefined;
    if (alias) return { start, end, rows: [...rows, 'query'], alias };
  }
  return { start, end, rows };
}

/** What a row writes: { edits: [[start, end, text]], select: [from, to] }, where select is the place of the caret in the text afterwards. */
function sqlForm(text, place, id) {
  const { start, end } = place, code = text.slice(start, end);
  // The name of a function is typed in front of its brackets, and the name of the new table can be changed behind the old query.
  const [before, after] = { brackets: [`(${code})`, ''], call: ['', `(${code})`], quote: [`"${code}"`, ''], query: [`select * from (${code}) ${place.alias}`, ''] }[id];
  return { edits: [[start, end, before + after]], select: [start + before.length, start + before.length] };
}

module.exports = { SQL_LABELS, sqlForm, sqlPlace };
