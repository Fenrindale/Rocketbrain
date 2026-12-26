'use strict';

const { NAMES } = require('../inspections/sql-files');

const DEFAULT_PATTERNS = Object.freeze([
  Object.freeze({ id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false }),
  Object.freeze({ id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false }),
]);
const MAX_PATTERNS = 64;
const MAX_FILTERS = 32;
const MAX_LINE = 512;
const extensions = new Map([
  ...NAMES.map(name => [`.${name}`, 'sql']), ['.java', 'c'], ['.kt', 'c'], ['.js', 'c'], ['.ts', 'c'],
  ['.md', 'html'], ['.xml', 'html'],
]);

function languageForFile(name) {
  const match = /\.[^.\\/]+$/.exec(String(name).toLowerCase());
  return match ? extensions.get(match[0]) : undefined;
}

function safePattern(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\x00-\x1f\x7f]/.test(value)) return false;
  // Use a deliberately bounded subset of regular expressions on comment fragments.
  // Repeated groups, alternation, lookarounds and backreferences can hide exponential matches.
  if (/[()|{}]/.test(value) || /\\[1-9]/.test(value)) return false;
  const leading = value.endsWith('.*') ? value.slice(0, -2) : value;
  if ((leading.match(/[+*?]/g) || []).length > 1) return false;
  try { new RegExp(value); return true; } catch { return false; }
}

function normalizePatterns(raw) {
  if (!Array.isArray(raw)) return DEFAULT_PATTERNS.map(row => ({ ...row }));
  if (raw.length > MAX_PATTERNS) throw Error('Too many TODO patterns.');
  const seen = new Set();
  return raw.map(row => {
    if (!row || typeof row.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(row.id) || seen.has(row.id) ||
        !safePattern(row.pattern) || !['tasklist', 'warning', 'info', 'question', 'star'].includes(row.icon) ||
        typeof row.caseSensitive !== 'boolean') throw Error('Invalid TODO pattern.');
    seen.add(row.id);
    return { id: row.id, pattern: row.pattern, icon: row.icon, caseSensitive: row.caseSensitive };
  });
}

function normalizeFilters(raw, patterns) {
  if (!Array.isArray(raw)) return [];
  if (raw.length > MAX_FILTERS) throw Error('Too many TODO filters.');
  const ids = new Set(patterns.map(row => row.id)), names = new Set();
  return raw.map(row => {
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!name || name.length > 80 || names.has(name.toLocaleLowerCase()) ||
        !Array.isArray(row.patterns) || row.patterns.length < 1 || row.patterns.length > MAX_PATTERNS ||
        new Set(row.patterns).size !== row.patterns.length || row.patterns.some(id => !ids.has(id))) {
      throw Error('Invalid TODO filter.');
    }
    names.add(name.toLocaleLowerCase());
    return { name, patterns: [...row.patterns] };
  });
}

function compilePatterns(raw) {
  return normalizePatterns(raw).map(row => ({ ...row,
    regex: new RegExp(row.pattern, row.caseSensitive ? '' : 'i') }));
}

function commentPieces(line, state, language) {
  const pieces = [];
  let quote = state.quote, block = state.block, start = 0;
  const lineMarker = language === 'sql' ? '--' : language === 'c' ? '//' : undefined;
  const blockOpen = language === 'html' ? '<!--' : language === 'sql' || language === 'c' ? '/*' : undefined;
  const blockClose = language === 'html' ? '-->' : '*/';
  for (let i = 0; i < line.length;) {
    if (block) {
      const end = line.indexOf(blockClose, i);
      if (end < 0) { pieces.push({ start: i, text: line.slice(i) }); break; }
      pieces.push({ start: i, text: line.slice(i, end) });
      i = end + blockClose.length; block = false; continue;
    }
    const char = line[i];
    if (quote) {
      if (char === '\\') { i += 2; continue; }
      if (char === quote) {
        if (language === 'sql' && line[i + 1] === quote) { i += 2; continue; }
        quote = undefined;
      }
      i++; continue;
    }
    if ((language === 'sql' || language === 'c') && (char === '\'' || char === '"' || char === '`')) {
      quote = char; i++; continue;
    }
    if (lineMarker && line.startsWith(lineMarker, i) &&
        (language !== 'sql' || lineMarker !== '--' || i + 2 === line.length || /\s/.test(line[i + 2]))) {
      pieces.push({ start: i + lineMarker.length, text: line.slice(i + lineMarker.length) }); break;
    }
    if (language === 'sql' && char === '#') {
      pieces.push({ start: i + 1, text: line.slice(i + 1) }); break;
    }
    if (blockOpen && line.startsWith(blockOpen, i)) {
      block = true; i += blockOpen.length; start = i; continue;
    }
    i++;
  }
  state.quote = quote;
  state.block = block;
  return pieces;
}

function scanTodoText(text, fileName, rawPatterns, { multiline = true, filterPatternIds } = {}) {
  const language = languageForFile(fileName);
  if (!language || typeof text !== 'string') return [];
  const patterns = compilePatterns(rawPatterns).filter(row =>
    !filterPatternIds || filterPatternIds.has(row.id));
  const result = [], state = { quote: undefined, block: false };
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    for (const piece of commentPieces(line, state, language)) {
      const fragment = piece.text.slice(0, MAX_LINE);
      const matched = patterns.map(row => ({ row, match: row.regex.exec(fragment) }))
        .filter(candidate => candidate.match)
        .sort((left, right) => left.match.index - right.match.index)[0];
      if (matched) {
        result.push({ line: index + 1, column: piece.start + matched.match.index + 1,
          patternId: matched.row.id, icon: matched.row.icon,
          text: fragment.slice(matched.match.index).trim().slice(0, 300) });
      } else if (multiline && result.length && result[result.length - 1].line === index &&
                 /^\s{2,}\S/.test(fragment)) {
        result[result.length - 1].text += '\n' + fragment.trim().slice(0, 300);
      }
    }
  }
  return result;
}

module.exports = { DEFAULT_PATTERNS, languageForFile, safePattern,
  normalizePatterns, normalizeFilters, scanTodoText };
