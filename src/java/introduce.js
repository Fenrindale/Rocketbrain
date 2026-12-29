'use strict';

// What Introduce Variable, Constant, Field, Parameter and Extract Method do to the text of a Java file. The Java engine makes the
// change; here it becomes a change of single words, with the places where the new name stands, so that the editor can go on with it.

const { javaFile, partsAround } = require('./java-syntax');

const VALUES = new Set(['value', 'call', 'creation', 'new-array', 'unary', 'cast', 'chain', 'instanceof', 'ternary', 'lambda', 'switch']);
const WORD = /^[\p{L}\p{Nl}_$]/u;
const KEYWORDS = new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package ' +
  'private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null _').split(' '));
const isName = text => /^[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*$/u.test(text) && !KEYWORDS.has(text);
const lower = text => /^[A-Z]{2}/u.test(text) ? text.replace(/^[A-Z]+(?=[A-Z][a-z]|$)/u, part => part.toLowerCase()) : text.slice(0, 1).toLowerCase() + text.slice(1);
const upper = text => text.slice(0, 1).toUpperCase() + text.slice(1);
const oneLine = text => text.replace(/\s+/gu, ' ').trim();

/** The text after edits that name places of the text before. */
function changed(text, edits) {
  let result = text;
  for (const edit of edits.map((item, index) => ({ ...item, index })).sort((a, b) => b.start - a.start || b.index - a.index)) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  return result;
}

/** A value in a list: what is in its brackets is left out. */
function valueLabel(text, node) {
  const all = text.slice(node.start, node.end);
  let label = all;
  if (node.type === 'call' || node.type === 'creation') label = `${text.slice(node.start, node.name[1])}(${node.args.length ? '...' : ''})${node.body ? ' {...}' : ''}`;
  else if (node.type === 'lambda' && node.body.type === 'block') label = `${text.slice(node.start, node.body.start)}{...}`;
  label = oneLine(label);
  return label.length > 60 ? `${label.slice(0, 57)}...` : label;
}
/** The values around a place, the closest first. A name that is only the beginning of a longer one is a value too. */
function expressionsAt(text, offset) {
  const { parts } = javaFile(text), seen = new Set(), list = [];
  const around = at => partsAround(parts, at).filter(node => VALUES.has(node.type) && (node.type !== 'switch' || node.isExpression));
  let found = around(offset);
  // Right behind a name the caret still belongs to it.
  if (offset > 0 && WORD.test(text[offset - 1] ?? '') && !WORD.test(text[offset] ?? '')) { const before = around(offset - 1); if (before.length >= found.length) found = before; }
  for (const node of found) {
    const { parent } = node, key = `${node.start}:${node.end}`, word = text.slice(node.start, node.end);
    if (seen.has(key) || word === 'super' || parent?.type === 'assignment' && parent.start === node.start && parent.value !== node) continue;
    // i++ and a call that stands alone are statements; only a call leaves something that can be named.
    if (parent?.type === 'expression' && node.type !== 'call' && node.type !== 'creation') continue;
    seen.add(key);
    list.push({ start: node.start, end: node.end, label: valueLabel(text, node) });
  }
  return list;
}

/** The words and signs of a text, and the spaces and comments between them. */
function pieces(text) {
  const list = [];
  let at = 0;
  for (const { start, end } of javaFile(text).tokens) {
    if (at < start) list.push({ start: at, end: start, value: text.slice(at, start) });
    list.push({ start, end, value: text.slice(start, end), word: true });
    at = end;
  }
  if (at < text.length) list.push({ start: at, end: text.length, value: text.slice(at) });
  return list;
}
/** The pairs of two lists that stay, on the shortest way from one to the other (Myers). */
function kept(a, b) {
  const ways = [], down = (way, k, far) => k === -far || k !== far && (way.get(k - 1) ?? -1) < (way.get(k + 1) ?? -1);
  let way = new Map([[1, 0]]), x = 0, y = 0, far = 0;
  search: for (; far <= Math.min(a.length + b.length, 2000); far++) {
    ways.push(way);
    const next = new Map(way);
    for (let k = -far; k <= far; k += 2) {
      x = down(way, k, far) ? way.get(k + 1) : way.get(k - 1) + 1;
      y = x - k;
      while (x < a.length && y < b.length && a[x].value === b[y].value) { x++; y++; }
      next.set(k, x);
      if (x >= a.length && y >= b.length) break search;
    }
    way = next;
  }
  // Too different to be worth it: all of it is written anew.
  if (x < a.length || y < b.length) return [];
  const pairs = [];
  for (; far >= 0; far--) {
    const k = x - y, from = down(ways[far], k, far) ? k + 1 : k - 1, beforeX = ways[far].get(from), beforeY = beforeX - from;
    while (x > beforeX && y > beforeY && x > 0 && y > 0) pairs.push([--x, --y]);
    x = beforeX; y = beforeY;
  }
  return pairs.reverse();
}
/**
 * The change from one text to another in single words. The engine answers with one large piece from the first change to the last.
 * edits: places of the text before. fresh: the places of the words of the text after that were not there. stayed: where the others stood.
 */
function smallChange(before, after) {
  let head = 0, tail = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  while (tail < before.length - head && tail < after.length - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
  // From the beginning of a line to the end of one, so that no word is cut.
  head = before.lastIndexOf('\n', Math.max(0, head - 1)) + 1;
  const next = before.indexOf('\n', before.length - tail);
  tail = next < 0 ? 0 : before.length - next;
  const a = pieces(before.slice(head, before.length - tail)), b = pieces(after.slice(head, after.length - tail)), edits = [], fresh = [], stayed = new Map();
  let x = 0, y = 0;
  const upTo = (endX, endY) => {
    if (x < endX || y < endY) {
      const start = head + (a[x]?.start ?? a.at(-1)?.end ?? 0), end = x < endX ? head + a[endX - 1].end : start;
      edits.push({ start, end, text: b.slice(y, endY).map(piece => piece.value).join('') });
      for (const piece of b.slice(y, endY)) if (piece.word) fresh.push({ start: head + piece.start, end: head + piece.end, value: piece.value });
    }
    x = endX; y = endY;
  };
  for (const [keptX, keptY] of kept(a, b)) { upTo(keptX, keptY); if (b[keptY].word) stayed.set(head + b[keptY].start, head + a[keptX].start); x = keptX + 1; y = keptY + 1; }
  upTo(a.length, b.length);
  return { edits: joined(before, edits), fresh, stayed };
}
/**
 * Two edits with only spaces between them become one when the spaces can stand beside them as well: "(3) + 1" that becomes
 * "3 * 2 + 1" is a change at the bracket, not one behind the next space.
 */
function joined(before, edits) {
  const list = [];
  for (const one of edits) {
    const last = list.at(-1), gap = last && before.slice(last.end, one.start);
    if (!gap || gap.trim()) { list.push(one); continue; }
    const isNew = one.start === one.end, gone = before.slice(one.start, one.end), wasNew = last.start === last.end, was = before.slice(last.start, last.end);
    if (isNew && one.text.endsWith(gap)) list.splice(-1, 1, { ...last, text: last.text + gap + one.text.slice(0, -gap.length) });
    else if (!one.text && gone.endsWith(gap)) list.splice(-1, 1, { ...last, end: one.end - gap.length });
    else if (wasNew && last.text.startsWith(gap)) list.splice(-1, 1, { ...one, text: last.text.slice(gap.length) + gap + one.text });
    else if (!last.text && was.startsWith(gap)) list.splice(-1, 1, { ...one, start: last.start + gap.length });
    else list.push(one);
  }
  return list;
}

/** The places of the new name in the changed text. isCall: the name of a method, which stands before its brackets. */
function namePlaces(before, after, change, name, near, isCall = false) {
  const fits = (text, start) => {
    const ahead = text.slice(Math.max(0, start - 40), start), isCalled = /^\s*\(/u.test(text.slice(start + name.length, start + name.length + 40));
    return isCall ? isCalled : !isCalled && (!/(?:\.|::)\s*$/u.test(ahead) || /\bthis\s*\.\s*$/u.test(ahead));
  };
  // A word that stood there before can be the new name too: name.trim() becomes trim.
  const old = [...change.stayed].filter(([start, was]) => after.startsWith(name, start) && !/[\p{L}\p{N}_$]/u.test(after[start + name.length] ?? '') && fits(after, start) && !fits(before, was)).map(([start]) => [start, start + name.length]);
  const places = [...change.fresh.filter(word => word.value === name && fits(after, word.start)).map(({ start, end }) => [start, end]), ...old];
  if (near !== undefined && !places.some(([start]) => start === near)) places.push([near, near + name.length]);
  return places.sort((a, b) => a[0] - b[0]);
}
/**
 * Where the same value stood in the text before, one place for each use of the new name in the text after.
 * declaration: where the new one is declared. Nothing when the places can't be told apart.
 */
function replacedPlaces(before, after, selected, uses, declaration) {
  const { stayed } = smallChange(before, after), words = javaFile(selected).tokens.map(token => token.value), { tokens } = javaFile(before), kept = new Map([...stayed].map(([now, was]) => [was, now])), found = [];
  // The words that the change doesn't reach are not in the map.
  const head = Math.min(...stayed.values()), tail = Math.max(...stayed.values());
  for (let index = 0; index + words.length <= tokens.length; index++) {
    const part = tokens.slice(index, index + words.length);
    if (!words.length || part.some((token, at) => token.value !== words[at])) continue;
    const isGone = part.some(({ start }) => start >= head && start <= tail && (!kept.has(start) || declaration.start <= kept.get(start) && kept.get(start) < declaration.end));
    if (isGone) { found.push([part[0].start, part.at(-1).end]); index += words.length - 1; }
  }
  return found.length === uses.length ? found : undefined;
}
/**
 * The change of a file that loses one of its members, apart from it: removal is the member itself with the empty lines around it,
 * others is everything else. Nothing when they can't be told apart.
 */
function withoutMember({ before, after }, { start, end }) {
  const length = end - start, rest = before.slice(0, start) + before.slice(end), hasWords = text => pieces(text).some(piece => piece.word);
  const { edits } = smallChange(rest, after), near = edits.filter(one => one.start <= start && one.end >= start);
  if (near.some(one => hasWords(rest.slice(one.start, one.end)) || hasWords(one.text))) return undefined;
  const from = Math.min(start, ...near.map(one => one.start)), to = Math.max(start, ...near.map(one => one.end)) + length;
  return { removal: { start: from, end: to, text: near.map(one => one.text).join('') }, others: edits.filter(one => !near.includes(one)).map(one => one.start > start ? { ...one, start: one.start + length, end: one.end + length } : one) };
}
/** The calls of a text as a tree: what stands in the brackets or before the dot of one is below it. */
function callTree(text) {
  const root = { below: [] }, open = [root];
  for (const node of javaFile(text).parts.filter(item => item.type === 'call' || item.type === 'creation').sort((a, b) => a.start - b.start || b.end - a.end)) {
    while (open.length > 1 && open.at(-1).end < node.end) open.pop();
    const item = { start: node.start, end: node.end, name: node.name, word: text.slice(...node.name).replace(/^.*\./su, ''), below: [] };
    open.at(-1).below.push(item); open.push(item);
  }
  return root;
}
/**
 * The text after a change of calls, with some of them as they were. usages, left: the places of the names, all of them and those that
 * stay; name: what they are called now. The calls of both texts are told apart by their order. Nothing when they can't be.
 */
function keepCalls(before, after, usages, left, name) {
  // The name of b().a() ends with the one that is called.
  const has = (list, item) => list.some(([, end]) => end === item.name[1]), holds = item => item.below.some(one => has(usages, one) || holds(one)), pairs = [];
  const fits = (item, one) => one.word === item.word || has(usages, item) && one.word === name;
  // A new value can have calls of its own, so a changed call can have more below it than before.
  const match = (old, now, isLoose = false) => {
    if (isLoose ? now.filter(one => old.some(item => has(usages, item) && fits(item, one))).length !== old.filter(item => has(usages, item)).length : old.length !== now.length) return false;
    let at = -1;
    return old.every(item => {
      const isUsage = has(usages, item);
      do at++; while (isLoose && at < now.length && !fits(item, now[at]));
      if (at >= now.length || !fits(item, now[at])) return false;
      if (isUsage) pairs.push({ old: item, now: now[at], isOut: has(left, item) });
      return !holds(item) || match(item.below, now[at].below, isUsage);
    });
  };
  if (!match(callTree(before).below, callTree(after).below) || pairs.filter(pair => pair.isOut).length !== left.length) return undefined;
  // From the name on: what stands before the dot is not a part of the call.
  const begin = (text, item) => item.name[1] - item.word.length;
  const write = (source, side, start, end, among) => {
    const own = among.filter(pair => start <= begin(source, pair[side]) && pair[side].end <= end), outer = own.filter(pair => !own.some(other => other !== pair && begin(source, other[side]) <= begin(source, pair[side]) && pair[side].end <= other[side].end));
    let result = '', at = start;
    for (const pair of outer.sort((a, b) => begin(source, a[side]) - begin(source, b[side]))) {
      const rest = own.filter(other => other !== pair); result += source.slice(at, begin(source, pair[side]));
      result += pair.isOut ? write(before, 'old', begin(before, pair.old), pair.old.end, rest) : write(after, 'now', begin(after, pair.now), pair.now.end, rest);
      at = pair[side].end;
    }
    return result + source.slice(at, end);
  };
  return write(after, 'now', 0, after.length, pairs);
}
/** The one piece of a text that a change replaces. */
function changedPiece(before, after) {
  let head = 0, tail = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  while (tail < before.length - head && tail < after.length - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
  return { start: head, end: before.length - tail, text: after.slice(head, after.length - tail) };
}
/** Several changes of the same text as one. Nothing when they touch the same code, or when two of them declare the same name in a method. */
function together(text, afters) {
  const pieces = afters.map(after => changedPiece(text, after)).sort((a, b) => a.start - b.start || a.end - b.end), { parts } = javaFile(text);
  const names = pieces.map(piece => declaredInside(javaFile(piece.text).tokens, 0, piece.text.length)), method = pieces.map(piece => methodAround(parts, piece.start));
  for (let index = 1; index < pieces.length; index++) if (pieces[index].start <= pieces[index - 1].end) return undefined;
  for (let a = 0; a < pieces.length; a++) for (let b = 0; b < a; b++) if (method[a] === method[b] && [...names[a]].some(name => names[b].has(name))) return undefined;
  return changed(text, pieces);
}
/** Where a place stands after edits that don't touch it. */
const moved = (offset, edits) => edits.reduce((at, edit) => edit.end <= offset && edit.start < offset || edit.start === offset && edit.end === offset ? at + edit.text.length - (edit.end - edit.start) : at, offset);
/** Places after they were all given another name, together with other edits. */
const movedPlaces = (places, name, edits) => places.map(([start]) => { const at = moved(start, [...edits, ...places.filter(([from]) => from < start).map(([from, to]) => ({ start: from, end: to, text: name }))]); return [at, at + name.length]; });

const typeOf = (text, node) => {
  // "String" of "List<String> names" is not asked for: only the words before the name.
  const words = text.slice(node.start, node.names?.[0]?.[0] ?? node.name[0]);
  return oneLine(words.replace(/@[\p{L}\p{N}_.$]+(?:\([^)]*\))?\s*|\b(?:public|protected|private|static|final|transient|volatile|abstract|synchronized|default|native|strictfp)\b\s*/gu, ''));
};
/** The declaration a place of the changed text belongs to: where it begins, its type, its name and its end. */
function declarationAt(text, offset) {
  const { parts, tokens } = javaFile(text);
  const inside = ([start, end]) => start <= offset && offset <= end;
  const field = parts.find(node => node.type === 'field' && node.names.some(inside));
  if (field) return { kind: 'field', start: field.start, end: field.end, name: field.names.find(inside), type: typeOf(text, field), modifiers: field.modifiers };
  const method = parts.find(node => node.type === 'method' && node.name && inside(node.name));
  if (method) return { kind: 'method', node: method, start: method.start, end: method.end, name: method.name, type: typeOf(text, method), modifiers: method.modifiers };
  const owner = parts.find(node => node.type === 'method' && node.parameters.some(item => inside(item.name)));
  if (owner) {
    const item = owner.parameters.find(one => inside(one.name)), index = tokens.findIndex(token => token.start === item.name[0]);
    let from = index, open = 0;
    while (from > 0 && (open > 0 || !['(', ','].includes(tokens[from - 1].value))) { from--; if (tokens[from].value === '>') open++; else if (tokens[from].value === '<') open--; }
    return { kind: 'parameter', owner, start: tokens[from].start, end: item.name[1], name: item.name, type: item.type };
  }
  const local = parts.filter(node => node.type === 'declaration' && inside([node.start, node.end])).sort((a, b) => a.end - a.start - b.end + b.start)[0];
  if (!local) return undefined;
  const at = tokens.findIndex(token => token.start <= offset && offset <= token.end && WORD.test(token.value) && token.start >= local.start);
  if (at < 0) return undefined;
  const from = tokens.findIndex(token => token.start === local.start), final = tokens[from].value === 'final';
  return { kind: 'local', start: local.start, end: local.end, name: [tokens[at].start, tokens[at].end], typeStart: tokens[final ? from + 1 : from].start, typeEnd: tokens[at - 1].end,
    type: oneLine(text.slice(tokens[final ? from + 1 : from].start, tokens[at - 1].end)) };
}

const plural = word => /(?:s|x|z|ch|sh)$/u.test(word) ? `${word}es` : /[^aeiou]y$/u.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;
const singular = word => /[^aeiou]ies$/u.test(word) ? `${word.slice(0, -3)}y` : /(?:ss|x|z|ch|sh)es$/u.test(word) ? word.slice(0, -2) : /[^su]s$/u.test(word) ? word.slice(0, -1) : undefined;
const PRIMITIVE = { int: 'i', long: 'l', short: 'i', byte: 'b', char: 'c', boolean: 'b', float: 'v', double: 'v' };
/** The types that have a letter for a name as well. */
const LETTERS = { String: 's', Object: 'o', Integer: 'i', Long: 'l', Short: 'i', Byte: 'b', Character: 'c', Boolean: 'b', Float: 'v', Double: 'v' };
/** What a method begins with that says nothing about its value. */
const ASKING = /^(?:get|is|find|create|to|as)(?=\p{Lu})/u, SAYS_NOTHING = new Set(['get', 'is', 'find', 'create', 'to', 'as', 'of']);
/** A name and the ends of it that are words of their own: userName, name. A keyword gets an article: aClass, anInt. */
function wordNames(name) {
  const parts = name.match(/\p{Lu}+(?!\p{Ll})[\p{N}_$]*|\p{Lu}?[^\p{Lu}]+/gu) ?? [name];
  return parts.map((_, index) => lower(parts.slice(index).join(''))).map(word => isName(word) ? word : /^\p{L}+$/u.test(word) ? `${/^[aeiou]/u.test(word) ? 'an' : 'a'}${upper(word)}` : undefined).filter(Boolean);
}
/** The name of a type without its package, and the types it is given. */
function typeWords(type) {
  const text = type.replace(/^\?\s+(?:extends|super)\s+/u, '').replace(/^\?$/u, 'Object'), open = text.indexOf('<'), base = (open < 0 ? text : text.slice(0, open)).replace(/(?:\[\])+$/u, '').replace(/^.*\./u, '').trim(), given = []; let depth = 0, start = open + 1;
  if (open >= 0) for (let at = open + 1; at < text.length; at++) { if (text[at] === '<') depth++; else if (text[at] === ',' && !depth || text[at] === '>' && !depth--) { given.push(text.slice(start, at).trim()); start = at + 1; if (depth < 0) break; } }
  return { base, given, isArray: /\[\]$/u.test(text) };
}
/** Names for a value of a type, as IntelliJ IDEA has them: a letter, what is in it, what it is given, and its own words. */
function namesOfType(type) {
  const { base, given, isArray } = typeWords(type); if (!base) return []; if (isArray) return wordNames(base).length ? [plural(lower(base))] : [];
  if (Object.hasOwn(PRIMITIVE, base)) return [PRIMITIVE[base]]; const own = wordNames(base), known = given.filter(item => !item.startsWith('?')).map(typeWords), inner = given.length === 1 ? typeWords(given[0]) : undefined;
  if (base === 'Class') return [...known.length ? [`${lower(known[0].base)}Class`] : [], 'aClass'];
  // What it is given stands before its name, all of it first: stringIntegerMap, integerMap, map.
  const joined = known.length === given.length && !known.some(item => item.isArray) ? known.map((_, index) => lower(known.slice(index).map(item => upper(item.base)).join('') + base)) : [];
  if (base === 'Optional' && inner) { const held = namesOfType(given[0]); return [...held, ...held.map(word => `optional${upper(word)}`), ...joined, ...own]; }
  const several = inner && /(?:List|Set|Collection|Iterable|Queue|Deque|Vector|Stack)$/u.test(base) ? [plural(lower(inner.base))] : [];
  return [...Object.hasOwn(LETTERS, base) ? [LETTERS[base]] : [], ...several, ...joined, ...own];
}
/** The names in a text between quotation marks, where it is one name. */
const namesInText = words => !isName(words) || !words ? [] : /_/u.test(words) || !/\p{Ll}/u.test(words) ? [constantWords(words), ...words.includes('_') ? [words.toLowerCase()] : [], ...wordNames(constantWords(words)).slice(1)] : wordNames(lower(words));
/** Whether a value is made of several with a sign between them, or has one before it. */
function isJoined(text) {
  let depth = 0, quote = ''; for (let at = 0; at < text.length; at++) {
    const sign = text[at]; if (quote) { if (sign === '\\') at++; else if (sign === quote) quote = ''; continue; }
    if (sign === '"' || sign === "'") quote = sign; else if ('([{'.includes(sign)) depth++; else if (')]}'.includes(sign)) depth--;
    else if (!depth && (sign === '<' && text[at - 1] === '.' ? (at = text.indexOf('>', at), at < 0) : '+-*/%&|^?:=<>!~'.includes(sign) || /^\sinstanceof\s/u.test(text.slice(at, at + 12)))) return true;
  }
  return false;
}
/**
 * Names for a value, the best one first, in the order of IntelliJ IDEA 2026.3 (docs/desktop-04970-names-of-values.md): what is asked for, the
 * type before a method that says what it does, a method of one word before the type.
 */
function valueNames(expression, type = '') {
  let text = oneLine(expression); for (let inner; (inner = /^\(([^()]*(?:\([^()]*\)[^()]*)*)\)$/u.exec(text)?.[1]);) text = inner.trim();
  const byType = namesOfType(oneLine(type)), names = [], cast = /^\(\s*[\p{L}\p{N}_$.<>?,\s[\]]+\)\s*([\p{L}_$(][\s\S]*)$/u.exec(text)?.[1]; if (cast) return [...new Set([...valueNames(cast, ''), ...byType])];
  const words = /^"((?:\\.|[^"\\])*)"$/u.exec(text)?.[1], call = /^(?:([\s\S]*?)\.)?\s*(?:<[^()]*>\s*)?([\p{L}_$][\p{L}\p{N}_$]*)\s*\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)$/u.exec(text), item = /^(?:[\s\S]*\.)?([\p{L}_$][\p{L}\p{N}_$]*)\s*\[[^[\]]*\]$/u.exec(text)?.[1];
  const last = /^(?:[\s\S]*[\p{L}\p{N}_$)\]]\s*\.\s*)?([\p{L}_$][\p{L}\p{N}_$]*)$/u.exec(text)?.[1], isMade = /^new\b/u.test(text) && !/^new\s+[\p{L}\p{N}_$.]+(?:<[^()]*>)?\s*\([\s\S]*\)\s*\./u.test(text);
  if (words !== undefined) names.push(...namesInText(words));
  else if (isMade) { /* its type says it */ }
  else if (call && !isJoined(text)) {
    const [, holder, called, given] = call, asked = ASKING.exec(called)?.[0], quoted = /^\s*"((?:\\.|[^"\\])*)"/u.exec(given)?.[1]; if (quoted) names.push(...namesInText(quoted));
    if (/^of(?:Nullable)?$/u.test(called) && /(?:^|\.)Optional$/u.test(holder ?? '')) names.push(...valueNames(given));
    if (asked) { const rest = called.slice(asked.length); names.push(...wordNames(lower(rest)), ...holder && isName(holder) && /^\p{Ll}/u.test(holder) ? [holder + rest] : []); }
    else if (!SAYS_NOTHING.has(called)) { const own = wordNames(called.replace(/(?<=\p{Ll})Of$/u, '')), isOne = !/\p{Lu}/u.test(called); if (isOne) names.push(...own); else names.push(...byType, ...isName(called) ? [called] : [], ...own); }
  } else if (item && !isJoined(text)) { const one = singular(item); if (one && isName(one)) names.push(one); }
  else if (last && isName(last) && !isJoined(text)) names.push(.../^[\p{Lu}\p{N}_$]+$/u.test(last) ? wordNames(constantWords(last)) : wordNames(last));
  return [...new Set([...names, ...byType])];
}
const constantWords = word => word.toLowerCase().replace(/_+([\p{L}\p{N}])/gu, (_, letter) => letter.toUpperCase()).replace(/_+$/u, '');
const constantName = word => word.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1_$2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1_$2').toUpperCase();
/** The words of a text between quotation marks as one name: a constant is called by all of them. */
const wordsOfText = expression => /^"((?:\\.|[^"\\])*)"$/u.exec(expression.trim())?.[1].match(/\p{L}[\p{L}\p{N}]*/gu)?.slice(0, 4).map((word, index) => index ? upper(word.toLowerCase()) : word.toLowerCase()).join('');
const constantNames = (expression, type) => [...new Set([...wordsOfText(expression) && !valueNames(expression).length ? [wordsOfText(expression)] : [], ...valueNames(expression, type)].filter(word => word.length > 1 || valueNames(expression, type).length === 1).map(constantName))].filter(isName);
/** Names for a method that answers a value. before: what the value is given to. */
function methodNames(expression, type = '', given = '') {
  const names = [], prefix = type === 'boolean' ? 'is' : 'get', add = word => { if (word && !names.includes(word)) names.push(word); };
  if (type === 'void') return ['extracted'];
  if (given) add(prefix + upper(given));
  for (const word of valueNames(expression, type)) if (word.length > 1) add(prefix + upper(word));
  const plain = type.replace(/<.*>/u, '').replace(/^.*\./u, '').replace(/(?:\[\])+$/u, 's');
  if (plain) add(prefix + upper(plain));
  return names.length ? names : ['extracted'];
}

