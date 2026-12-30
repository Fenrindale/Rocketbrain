'use strict';

const { lexemeAt } = require('../db/sql-lexis');
const { KEYWORDS, liveCompletions } = require('../db/live/console-completion');
const { javaSourceSpan } = require('../db/java-sql-usages');
const { createFinder } = require('../db/parameter-patterns');

const keywords = new Set([...KEYWORDS.flatMap(words => words.split(' ')), 'TRUE', 'FALSE', 'LIMIT', 'OFFSET', 'RETURNING']);
const word = /[\p{L}_][\p{L}\p{N}_$]*/uy;
const number = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/uy;
const jsonString = /"(?:[^"\\\r\n]|\\[^\r\n])*"?/uy;
const regexPart = /\\(?:[pP]\{[^}\r\n]*\}|.)|\{\d+(?:,\d*)?\}|[()[\]{}^$|*+?.]/uy;
const escapeNames = [
  ['d', 'Digit'], ['D', 'Non-digit'], ['w', 'Word character'], ['W', 'Non-word character'],
  ['s', 'Whitespace'], ['S', 'Non-whitespace'], ['b', 'Word boundary'], ['B', 'Non-word boundary'],
  ['p{L}', 'Unicode letter'], ['p{N}', 'Unicode number'], ['R', 'Line break'], ['Q', 'Begin quotation'], ['E', 'End quotation']
];

function match(pattern, text, at) {
  pattern.lastIndex = at;
  return pattern.exec(text)?.[0];
}

// Lex the decoded value, never the Java spelling. The expression under the
// caret is text; it is not compiled or executed while typing.
function* tokens({ text, language }, dialect, patterns) {
  const find = language === 'sql' && patterns ? createFinder(text, patterns) : undefined;
  for (let at = 0; at < text.length;) {
    let value, kind;
    const own = find?.(at);
    if (own) { yield { start: at, end: own.end, kind: 'parameter' }; at = own.end; continue; }
    if (language === 'regex') {
      value = match(regexPart, text, at);
      kind = value?.startsWith('\\') ? 'escape' : 'operator';
    } else if (language === 'sql' && (value = lexemeAt(text, at, dialect))) {
      yield { start: at, end: value.end, kind: value.kind === 'comment' ? 'comment' : text[at] === "'" ? 'string' : 'name' };
      at = value.end;
      continue;
    } else if (language === 'json' && (value = match(jsonString, text, at))) {
      kind = /^\s*:/u.test(text.slice(at + value.length)) ? 'property' : 'string';
    } else if ((value = match(number, text, at))) {
      kind = 'number';
    } else if ((value = match(word, text, at))) {
      if (language === 'sql') kind = keywords.has(value.toUpperCase()) ? 'keyword' : 'name';
      else if (['true', 'false', 'null'].includes(value)) kind = 'keyword';
    } else if (language === 'sql' && /[?=+*/<>!-]/u.test(text[at]) || language === 'json' && /[{}[\]:,]/u.test(text[at])) {
      value = text[at];
      kind = 'operator';
    }
    const end = at + (value?.length || 1);
    if (value && kind) yield { start: at, end, kind };
    at = end;
  }
}

// One decoded token may span several Java strings or lines. Leave quotation
// marks, concatenation operators, stripped indentation and comments untouched.
function* colors(fragment, dialect = 'generic', patterns = undefined) {
  const { map, ends, text } = fragment;
  for (const { start, end, kind } of tokens(fragment, dialect, patterns)) {
    let from = start;
    for (let i = start; i < end; i++) {
      if (i > from && map[i] !== ends[i - 1] || text[i] === '\n') {
        if (i > from) yield { start: map[from], end: ends[i - 1], kind };
        from = i + Number(text[i] === '\n');
      }
    }
    if (from < end) yield { start: map[from], end: ends[end - 1], kind };
  }
}

function completions(fragment, position, catalog) {
  const { text, map, ends, language, literals } = fragment;
  let offset = map.indexOf(position);
  if (offset < 0) {
    const previous = ends.indexOf(position);
    if (previous >= 0) offset = previous + 1;
    else if (literals.some(token => token.kind === 'string' && token.text === '""' && position === token.start + 1))
      offset = map.filter(start => start < position).length;
    else return [];
  }
  const before = text.slice(0, offset);
  let prefix, suggestions;
  if (language === 'regex') {
    if (!before.endsWith('\\')) return [];
    let at = offset - 1;
    while (at > 0 && text[at - 1] === '\\') at--;
    if ((offset - at) % 2 === 0) return [];
    prefix = '\\';
    suggestions = escapeNames.map(([part, detail]) => ({ label: '\\' + part, detail, kind: 'value', insertText: '\\' + part }));
  } else if (language === 'json') {
    prefix = /[a-z]*$/iu.exec(before)[0];
    const stack = [];
    for (const token of tokens(fragment)) {
      if (token.start >= offset) break;
      if (['string', 'property'].includes(token.kind) && offset <= token.end) return [];
      if (token.kind !== 'operator') continue;
      if ('[{'.includes(text[token.start])) stack.push(text[token.start]);
      else if (']}'.includes(text[token.start])) stack.pop();
    }
    const preceding = before.slice(0, offset - prefix.length).trimEnd();
    if (preceding && ![':', '['].includes(preceding.at(-1)) && !(preceding.endsWith(',') && stack.at(-1) === '[')) return [];
    suggestions = ['true', 'false', 'null'].filter(label => label.startsWith(prefix)).map(label => ({ label, insertText: label, kind: 'keyword' }));
  } else if (language === 'sql') {
    prefix = /[\p{L}\p{N}_$]*$/u.exec(before)[0];
    suggestions = liveCompletions(text, offset, { dialect: catalog?.dialect ?? 'generic', catalog });
  } else return [];
  const span = prefix ? javaSourceSpan(fragment, offset - prefix.length, offset) : { start: position, end: position };
  if (!span || span.end !== position) return [];
  return suggestions.flatMap(({ label, insertText, kind, detail }) => {
    if (!insertText?.isWellFormed() || /[\u0000-\u001f]/u.test(insertText)) return [];
    const value = language === 'sql' && kind === 'keyword' && /^[a-z]+$/u.test(prefix) ? insertText.toLowerCase() : insertText;
    return [{ ...span, label, detail, kind, insertText: JSON.stringify(value).slice(1, -1) }];
  });
}

module.exports = { colors, completions };
