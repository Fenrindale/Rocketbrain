'use strict';

// How a Java file uses a name at a place, in the words IntelliJ IDEA groups the results of Find Usages by.

const { javaFile } = require('./java-syntax');

const OTHER = 'Unclassified', WORD = /^[\p{L}\p{Nl}_$]/u;
const ASSIGNS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=']);
const TYPE_SIGNS = new Set(['.', ',', '?', '&', '<', '>', '[', ']', '@']);
const LISTS = { extends: 'Usage in extends/implements clause', implements: 'Usage in extends/implements clause', permits: 'Usage in extends/implements clause', throws: 'Method throws list' };

/** Answers the kind of the usage at an offset. what: type, field, method or constructor. */
function usageKinds(text) {
  const { tokens, parts } = javaFile(text), at = new Map(tokens.map((token, index) => [token.start, index]));
  const value = index => tokens[index]?.value;
  const isWord = index => WORD.test(value(index) ?? '');
  /** The token behind a bracket's partner, forwards. */
  const behind = (index, open, close) => {
    for (let depth = 0; index < tokens.length; index++) {
      if (value(index) === open) depth++;
      else if (value(index) === close && --depth === 0) return index + 1;
    }
    return index;
  };
  const inside = offset => parts.filter(part => part.start <= offset && offset < part.end).sort((a, b) => a.end - a.start - (b.end - b.start));

  function variable(index) {
    if (value(index + 1) === '++' || value(index + 1) === '--' || ASSIGNS.has(value(index + 1))) return 'Value write';
    if (value(index + 1) === '>' && value(index + 2) === '>=' || value(index + 1) === '>' && value(index + 3) === '>=') return 'Value write';
    let first = index;
    while (value(first - 1) === '.' && isWord(first - 2)) first -= 2;
    return value(first - 1) === '++' || value(first - 1) === '--' ? 'Value write' : 'Value read';
  }
  function made(index) {
    let next = index + 1;
    if (value(next) === '<') next = behind(next, '<', '>');
    if (value(next) === '[') return 'New array creation';
    if (value(next) !== '(') return 'New instance creation';
    return value(behind(next, '(', ')')) === '{' ? 'New anonymous inheritor creation' : 'New instance creation';
  }
  function importLine(index) {
    while (index > 0 && ![';', '{', '}'].includes(value(index - 1))) index--;
    return value(index) === 'import';
  }
  function typeUsage(index) {
    let first = index;
    while (value(first - 1) === '.' && isWord(first - 2)) first -= 2;
    if (importLine(first)) return 'Usage in import';
    if (value(first - 1) === '@') return value(index + 1) === '.' ? 'Nested class access' : 'Annotation';
    if (value(index + 1) === '.' && isWord(index + 2)) {
      const name = value(index + 2);
      if (name === 'class') return 'Usage in .class';
      return /^\p{Lu}.*\p{Ll}/u.test(name) ? 'Nested class access' : 'Class static member access';
    }
    let next = index + 1;
    if (value(next) === '<') next = behind(next, '<', '>');
    while (value(next) === '[' && value(next + 1) === ']') next += 2;
    if (value(next) === '::') return value(next + 1) === 'new' ? 'New instance creation' : 'Class static member access';
    if (value(first - 1) === 'new') return made(index);
    if (value(next) === '.' && value(next + 1) === 'class') return 'Usage in .class';
    if (value(first - 1) === 'instanceof' || value(first - 2) === 'instanceof' && value(first - 1) === 'final') return 'Usage in instanceof';
    // Backwards over the type or the list of types this one stands in.
    let depth = 0;
    for (let back = first - 1; back >= 0; back--) {
      const word = value(back);
      if (word === '>') depth++;
      else if (word === '<') {
        if (depth) depth--;
        else if (value(first - 1) === 'extends' && value(first - 2) !== '?') return LISTS.extends;
        else return 'Type parameter';
      } else if (LISTS[word] && !depth && !(word === 'extends' && value(back - 1) === '?')) return LISTS[word];
      else if (!isWord(back) && !TYPE_SIGNS.has(word)) break;
      else if (word === 'return' || word === 'case' || word === 'instanceof') break;
    }
    const { start: offset } = tokens[first], around = inside(offset);
    if (value(first - 1) === '(' && around[0]?.type === 'cast' && around[0].start === tokens[first - 1].start) return 'Usage in cast target type';
    if (around.some(part => part.type === 'catch' && offset < part.body.start)) return 'Catch clause parameter declaration';
    if (value(next) === '...') next++;
    if (!isWord(next) || value(next) === 'instanceof') return OTHER;
    const owner = around.find(part => ['block', 'method', 'field', 'lambda', 'class-body', 'type'].includes(part.type));
    if (owner?.type === 'method') return offset < owner.name?.[0] ? 'Method return type' : 'Method parameter declaration';
    if (owner?.type === 'field') return 'Field declaration';
    if (owner?.type === 'lambda' || owner?.type === 'type') return 'Method parameter declaration';
    return 'Local variable declaration';
  }

  return (offset, what) => {
    let index = at.get(offset);
    if (index === undefined) return tokens.some(token => token.start < offset && offset < token.end) ? OTHER : 'Usage in comments';
    if (importLine(index)) return 'Usage in import';
    if (what === 'field') return variable(index);
    // The original counts the members and the heirs of a type as reads when it looks for the type.
    if (what === 'read') return 'Value read';
    if (what === 'method' || what === 'package') return OTHER;
    if (what === 'constructor' || what === 'made') {
      while (value(index - 1) === '.' && isWord(index - 2)) index -= 2;
      return value(index) === 'new' || value(index - 1) === 'new' ? 'New instance creation' : what === 'made' ? 'Value read' : OTHER;
    }
    return what === 'type' ? typeUsage(index) : OTHER;
  };
}

/** The last name at the start of a call, of a qualified name or of an expression that makes an object. */
function nameIn(text, start, end) {
  const found = /^(?:new\s+)?(?:[\p{L}\p{N}_$]+\s*\.\s*)*([\p{L}\p{Nl}_$][\p{L}\p{N}_$]*)/u.exec(text.slice(start, end));
  if (!found || ['super', 'this'].includes(found[1])) return [start, end];
  const from = start + found[0].length - found[1].length;
  return [from, from + found[1].length];
}

module.exports = { OTHER, nameIn, usageKinds };