/** The name a value is given to: "int other = <value>;" answers other. */
function givenName(text, start) {
  const before = /([\p{L}_$][\p{L}\p{N}_$]*)\s*=\s*$/u.exec(text.slice(Math.max(0, start - 200), start));
  return before?.[1] ?? '';
}

const VISIBILITIES = ['public', 'protected', '', 'private'];
/** The modifiers of a declaration, with another visibility. Its other words keep their places. */
function withVisibility(modifiers, visibility) {
  const rest = modifiers.filter(word => word === 'static' || word === 'final' || !VISIBILITIES.includes(word));
  return [...visibility ? [visibility] : [], ...rest];
}

/** The parameters of a method one below the other, as the windows show them. */
function signatureText({ visibility = '', isStatic = false, generics = '', type = '', name, parameters, throwing = [] }) {
  const head = [visibility, isStatic ? 'static' : '', generics, type, name].filter(Boolean).join(' ') + '(', below = ' '.repeat(head.length);
  return head + parameters.map(item => `${item.type} ${item.name}`.trim()).join(`,\n${below}`) + ')' + (throwing.length ? `\n${' '.repeat(4)}throws ${throwing.join(', ')}` : '');
}

const PRIMITIVES = new Set(['int', 'long', 'short', 'byte', 'char', 'boolean', 'float', 'double']);
const isWord = value => value !== undefined && WORD.test(value);
/** Whether the > at a place ends the types of a generic one. */
function closesTypes(tokens, index) {
  let open = 0;
  for (let at = index; at >= 0 && index - at < 40; at--) {
    const { value } = tokens[at];
    if (value === '>') open++; else if (value === '>>') open += 2; else if (value === '<') { if (--open <= 0) return isWord(tokens[at - 1]?.value) && /^\p{Lu}/u.test(tokens[at - 1].value); }
    else if (!isWord(value) && ![',', '.', '?', '&', '[', ']'].includes(value)) return false;
  }
  return false;
}
/** The names that are declared inside a part of the text: variables, parameters of lambdas and of catch. */
function declaredInside(tokens, from, to) {
  const names = new Set();
  tokens.forEach(({ start, end, value }, index) => {
    if (start < from || end > to || !isName(value)) return;
    const before = tokens[index - 1]?.value, after = tokens[index + 1]?.value;
    if (after === '->') { names.add(value); return; }
    if (isName(before ?? '') || PRIMITIVES.has(before) || before === 'var' || before === ']' && ['=', ';', ':', ','].includes(after) && isWord(tokens[index - 3]?.value) && tokens[index - 2]?.value === '[' || before === '...' || (before === '>' || before === '>>') && closesTypes(tokens, index - 1)) {
      if (['=', ';', ':', ',', ')', '['].includes(after)) names.add(value);
      return;
    }
    if (before !== '(' && before !== ',' || after !== ')' && after !== ',') return;
    let close = index + 1;
    while (tokens[close] && (tokens[close].value === ',' || isName(tokens[close].value))) close++;
    if (tokens[close]?.value === ')' && tokens[close + 1]?.value === '->') names.add(value);
  });
  return names;
}
/** The names an expression or a body reads without saying whose they are. */
const readNames = (tokens, from, to) => tokens.flatMap(({ start, end, value }, index) => start >= from && end <= to && isName(value) && !['.', '::', '@'].includes(tokens[index - 1]?.value) ? [{ start, end, value, isCall: tokens[index + 1]?.value === '(', index }] : []);
const ownerAt = (parts, offset) => partsAround(parts, offset).find(node => node.type === 'class-body');
const methodAround = (parts, offset) => partsAround(parts, offset).find(node => node.type === 'method' && node.body);
const fieldsOf = (text, owner) => (owner?.members ?? []).filter(node => node.type === 'field').flatMap(node => node.names.map(name => ({ name: text.slice(...name), type: typeOf(text, node), isStatic: node.modifiers.includes('static') })));

