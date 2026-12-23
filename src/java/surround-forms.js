'use strict';

// Surround With of IntelliJ IDEA 2026.3 in Java: what kind of code is chosen, which rows it gets and what each of them writes. The forms that
// go around statements are those of command completion, which is asked for them here, so both always write the same. This module needs no
// editor and knows no types: the type of a chosen expression is handed in.

const { javaFile } = require('./java-syntax');
const { isBranch, scopeEnd, surroundOf, tokenFrom } = require('./command-completion');

const STATEMENTS = new Set(['if', 'for', 'while', 'do', 'try', 'synchronized', 'switch', 'block', 'labeled', 'return', 'throw', 'yield', 'jump', 'assert', 'declaration', 'expression', 'local-class', 'empty']);
const VALUES = new Set(['call', 'creation', 'value', 'chain', 'lambda', 'ternary', 'assignment', 'unary', 'cast', 'instanceof', 'new-array']);
/** The expressions that stay one piece behind a cast or in front of instanceof. Everything else gets brackets of its own there. */
const WHOLE = new Set(['call', 'creation', 'value', 'new-array']);
const NUMBERS = new Set(['byte', 'short', 'char', 'int', 'long', 'float', 'double']), OPENING = new Set(['(', '[', '{', '<']), CLOSING = new Set([')', ']', '}', '>']), WORD = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;

/** The rows around statements in the order of the popup, and every label of a row that this module writes. */
const AROUND = ['if', 'ifElse', 'while', 'doWhile', 'for', 'tryCatch', 'tryFinally', 'tryCatchFinally', 'synchronized', 'runnable', 'braces'];
const JAVA_LABELS = { if: 'if', ifElse: 'if / else', while: 'while', doWhile: 'do / while', for: 'for', tryCatch: 'try / catch', tryFinally: 'try / finally', tryCatchFinally: 'try / catch / finally', synchronized: 'synchronized', runnable: 'Runnable', braces: '{ }',
  brackets: '(expr)', cast: '((Type)expr)', not: '!(expr)', notInstance: '!(expr instanceof Type)' };
/**
 * In front of these a declaration that moves out gets no first value: their code always runs, or the other branch is still to be written.
 * In front of if, while, for and the two with catch it gets one, as command completion writes it.
 */
const BARE = new Set(['ifElse', 'doWhile', 'tryFinally', 'synchronized', 'braces']);
/** Hides a declaration from command completion, which would split it. Taken out again before anything is written. */
const HIDDEN = '/* */';

/**
 * The names a local declaration gives, as places in the tokens: each stands in front of =, a comma or the semicolon, outside the values
 * and outside the brackets of the type.
 */
function declared(tokens, node) {
  const names = []; let depth = 0;
  for (let at = tokenFrom(tokens, node.start); tokens[at]?.end <= node.end; at++) {
    const { value, start } = tokens[at]; if (node.values?.some(item => item.start <= start && start < item.end)) continue;
    if (OPENING.has(value)) { depth++; continue; } if (CLOSING.has(value)) { depth--; continue; } if (depth || !WORD.test(value)) continue;
    // int sizes[] = …: the brackets may stand behind the name.
    let next = at + 1; while (tokens[next]?.value === '[' && tokens[next + 1]?.value === ']') next += 2;
    if (['=', ',', ';'].includes(tokens[next]?.value)) names.push(at);
  }
  return names;
}

/** Whether a statement always leaves the code around it, so that nothing goes on behind it. */
const leaves = node => ['return', 'throw', 'yield', 'jump'].includes(node?.type) || node?.type === 'block' && leaves(node.statements.at(-1)) || node?.type === 'if' && leaves(node.then) && leaves(node.otherwise) ||
  node?.type === 'synchronized' && leaves(node.body) || node?.type === 'try' && (leaves(node.always) || leaves(node.body) && node.catches.every(item => leaves(item.body)));

/**
 * The variables of tests with instanceof that the code behind the statements of a block or a case knows, as places in the tokens: of
 * those that must have held where the code goes on, as behind `if (!(item instanceof Box box)) return;` and behind an if whose else leaves.
 */
