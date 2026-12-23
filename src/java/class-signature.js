'use strict';

// The type parameters of a Java class: how its head reads, the places in the class that mean one of them, and the edits that give the
// class and the code that uses it other ones. Text only. Which places name the class, and what a name means, is asked of the Java engine
// by class-signature-window.js. Every file is one of class-members.js.

const M = require('./class-members');
const { isName } = require('./introduce');
const { javaFile, partsAround } = require('./java-syntax');
const { pointAt } = require('./usage-target');

const PRIMITIVES = new Set(['boolean', 'byte', 'short', 'int', 'long', 'char', 'float', 'double']), LIMITS = new Set(['extends', 'super']);
const MODIFIERS = new Set(['public', 'protected', 'private', 'static', 'final', 'abstract', 'native', 'synchronized', 'transient', 'volatile', 'strictfp', 'default', 'sealed']);
// Names that a variable can have, but no type.
const RESERVED = new Set(['var', 'yield', 'record', 'sealed', 'permits']);
const isWord = value => value !== undefined && /^[\p{L}\p{Nl}_$]/u.test(value), named = value => value !== undefined && isName(value);

// ----- The signs of a file

const tables = new WeakMap();
/** What is asked of a file again and again: which < belongs to which >, where the words stand, and which of them are values. */
function tableOf(file) {
  if (tables.has(file)) return tables.get(file);
  const { tokens, parts } = file, values = new Set(parts.filter(node => node.type === 'value').map(node => node.start)), at = new Map(tokens.map((token, index) => [token.start, index])), closing = new Map();
  for (let index = 0; index < tokens.length; index++) {
    // "a < b" begins like a list of types, but its b is a value.
    if (tokens[index].value !== '<' || closing.has(index) || values.has(tokens[index + 1]?.start)) continue;
    const open = [], found = [];
    for (let next = index; next < tokens.length; next++) {
      const { value } = tokens[next];
      if (value === '<') open.push(next);
      else if (value === '>' || value === '>=' && open.length === 1) { found.push([open.pop(), next]); if (!open.length) break; }
      else if (value === '@') next = annotationEnd(tokens, next);
      else if (!['.', ',', '?', '&', '[', ']'].includes(value) && !LIMITS.has(value) && !PRIMITIVES.has(value) && !isName(value)) break;
    }
    if (!open.length) for (const [from, to] of found) closing.set(from, to);
  }
  const table = { at, closing, opening: new Map([...closing].map(([from, to]) => [to, from])), pairs: [...closing] }; tables.set(file, table); return table;
}
/** The number of the last sign of the annotation that begins at a number. */
function annotationEnd(tokens, index) {
  let at = index + 1; while (tokens[at + 1]?.value === '.') at += 2; if (tokens[at + 1]?.value !== '(') return at;
  for (let depth = 0, next = at + 1; next < tokens.length; next++) if (tokens[next].value === '(') depth++; else if (tokens[next].value === ')' && !--depth) return next;
  return tokens.length - 1;
}
/** The first number of the name that ends at a number: that of "shop" for the Box of "shop.Box", also behind "Outer<String>.". */
function firstOf(file, index) {
  const { tokens } = file; let first = index;
  while (tokens[first - 1]?.value === '.') { const open = tableOf(file).opening.get(first - 2), before = open === undefined ? first - 2 : open - 1; if (!named(tokens[before]?.value)) break; first = before; }
  return first;
}
/** Whether a name at a number stands behind a type, as those of variables and methods do. */
function isBehindType(file, index) {
  const { tokens } = file, before = tokens[index - 1]?.value; if (before === ']' || PRIMITIVES.has(before)) return true;
  if (before === '>') { const open = tableOf(file).opening.get(index - 1); return open !== undefined && named(tokens[open - 1]?.value) && tokens[firstOf(file, open - 1) - 1]?.value !== '@'; }
  return named(before) && before !== 'sealed' && tokens[firstOf(file, index - 1) - 1]?.value !== '@';
}
const nodesAt = (file, offset) => partsAround(file.parts, offset);
/** What follows a name, its arguments and its brackets: {at, dims}. An annotation can stand before a pair of brackets. */
function behind(file, index) {
  const { tokens } = file, close = tableOf(file).closing.get(index + 1); let at = close === undefined ? index + 1 : close + 1, dims = 0;
  for (;;) { if (tokens[at]?.value === '@' && at + 1 < tokens.length) at = annotationEnd(tokens, at) + 1; else if (tokens[at]?.value === '[' && tokens[at + 1]?.value === ']') { at += 2; dims++; } else return { at, dims }; }
}
/** The number of what follows the whole type that a name at a number begins: behind "Box<A>.Lid[]" as well. */
function afterType(file, index) { const { tokens } = file; let { at } = behind(file, index); while (tokens[at]?.value === '.' && named(tokens[at + 1]?.value)) ({ at } = behind(file, at + 1)); return at; }
const headsOf = file => tableOf(file).heads ??= M.classesOf(file).map(own => own.head);
const isInCast = (file, offset) => nodesAt(file, offset).some(node => node.type === 'cast' && offset < file.tokens[closingRound(file.tokens, tableOf(file).at.get(node.start))].start);
function closingRound(tokens, index) { for (let depth = 0, at = index; at < tokens.length; at++) if (tokens[at].value === '(') depth++; else if (tokens[at].value === ')' && !--depth) return at; return tokens.length - 1; }
/** The number of the ( that a ) at a number closes, or -1. */
function openingRound(tokens, index) { for (let depth = 0, at = index; at >= 0; at--) if (tokens[at].value === ')') depth++; else if (tokens[at].value === '(' && !--depth) return at; return -1; }
/** Whether the type at a number stands behind "throws". */
function isThrown(file, first) { const { tokens } = file; let at = first - 1; while (tokens[at]?.value === ',' || tokens[at]?.value === '.' || named(tokens[at]?.value)) at--; return tokens[at]?.value === 'throws'; }