/** What a part of a method needs from around it: its variables, its parameters, and things of the object. */
function needsOf(text, start, end) {
  const { parts, tokens } = javaFile(text), method = methodAround(parts, start), owner = ownerAt(parts, start), own = declaredInside(tokens, start, end), reads = readNames(tokens, start, end).filter(item => !own.has(item.value));
  const parameters = new Set((method?.parameters ?? []).map(item => text.slice(...item.name))), variables = method ? declaredInside(tokens, method.body.start, method.body.end) : new Set(), fields = fieldsOf(text, owner);
  const methods = new Map((owner?.members ?? []).filter(node => node.type === 'method' && node.name).map(node => [text.slice(...node.name), node.modifiers.includes('static')]));
  const values = reads.filter(item => !item.isCall);
  return {
    variables: [...new Set(values.filter(item => variables.has(item.value)).map(item => item.value))], parameters: [...new Set(values.filter(item => parameters.has(item.value) && !variables.has(item.value)).map(item => item.value))],
    // Things that surely belong to one object. members can hold names from elsewhere too.
    own: [...new Set(reads.filter(item => item.isCall ? methods.get(item.value) === false : !variables.has(item.value) && !parameters.has(item.value) && fields.some(field => field.name === item.value && !field.isStatic)).map(item => item.value))],
    members: [...new Set(reads.filter(item => item.isCall ? methods.get(item.value) !== true : !variables.has(item.value) && !parameters.has(item.value) && (fields.some(field => field.name === item.value && !field.isStatic) || !fields.some(field => field.name === item.value) && /^\p{Ll}/u.test(item.value) && tokens[item.index + 1]?.value !== '.')).map(item => item.value))],
  };
}
/** The fields that a method reads and that would have to be handed to it when it were static. Nothing when it can't be. */
function staticNeeds(text, at) {
  const { parts, tokens } = javaFile(text), method = parts.find(node => node.type === 'method' && node.name && node.name[0] <= at && at <= node.name[1]);
  if (!method?.body) return undefined;
  const { start, end } = method.body, owner = ownerAt(parts, method.start), own = declaredInside(tokens, start, end), known = new Set(method.parameters.map(item => text.slice(...item.name))), fields = fieldsOf(text, owner), needs = new Map();
  if (tokens.some(token => token.start >= start && token.end <= end && (token.value === 'this' || token.value === 'super'))) return undefined;
  const methods = new Map((owner?.members ?? []).filter(node => node.type === 'method' && node.name).map(node => [text.slice(...node.name), node.modifiers.includes('static')]));
  for (const { value, isCall, index } of readNames(tokens, start, end)) {
    if (isCall) { if (tokens[index - 1]?.value !== 'new' && methods.get(value) !== true) return undefined; continue; }
    if (own.has(value) || known.has(value)) continue;
    const field = fields.find(item => item.name === value);
    if (!field) { if (/^\p{Ll}/u.test(value) && tokens[index + 1]?.value !== '.' && tokens[index + 1]?.value !== ':') return undefined; continue; }
    if (field.isStatic) continue;
    if (/^(?:[-+*/%&|^]|<<|>>>?)?=$|^\+\+$|^--$/u.test(tokens[index + 1]?.value ?? '') || ['++', '--'].includes(tokens[index - 1]?.value)) return undefined;
    needs.set(value, { name: value, type: field.type });
  }
  return [...needs.values()];
}