function heldTests(text, { parts, tokens }, { parent, start, end }) {
  return parts.filter(item => item.type === 'instanceof' && item.start > start && item.end < end).flatMap(test => {
    // From the test out to the whole condition. holds: what the code read so far has to be for the test to be true for certain.
    let holds = true, node = test.parent;
    for (; ; node = node.parent) {
      const { type, start, end, operands } = node;
      if (type === 'unary' && text[start] === '!') holds = !holds;
      else if (!(type === 'value' && text[start] === '(' && text[end - 1] === ')') && !(type === 'chain' && tokens[tokenFrom(tokens, operands[0].end)].value === (holds ? '&&' : '||'))) break;
    }
    // An if says what its condition was when just one of its two ways goes on behind it. Behind a loop it was false.
    const isOver = node.type === 'if' ? leaves(holds ? node.otherwise : node.then) && !leaves(holds ? node.then : node.otherwise) : !holds && ['while', 'do'].includes(node.type) && !parts.some(item => item.type === 'jump' && item.word === 'break' && item.start > node.start && item.end <= node.end);
    if (!isOver || node.parent !== parent) return []; const names = [];
    // Behind the type stands the name, or names for the parts of a record.
    let place = tokenFrom(tokens, test.start); while (tokens[place].value !== 'instanceof') place++;
    for (place += 2; tokens[place]?.end <= test.end; place++) {
      const before = tokens[place - 1].value; if (WORD.test(tokens[place].value) && (tokens[place].end === test.end || [',', ')'].includes(tokens[place + 1].value)) && (WORD.test(before) || ['>', ']'].includes(before))) names.push(place);
    }
    return names;
  });
}

/** The comments between two tokens, where nothing else but blanks can stand, each as [start, end]. */
function commentsBetween(text, start, end) {
  const found = [];
  for (let at = start; at < end;) {
    if (/\s/u.test(text[at])) { at++; continue; }
    const isLine = text.startsWith('//', at); if (!isLine && !text.startsWith('/*', at)) return [];
    let stop = isLine ? text.indexOf('\n', at) : text.indexOf('*/', at + 2) + 2; if (stop < (isLine ? 0 : 2) || stop > end) stop = end;
    if (isLine && text[stop - 1] === '\r') stop--;
    found.push([at, stop]); at = stop;
  }
  return found;
}

/**
 * What Surround With works on between two places of a Java text: { kind, start, end }, or nothing on an empty line. With only the caret
 * the code of its line is taken, and a selection without the blanks around it.
 * "expression": exactly one expression; isJoined says that it needs brackets where it becomes a part of another one.
 * "statements": whole statements that follow one another in the same block, with the comments that are chosen in front of them and
 * behind them. split is the name of a declaration at their start that the code behind them reads, as { start, end }; isWhole says that
 * they begin with a declaration nothing behind them reads.
 * "lines": anything else, which only the comments can go around.
 */
function javaPlace(text, from, to) {
  if (from === to) { const next = text.indexOf('\n', to); from = text.lastIndexOf('\n', from - 1) + 1; to = next < 0 ? text.length : next; }
  const code = text.slice(from, to); if (!code.trim()) return undefined;
  from += code.length - code.trimStart().length; to -= code.length - code.trimEnd().length;
  const lines = { kind: 'lines', start: from, end: to }; let file;
  try { file = javaFile(text); } catch { return lines; }
  const { parts, tokens } = file, value = parts.find(node => node.start === from && node.end === to && (VALUES.has(node.type) || node.type === 'switch' && node.isExpression));
  if (value) return { kind: 'expression', start: from, end: to, isJoined: !WHOLE.has(value.type) };
  // A comment that is chosen with the statements goes where they go: `send(); // once`. The statements are looked for between the comments.
  const one = tokens.findIndex(token => token.start >= from), other = tokens.findLastIndex(token => token.end <= to); if (one < 0 || other < one) return lines;
  const codeStart = tokens[one].start, codeEnd = tokens[other].end;
  if (from < codeStart && !commentsBetween(text, tokens[one - 1]?.end ?? 0, codeStart).some(([start]) => start === from)) return lines;
  if (to > codeEnd && !commentsBetween(text, codeEnd, tokens[other + 1]?.start ?? text.length).some(([, end]) => end === to)) return lines;
  const first = parts.find(node => node.start === codeStart && STATEMENTS.has(node.type) && node.parent && (node.parent.statements?.includes(node) || isBranch(node)));
  if (!first) return lines;
  const { parent } = first, list = parent.statements ?? [first], begin = list.indexOf(first), last = list.findIndex((node, at) => at >= begin && node.end === codeEnd); if (last < 0) return lines;
  const chosen = list.slice(begin, last + 1);
  // The call of another constructor has to stay the first statement of its own.
  if (chosen.some(node => node.type === 'expression' && node.value?.type === 'call' && /^(?:this|super)$/u.test(text.slice(...node.value.name)))) return lines;
  // What the code behind names as far as the names of this one are known: all words that stand behind no dot, and those that are no calls,
  // each with the end of its first place.
  const until = scopeEnd(parent), named = new Map(), read = new Map(), isRead = at => read.has(tokens[at].value), isNear = end => end <= parent.end;
  for (let index = other + 1; tokens[index]?.end <= until; index++) if (tokens[index - 1].value !== '.') { const { end, value } = tokens[index]; if (!named.has(value)) named.set(value, end); if (tokens[index + 1]?.value !== '(' && !read.has(value)) read.set(value, end); }
  // A class and the variable of a test can't move out. Other than a variable, they are not known in the later groups of a switch.
  if (chosen.some(node => node.type === 'local-class' && isNear(named.get(text.slice(...parts.find(item => item.type === 'type' && item.parent === node).name)))) || heldTests(text, file, { parent, start: codeStart, end: codeEnd }).some(at => isNear(read.get(tokens[at].value)))) return lines;
  const names = chosen.map(node => node.type === 'declaration' ? declared(tokens, node) : []), needed = names.map(list => list.some(isRead));
  // Only the declaration at the start can move out in front of the new statement, and only when it is one name with a value of its own.
  if (needed.slice(1).some(Boolean)) return lines;
  if (!needed[0]) return { kind: 'statements', start: from, end: to, ...first.type === 'declaration' ? { isWhole: true } : {} };
  const [name] = names[0], head = tokens.slice(one, name).map(token => token.value);
  if (names[0].length > 1 || head.includes('var') || head.includes('final') || tokens[name + 1].value !== '=' || tokens[name + 2].value === '{') return lines;
  // A comment in front of a declaration that moves out stays in front of it.
  return { kind: 'statements', start: codeStart, end: to, split: { start: tokens[name].start, end: tokens[name].end } };
}

