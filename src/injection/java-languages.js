'use strict';

const { lexJava } = require('../spring/java');
const { decodeExpression } = require('../jpa/literals');
const { javaSqlLiterals } = require('../db/java-sql-usages');

const languages = [
  { id: 'JSON', label: 'JSON (JSON)', icon: 'json', language: 'json' },
  { id: 'RegExp', label: 'RegExp (Regular expression)', icon: 'regex', language: 'regex' },
  { id: 'SQL', label: 'SQL (SQL)', icon: 'database', language: 'sql' }
];
const string = token => token?.kind === 'string' || token?.kind === 'text-block';
const limit = 256 * 1024;

// An explicit injection belongs to a single literal on the line immediately
// following the directive. Do not claim a trailing comment or a sibling string.
function lineOf(text, tokens, at, comments) {
  const token = tokens[at], start = text.lastIndexOf('\n', token.start - 1) + 1;
  const lineEnd = text.indexOf('\n', token.end), end = lineEnd < 0 ? text.length : lineEnd;
  for (let i = at - 1; i >= 0 && tokens[i].end > start; i--) {
    if (string(tokens[i]) || [';', '{', '}'].includes(tokens[i].text)) return;
  }
  for (let i = at + 1; i < tokens.length && tokens[i].start < end; i++) {
    if (string(tokens[i]) || tokens[i].text === ';' && tokens[i + 1]?.start < end) return;
  }
  if (tokens[at - 1]?.text === '+' || tokens[at + 1]?.text === '+') return;
  const beforeLiteral = text.slice(start, token.start);
  if (beforeLiteral.includes('*/')) return;
  const indent = /^[ \t]*/u.exec(beforeLiteral)[0];
  const comment = comments.get(start - 1);
  if (comment) {
    const before = text.lastIndexOf('\n', comment.start - 1) + 1;
    const match = /^\/\/[ \t]*language[ \t]*=[ \t]*(\w+)[ \t]*\r?$/iu.exec(comment.text);
    if (match && !text.slice(before, comment.start).trim()) {
      const explicit = languages.find(entry => entry.id.toLowerCase() === match[1].toLowerCase());
      return explicit && { start: before, end: start, explicit };
    }
    if (/^\/\/\s*language\s*=/iu.test(comment.text)) return;
  }
  return { start, end: start, indent };
}

function patternArgument(tokens, at, imported) {
  if (tokens[at - 1]?.text !== '(' || !['compile', 'matches'].includes(tokens[at - 2]?.text) ||
      tokens[at - 3]?.text !== '.' || tokens[at - 4]?.text !== 'Pattern' || ![',', ')'].includes(tokens[at + 1]?.text)) return false;
  if (tokens[at - 5]?.text !== '.') return imported;
  return tokens.slice(Math.max(0, at - 10), at - 4).map(t => t.text).join('') === 'java.util.regex.' && tokens[at - 11]?.text !== '.';
}

function javaLanguages(text) {
  if (text.length > limit || Buffer.byteLength(text) > limit || /\r(?!\n)|(?:^|[^\\])(?:\\\\)*\\u+[0-9a-f]{4}/iu.test(text)) return [];
  const lexed = lexJava(text, { collectLineComments: true }), { tokens, lineComments } = lexed;
  if (tokens.length > 24000 || lexed.issues.some(issue => !issue.startsWith('Java Unicode pre-lexing'))) return [];
  const comments = new Map(lineComments.map(comment => [comment.end, comment]));
  const imported = tokens.some((token, i) => token.text === 'import' &&
    /^java\.util\.regex\.(?:Pattern|\*);$/u.test(tokens.slice(i + 1, i + 9).map(part => part.text).join(''))) &&
    !tokens.some((token, i) => token.text === 'Pattern' && (['class', 'interface', 'enum', 'record'].includes(tokens[i - 1]?.text) ||
      tokens[i - 1]?.kind === 'id' && !['return', 'new', 'throw', 'instanceof'].includes(tokens[i - 1].text) &&
      ['=', ',', ')', ';'].includes(tokens[i + 1]?.text)));
  const sql = new Map();
  if (tokens.some(token => token.kind === 'id' && /^(?:JdbcTemplate|JdbcOperations|NamedParameterJdbcTemplate|NamedParameterJdbcOperations|EntityManager|Query|NamedNativeQuery|NativeQuery)$/u.test(token.text))) {
    for (const fragment of javaSqlLiterals(text, lexed)) for (const literal of fragment.literals) sql.set(literal, fragment);
  }
  const found = [];
  for (let i = 0; i < tokens.length && found.length < 256; i++) {
    const token = tokens[i];
    if (!string(token)) continue;
    const line = lineOf(text, tokens, i, comments), query = sql.get(token);
    if (query && query.literals[0] !== token) continue;
    const language = line?.explicit?.language ?? (query ? 'sql' : patternArgument(tokens, i, imported) ? 'regex' : undefined);
    if (!language && !line) continue;
    const decoded = query ?? decodeExpression([token]);
    if (!decoded || !decoded.text.isWellFormed() || decoded.text.includes('\0')) continue;
    found.push({ ...decoded, language, line, literals: query?.literals ?? [token] });
  }
  return found;
}

function atLiteral(fragments, offset) {
  return fragments.find(fragment => fragment.literals.some(token => {
    const quotes = token.kind === 'text-block' ? 3 : 1;
    return token.start + quotes <= offset && offset <= token.end - quotes;
  }));
}

function directiveEdit(fragment, id, eol) {
  const { line, language } = fragment;
  if (!line) return;
  if (id === undefined && line.explicit) return { start: line.start, end: line.end, text: '' };
  if (!language && languages.some(row => row.id === id)) {
    return { start: line.start, end: line.end, text: `${line.indent}//language=${id}${eol}` };
  }
}

module.exports = { javaLanguages, atLiteral, directiveEdit, languages };