const inside = (range, offset) => range && range[0] <= offset && offset <= range[1];
/** The type of a method without the types that it declares, and those: "<T extends List<T>> T". */
function splitType(type) {
  if (!type.startsWith('<')) return { generics: '', type };
  let depth = 0, at = 0; do { if (type[at] === '<') depth++; else if (type[at] === '>') depth--; at++; } while (depth && at < type.length);
  return { generics: type.slice(0, at), type: type.slice(at).trim() };
}
/** The brackets behind a name, without them. */
function bracketsAfter(tokens, offset) {
  let index = tokens.findIndex(token => token.start >= offset && token.value === '('), open = 0;
  const from = tokens[index]?.end;
  for (; index >= 0 && index < tokens.length; index++) { if (tokens[index].value === '(') open++; else if (tokens[index].value === ')' && --open === 0) return [from, tokens[index].start]; }
  return undefined;
}
const headEdit = (text, tokens, node, until, words) => {
  let type = tokens.findIndex(token => token.start === node.start);
  while (node.modifiers.includes(tokens[type].value) && tokens[type].end <= until && !/^@/u.test(tokens[type].value)) type++;
  const next = words.map(word => `${word} `).join('');
  return next === text.slice(node.start, tokens[type].start) ? [] : [{ start: node.start, end: tokens[type].start, text: next }];
};
/**
 * Another head for an extracted method, and its calls with the values in the new order.
 * parameters: [{ from, name, type, on, value }]. from is the place in the first head, -1 for one that is new and gets the value in the calls.
 * One that is off becomes a variable of the method.
 */
