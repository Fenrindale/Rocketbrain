'use strict';

const identifier = /^[A-Za-z_$][\w$]*$/u;
const modifiers = /^(?:(?:public|protected|private|abstract|static|final|native|synchronized|default|strictfp|sealed|non-sealed|transient)(?:\s+|$))*/u;
const typePrefix = /^(?:(?:public|protected|private|abstract|static|final|sealed|non-sealed)\s+)*(?:class|interface|enum)\s+$/u;
const javaKeywords = new Set(['if', 'for', 'while', 'switch', 'catch', 'try', 'new', 'return', 'throw']);

function wordAt(text, offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset > text.length) return null;
  let start = offset, end = offset;
  while (start > 0 && /[\w$]/u.test(text[start - 1])) start--;
  while (end < text.length && /[\w$]/u.test(text[end])) end++;
  const name = text.slice(start, end);
  return identifier.test(name) ? { name, start, end } : null;
}

function closingParenthesis(text, start) {
  let depth = 0, quote = '', escaped = false;
  for (let i = start; i < Math.min(text.length, start + 4096); i++) {
    const char = text[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
    } else if (char === '"' || char === '\'') quote = char;
    else if (char === '(') depth++;
    else if (char === ')' && --depth === 0) return i;
  }
  return -1;
}

function commaSeparated(text) {
  const result = [];
  let angle = 0, paren = 0, quote = '', escaped = false, start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === '\'') { quote = char; continue; }
    if (char === '<') angle++;
    else if (char === '>') angle = Math.max(0, angle - 1);
    else if (char === '(') paren++;
    else if (char === ')') paren = Math.max(0, paren - 1);
    else if (char === ',' && angle === 0 && paren === 0) {
      result.push(text.slice(start, i).trim()); start = i + 1;
    }
  }
  result.push(text.slice(start).trim());
  return result;
}

function parameterNames(text) {
  if (!text.trim()) return [];
  const parts = commaSeparated(text);
  if (parts.some(part => !part || /[{};]/u.test(part))) return null;
  const names = [];
  for (const part of parts) {
    const name = /([A-Za-z_$][\w$]*)\s*(?:\[\s*\]\s*)*$/u.exec(part)?.[1];
    if (!name || !identifier.test(name) || !part.slice(0, part.lastIndexOf(name)).trim()) return null;
    names.push(name);
  }
  return new Set(names).size === names.length ? names : null;
}

function insertionOffset(text, lineStart) {
  let start = lineStart;
  while (start > 0) {
    const previousEnd = start - 1;
    const previousStart = text.lastIndexOf('\n', previousEnd - 1) + 1;
    const line = text.slice(previousStart, previousEnd).trim();
    if (!/^@[A-Za-z_$][\w.$]*(?:\([^\n]*\))?$/u.test(line)) break;
    start = previousStart;
  }
  const before = text.slice(0, start);
  if (/\n[\t \r]*\n[\t \r]*$/u.test(before)) return start;
  const preceding = before.trimEnd();
  if (preceding.endsWith('*/') && preceding.lastIndexOf('/**') >= 0 &&
      preceding.lastIndexOf('/**') === preceding.lastIndexOf('/*')) return null;
  if (/(?:^|\n)\s*\/\/\/[^\n]*$/u.test(preceding)) return null;
  return start;
}

function declarationAt(text, offset) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 512 * 1024) return null;
  const token = wordAt(text, offset);
  if (!token || javaKeywords.has(token.name)) return null;
  const lineStart = text.lastIndexOf('\n', token.start - 1) + 1;
  const prefix = text.slice(lineStart, token.start);
  if (/[{};=]/u.test(prefix)) return null;
  const insertion = insertionOffset(text, lineStart);
  if (insertion === null) return null;
  if (typePrefix.test(prefix.trimStart())) {
    return { ...token, kind: 'type', insertion, indent: /^\s*/u.exec(text.slice(lineStart))?.[0] || '',
      params: [], throwsTypes: [], returnsValue: false };
  }
  const after = text.slice(token.end).match(/^\s*\(/u);
  if (!after) return null;
  const open = token.end + after[0].length - 1;
  const close = closingParenthesis(text, open);
  if (close < 0) return null;
  const params = parameterNames(text.slice(open + 1, close));
  if (!params) return null;
  const tail = /^\s*(?:throws\s+([\w.$,\s]+))?\s*([;{])/u.exec(text.slice(close + 1, close + 512));
  if (!tail) return null;
  let head = prefix.trim();
  head = head.replace(/^(?:@[A-Za-z_$][\w.$]*(?:\([^\n]*\))?\s+)*/u, '');
  head = head.replace(modifiers, '').trim();
  if (head.startsWith('<')) {
    const genericEnd = head.indexOf('>');
    if (genericEnd < 0) return null;
    head = head.slice(genericEnd + 1).trim();
  }
  const enclosing = [...text.slice(0, lineStart).matchAll(/\b(?:class|enum|record)\s+([A-Za-z_$][\w$]*)\b/gu)].at(-1)?.[1];
  const constructor = !head && token.name === enclosing;
  if (!constructor && (!head || /[.]$/u.test(head) || !/^[\w.$?<>,\[\]\s&]+$/u.test(head))) return null;
  const throwsTypes = tail[1] ? commaSeparated(tail[1]).map(value => value.trim()) : [];
  if (throwsTypes.some(value => !/^[A-Za-z_$][\w.$]*$/u.test(value))) return null;
  return { ...token, kind: constructor ? 'constructor' : 'method', insertion,
    indent: /^\s*/u.exec(text.slice(lineStart))?.[0] || '', params, throwsTypes,
    returnsValue: !constructor && head !== 'void' };
}

function javadocStub(declaration, { lineEnding = '\n', style = 'traditional' } = {}) {
  if (!declaration || !['traditional', 'markdown'].includes(style)) return null;
  const tags = declaration.params.map(name => `@param ${name}`);
  if (declaration.returnsValue) tags.push('@return');
  for (const name of declaration.throwsTypes) tags.push(`@throws ${name}`);
  const indent = declaration.indent;
  if (style === 'markdown') return [`${indent}/// `, ...tags.map(tag => `${indent}/// ${tag}`), ''].join(lineEnding);
  return [`${indent}/**`, `${indent} * `, ...tags.map(tag => `${indent} * ${tag}`), `${indent} */`, ''].join(lineEnding);
}

module.exports = { declarationAt, javadocStub };