/** Whether the name at a number is that of a type, and not of a variable, a method, an annotation or of what a longer name begins with. */
function isTypeAt(file, index) {
  const { tokens } = file, value = at => tokens[at]?.value, first = firstOf(file, index), before = value(first - 1), { at: next, dims } = behind(file, index);
  if (['.', '::', '@'].includes(before) || ['.', '::'].includes(value(next))) return false;
  if (tableOf(file).pairs.some(([open, close]) => open < first && index < close)) return true;
  if (named(value(next)) || value(next) === '...') return !['break', 'continue'].includes(before);
  if (dims) return before === 'new' || !isBehindType(file, first);
  if (['extends', 'instanceof', 'new'].includes(before)) return true;
  const { start } = tokens[first];
  return headsOf(file).some(head => [head.extends, head.implements].some(part => part?.items.some(item => item.start <= start && start < item.end))) || isInCast(file, start) || isThrown(file, first);
}

// ----- Type parameters

/** Trims spaces only: what a comment says stays with its neighbour. */
function trimmed(text, from, to) { let start = from, end = to; while (start < end && /\s/u.test(text[start])) start++; while (end > start && /\s/u.test(text[end - 1])) end--; return { start, end }; }
/**
 * The parts between commas in a pair of < and >: {start, end, from, to, after}. from and to are the numbers of the words, start and end the text
 * without the spaces around it. after: a comment behind the comma that ends its line. It is said about the part before the comma.
 */
function listAt(file, open) {
  const { tokens, text } = file, close = tableOf(file).closing.get(open), list = []; if (close === undefined || close === open + 1) return [];
  let from = open + 1, left = tokens[open].end;
  const put = to => {
    const right = tokens[to].start, part = { ...trimmed(text, left, right), left, right, from, to }; left = tokens[to].end; from = to + 1; list.push(part);
    const rest = tokens[to].value === ',' ? /^[ \t]*(?:\/\*[^\r\n]*?\*\/[ \t]*)*(?:\/\/[^\r\n]*)?(?=\r?\n)/u.exec(text.slice(left, tokens[to + 1].start))?.[0] ?? '' : '';
    if (rest.trim()) { part.after = rest.trimEnd(); left += rest.length; }
  };
  for (let at = open + 1; at < close; at++) { const { value } = tokens[at]; if (value === '<') at = tableOf(file).closing.get(at) ?? at; else if (value === '@') at = annotationEnd(tokens, at); else if (value === ',') put(at); }
  put(close); return list;
}
/** The number of the < before the type parameters of a class or a method, if it has some. */
function openingOf(file, node) {
  const { tokens } = file, { at, closing } = tableOf(file); let index = at.get(node.type === 'type' ? node.name[0] : node.start);
  if (node.type === 'type') index++;
  else for (;; index++) { const { value } = tokens[index]; if (value === '@') index = annotationEnd(tokens, index); else if (!MODIFIERS.has(value)) break; }
  return tokens[index]?.value === '<' && closing.has(index) ? index : undefined;
}
/** The type parameters of a class or a method: {name, nameAt, bound, extendsAt, start, end, left, right, after}. bound: where the types behind "extends" stand; extendsAt: where that word begins. */
function parametersOf(file, node) {
  const { tokens } = file, open = openingOf(file, node); if (open === undefined) return [];
  return listAt(file, open).map(({ from, to, ...place }) => {
    let at = from; while (tokens[at].value === '@') at = annotationEnd(tokens, at) + 1;
    const { value: name, start, end } = tokens[at], isBound = tokens[at + 1]?.value === 'extends' && at + 2 < to;
    return { ...place, name, nameAt: [start, end], ...isBound ? { bound: [tokens[at + 2].start, tokens[to - 1].end], extendsAt: tokens[at + 1].start } : {} };
  });
}