function methodEdits(text, at, { visibility, isStatic, parameters, callEnds } = {}) {
  const { parts, tokens } = javaFile(text), method = parts.find(node => node.type === 'method' && inside(node.name, at)), edits = [];
  if (!method) throw new Error('The extracted method is not there any more.');
  const name = text.slice(...method.name), first = method.parameters.map((item, from) => ({ from, name: text.slice(...item.name), type: item.type, on: true }));
  if (visibility !== undefined || isStatic !== undefined) {
    const now = isStatic ?? method.modifiers.includes('static'), words = withVisibility(method.modifiers, visibility ?? method.modifiers.find(word => VISIBILITIES.includes(word)) ?? '').filter(word => word !== 'static');
    if (now) words.splice(words.filter(word => VISIBILITIES.includes(word)).length, 0, 'static');
    edits.push(...headEdit(text, tokens, method, method.name[0], words));
  }
  const wanted = parameters ?? first, kept = wanted.filter(item => item.on !== false);
  if (wanted.length === first.length && wanted.every((item, index) => item.from === index && item.on !== false && item.name === first[index].name && item.type === first[index].type)) return edits;
  if (new Set(wanted.filter(item => item.from >= 0).map(item => item.from)).size !== first.length) throw new Error('Every value of the method is needed once.');
  const head = bracketsAfter(tokens, method.name[1]);
  edits.push({ start: head[0], end: head[1], text: kept.map(item => `${item.type} ${item.name}`).join(', ') });
  // A qualified call of another method with the same name and arity may
  // already exist. Change arguments only at the sites supplied by JDT.
  for (const call of parts.filter(node => node.type === 'call' && (!callEnds || callEnds.has(node.name[1])) && text.slice(...node.name).replace(/^.*\.\s*/su, '') === name && node.args.length === first.length)) {
    const [start, end] = bracketsAfter(tokens, call.name[1]);
    edits.push({ start, end, text: kept.map(item => item.from < 0 ? item.value ?? item.name : text.slice(call.args[item.from].start, call.args[item.from].end)).join(', ') });
  }
  for (const item of wanted) {
    const was = first[item.from]?.name ?? item.value;
    if (was !== undefined && was !== item.name) for (const token of readNames(tokens, method.body.start, method.body.end)) if (token.value === was && !token.isCall) edits.push({ start: token.start, end: token.end, text: item.name });
    if (item.on === false) { const open = method.body.start + 1, line = /^[^\S\n]*\r?\n([ \t]*)/u.exec(text.slice(open)); edits.push({ start: open, end: open, text: `${text.includes('\r\n') ? '\r\n' : '\n'}${line?.[1] ?? '        '}${item.type} ${item.name};` }); }
  }
  return edits;
}
/** Other words before a field or a constant. */
function fieldEdits(text, at, { visibility, isFinal } = {}) {
  const found = declarationAt(text, at);
  if (found?.kind !== 'field') throw new Error('The new field is not there any more.');
  const words = withVisibility(found.modifiers, visibility ?? '').filter(word => word !== 'final' || isFinal !== false);
  if (isFinal && !words.includes('final')) words.push('final');
  return headEdit(text, javaFile(text).tokens, found, found.name[0], words);
}