/** The rows of a place in their order. type: what the Java engine says an expression is, as `boolean`, `int`, `String`, `void`. */
function javaRows(place, type) {
  if (place.kind === 'statements') return [...AROUND];
  if (place.kind !== 'expression' || typeof type !== 'string' || !type || type === 'void' || type.startsWith('<')) return [];
  // A number and null can be neither negated nor asked for their class.
  return ['brackets', 'cast', ...type === 'boolean' ? ['not'] : NUMBERS.has(type) || type === 'null' ? [] : ['notInstance']];
}

/** The statements of a place inside a new one. Command completion writes the form; what happens to a declaration is decided here. */
function around(text, place, kind, step) {
  const { start, end, split } = place;
  if (kind === 'runnable' || !split && !place.isWhole || split && !BARE.has(kind)) return surroundOf(text, { start, end }, kind, { step });
  if (split) {
    // The declaration is written in front without a value, and the form goes around what is left: the name with its value.
    const eol = text.includes('\r\n') ? '\r\n' : '\n', indent = /^[ \t]*/u.exec(text.slice(text.lastIndexOf('\n', start - 1) + 1, start))[0], lead = `${text.slice(start, split.end)};${eol}${indent}`;
    const made = surroundOf(text.slice(0, start) + lead + text.slice(split.start), { start: start + lead.length, end: end + lead.length - (split.start - start) }, kind, { step });
    return { ...made, edits: [[start, end, lead + made.edits[0][2]]] };
  }
  // Command completion works on one statement, and splits a declaration as soon as anything behind it reads the name. Here that is the
  // rest of the chosen code, which goes into the new statement with it.
  const made = surroundOf(text.slice(0, start) + HIDDEN + text.slice(start), { start, end: end + HIDDEN.length }, kind, { step }), words = made.edits[0][2], at = words.indexOf(HIDDEN);
  return { ...made, edits: [[start, end, words.slice(0, at) + words.slice(at + HIDDEN.length)]], select: made.select.map(offset => offset > start + at ? offset - HIDDEN.length : offset) };
}

/**
 * What a row writes: { edits: [[start, end, text]…], select: [from, to], isNamed }. select is a range of the text afterwards, and isNamed
 * says that the selected name is still to be chosen. The type of a cast and of instanceof is left to be typed where the caret stands.
 */
function javaForm(text, place, id, { step = '    ' } = {}) {
  if (place.kind === 'statements') return around(text, place, id, step);
  const { start, end } = place, code = text.slice(start, end), part = place.isJoined ? `(${code})` : code;
  const [before, after] = { brackets: [`(${code})`, ''], cast: ['((', `) ${part})`], not: [`!(${code})`, ''], notInstance: [`!(${part} instanceof `, ')'] }[id];
  return { edits: [[start, end, before + after]], select: [start + before.length, start + before.length] };
}

module.exports = { JAVA_LABELS, javaForm, javaPlace, javaRows };