/**
 * The places that mean a type parameter of a class: without those where a method or a class inside has one of the same name, or where a
 * class inside is called so. Comments and the declaration itself aren't among them.
 */
function meaning(file, node, name) {
  const holes = hiding(file, node, name); return namesOfTypes(file, node, name).filter(token => !holes.some(([from, to]) => from <= token.start && token.start < to));
}
/** Where another declaration of a name inside of a class is the one that counts. */
function hiding(file, node, name) {
  const holes = [], own = part => parametersOf(file, part).some(item => item.name === name);
  for (const part of file.parts) {
    if (part === node || part.start < node.start || part.end > node.end) continue;
    if (part.type === 'method' && own(part)) holes.push([part.start, part.end]);
    if (part.type !== 'type') continue; if (own(part)) holes.push([part.name[1], part.end]);
    if (file.text.slice(...part.name) !== name) continue; let outer = part.parent; while (outer !== node && !['class-body', 'block', 'case', 'method', 'lambda', 'initializer'].includes(outer.type)) outer = outer.parent;
    // A class in a block counts from its declaration on.
    holes.push([outer.type === 'class-body' ? outer.start : part.start, outer.end]);
  }
  return holes;
}
/** The words of a class, behind its name, that are the simple name of a type. */
function namesOfTypes(file, node, name) {
  const { tokens } = file, declared = new Set(parametersOf(file, node).map(item => item.nameAt[0]));
  // "T.valueOf(s)", "T::compareTo" and "T[]::clone" begin with the type as well, where no variable is called so.
  const isFirst = index => { const { at, dims } = behind(file, index), next = tokens[at]?.value; return (next === '::' || next === '.' && !dims) && !['@', '::'].includes(tokens[index - 1].value); };
  return tokens.filter(({ value, start }, index) => value === name && start >= node.name[1] && start < node.end && !declared.has(start) && tokens[index - 1].value !== '.' && (isTypeAt(file, index) || isFirst(index) && !isVariableAt(file, start, name)));
}
/**
 * Whether a name means a variable at a place: a field of one of the classes around it, or something that the member around it declares.
 * A field that comes from a class above isn't seen here.
 */
function isVariableAt(file, offset, name) {
  const around = nodesAt(file, offset), types = around.filter(part => part.type === 'type'), member = around.findLast(part => ['method', 'initializer', 'field'].includes(part.type)), is = range => file.text.slice(...range) === name;
  // The type of "final T[] all" and of "Map<? super T, K> all" looks like a variable that is declared, and is none.
  const declares = (from, to) => M.localPlaces(file, from, to).some(place => place.name === name && !isTypeAt(file, tableOf(file).at.get(place.start)));
  return file.parts.some(part => types.includes(part.parent?.parent) && (part.type === 'field' ? part.names.some(is) : part.type === 'constant' && is(part.name)))
    || types.some(type => type.word === 'record' && declares(type.name[1], type.body.start)) || Boolean(member) && declares(member.start, member.end);
}

// ----- Types that somebody typed

