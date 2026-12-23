'use strict';

// Command completion of IntelliJ IDEA 2026.3 (docs/desktop-04930-command-completion.md): behind a piece of Java code two dots, or one where
// the code has no members, list what can be done with it. This module finds the dots, tells which commands fit the code before them and
// what they write. It knows no types and needs no editor.

const G = require('./generate');
const { changed, classAt, commentsBefore, indented, stepOf } = require('./class-members');
const { javaFile, partsAround } = require('./java-syntax');
const { packageOf } = require('./usage-target');

const LONGEST = 512 * 1024, WORD = /^[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*$/u, LETTER = /[\p{L}\p{N}_$]/u, BLANK = /^\s*$/u;
const PRIMITIVES = new Set(['boolean', 'byte', 'char', 'double', 'float', 'int', 'long', 'short', 'void']), CONSTANTS = new Set(['true', 'false', 'null']);
const KEYWORDS = new Set([...PRIMITIVES, ...CONSTANTS, ...('abstract assert break case catch class continue default do else enum extends final finally for if implements import instanceof interface native new package private protected public '
  + 'return static strictfp super switch synchronized this throw throws transient try var volatile while').split(' ')]);
const STATEMENTS = new Set(['if', 'for', 'while', 'do', 'try', 'synchronized', 'switch', 'block', 'labeled', 'return', 'throw', 'yield', 'jump', 'assert', 'declaration', 'expression', 'local-class', 'empty']);
const EXPRESSIONS = new Set(['call', 'creation', 'value', 'chain', 'lambda', 'ternary', 'assignment', 'unary', 'cast', 'instanceof', 'new-array']);
const ASSIGNS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=', '++', '--']);
/** The signs that calculate with two values, those first that hold them least tightly. */
const RANKS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>=', 'instanceof'], ['<<'], ['+', '-'], ['*', '/', '%']], rankOf = sign => RANKS.findIndex(signs => signs.includes(sign));
/** Words that are no keywords of Java and still name no type where they stand before a name. */
const NO_TYPES = new Set(['permits', 'yield', 'record', 'when']), OPENING = new Set(['(', '[', '{']), CLOSING = new Set([')', ']', '}']);
const SURROUNDS = [['doWhile', 'do / while'], ['for', 'for'], ['if', 'if'], ['ifElse', 'if / else'], ['runnable', 'Runnable'], ['synchronized', 'synchronized'], ['tryCatch', 'try / catch'], ['tryCatchFinally', 'try / catch / finally'],
  ['tryFinally', 'try / finally'], ['while', 'while'], ['braces', '{ }']];
const MADE = [['all', 'All-Args Constructor'], ['constructor', 'Constructor'], ['equals', 'equals() and hashCode()'], ['getter', 'Getters'], ['accessors', 'Getters and Setters'], ['none', 'No-Args Constructor'], ['setter', 'Setters'], ['string', 'toString()']];
/** The same for the one field at whose type the caret stands. The original shows no key behind these. */
const MADE_FOR_ONE = [['getter', "Generate 'Getter'"], ['accessors', "Generate 'Getter' and 'Setter'"], ['setter', "Generate 'Setter'"]];

/** Every command in the order of the list: { id, label, key, tag }. The tag is another name that finds it, and that the row shows then. */
const COMMANDS = [
  { id: 'commentBlock', label: 'Comment with block comment', key: 'Ctrl+Shift+/' }, { id: 'commentLine', label: 'Comment with line comment', key: 'Ctrl+/' },
  ...MADE.map(([kind, name]) => ({ id: `generate:${kind}`, label: `Generate '${name}'`, key: 'Alt+Insert' })), ...MADE_FOR_ONE.map(([kind, label]) => ({ id: `generateOne:${kind}`, label })),
  { id: 'reformat', label: 'Reformat code', key: 'Ctrl+Alt+L' }, { id: 'rename', label: 'Rename', key: 'Shift+F6' },
  ...SURROUNDS.map(([kind, name]) => ({ id: `surround:${kind}`, label: `Surround with '${name}'`, key: 'Ctrl+Alt+T', tag: 'surround with' })),
  { id: 'signature', label: 'Change signature', key: 'Ctrl+F6' }, { id: 'declaration', label: 'Go to declaration', key: 'Ctrl+B' }, { id: 'copy', label: 'Copy', key: 'F5' }, { id: 'delete', label: 'Delete element', tag: 'delete' }, { id: 'move', label: 'Move', key: 'F6' },
  { id: 'imports', label: 'Optimize imports', key: 'Ctrl+Alt+O' }, { id: 'documentation', label: 'Quick documentation', key: 'Ctrl+Q' }, { id: 'safeDelete', label: 'Safe delete', key: 'Alt+Delete' }, { id: 'usages', label: 'Show usages', key: 'Ctrl+Alt+F7' },
  { id: 'hierarchy', label: 'Type hierarchy', key: 'Ctrl+H' }, { id: 'typeInfo', label: 'Type info', key: 'Ctrl+Shift+P' }, { id: 'reference', label: 'Copy reference', key: 'Ctrl+Alt+Shift+C' }, { id: 'extract', label: 'Extract method', key: 'Ctrl+Alt+M', tag: 'Introduce method' },
  { id: 'members', label: 'Go to members', key: 'Ctrl+F12', tag: 'File Structure' }, { id: 'inline', label: 'Inline', key: 'Ctrl+Alt+N' }, { id: 'constant', label: 'Introduce constant', key: 'Ctrl+Alt+C', tag: 'Extract constant' }, { id: 'field', label: 'Introduce field', key: 'Ctrl+Alt+F', tag: 'Extract field' },
  { id: 'parameter', label: 'Introduce parameter', key: 'Ctrl+Alt+P', tag: 'Extract parameter' }, { id: 'variable', label: 'Introduce variable', key: 'Ctrl+Alt+V', tag: 'Extract local variable' }, { id: 'templates', label: 'Show live templates', key: 'Ctrl+J' }
];
const GENERATE = MADE.map(([kind]) => `generate:${kind}`), GENERATE_ONE = MADE_FOR_ONE.map(([kind]) => `generateOne:${kind}`), SURROUND = SURROUNDS.map(([kind]) => `surround:${kind}`);
/** On an empty line of a class one dot puts the constructors that are written at once behind the others. */
const ONE_DOT = ['constructor', 'equals', 'getter', 'accessors', 'setter', 'all', 'none', 'string'].map(kind => `generate:${kind}`);
/** What the original offered at each kind of place. Those with a star were not looked at there; they take the commands of the nearest kind. */
const OFFERED = {
  name: ['commentBlock', 'reformat', 'rename', 'declaration', 'safeDelete', 'typeInfo', 'extract', 'members', 'variable'],
  /* * */ called: ['commentBlock', 'reformat', 'rename', 'declaration', 'documentation', 'usages', 'members'],
  declared: ['commentBlock', 'reformat', 'rename', 'usages', 'members'],
  literal: ['commentBlock', 'reformat', 'typeInfo', 'extract', 'members', 'constant', 'field', 'parameter', 'variable'],
  call: ['commentBlock', 'reformat', 'typeInfo', 'extract', 'members', 'inline', 'variable'],
  statement: ['commentBlock', 'reformat', ...SURROUND, 'delete', 'members'],
  block: ['commentBlock', 'commentLine', 'reformat', 'delete', 'extract', 'members'],
  rule: ['commentBlock', 'reformat', 'delete', 'members'],
  /* * */ part: ['commentBlock', 'reformat', 'members'],
  method: ['commentBlock', 'commentLine', 'reformat', 'rename', 'signature', 'delete', 'move', 'members', 'inline'],
  /* * */ type: ['commentBlock', 'commentLine', 'reformat', 'members'],
  methodName: ['commentBlock', 'reformat', 'rename', 'signature', 'move', 'documentation', 'usages', 'reference', 'members', 'inline'],
  className: ['commentBlock', ...GENERATE, 'reformat', 'rename', 'copy', 'move', 'documentation', 'usages', 'hierarchy', 'reference', 'members'],
  field: ['commentBlock', 'reformat', 'delete', 'members'],
  classBlank: [...GENERATE, 'reformat', 'imports', 'members', 'templates'],
  codeBlank: ['reformat', 'imports', 'members', 'templates'],
  parameter: ['commentBlock', 'reformat', 'rename', 'signature', 'move', 'usages', 'typeInfo', 'members'],
  parameterType: ['commentBlock', 'reformat', 'signature', 'declaration', 'move', 'documentation', 'hierarchy', 'reference', 'members'],
  receiver: ['commentBlock', 'reformat', 'signature', 'move', 'typeInfo', 'extract', 'members'],
  typeWord: ['commentBlock', ...GENERATE_ONE, 'reformat', 'declaration', 'documentation', 'safeDelete', 'hierarchy', 'members'],
  typeEnd: ['commentBlock', 'reformat', 'members'],
  imported: ['commentBlock', 'reformat', 'declaration', 'imports', 'documentation', 'safeDelete', 'members'],
  keyword: ['commentBlock', 'reformat', 'members']
};
/**
 * What a declared name has more, by what declares it: a statement of its own, a lambda without types, a test with instanceof, the head
 * of a record, an enum. The original also lists Type info at every declared name, Introduce constant, field and parameter at a variable
 * that gets a value where it is declared, Safe delete at the variable of a for and Move at a constant: here those commands could only
 * answer that they can't, so the rows are left out.
 */
const DECLARED = { local: ['safeDelete'], untyped: ['typeInfo'], test: ['typeInfo', 'extract'], component: ['copy', 'delete', 'move', 'documentation'], constant: ['delete', 'documentation'] };
/** The kinds that are values. */
const VALUES = new Set(['name', 'literal', 'call']);
/** The kinds behind which nothing has members, so that one dot shows the commands alone. */
const BARE = new Set(['statement', 'block', 'rule', 'part', 'method', 'type', 'field', 'classBlank', 'codeBlank']);
/** The kinds where a line of code can be logged: all but the parameters of a method and what stands with them, and the empty lines. */
const LOGGED = new Set(['name', 'called', 'declared', 'literal', 'call', 'statement', 'block', 'rule', 'method', 'methodName', 'className', 'field', 'typeWord', 'typeEnd', 'imported', 'keyword']);

// The same text is read for its place, its commands and what they write.
const files = [];
function read(text) { let found = files.find(item => item.text === text); if (!found) { files.unshift(found = { text, ...javaFile(text) }); files.length = Math.min(files.length, 3); } return found; }

const HIDDEN = /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"""(?:\\[\s\S]|[^\\])*?(?:"""|$)|"(?:\\.|[^"\\\r\n])*"?|'(?:\\.|[^'\\\r\n])*'?/gu;
/** Whether a place is inside a comment, a string or a character. */
function isHidden(text, at) {
  HIDDEN.lastIndex = 0;
  for (let found; (found = HIDDEN.exec(text)) && found.index < at;) {
    const end = found.index + found[0].length; if (end > at) return true;
    // A comment up to the end of its line, and what is not closed, go on where the caret stands.
    if (end === at && !/^(?:\/\*[\s\S]*\*\/|"""[\s\S]*"""|"(?!"")(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')$/u.test(found[0])) return true;
  }
  return false;
}
/** Whether the code of a text has more closing braces than opening ones. */
function closesMore(text) { const code = text.replace(HIDDEN, ''); return code.split('}').length > code.split('{').length; }

// What may stand behind the dots. Only two of them take more than one word: behind one the next word is the code that follows.
const DOTS = /(\.+)([\p{L}\p{N}_]*|(?<=[^.]\.\.|^\.\.)[\p{L}{'][\p{L}\p{N}_ '{}-]*)$/u, NUMBER = /(?:^|[^\p{L}\p{N}_$])\d[\d_]*$/u;
/**
 * The dots before a caret and what is typed behind them: { dots, at, filter, close, text }. `text` is the source without them, `at` where
 * they stood, `close` how many signs behind the filter are a bracket and a quote that the editor closed. Undefined where no command is asked for.
 * braces, quotes: whether the editor closes them at all. A brace typed behind dots is closed by nobody in Java (src/typed-pairs.js has no
 * such pair, and Smart Keys pairs one only behind =, ] and ->), so a brace behind the caret is code unless the caller knows better.
 */
function dotsAt(source, offset, { braces = false, quotes = true } = {}) {
  if (source.length > LONGEST || /[\p{L}\p{N}_$.]/u.test(source[offset] ?? '')) return undefined;
  const line = source.slice(source.lastIndexOf('\n', offset - 1) + 1, offset), found = DOTS.exec(line); if (!found) return undefined;
  const dots = found[1].length, filter = found[2], at = offset - dots - filter.length, count = sign => filter.split(sign).length - 1; if (dots > 2 || dots === 1 && NUMBER.test(line.slice(0, found.index))) return undefined;
  // A brace that the editor closed is one too many for the code. One that closes a block of the code was there before, and stays.
  const brace = Number(braces && source[offset] === '}' && count('{') > count('}') && closesMore(source.slice(0, at) + source.slice(offset))), close = brace + Number(quotes && source[offset + brace] === "'" && count("'") % 2 === 1);
  const text = source.slice(0, at) + source.slice(offset + close); return isHidden(text, at) ? undefined : { dots, at, filter, close, text };
}

const closed = (text, at) => `${text.slice(0, at)};${text.slice(at)}`;
/** Whether no code follows a place on its line. A comment is none, and one in stars may go on over lines: the code ended before it. */
function endsLine(text, at) {
  for (;;) {
    while (text[at] === ' ' || text[at] === '\t') at++; if (text.startsWith('//', at)) return true; if (!text.startsWith('/*', at)) return /^(?:\r?\n|$)/u.test(text.slice(at, at + 2));
    const stop = text.indexOf('*/', at + 2); if (stop < 0) return true; at = stop + 2;
  }
}
/** Whether a new statement can begin with a word, so that the code before it only lacks its semicolon. */
const begins = value => value === undefined || value === '}' || value === '@' || WORD.test(value) && !['instanceof', 'extends', 'implements', 'throws', 'permits'].includes(value);
/**
 * What stands before a place: { kind, start, end, name?, word?, isLast?, isOpen?, statement?, isBeside?, canVary?, owner? }. `start` and
 * `end` are the code a command works on, `word` the name the caret stands behind, `name` the one of the declaration around it.
 */
function placeAt(source, at) {
  const from = source.lastIndexOf('\n', at - 1) + 1, to = source.indexOf('\n', at), stop = to < 0 ? source.length : to;
  if (BLANK.test(source.slice(from, stop))) return blankAt(source, at);
  // Code that is being typed often lacks its semicolon. It is read with one. The values of an array need none: its brace ends the last of them.
  let file = read(source); const index = file.tokens.findIndex(token => token.end === at); if (index < 0) return undefined;
  const lacksEnd = () => { const around = partsAround(file.parts, at - 1); return around.some(node => node.type === 'block' || node.type === 'method' && node.body?.start < at) && around.find(node => ['block', 'array', 'class-body', 'switch'].includes(node.type))?.type !== 'array'; };
  const isOpen = !/^[;{}]$/u.test(file.tokens[index].value) && endsLine(source, at) && begins(file.tokens[index + 1]?.value) && lacksEnd();
  if (isOpen) file = read(closed(source, at));
  const place = codeAt(file, source, at, index); if (!place) return undefined;
  if (isOpen && place.isLast) place.isOpen = true;
  // The semicolon that was only put in for reading is no part of the code.
  if (isOpen) { for (const range of [place, place.statement, place.value]) if (range?.end > at) range.end--; if (place.whole?.[1] > at) place.whole[1]--; }
  return place;
}

function blankAt(text, at) {
  const { parts, tokens } = read(text), around = partsAround(parts, at), before = tokens.findLast(token => token.end <= at), next = tokens.find(token => token.start >= at);
  // A line that goes on with the code above it is no empty one: a chain of calls is written like this.
  if (!before || ![';', '{', '}', ':', '->'].includes(before.value)) return undefined;
  const method = around.find(node => node.type === 'method'), type = around.find(node => node.type === 'type'), inner = around.find(node => ['class-body', 'block', 'switch'].includes(node.type)); if (!inner || !type) return undefined;
  if (inner.type === 'class-body') {
    // The class of an anonymous object, or of a constant, has no name and no constructor of its own.
    if (inner.parent?.type !== 'type') return { kind: 'codeBlank', start: inner.parent?.start ?? inner.start, end: inner.end };
    return { kind: 'classBlank', start: type.start, end: type.end, name: type.name, isBeside: next?.start === inner.end - 1 || before.end === inner.start + 1 };
  }
  const isOwn = !!method?.body && method.start <= inner.start && method.end >= inner.end, holder = isOwn ? method : inner;
  return { kind: 'codeBlank', start: holder.start, end: holder.end, ...isOwn && { name: method.name, isBeside: before.end === method.body.start + 1 || next?.start === method.body.end - 1 } };
}

/** Whether every bracket between two places is closed: what is still being typed may end where the file does. */
function isClosed(tokens, start, end) { let depth = 0; for (const token of tokens) { if (token.start < start) continue; if (token.end > end) break; if (/^[([{]$/u.test(token.value)) depth++; else if (/^[)\]}]$/u.test(token.value)) depth--; } return depth === 0; }
/** The place in the tokens of the first one that begins at an offset or behind it. */
function tokenFrom(tokens, offset) { let low = 0, high = tokens.length; while (low < high) { const middle = low + high >> 1; if (tokens[middle].start < offset) low = middle + 1; else high = middle; } return low; }
/** The bracket that is open around a place of the tokens, as its place in them. */
function openBefore(tokens, at) { for (let depth = 0, index = at - 1; index >= 0; index--) { const { value } = tokens[index]; if (CLOSING.has(value)) depth++; else if (OPENING.has(value) && !depth--) return index; } return -1; }

/** Whether the word at a place of the tokens is the name of an annotation: @Mock, @org.checks.NonNull. */
function isAnnotation(tokens, at) { while (at > 1 && tokens[at - 1].value === '.') at -= 2; return tokens[at - 1]?.value === '@'; }
/** Whether the word at a place of the tokens can be the type of a name behind it: the String of String name. */
function isTypeWord(tokens, at) { const value = tokens[at]?.value; return value !== undefined && (PRIMITIVES.has(value) || value === 'var' || WORD.test(value) && !KEYWORDS.has(value) && !NO_TYPES.has(value) && !isAnnotation(tokens, at)); }
/**
 * Where a type begins that ends with the word or the bracket at a place of the tokens: String[], List<String>, java.util.List<String>.
 * -1 where none ends. The > of a comparison has no < with only the words of types between them, and the ? of List<?> stands behind
 * the < or a comma: behind a value it chooses between two others.
 */
function typeBegin(tokens, at) {
  while (tokens[at]?.value === ']' && tokens[at - 1]?.value === '[') at -= 2;
  if (tokens[at]?.value === '>') { let depth = 0; for (; at >= 0; at--) { const { value } = tokens[at]; if (value === '>') depth++; else if (value === '<') { if (!--depth) break; } else if (!WORD.test(value) && !['.', ',', '?', '&', '[', ']', '@'].includes(value) || value === '?' && !['<', ','].includes(tokens[at - 1]?.value)) return -1; } at--; }
  if (!isTypeWord(tokens, at)) return -1; while (at > 1 && tokens[at - 1].value === '.' && WORD.test(tokens[at - 2].value) && !KEYWORDS.has(tokens[at - 2].value)) at -= 2; return at;
}
const endsType = (tokens, at) => typeBegin(tokens, at) >= 0;
/** Whether a token can end a value, so that a sign behind it calculates with two of them. */
const endsValue = value => value !== undefined && (/^(?:["'\d)\]]|\.\d|\+\+$|--$)/u.test(value) || WORD.test(value) && (!KEYWORDS.has(value) || CONSTANTS.has(value) || value === 'this' || value === 'class'));
/**
 * Whether the value from one token to another ends a calculation: it stands behind a sign that calculates with two values, and the sign
 * behind it holds it no tighter. The size of count + size does, the one of count + size * 2 and of -size does not. A shift to the right is
 * read as two signs or three.
 */
function endsSum(tokens, first, last) {
  const shifts = at => tokens[at]?.value === '>' && tokens[at + 1]?.value === '>' && tokens[at].end === tokens[at + 1].start;
  let sign = first - 1; while (shifts(sign - 1)) sign--;
  const rank = endsValue(tokens[sign - 1]?.value) ? rankOf(sign < first - 1 ? '<<' : tokens[sign]?.value) : -1; return rank >= 0 && rankOf(shifts(last + 1) ? '<<' : tokens[last + 1]?.value) <= rank;
}
/** Where one of the things between commas begins, by the name it ends with: a parameter with its annotations, a component of a record, a constant of an enum. */
function listedFrom(tokens, name) {
  let first = name; for (let depth = 0; first > 0; first--) { const { value } = tokens[first - 1]; if (value === ')' || value === '>') depth++; else if (depth && (value === '(' || value === '<')) depth--; else if (!depth && ['(', ',', '{', ';'].includes(value)) break; }
  return first;
}
/** Such a thing with the comma that goes when it is deleted: the one behind it and the blank that follows, or the one before the last of them. [start, end] */
function withComma(text, tokens, first, last, start = tokens[first].start) {
  const comma = tokens[last + 1], after = tokens[last + 2]; if (comma?.value === ',') return [start, after && !text.slice(comma.end, after.start).includes('\n') ? after.start : comma.end];
  return [tokens[first - 1]?.value === ',' ? tokens[first - 1].start : start, tokens[last].end];
}
/** The pieces of code that declare local variables, as { start, end }: a declaration, the first part of a for and the resources of a try. */
const declaring = parts => parts.flatMap(node => node.type === 'declaration' ? [node] : node.type === 'for' && node.init ? [{ start: node.init[0], end: node.init[1] }] : node.type === 'try' ? node.resources.map(([start, end]) => ({ start, end })) : []);
/**
 * The names that such a piece declares, as places in the tokens: the first one behind its type, each further one behind a comma. A name
 * that is only used in a value is none of them, and neither is a word of the type.
 */
function declaredIn(tokens, { start, end }) {
  const from = tokenFrom(tokens, start), names = [];
  for (let index = from, depth = 0; index < tokens.length && tokens[index].end <= end; index++) {
    // Before the first name < and > are the brackets of its type, behind it they compare.
    const { value } = tokens[index]; if (OPENING.has(value) || value === '<' && !names.length) { depth++; continue; } if (CLOSING.has(value) || value === '>' && !names.length) { depth--; continue; }
    if (depth || index === from || !WORD.test(value) || KEYWORDS.has(value)) continue; let next = index + 1; while (tokens[next]?.value === '[' && tokens[next + 1]?.value === ']') next += 2;
    if (['=', ',', ';'].includes(tokens[next]?.value) && (names.length ? tokens[index - 1].value === ',' : ['>', ']'].includes(tokens[index - 1].value) || isTypeWord(tokens, index - 1))) names.push(index);
  }
  return names;
}

function codeAt({ parts, tokens }, text, at, index) {
  const token = tokens[index], { value } = token, next = tokens[index + 1], before = tokens[index - 1], word = { start: token.start, end: token.end }, ends = parts.filter(node => node.end === at).sort((a, b) => a.start - b.start || parts.indexOf(b) - parts.indexOf(a));
  /** Whether the code stands in a body, where a variable can be put before it. */
  const isCode = partsAround(parts, token.start).some(node => ['method', 'initializer', 'lambda'].includes(node.type) && node.body?.type === 'block' && token.start > node.body.start), isLine = next && !text.slice(at, next.start).includes('\n');
  /** Whether a statement can begin at a place: foo("a" is read as one that begins behind the bracket. */
  const startsHere = start => { const at = tokens.findIndex(item => item.start === start); return [';', '{', '}', ')', ':', '->', 'else', 'do'].includes(tokens[at - 1]?.value); };
  /** A value, with the statement it ends. The throw behind the arrow of a case is none that could go into another one. */
  const value$ = (kind, start, more = {}) => {
    const statement = next?.value === ';' && isCode ? partsAround(parts, token.start).find(node => STATEMENTS.has(node.type) && node.end === next.end && !node.parent?.arrow && isClosed(tokens, node.start, at) && startsHere(node.start)) : undefined;
    return { kind, start, end: at, isCode, ...statement && { isLast: true, statement: { start: statement.start, end: statement.end, type: statement.type } }, ...more };
  };
  if (value === '}') {
    // The statements behind the colon of a case end where the last of them does, and that one is meant.
    const whole = ends.find(node => !(node.type === 'case' && !node.arrow) && isClosed(tokens, node.start, at)); if (!whole) return undefined; const start = startOf(tokens, whole);
    if (whole.type === 'method') return { kind: 'method', start, end: at, name: whole.name, head: headOf(whole), isConstructor: whole.isConstructor }; if (whole.type === 'type' || whole.type === 'local-class') return { kind: 'type', start: whole.type === 'type' ? start : whole.start, end: at };
    if (whole.isExpression || EXPRESSIONS.has(whole.type)) return value$('call', ends.filter(node => node.isExpression || EXPRESSIONS.has(node.type)).at(-1).start); if (whole.type === 'array') return undefined;
    // The body of an if that goes on, of a loop or of a case can't go or be commented out alone.
    const isWhole = whole.type === 'initializer' || STATEMENTS.has(whole.type) && (whole.type !== 'block' || ['block', undefined].includes(whole.parent?.type) || whole.parent.type === 'case' && !whole.parent.arrow);
    return { kind: isWhole ? 'block' : 'part', start: whole.bodyStart ?? whole.start, end: at, ...whole.type === 'initializer' && { isInitializer: true } };
  }
  if (value === ';') {
    // What stands behind the arrow of a case can't go alone, and no other statement may stand there: a throw is no exception. The whole rule goes.
    const rule = partsAround(parts, at - 1).find(node => node.type === 'case' && node.end === at); if (rule?.arrow) return { kind: 'rule', start: rule.bodyStart, end: at, whole: [rule.start, at], type: rule.isStatement ? 'throw' : 'expression' };
    const whole = ends.find(node => (node.type === 'field' || node.type === 'method' || STATEMENTS.has(node.type)) && isClosed(tokens, node.start, at));
    return whole && { kind: whole.type === 'field' ? 'field' : whole.type === 'method' ? 'method' : 'statement', start: whole.start, end: at, name: whole.names?.[0] ?? whole.name, ...whole.type === 'method' && { isAbstract: true, head: headOf(whole) }, type: whole.type };
  }
  /** The method in whose head the place stands, behind its name. */
  const headAt = () => parts.find(node => node.type === 'method' && node.name && token.start > node.name[1] && at <= (node.body?.start ?? node.end));
  if (value === ')' || value === ']' || value === '>') {
    const whole = value === '>' ? undefined : ends.filter(node => ['call', 'creation', 'value', 'new-array'].includes(node.type)).at(-1), name = whole?.type === 'call' ? calledName(tokens, index) : undefined;
    // this(…) and super(…) are no values.
    if (whole) return whole.type === 'call' && !name ? { kind: 'part', start: whole.start, end: at } : value$('call', whole.start, { name });
    // A type that ends in a bracket, before the name it is given to: List<String> names. One that a method gives back belongs to the method.
    const first = value !== ')' && isLine && WORD.test(next.value) && !KEYWORDS.has(next.value) && tokens[index + 2]?.value !== '(' ? typeBegin(tokens, index) : -1; if (first < 0) return undefined;
    // Only the word behind it tells a type from a comparison: a > b. It is one where that word is declared.
    const head = headAt(), start = tokens[first].start, named = codeAt({ parts, tokens }, text, next.end, index + 1)?.kind; if (named !== 'declared' && named !== 'parameter') return undefined; if (named === 'declared') return { kind: 'typeEnd', start, end: at };
    // Of a parameter it has what the method has. Behind the brackets of an array the dots are on their way to "...", and nothing is offered.
    return value === ']' ? undefined : { kind: 'parameterType', start, end: at, name: head.name, head: headOf(head), isConstructor: head.isConstructor, isWhole: true };
  }
  // An increment behind its variable is a value too, though none that a variable could keep in its place.
  if (value === '++' || value === '--') { const whole = ends.find(node => node.type === 'unary'); return whole && value$('call', whole.start, { isStep: true }); }
  if (/^["'\d]/u.test(value) || /^\.\d/u.test(value) || CONSTANTS.has(value)) return value$('literal', token.start);
  if (!WORD.test(value) || text[token.start - 1] === '\\') return undefined;

  const same = range => range?.[0] === token.start, type = parts.find(node => node.type === 'type' && same(node.name)); if (type) return { kind: 'className', start: startOf(tokens, type), end: type.end, name: type.name, word };
  const method = parts.find(node => node.type === 'method' && same(node.name)); if (method) return { kind: 'methodName', start: method.start, end: method.end, name: method.name, head: headOf(method), word, isConstructor: method.isConstructor, isAbstract: !method.body };
  const head = headAt(), list = head?.parameters ?? []; if (list.some(item => same(item.name))) return { kind: 'parameter', ...word, name: head.name, head: headOf(head), word, isConstructor: head.isConstructor };
  if (parts.some(node => node.type === 'labeled' && node.start === token.start && next?.value === ':') || ['break', 'continue', 'package'].includes(before?.value)) return undefined;
  // this and the class of a type are values, though they end in a keyword.
  if ((value === 'this' || value === 'class' && before?.value === '.') && !['(', '.', '::'].includes(next?.value)) {
    let first = index; while (first > 1 && tokens[first - 1].value === '.') { first -= 2; while (first > 1 && tokens[first].value === ']' && tokens[first - 1].value === '[') first -= 2; }
    // Behind its type in the head of a method this is the receiver, the object the method is called on: it has a type like a value, and belongs to the method like a parameter.
    if (head && value === 'this' && endsType(tokens, first - 1)) return { kind: 'receiver', start: tokens[first].start, end: at, name: head.name, head: headOf(head), isConstructor: head.isConstructor };
    // Like a value that is written out they name no variable and call nothing. A constant can't hold the object it belongs to.
    return value$('literal', tokens[first].start, value === 'this' ? { isSelf: true } : {});
  }
  // Behind the type of a parameter a third dot can follow. A type of the language has nothing else to offer there, and no list opens.
  const own = list.find(item => item.name[0] > at), canVary = own !== undefined && next?.start === own.name[0]; if (canVary && PRIMITIVES.has(value)) return undefined;
  if (KEYWORDS.has(value) || ['record', 'sealed', 'permits', 'non', 'yield'].includes(value) && next && WORD.test(next.value) && isLine) return { kind: 'keyword', ...word };
  // A word of an import or of the package: only the last one names something.
  let back = index; while (back > 1 && tokens[back - 1].value === '.' && WORD.test(tokens[back - 2].value)) back -= 2; const lead = tokens[back - 1]?.value === 'static' ? tokens[back - 2]?.value : tokens[back - 1]?.value;
  if (lead === 'package') return undefined; if (lead === 'import') return next?.value === ';' && (/^\p{Lu}/u.test(value) || tokens[back - 1].value === 'static') ? { kind: 'imported', ...word, word } : undefined;

  const isWord = item => item && WORD.test(item.value) && !KEYWORDS.has(item.value);
  if (own && !['@', '='].includes(before?.value)) return { kind: 'parameterType', ...word, name: head.name, head: headOf(head), word, isConstructor: head.isConstructor, canVary };
  const inner = partsAround(parts, token.start), isLabel = inner[0]?.type === 'case' && at <= inner[0].bodyStart, lambda = inner.find(node => node.type === 'lambda' && node.body && at <= node.body.start);
  /** A name that is declared at the word. as: what declares it, where that gives it more commands. */
  const declared = (as, more) => ({ kind: 'declared', ...word, word, ...as && { as }, ...more });
  if (parts.some(node => node.type === 'field' && node.names.some(same))) return declared();
  // A constant of an enum goes with its comma, and with the comment above it like any member.
  const constant = parts.find(node => node.type === 'constant' && same(node.name));
  if (constant) { const first = listedFrom(tokens, index); return declared('constant', { whole: withComma(text, tokens, first, tokenFrom(tokens, constant.end) - 1, commentsBefore(text, tokens[first - 1]?.end ?? 0, tokens[first].start).at) }); }
  if (!isLabel && next?.value === '->') return declared('untyped');
  /** Whether a word stands where a name is given: behind the word of a type, and not as the name of a method. */
  const isNamed = place => isTypeWord(tokens, place - 1) && tokens[place + 1]?.value !== '(';
  // The same where no statement stands: a component of a record, the variable of a for or of a pattern, a parameter of a lambda with its type.
  const inRecord = () => [',', ')'].includes(next?.value) && parts.some(node => node.type === 'type' && node.word === 'record' && token.start > node.name[1] && at <= node.body.start), inFor = () => next?.value === ':' && tokens[openBefore(tokens, index) - 1]?.value === 'for';
  const inPattern = () => isLabel || parts.some(node => node.type === 'instanceof' && node.start < token.start && at <= node.end && tokens.some(item => item.value === 'instanceof' && item.start > node.start && item.end < token.start));
  /**
   * A name behind its type. The variable that ends a test with instanceof stands for the test, which is the value there. A component goes
   * with its comma. A statement that declares a variable can go as a whole; the head of a for, of a try or of a catch can't.
   */
  const typed = () => {
    const test = inner.find(node => node.type === 'instanceof' && node.end === at && node.start < token.start); if (test) return declared('test', { value: { start: test.start, end: at }, isCode });
    if (inRecord()) return declared('component', { whole: withComma(text, tokens, listedFrom(tokens, index), index) });
    return declared(inner.some(node => node.type === 'declaration' && declaredIn(tokens, node).includes(index)) ? 'local' : undefined);
  };
  if (isNamed(index)) return typed();
  // String[] names, List<String> names and the second name of int a, b: what a statement, a for or a try declares at this place.
  if (['>', ']', ','].includes(before?.value) && declaring(parts).some(piece => piece.start <= token.start && at <= piece.end && declaredIn(tokens, piece).includes(index))) return typed();
  if (before?.value === '...' || ['>', ']'].includes(before?.value) && endsType(tokens, index - 1) && (inRecord() || inFor() || lambda || inPattern())) return typed();
  const inHead = head || parts.some(node => node.type === 'type' && token.start > node.name[1] && at <= node.body.start), isVariable = () => tokens.some((item, place) => item.value === value && place !== index && isNamed(place));
  if (['new', '@', 'extends', 'implements', 'throws', 'instanceof', 'permits'].includes(before?.value) || inHead || isLine && isWord(next) || /^\p{Lu}(?:$|.*\p{Ll})/u.test(value) && next?.value !== '(' && !isVariable()) {
    // In front of the name of a variable or of a field the word belongs to that declaration: Safe delete takes the declaration, and a field can get its accessors.
    const owner = inner.find(node => node.type === 'field' || node.type === 'declaration'), [local] = owner?.type === 'declaration' ? declaredIn(tokens, owner) : [], of = owner?.type === 'field' ? owner.names[0] : local === undefined ? undefined : [tokens[local].start, tokens[local].end];
    // What an annotation is given stands in front of the name too, in brackets: that is a value, and no part of the type.
    const isOwn = of && at <= of[0] && !(tokens[openBefore(tokens, index)]?.start > owner.start);
    return { kind: 'typeWord', ...word, word, ...isAnnotation(tokens, index) && { isAnnotation: true }, ...isOwn && { of, ...owner.type === 'field' && { field: text.slice(...of) } } };
  }
  if (next?.value === '(' || before?.value === '::') return { kind: 'called', ...word, word }; if (lambda) return declared('untyped');
  let first = index; while (first > 1 && tokens[first - 1].value === '.' && (isWord(tokens[first - 2]) || ['this', 'super'].includes(tokens[first - 2].value))) first -= 2;
  // Behind a call its value goes on: makes().size.
  const chain = tokens[first - 1]?.value === '.' ? ends.find(node => node.type === 'value') : undefined, start = chain?.start ?? tokens[first].start;
  /** Whether a word of the tokens gives a variable its name: behind its type, as a parameter of a lambda, or as a further name of a declaration. */
  const declares = place => {
    const front = tokens[place - 1]?.value, behind = tokens[place + 1]?.value; if (front === '.' || behind === '(') return false;
    if (isTypeWord(tokens, place - 1) || behind === '->' || ['>', ']', '...'].includes(front) && endsType(tokens, place - (front === '...' ? 2 : 1))) return true; if (front !== ',' && front !== '(') return false;
    let end = place + 1; while (tokens[end]?.value === ',' && WORD.test(tokens[end + 1]?.value ?? '')) end += 2; if (tokens[end]?.value === ')' && tokens[end + 1]?.value === '->') return true;
    return front === ',' && declaring(parts).some(piece => piece.start <= tokens[place].start && tokens[place].end <= piece.end && declaredIn(tokens, piece).includes(place));
  };
  /** Whether the name is a variable of the code around it, a parameter or one declared before the place. Any other name is a member of a class, which has documentation. */
  const isLocal = () => { const around = inner.findLast(node => ['method', 'initializer', 'lambda'].includes(node.type)); if (!around) return false; for (let place = tokenFrom(tokens, around.start); place < index; place++) if (tokens[place].value === value && declares(place)) return true; return false; };
  const isSum = endsSum(tokens, tokenFrom(tokens, start), index);
  return value$('name', start, { word, ...isLabel && { isCode: false }, isChanged: ASSIGNS.has(next?.value) || ['++', '--'].includes(before?.value), ...(first !== index || !isLocal()) && { isMember: true }, ...isSum && { isSum } });
}
const headOf = method => [method.start, method.body?.start ?? method.end];
/** The words and the annotations before a class belong to it. */
function startOf(tokens, node) {
  if (node.type !== 'type') return node.start; let at = tokens.findIndex(token => token.start === node.start);
  for (;;) {
    const before = tokens[at - 1]?.value; if (/^(?:public|protected|private|static|final|abstract|sealed|strictfp)$/u.test(before ?? '')) { at--; continue; } if (before === '-' && tokens[at]?.value === 'sealed') { at -= 2; continue; }
    let name = at - 1; if (before === ')') { for (let depth = 0; name >= 0; name--) { if (tokens[name].value === ')') depth++; else if (tokens[name].value === '(' && !--depth) break; } name--; }
    while (name > 1 && tokens[name - 1].value === '.') name -= 2; if (name < 1 || !WORD.test(tokens[name].value) || tokens[name - 1].value !== '@') break; at = name - 1;
  }
  return tokens[at]?.start ?? node.start;
}
/** The name in front of the brackets that end with a token. */
function calledName(tokens, at) {
  for (let depth = 0, index = at; index >= 0; index--) { const { value } = tokens[index]; if (value === ')') depth++; else if (value === '(' && !--depth) { const name = tokens[index - 1]; return name && WORD.test(name.value) && !KEYWORDS.has(name.value) ? [name.start, name.end] : undefined; } } return undefined;
}

/**
 * Where that is looked for which Alt+Enter offers for a place: { at, from, to, isCall }. The intentions of a block are those at its first
 * word and the ones of a method those at its name; the problems count that lie between from and to. isCall: the call may have no value.
 */
function offersAt(text, at, place) {
  const { kind, start, end, head, name, word } = place; if (['classBlank', 'codeBlank', 'part', 'type'].includes(kind)) return undefined;
  if (kind === 'block') { const line = text.indexOf('\n', start); return { at: start, from: start, to: line < 0 ? end : Math.min(line, end) }; }
  if (head) return { at: kind === 'method' ? name?.[1] ?? start : at, from: head[0], to: head[1] }; if (kind === 'className') return { at, from: word.start, to: word.end }; if (kind === 'field') return { at, from: start, to: end };
  if (kind === 'imported') return { at, from: text.lastIndexOf('\n', at - 1) + 1, to: at };
  const around = partsAround(read(text).parts, Math.min(start, at - 1)).find(node => node.type === 'field' || STATEMENTS.has(node.type)), isSimple = ['field', 'declaration', 'expression', 'return', 'throw', 'yield', 'assert', 'jump'].includes(around?.type);
  return { at, from: isSimple ? around.start : at, to: isSimple ? around.end : at, ...kind === 'call' && place.statement?.type === 'expression' && place.statement.start === start && { isCall: true } };
}

/**
 * What each Generate command would write into the class at a place: { "generate:all": code }. A command that can write nothing is missing.
 * field: the name of the one field that is meant; only its accessors are answered then, as { "generateOne:getter": code }.
 */
function generatedAt(text, at, { field } = {}) {
  const file = read(text); file.package ??= packageOf(text); const own = classAt(text, at, file), made = {}; if (!own || !['class', 'enum', 'record'].includes(own.kind)) return made;
  const step = stepOf(own), typesOf = list => G.signatureOf({ name: '', parameters: list }), has = list => own.members.some(item => item.kind === 'constructor' && typesOf(item.parameters) === typesOf(list)), fields = G.constructorFields(own), needed = fields.filter(G.isNeeded), instance = G.instanceFields(own), gets = G.accessorFields(own, 'get'), sets = G.accessorFields(own, 'set');
  if (field !== undefined) {
    const get = gets.find(item => item.name === field), set = sets.find(item => item.name === field), getter = get && G.getterText(own, get, { step }), setter = set && G.setterText(own, set, { step });
    if (getter) made['generateOne:getter'] = getter; if (setter) { made['generateOne:setter'] = setter; made['generateOne:accessors'] = [getter, setter].filter(Boolean).join('\n\n'); } return made;
  }
  const put = (kind, ...codes) => { if (codes.length) made[`generate:${kind}`] = codes.join('\n\n'); }, isRecord = own.kind === 'record', first = needed.length ? needed : fields.slice(0, 1);
  put('constructor', isRecord ? G.compactText(own) : G.constructorText(own, first, { step })); put('string', G.stringText(own, instance, { step }).text);
  if (!isRecord && fields.length && !has(fields)) put('all', G.constructorText(own, fields, { step })); if (!isRecord && !has([])) put('none', G.constructorText(own, [], { step }));
  if (own.kind !== 'enum' && instance.length) put('equals', G.equalsText(own, instance, { step }).text, G.hashText(own, instance, { step }).text);
  put('getter', ...gets.map(field => G.getterText(own, field, { step }))); put('setter', ...sets.map(field => G.setterText(own, field, { step })));
  if (sets.length) put('accessors', ...G.accessorFields(own, 'both').flatMap(field => [...gets.some(item => item.name === field.name) ? [G.getterText(own, field, { step })] : [], ...sets.some(item => item.name === field.name) ? [G.setterText(own, field, { step })] : []]));
  return made;
}

/** The commands for a place, in the order of the list. generated: what generatedAt answers. */
function commandsFor(text, place, { dots = 2, generated = {} } = {}) {
  if (!place || !OFFERED[place.kind]) return []; const wanted = new Set(OFFERED[place.kind]), drop = (...ids) => { for (const id of ids) wanted.delete(id); };
  if (place.as) for (const id of DECLARED[place.as]) wanted.add(id);
  if (place.isBeside && place.name) wanted.add(place.kind === 'classBlank' ? 'rename' : 'signature');
  // A value at the end of its statement can also take the statement into a block.
  if (place.isLast && VALUES.has(place.kind)) for (const id of SURROUND) wanted.add(id);
  for (const id of GENERATE) if (!generated[id]) wanted.delete(id); if (place.kind === 'typeWord') for (const id of GENERATE_ONE) if (!generated[id]) wanted.delete(id);
  if ((VALUES.has(place.kind) || place.value) && !place.isCode) drop('extract', 'parameter', 'variable'); if (place.isChanged) drop('extract', 'variable'); if (place.isInitializer) drop('extract');
  // A member of a class has documentation. Introduce variable is for one value: not for the calculation that a name ends, nor for an increment.
  if (place.isMember) wanted.add('documentation'); if (place.isSum || place.isStep) drop('variable'); if (place.isSelf) drop('constant');
  // The word of a type has Safe delete for the variable or the field it declares, and the name of an annotation has no types above it to show.
  if (place.kind === 'typeWord' && !place.of) drop('safeDelete'); if (place.isAnnotation) drop('hierarchy'); if (place.isWhole) drop('declaration', 'documentation', 'hierarchy', 'reference');
  if (!place.name) drop('inline', 'signature', ...place.kind === 'method' ? ['rename', 'move'] : []); if (place.isConstructor) drop('inline', 'move'); if (place.isAbstract) drop('inline');
  for (const [id, isLine] of [['commentBlock', false], ['commentLine', true]]) if (wanted.has(id) && !commentOf(text, place, isLine)) wanted.delete(id);
  const list = COMMANDS.filter(command => wanted.has(command.id)); if (dots !== 1 || place.kind !== 'classBlank') return list;
  return [...ONE_DOT.flatMap(id => list.filter(command => command.id === id)), ...list.filter(command => !ONE_DOT.includes(command.id))];
}

/** Where a name begins with the typed text at one of its words, ignoring upper and lower case. */
function wordAt(name, typed) {
  const text = name.toLowerCase(), wanted = typed.toLowerCase(); for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) if (!at || !LETTER.test(text[at - 1]) || !LETTER.test(text[at])) return at; return -1;
}
/**
 * How the typed text finds a command: by its name, or by its other name, in which the first two letters may be exchanged. { isTag, rest }
 * or undefined. The other name typed out whole wins over the name, though that begins with the same words, and the row stands first
 * then (isWhole): Delete element Tag: 'delete'.
 */
function matchOf({ label, tag }, typed) {
  if (!typed) return { isTag: false, rest: label }; if (tag && tag.toLowerCase() === typed.toLowerCase()) return { isTag: true, isWhole: true, rest: '' };
  const at = wordAt(label, typed); if (at >= 0) return { isTag: false, rest: label.slice(at + typed.length) }; if (!tag) return undefined;
  const other = typed.length > 1 ? typed[1] + typed[0] + typed.slice(2) : typed, found = Math.max(wordAt(tag, typed), wordAt(tag, other)); return found < 0 ? undefined : { isTag: true, rest: tag.slice(found + typed.length) };
}

// ----- What a command writes. Edits are [start, end, text] in the text without the dots.

const rangeOf = place => ['className', 'methodName'].includes(place.kind) ? place.word : place;
/** The edits that comment a piece of code, and how far the caret goes. Undefined when the code itself would end the comment. */
function commentOf(text, place, isLine) {
  const { start, end } = rangeOf(place), code = text.slice(start, end);
  if (isLine) { if (/\\u+000[aAdD]/u.test(code)) return undefined; const edits = []; for (let at = text.lastIndexOf('\n', start - 1) + 1; at < end;) { edits.push([at, at, '//']); const next = text.indexOf('\n', at); if (next < 0) break; at = next + 1; } return { edits, move: edits.length * 2 }; }
  if (/\*(?:\/|\\u+002[fF])|\\u+002[aA]/u.test(code)) return undefined; return { edits: [[start, start, '/*'], [end, end, '*/']], move: ['block', 'rule', 'part', 'method', 'type'].includes(place.kind) ? 4 : 2 };
}
/**
 * The code that Delete element takes out, as [start, end]. A method and a field take the comments right above them along, their
 * documentation and a line comment alike: they would describe the next member otherwise. The statement behind the arrow of a case goes
 * with its whole rule, a component of a record and a constant of an enum with a comma. The window beside the list shows this code.
 */
function deletedCode(text, place) {
  if (place.whole) return place.whole; if (!['method', 'field'].includes(place.kind)) return [place.start, place.end];
  const { tokens } = read(text), before = tokens[tokenFrom(tokens, place.start) - 1]?.end ?? 0; return [commentsBefore(text, before, place.start).at, place.end];
}
/** What goes when an element is deleted: with its lines when nothing else stands on them, and with one of the empty lines around a member. */
function deletionOf(text, place) {
  const [start, end] = deletedCode(text, place);
  const from = text.lastIndexOf('\n', start - 1) + 1, to = text.indexOf('\n', end), stop = to < 0 ? text.length : to; if (text.slice(from, start).trim() || text.slice(end, stop).trim()) return [start, end];
  const last = to < 0 ? stop : stop + 1, above = text.slice(0, from), below = /^[ \t]*\r?\n/u.exec(text.slice(last))?.[0].length ?? 0; return [from, below && /(?:^|\n)[ \t]*\r?\n$/u.test(above) ? last + below : last];
}
/** The code that Reformat code works on: nothing for a single word. */
const formatted = place => ['name', 'called', 'declared', 'literal', 'keyword', 'parameter', 'parameterType', 'receiver', 'typeWord', 'imported', 'className', 'methodName'].includes(place.kind) ? undefined : { start: place.start, end: place.end };

/**
 * The edits of the formatter that belong to a place, and where the caret goes: { edits, caret }. The blanks before the element belong to it
 * when it is the first of its line. The empty line the caret stands on keeps its indentation.
 */
function formatEdits(text, at, place, found) {
  const { start, end } = place, isFirst = BLANK.test(text.slice(text.lastIndexOf('\n', start - 1) + 1, start)), from = isFirst ? text.slice(0, start).trimEnd().length : start; let caret = at, edits = found.filter(([a, b]) => a >= from && b <= end && (a < b || a < end)).sort((a, b) => a[0] - b[0]);
  const own = place.kind.endsWith('Blank') && edits.find(([a, b]) => a <= at && at <= b);
  if (own) {
    const rows = own[2].split('\n'), row = text.slice(own[0], at).split('\n').length - 1; edits = edits.filter(item => item !== own);
    if (row && row < rows.length - 1) { rows[row] = text.slice(text.lastIndexOf('\n', at - 1) + 1, at) + (rows[row].endsWith('\r') ? '\r' : ''); edits.push([own[0], own[1], rows.join('\n')]); caret = own[0] + rows.slice(0, row + 1).join('\n').replace(/\r$/u, '').length; } else caret = at;
  }
  for (const [a, b, words] of edits) if (b <= (own ? own[0] : at)) caret += words.length - (b - a);
  return { edits, caret };
}

/** The variables of a method that a statement reads and nobody changes, as places for the word final: an object can hold only those. */
function finalsFor(text, { start, end }) {
  const { parts, tokens } = read(text), method = partsAround(parts, start).find(node => node.type === 'method' && node.body), places = []; if (!method) return places;
  const names = new Set(tokens.flatMap((token, index) => token.start >= start && token.end <= end && WORD.test(token.value) && !KEYWORDS.has(token.value) && !['.', '::', '@'].includes(tokens[index - 1]?.value) && tokens[index + 1]?.value !== '(' ? [token.value] : [])), from = method.name?.[1] ?? method.start;
  /** Whether a variable gets another value somewhere in the method than where it is declared. */
  const isChanged = own => tokens.some((token, index) => index !== own && token.value === tokens[own].value && token.start >= from && token.end <= method.end && tokens[index - 1]?.value !== '.' && (ASSIGNS.has(tokens[index + 1]?.value) || ['++', '--'].includes(tokens[index - 1]?.value)));
  // What is known at the statement: each parameter by itself, and the names of one declaration in a block around it together, because one final stands for all of them.
  const known = [...method.parameters.map(item => tokenFrom(tokens, item.name[0])).map(name => ({ start: tokens[listedFrom(tokens, name)].start, names: [name] })),
    ...parts.filter(node => node.type === 'declaration' && node.start >= method.body.start && node.end <= start && node.parent?.start <= start && end <= node.parent.end).map(node => ({ start: node.start, names: declaredIn(tokens, node) }))];
  for (const name of names) {
    const own = known.find(item => item.names.some(index => tokens[index].value === name));
    if (!own || places.includes(own.start) || tokens.slice(tokenFrom(tokens, own.start), own.names[0]).some(token => token.value === 'final') || own.names.some(isChanged)) continue;
    places.push(own.start);
  }
  return places.sort((a, b) => a - b);
}
const EMPTY = { boolean: 'false', char: "'\\0'", byte: '0', short: '0', int: '0', long: '0', float: '0', double: '0' };
/**
 * A variable that a block would hide from the code behind it: { start, declaration }. It is declared in front of the block, and `start` is
 * where the rest of its statement begins. Undefined when nothing needs it, or when its declaration can't stand alone.
 */
function movedOut(text, place) {
  const { start, end } = place.statement ?? place, { parts, tokens } = read(place.isOpen ? closed(text, end) : text), node = parts.find(item => item.type === 'declaration' && item.start === start), around = node && partsAround(parts, start).find(item => item.type === 'block' || item.type === 'case'); if (!around) return undefined;
  const from = tokenFrom(tokens, start), names = declaredIn(tokens, node);
  const isNeeded = index => tokens.some((token, at) => token.start >= node.end && token.end <= around.end && token.value === tokens[index].value && tokens[at - 1].value !== '.' && tokens[at + 1]?.value !== '('); if (!names.some(isNeeded)) return undefined;
  const [name] = names, words = tokens.slice(from, name).map(token => token.value); if (names.length > 1 || words.includes('var') || words.includes('final') || tokens[name + 1].value !== '=' || tokens[name + 2].value === '{') return undefined;
  // The word right before the name is the whole type when it is one of the language: an annotation may stand before it, and int[] ends in a bracket.
  return { start: tokens[name].start, declaration: `${text.slice(start, tokens[name].end)} = ${Object.hasOwn(EMPTY, words.at(-1)) ? EMPTY[words.at(-1)] : 'null'};` };
}
/**
 * The statement of a place inside a new one: { edits, select, isNamed }. select is a range of the text afterwards, isNamed says that the
 * selected name is still to be chosen. An object can't change a variable of the method, so its declaration goes into the object with it.
 */
function surroundOf(text, place, kind, { step = '    ' } = {}) {
  const { start, end } = place.statement ?? place, out = kind === 'runnable' ? undefined : movedOut(text, place);
  const eol = text.includes('\r\n') ? '\r\n' : '\n', indent = /^[ \t]*/u.exec(text.slice(text.lastIndexOf('\n', start - 1) + 1, start))[0], line = `${eol}${indent}`, taken = new Set(read(text).tokens.map(token => token.value)), free = (...names) => names.find(name => !taken.has(name)) ?? free(...names.map(name => `${name}1`));
  const rows = `${indent}${text.slice(out?.start ?? start, end)}${place.isOpen ? ';' : ''}`.split(/\r?\n/u), body = deep => rows.map(row => row.trim() ? step.repeat(deep) + row : row).join(eol), inner = `{${eol}${body(1)}${line}}`, error = free('e', 'ex', 'exception'), thrown = `throw new RuntimeException(${error});`;
  // What stands before the part that is selected afterwards, that part, and what stands behind it.
  const [before, selected, after] = {
    if: ['if (', '', `) ${inner}`], ifElse: ['if (', '', `) ${inner} else {${line}}`], while: ['while (', 'true', `) ${inner}`], for: ['for (', '', `) ${inner}`], doWhile: [`do ${inner} while (`, 'true', ');'], synchronized: ['synchronized (', '', `) ${inner}`], braces: [inner, '', ''],
    tryCatch: [`try ${inner} catch (Exception ${error}) {${line}${step}`, thrown, `${line}}`], tryCatchFinally: [`try ${inner} catch (Exception ${error}) {${line}${step}`, thrown, `${line}} finally {${line}}`], tryFinally: [`try ${inner} finally {${line}${step}`, '', `${line}}`],
    runnable: ['Runnable ', free('runnable'), ` = new Runnable() {${line}${step}public void run() {${eol}${body(2)}${line}${step}}${line}};`]
  }[kind];
  const lead = out ? `${out.declaration}${line}` : '', finals = kind === 'runnable' ? finalsFor(text, { start, end }) : [], from = start + finals.length * 6 + lead.length + before.length;
  return { edits: [...finals.map(at => [at, at, 'final ']), [start, end, lead + before + selected + after]], select: [from, from + selected.length], isNamed: kind === 'runnable' };
}

// ----- What the window beside the list says

const MOST_LINES = 60, ABOUT = {
  rename: 'Gives this another name, here and wherever it is used.', signature: 'Changes the name, the parameters and the result of this method together with its calls.', declaration: 'Goes to the place where this is declared.', copy: 'Makes another class like this one, under a name of its own.', move: 'Puts this into another class or package and corrects what uses it.',
  imports: 'Puts the imports of this file in order and takes out those that nothing uses.', documentation: 'Shows the documentation of this at the caret.', safeDelete: 'Deletes this after a search for the places that still use it.', usages: 'Lists the places that use this.', hierarchy: 'Shows the types above and below this one.', typeInfo: 'Shows the type of this expression.',
  reference: 'Puts the full name of this on the clipboard.', extract: 'Makes a method of this code and calls it here.', members: 'Shows the members of this file in a list, to go to one of them.', inline: 'Puts the body of this method where it is called.', constant: 'Keeps this value in a constant of the class.', field: 'Keeps this value in a field of the class.',
  parameter: 'Lets the callers of this method pass this value.', variable: 'Keeps this value in a local variable.', templates: 'Shows the live templates that fit this place.'
}, STYLED = { classBlank: 'Puts the code of this class in the form of the code style.', codeBlank: 'Puts the code of this method in the form of the code style.' };
/** A piece of code from the first column on, not too long, and the number of its first line. */
function shownCode(text, start, end) {
  const lead = /^[ \t]*/u.exec(text.slice(text.lastIndexOf('\n', start - 1) + 1, start))[0], rows = indented(text.slice(start, end), lead, '', '\n').split('\n'); return { code: rows.length > MOST_LINES ? [...rows.slice(0, MOST_LINES), '…'].join('\n') : rows.join('\n'), line: text.slice(0, start).split('\n').length };
}
/** What a repair or an intention is about: the lines as they are afterwards, what it takes away, or the code it is offered for. */
function aboutOffer(text, place, { edits, copied }) {
  if (copied !== undefined || !edits?.length) return shownCode(text, place.start, place.end);
  const list = edits.map(([start, end, words]) => ({ start, end, text: words })), after = changed(text, list), first = Math.min(...list.map(item => item.start)), last = Math.max(...list.map(item => item.end));
  // Whole lines that go away are shown as they are.
  const next = text.indexOf('\n', last), isGone = list.length === 1 && !list[0].text && BLANK.test(text.slice(text.lastIndexOf('\n', first - 1) + 1, first)) && (text[last - 1] === '\n' || BLANK.test(text.slice(last, next < 0 ? text.length : next))), gone = text.slice(first, last);
  if (isGone && gone.trim()) return shownCode(text, first + /^\s*/u.exec(gone)[0].length, first + gone.trimEnd().length);
  const lines = (source, from, to) => { const start = source.lastIndexOf('\n', from - 1) + 1, next = source.indexOf('\n', to), code = source.slice(start, next < 0 ? source.length : next); return code.trim() ? shownCode(source, start + /^\s*/u.exec(code)[0].length, start + code.trimEnd().length) : undefined; };
  const made = lines(after, first, after.length - (text.length - last)); return made ? { ...made, isMade: true } : shownCode(text, place.start, place.end);
}
/** What a command is about: { words }, or { code, line, isMade }, where isMade tells the code it writes from the code it works on. */
function aboutOf(text, place, id, generated = {}, at = place.end) {
  if (generated[id]) return { code: generated[id], line: text.slice(0, at).split('\n').length, isMade: true }; const words = id === 'reformat' ? STYLED[place.kind] : ABOUT[id]; if (words) return { words };
  // Delete element shows what it takes out, which can be more than the element.
  if (id === 'delete') return shownCode(text, ...deletedCode(text, place));
  const { start, end } = id.startsWith('surround:') && place.statement || place; return shownCode(text, start, end);
}

module.exports = { BARE, COMMANDS, LOGGED, VALUES, aboutOf, aboutOffer, commandsFor, commentOf, deletionOf, dotsAt, formatEdits, formatted, generatedAt, matchOf, offersAt, placeAt, surroundOf };