/** The old head of a method above it, which hands its values and one more to the new one. */
function delegateEdit(text, method, value) {
  const type = typeOf(text, method), eol = text.includes('\r\n') ? '\r\n' : '\n', line = text.lastIndexOf('\n', method.start - 1) + 1, indent = /^[ \t]*/u.exec(text.slice(line))[0], step = /\t/u.test(indent) ? '\t' : '    ';
  const words = [...method.parameters.map(item => text.slice(...item.name)), value].join(', '), call = `${method.isConstructor ? 'this' : text.slice(...method.name)}(${words});`, head = text.slice(method.start, method.body.start).trimEnd();
  // Above the description of the method, when it has one.
  const doc = /\/\*\*(?:(?!\*\/)[^])*\*\/\s*$/u.exec(text.slice(0, method.start)), start = doc?.index ?? method.start;
  return { start, end: start, text: `${head} {${eol}${indent}${step}${method.isConstructor || type === 'void' ? '' : 'return '}${call}${eol}${indent}}${eol}${eol}${indent}` };
}

module.exports = { changed, constantNames, declarationAt, delegateEdit, expressionsAt, fieldEdits, givenName, isName, keepCalls, methodAround, methodEdits, methodNames, moved, movedPlaces, namePlaces, needsOf, replacedPlaces, signatureText, smallChange, splitType, staticNeeds, valueLabel, together, withoutMember, valueNames };