/** Words and signs as one writes them: "Map<String, ? extends Number>". */
function joined(words) {
  let text = ''; for (const [index, value] of words.entries()) { const before = words[index - 1]; text += (index && (value === '&' || before === '&' || before === ',' || isWord(value) && (isWord(before) || ['?', ')'].includes(before))) ? ' ' : '') + value; } return text;
}
const plain = text => joined(javaFile(text).tokens.map(token => token.value));
/**
 * Reads a type: {words, names, isSimple}, or nothing when it isn't one. names: the numbers of the words that are names of types, "java.util.List" as one word.
 * isBound: several types with & between them. isSimple: false when one of them is a primitive type or an array.
 */
function readType(text, isBound = false) {
  const all = javaFile(text).tokens.map(token => token.value), words = [], names = []; let at = 0, isSimple = true;
  const take = () => words.push(all[at++]), inside = () => { do { take(); if (!type(true)) return false; } while (all[at] === ','); if (all[at] !== '>') return false; take(); return true; };
  const className = () => {
    if (!named(all[at])) return false; let name = all[at++]; while (all[at] === '.' && named(all[at + 1])) { name += `.${all[at + 1]}`; at += 2; } names.push(words.length); words.push(name);
    if (all[at] === '<' && !inside()) return false;
    // "Outer<String>.Inner": what the name behind the dot means is only known together with the one before.
    while (all[at] === '.') { take(); if (!named(all[at])) return false; take(); if (all[at] === '<' && !inside()) return false; } return true;
  };
  /** Nothing when it is no type, or none that can stand between < and >. */
  const type = isArgument => {
    if (isArgument && all[at] === '?') { take(); if (!LIMITS.has(all[at])) return { dims: 0 }; take(); const bound = type(); return bound?.isPrimitive ? undefined : bound; }
    const isPrimitive = PRIMITIVES.has(all[at]); if (isPrimitive) take(); else if (!className()) return undefined;
    let dims = 0; while (all[at] === '[' && all[at + 1] === ']') { take(); take(); dims++; } return isPrimitive && !dims && isArgument ? undefined : { isPrimitive: isPrimitive && !dims, dims };
  };
  do { const found = type(); if (!found) return undefined; if (found.isPrimitive || isBound && found.dims) isSimple = false; } while (isBound && all[at] === '&' && take());
  return at === all.length ? { words, names, isSimple } : undefined;
}
/** A type with other names in it. nameOf(name, isOpen): isOpen where no "?" can stand. Without an answer the name stays. */
function writtenWith({ words, names }, nameOf, isBound = false) {
  const next = [...words]; for (const index of names) next[index] = nameOf(words[index], isBound || LIMITS.has(words[index - 1]) || words[index + 1] === '[') ?? words[index]; return joined(next);
}
/** What can stand where a "?" can't. */
const withoutWild = text => { const found = /^\?\s*(?:extends\s+([\s\S]+))?/u.exec(text); return found ? found[1] ?? 'Object' : text; };

/**
 * What is wrong with the rows of the window: {error, block}. rows: {from, name, bound, value}; from is the number of the parameter there was,
 * or -1 for a new one. isUnchanged(row): its bound is the one that was there.
 */
function rowsProblem(rows, isUnchanged = () => false) {
  const wrong = error => ({ error, block: true }), fresh = new Set(rows.filter(row => row.from < 0).map(row => row.name));
  if (rows.some(row => !row.name)) return wrong('A type parameter has no name.');
  for (const { name } of rows) if (!isName(name) || RESERVED.has(name)) return wrong(`'${name}' can't be the name of a type parameter.`);
  for (const [index, { name }] of rows.entries()) if (rows.findIndex(row => row.name === name) !== index) return wrong(`Two type parameters have the name '${name}'.`);
  for (const row of rows) {
    if (row.bound && !isUnchanged(row)) { const type = readType(row.bound, true); if (!type) return wrong(`What '${row.name}' extends isn't complete.`); if (!type.isSimple) return wrong(`'${row.name}' can only extend a class or interfaces.`); }
    if (row.from >= 0) continue; if (!row.value) return wrong(`'${row.name}' has no default value.`);
    const type = readType(row.value); if (!type) return wrong(`The default value of '${row.name}' isn't complete.`); if (!type.isSimple) return wrong(`The default value of '${row.name}' has to be a class, an interface or an array.`);
    if (type.names.some(at => fresh.has(type.words[at]))) return wrong(`The default value of '${row.name}' can't name a new type parameter.`);
  }
  return {};
}

