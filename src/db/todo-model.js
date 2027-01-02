'use strict';

const { Comments, kindOfFile } = require('./comment-pieces');

const DEFAULT_PATTERNS = Object.freeze([
  Object.freeze({ id: 'todo', pattern: '\\bTODO\\b.*', icon: 'tasklist', caseSensitive: false }),
  Object.freeze({ id: 'fixme', pattern: '\\bFIXME\\b.*', icon: 'warning', caseSensitive: false }),
]);
const MAX_PATTERNS = 64;
const MAX_FILTERS = 32;
const PART = 512, MAX_TEXT = 300;

// The look of a pattern that doesn't take that of the color scheme (Editor > TODO > Edit Pattern).
const LOOK_COLORS = ['foreground', 'background', 'mark', 'effect'], isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/iu.test(value);
const EFFECTS = { Bordered: color => ({ border: `1px solid ${color}` }), Underscored: color => ({ textDecoration: `underline solid ${color}` }), 'Bold Underscored': color => ({ textDecoration: `underline solid 2px ${color}` }),
  Underwaved: color => ({ textDecoration: `underline wavy ${color}` }), Strikeout: color => ({ textDecoration: `line-through solid ${color}` }), 'Dotted Line': color => ({ textDecoration: `underline dotted ${color}` }) };
function lookOf(value) {
  if (!value || typeof value !== 'object') return undefined;
  return { bold: value.bold === true, italic: value.italic === true, ...Object.fromEntries(LOOK_COLORS.filter(name => isColor(value[name])).map(name => [name, value[name]])), effectType: Object.hasOwn(EFFECTS, value.effectType) ? value.effectType : 'Bordered' };
}
/** A look in the words of CSS, for the editor and for the tool window. */
const lookStyle = look => ({ ...look.bold && { fontWeight: 'bold' }, ...look.italic && { fontStyle: 'italic' }, ...look.foreground && { color: look.foreground }, ...look.background && { backgroundColor: look.background }, ...look.effect && EFFECTS[look.effectType](look.effect) });

/** How the comments of a file are read, undefined for a file that holds no text. */
const languageForFile = kindOfFile;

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
    const look = lookOf(row.look); return { id: row.id, pattern: row.pattern, icon: row.icon, caseSensitive: row.caseSensitive, ...look && { look } };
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
  return normalizePatterns(raw).map(row => ({ ...row, isToEnd: /(?:^|[^\\])(?:\\\\)*\.\*$/u.test(row.pattern),
    regex: new RegExp(row.pattern, row.caseSensitive ? 'g' : 'gi') }));
}

/**
 * What the patterns find in the words of a comment, each pattern by itself: the same words can belong to two of them. A long line is looked through in
 * parts that overlap, so that no pattern reads all of it again from each of its letters.
 */
function matchesOf(patterns, words) {
  const found = [];
  for (const row of patterns) for (let from = 0, next = 0; ; from += PART) {
    // The letter before a part tells whether a word begins with it.
    const base = Math.max(0, from - 1), text = words.slice(base, from + 2 * PART), isLast = from + 2 * PART >= words.length; let isDone = isLast;
    row.regex.lastIndex = Math.max(from, next) - base;
    for (let match; (match = row.regex.exec(text)) && (isLast || base + match.index < from + PART);) {
      if (!match[0]) { row.regex.lastIndex++; continue; }
      const at = base + match.index, isWhole = row.regex.lastIndex === text.length && (row.isToEnd || !isLast); next = isWhole ? words.length : at + match[0].length;
      found.push({ row, at, length: next - at }); if (isWhole) { isDone = true; break; }
    }
    if (isDone) break;
  }
  return found.sort((one, other) => one.at - other.at);
}

// Where a comment goes on with the item above it: its words begin further in than the item, counted in letters from the beginning of the line, with nothing but
// spaces, the comment sign and a star before them. A comment of its own must not begin further in than that of the item.
function goesOn(line, piece, item) {
  const isSame = piece.id === item.id;
  if (!isSame && (piece.isAlone || item.isAlone || piece.opening > Math.min(item.opening, item.at))) return undefined;
  let at = isSame ? piece.start : piece.opening;
  const skip = () => { while (at < piece.end && /\s/u.test(line[at])) at++; };
  skip();
  if (isSame && piece.hasStar && line[at] === '*' && at <= item.at) {
    while (line[at] === '*') at++;
    if (at > item.at) return undefined;
    skip();
  }
  return at > item.at && at < piece.end ? at : undefined;
}

/**
 * The items of a text with the lines that belong to them. column and length are the words of the first line, more those of the others.
 * This is the one rule for the tool window and for the color in the editor. kind: how the comments are read, where the name does not tell it.
 */
function scanTodoText(text, fileName, rawPatterns, { multiline = true, filterPatternIds, kind = languageForFile(fileName) } = {}) {
  if (!kind || typeof text !== 'string') return [];
  const patterns = compilePatterns(rawPatterns), comments = new Comments(kind), result = [];
  let open = [];
  for (const [index, line] of text.split(/\r\n|\n|\r/).entries()) {
    const pieces = comments.read(line), next = [];
    for (const [order, piece] of pieces.entries()) {
      const isLast = order === pieces.length - 1, found = matchesOf(patterns, line.slice(piece.start, piece.end));
      for (const { row, at, length } of found) {
        const column = piece.start + at + 1, item = { line: index + 1, column, length, patternId: row.id, icon: row.icon,
          text: line.slice(column - 1, column - 1 + length).trim().slice(0, MAX_TEXT), more: [] };
        if (!filterPatternIds || filterPatternIds.has(row.id)) result.push(item);
        if (isLast && multiline) next.push({ ...piece, at: column - 1, item });
      }
      if (order || found.length) continue;
      for (const own of open) {
        const at = goesOn(line, piece, own);
        if (at === undefined) continue;
        own.item.more.push({ line: index + 1, column: at + 1, length: piece.end - at });
        own.item.text += '\n' + line.slice(at, piece.end).trim().slice(0, MAX_TEXT);
        if (isLast) next.push(own);
      }
    }
    open = next;
  }
  return result;
}

module.exports = { lookStyle, DEFAULT_PATTERNS, languageForFile, safePattern,
  normalizePatterns, normalizeFilters, scanTodoText };