// ----- Places that use the class

/** Whether a class stands in a pattern of "instanceof" or "case", where a class without arguments is what is asked for. */
function isPattern(file, first) {
  const { tokens } = file; let at = beforeModifiers(tokens, first - 1); if (['instanceof', 'case'].includes(tokens[at]?.value)) return true; if (!['(', ','].includes(tokens[at]?.value)) return false;
  const { start } = tokens[first]; if (isInCast(file, start) || nodesAt(file, start).some(node => node.type === 'lambda' && start < node.body?.start)) return false;
  // The patterns before it in the same record, with what they hold and with their annotations, are passed. Behind "when" stands a condition, unless a variable is called so.
  for (; at >= 0; at--) {
    const { value } = tokens[at]; if (['instanceof', 'case'].includes(value)) return true; if (value === 'when' && ![',', ')'].includes(tokens[at + 1]?.value)) return false;
    // The bracket of a record follows its name. That of a lambda or a cast doesn't, and in the label of a case nothing else tells them.
    if (value === '(' && !named(tokens[at - 1]?.value) && tableOf(file).opening.get(at - 1) === undefined) return false;
    const open = value === ')' ? openingRound(tokens, at) : tableOf(file).opening.get(at);
    if (open !== undefined) at = open; else if (!named(value) && !PRIMITIVES.has(value) && !['(', ',', '.', '[', ']', '@', 'final'].includes(value)) return false;
  }
  return false;
}
/** The number before "final" and the annotations that end at a number, as the variable of a pattern can have them. */
function beforeModifiers(tokens, index) {
  for (let at = index; ;) {
    if (tokens[at]?.value === 'final') { at--; continue; }
    let name = tokens[at]?.value === ')' ? openingRound(tokens, at) - 1 : at; while (named(tokens[name]?.value) && tokens[name - 1]?.value === '.') name -= 2;
    if (!named(tokens[name]?.value) || tokens[name - 1]?.value !== '@') return at; at = name - 2;
  }
}
/**
 * How a place uses a class with some type parameters: {kind, index, open}. kind: 'given' with an argument for each, 'diamond', 'none' where the
 * arguments of a class that had no parameters go. Nothing for a place that stays as it is, such as a raw type. isArray: an array is made
 * of it. isTest: the type of "instanceof" or of a pattern.
 */
function usageAt(file, offset, name, count) {
  const { tokens } = file, { at, closing } = tableOf(file); let index = at.get(offset); if (index === undefined) return undefined;
  // The engine may name "Outer<String>.Box" by its first word.
  while (tokens[index].value !== name) { const last = closing.get(index + 1) ?? index; if (!named(tokens[index].value) || tokens[last + 1]?.value !== '.' || !named(tokens[last + 2]?.value)) return undefined; index = last + 2; }
  if (M.importsOf(file).some(item => item.start <= offset && offset < item.end)) return undefined;
  const open = closing.has(index + 1) ? index + 1 : undefined, first = firstOf(file, index), before = tokens[first - 1]?.value;
  if (open !== undefined) {
    const list = listAt(file, open); if (!list.length) return { kind: 'diamond', index, open }; if (list.length !== count) return undefined;
    // "Box<?>[]::new" makes an array as well. A type with "::" behind it is no pattern, whatever stands before it.
    const { at: next, dims } = behind(file, index), isMade = before === 'new' && tokens[closing.get(open) + 1]?.value === '[' || dims > 0 && tokens[next]?.value === '::' && tokens[next + 1]?.value === 'new';
    return { kind: 'given', index, open, list, isArray: isMade, isTest: tokens[afterType(file, index)]?.value !== '::' && isPattern(file, first) };
  }
  if (count || !isTypeAt(file, index)) return undefined; const { start } = tokens[first], isInside = tableOf(file).pairs.some(([from, to]) => from < first && index < to);
  // No array can be made of a type with arguments, and nothing with type parameters can be thrown.
  if (!isInside && (before === 'new' && tokens[index + 1]?.value === '[' || isPattern(file, first) || isThrown(file, first) || nodesAt(file, start).some(node => node.type === 'catch' && start < node.body.start))) return undefined;
  return { kind: 'none', index };
}

// ----- The edits

/**
 * The parts of a list in another order, in the lines and with the spaces that the places of the list had. write(row): what stands at the place
 * of a row. A part that was in the list takes the comment behind its comma with it.
 */
function arranged(file, open, list, rows, write) {
  const { text, tokens } = file, close = tableOf(file).closing.get(open), eol = M.eolOf(text), last = list.at(-1), end = text.slice(last.end, last.right), isBroken = space => /^[ \t]*\r?\n/u.test(space);
  const lead = index => index < list.length ? text.slice(list[index].left, list[index].start) : list.length > 1 ? text.slice(last.left, last.start) : ' ';
  // A line comment ends with its line, whatever follows it now. So does a comment that ended the line of a comma.
  const isOpen = comments => /\/\/[^\r\n]*$/u.test(comments.replace(/\/\*[\s\S]*?\*\//gu, ''));
  return `<${rows.map((row, index) => {
    const part = write(row), cut = javaFile(part).tokens.at(-1)?.end ?? 0, own = part.slice(cut), after = list[row.from]?.after ?? '', isLast = index === rows.length - 1, gap = index < list.length - 1 ? text.slice(list[index].end, list[index].right) : '';
    // The comma stands where it stood: in the next line, or right behind the part and so before a comment that runs to the end of the line.
    const rest = isLast ? own + after : isOpen(own) && !isBroken(gap) ? `,${own}${after}` : `${own}${gap},${after}`, isLineEnd = isOpen(rest) || !isLast && after !== '';
    return `${lead(index)}${part.slice(0, cut)}${rest}${isLineEnd && !isBroken(isLast ? end : lead(index + 1)) ? eol : ''}`;
  }).join('')}${end}${tokens[close].value}`;
}
/** Edits of single words together with edits of lists that hold some of them: {start, end, text} or {start, end, make(textOf)}. Answers those that stand in no other one. */
function nested(file, items) {
  const order = [...items].sort((a, b) => a.start - b.start || b.end - a.end), inside = (from, to) => {
    let text = '', at = from; for (const item of order) if (item.start >= at && item.end <= to) { text += file.text.slice(at, item.start) + written(item); at = item.end; } return text + file.text.slice(at, to);
  }, written = item => item.make ? item.make(inside) : item.text;
  const found = []; for (const item of order) { const last = found.at(-1); if (!last || item.end > last.end || last.end === last.start) found.push(item); }
  return found.map(item => ({ start: item.start, end: item.end, text: written(item) })).filter(edit => edit.text !== file.text.slice(edit.start, edit.end));
}

/**
 * The edits for the places of a file that use the class. count: how many parameters it had. rows: those of the window.
 * valueOf(row, argument): the default value as it is written in this file; argument(index, isOpen) is what the place gives an old parameter.
 */
function usageItems(file, usages, rows, count, valueOf) {
  const isSame = rows.length === count && rows.every((row, index) => row.from === index); if (isSame) return [];
  const { tokens } = file, { closing } = tableOf(file);
  return usages.flatMap(usage => {
    const { kind, index, open, list = [], isArray } = usage, end = tokens[index].end, gone = () => { const stop = tokens[closing.get(open)]; return { start: /\S/u.test(file.text.slice(end, tokens[open].start)) ? tokens[open].start : end, end: stop.end - (stop.value.length - 1), text: '', usage }; };
    if (kind === 'diamond') return rows.length ? [] : [gone()];
    if (kind === 'none') return rows.length ? [{ start: end, end, text: `<${rows.map(row => valueOf(row)).join(', ')}>`, usage }] : [];
    if (!rows.length || isArray && rows.some(row => row.from < 0)) return [gone()];
    return [{ start: tokens[open].start, end: tokens[closing.get(open)].end, usage, make: inside => {
      const textOf = at => inside(list[at].start, list[at].end), argument = (at, isOpen) => { const text = plain(textOf(at)); return isOpen ? withoutWild(text) : text; };
      // What is tested can't tell a parameter that the value never had: only "?" compiles there.
      return arranged(file, open, list, rows, row => row.from >= 0 ? textOf(row.from) : usage.isTest ? '?' : valueOf(row, argument));
    } }];
  });
}
/** The edits for the head of the class, for the names in it and for its comment. rows: with their bounds as they are written; bound undefined for one that stays. */
function classItems(file, own, rows) {
  const { node } = own, { tokens } = file, list = parametersOf(file, node), open = openingOf(file, node), names = new Map(rows.filter(row => row.from >= 0 && list[row.from].name !== row.name).map(row => [list[row.from].name, row.name])), items = [];
  for (const [name, next] of names) for (const { start, end } of [...meaning(file, node, name), { start: list.find(item => item.name === name).nameAt[0], end: list.find(item => item.name === name).nameAt[1] }]) items.push({ start, end, text: next });
  if (own.doc && names.size) for (const match of file.text.slice(...own.doc).matchAll(/(@param\s+<\s*)([\p{L}\p{N}_$]+)(?=\s*>)/gu)) if (names.has(match[2])) { const start = own.doc[0] + match.index + match[1].length; items.push({ start, end: start + match[2].length, text: names.get(match[2]) }); }
  const fresh = row => `${row.name}${row.bound ? ` extends ${row.bound}` : ''}`;
  if (open === undefined) { if (rows.length) items.push({ start: node.name[1], end: node.name[1], text: `<${rows.map(fresh).join(', ')}>` }); return items; }
  if (rows.length === list.length && rows.every((row, index) => row.from === index && row.bound === undefined)) return items;
  const stop = tokens[tableOf(file).closing.get(open)].end; if (!rows.length) { items.push({ start: /\S/u.test(file.text.slice(node.name[1], tokens[open].start)) ? tokens[open].start : node.name[1], end: stop, text: '' }); return items; }
  items.push({ start: tokens[open].start, end: stop, make: inside => arranged(file, open, list, rows, row => {
    if (row.from < 0) return fresh(row); const { start, end, nameAt, bound, extendsAt } = list[row.from]; if (row.bound === undefined) return inside(start, end);
    if (!bound) return `${inside(start, nameAt[1])}${row.bound ? ` extends ${row.bound}` : ''}${inside(nameAt[1], end)}`;
    // Only the types are written anew, or cut out with their word: a comment before "extends" stays where it is.
    return row.bound ? `${inside(start, bound[0])}${row.bound}${inside(bound[1], end)}` : `${inside(start, extendsAt).trimEnd()}${inside(bound[1], end)}`;
  }) });
  return items;
}

/**
 * What would mean something else afterwards: {name, offset, line, isUsed}. isUsed: a parameter that goes away is still named there.
 * usages: the places in the file that use the class itself. rows: a new one with its default value as it was typed.
 */
function conflictsOf(file, own, rows, usages) {
  const { node } = own, list = parametersOf(file, node), found = [], old = new Set(list.map(item => item.name)), rowOf = index => rows.find(item => item.from === index);
  // A default value that names a parameter without a row puts its argument back into each use, but for the "?" of a test.
  const back = new Set(rows.filter(row => row.from < 0 && row.value).flatMap(row => { const type = readType(row.value); return type ? type.names.map(at => type.words[at]) : []; }).filter(name => !rows.some(row => row.name === name)));
  // What goes away together with a parameter, or is written anew, holds nothing back.
  const gone = [...list.filter((_, index) => rowOf(index)?.bound !== undefined || !rowOf(index)), ...usages.flatMap(usage => usage.kind === 'given' ? usage.list.filter((_, index) => !rowOf(index) && !(back.has(list[index].name) && !usage.isTest)) : [])];
  for (const [index, { name }] of list.entries()) {
    const row = rowOf(index), places = meaning(file, node, name).filter(({ start }) => !gone.some(item => item.start <= start && start < item.end));
    if (!row) { for (const { start } of places) found.push({ name, offset: start, isUsed: true }); continue; }
    if (row.name === name) continue; const holes = hiding(file, node, row.name); for (const { start } of places) if (holes.some(([from, to]) => from <= start && start < to)) found.push({ name: row.name, offset: start });
  }
  // A class that has the name of a parameter can't be named by it any more.
  for (const { name } of rows) if (!old.has(name)) for (const { start } of meaning(file, node, name)) found.push({ name, offset: start });
  return found.map(item => ({ ...item, line: pointAt(file.text, item.offset).line + 1 })).sort((a, b) => a.offset - b.offset);
}

module.exports = { classItems, conflictsOf, isTypeAt, joined, meaning, nested, parametersOf, plain, readType, rowsProblem, usageAt, usageItems, writtenWith };
