'use strict';

// A Java class as the windows see it that move its members (docs/desktop-03210-class-refactorings.md): its head, its members with
// their comments, the types it imports, and the edits that take a member out of one class and put it into another. Text only; which
// names belong together is asked of the Java engine.

const { javaFile, partsAround } = require('./java-syntax');
const { changed, isName } = require('./introduce');
const { packageOf } = require('./usage-target');

const VISIBILITIES = ['public', 'protected', 'private'], COMMENT = /\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/gu;
const PLAIN_TYPES = new Set(['boolean', 'byte', 'short', 'int', 'long', 'char', 'float', 'double', 'void', 'var']);
const oneLine = text => text.replace(/\s+/gu, ' ').trim(), eolOf = text => text.includes('\r\n') ? '\r\n' : '\n';
const simpleName = type => type.replace(/<[\s\S]*$/u, '').replace(/^[\s\S]*\./u, '').trim();
const visibilityIn = words => VISIBILITIES.find(word => words.includes(word)) ?? 'package';
const isWord = value => value !== undefined && /^[\p{L}\p{Nl}_$]/u.test(value);

const source = text => { const { parts, tokens } = javaFile(text); return { text, parts, tokens, package: packageOf(text) }; };
const lineStart = (text, offset) => text.lastIndexOf('\n', offset - 1) + 1;
const indentAt = (text, offset) => /^[ \t]*/u.exec(text.slice(lineStart(text, offset)))[0];

// The words and signs of a file stand in the order of the text and none reaches into the next one. So a place among them is found by
// halving, and what is asked about a member walks over its own tokens only: a long class asks for each of thousands of members.
/** The first index that a test holds for, when it holds for all behind it too; the length when it holds for none. */
function firstWhere(length, holds) {
  let low = 0, high = length;
  while (low < high) { const middle = (low + high) >> 1; if (holds(middle)) high = middle; else low = middle + 1; }
  return low;
}
/** The index of the first token that doesn't begin before a place, and of the first that ends behind one. Without a place nothing is cut off. */
const tokenFrom = (tokens, offset) => firstWhere(tokens.length, index => !(tokens[index].start < offset)), tokenBehind = (tokens, offset) => firstWhere(tokens.length, index => tokens[index].end > offset);
/** The tokens that stand between two places, and those that begin between them. */
const tokensIn = (tokens, from, to) => tokens.slice(tokenFrom(tokens, from), tokenBehind(tokens, to)), startingIn = (tokens, from, to) => tokens.slice(tokenFrom(tokens, from), tokenFrom(tokens, to));

/** Where what belongs to a part begins: the comments right above it. A comment behind the part before it belongs to that one. */
function commentsBefore(text, from, start) {
  const region = text.slice(from, start), first = /^[^\r\n]*/u.exec(region)[0].length, comments = [...region.matchAll(COMMENT)].filter(match => from === 0 || match.index >= first);
  let at = start, doc;
  for (const match of comments.reverse()) {
    const begin = from + match.index, end = begin + match[0].length, gap = text.slice(end, at);
    if (gap.trim() || gap.split('\n').length > 2) break;
    if (at === start && match[0].startsWith('/**')) doc = [begin, end];
    at = begin;
  }
  return { at, doc };
}
/** The end of a member with a comment behind it in the same line. */
const withTail = (text, end) => end + (/^[ \t]*(?:\/\/[^\r\n]*|\/\*[^\r\n]*?\*\/(?=[ \t]*(?:\r?\n|$)))/u.exec(text.slice(end))?.[0].length ?? 0);

/** The names behind extends and implements, and what stands in <> behind the name of a type. */
function headOf({ text, tokens }, node) {
  const list = tokensIn(tokens, node.name[1], node.body.start), head = { generics: '', extends: undefined, implements: undefined, permits: undefined };
  let depth = 0, round = 0, current;
  for (const [index, { value, start, end }] of list.entries()) {
    const before = depth;
    if (value === '<') depth++; else if (/^>+$/u.test(value)) depth -= value.length; else if (value === '(') round++; else if (value === ')') round--;
    if (index === 0 && value === '<') head.genericsAt = [start, start];
    if (head.genericsAt && !current && !head.generics && before > 0 && depth === 0) { head.genericsAt[1] = end; head.generics = text.slice(...head.genericsAt); continue; }
    if (round || before || depth) { if (current?.items.length && before + depth > 0 && !round) current.items.at(-1).end = end; continue; }
    if (['extends', 'implements', 'permits'].includes(value)) { current = head[value] = { at: start, items: [] }; current.isNext = true; continue; }
    if (!current) continue;
    if (value === ',') { current.isNext = true; continue; }
    if (current.isNext) { current.items.push({ start, end }); current.isNext = false; } else current.items.at(-1).end = end;
  }
  for (const part of [head.extends, head.implements, head.permits]) for (const item of part?.items ?? []) item.text = oneLine(text.slice(item.start, item.end));
  return head;
}

/** The text of the type before a name: "List<String>". Brackets behind the name belong to it. */
function typeBefore({ text, tokens }, start, name) {
  const list = tokensIn(tokens, start, name[0]);
  let at = 0;
  for (;;) {
    if (list[at]?.value === '@') { at += 2; while (list[at]?.value === '.') at += 2; if (list[at]?.value === '(') { let depth = 0; do { if (list[at].value === '(') depth++; else if (list[at].value === ')') depth--; at++; } while (depth && at < list.length); } }
    else if (['public', 'protected', 'private', 'static', 'final', 'abstract', 'native', 'synchronized', 'transient', 'volatile', 'strictfp', 'default', 'sealed'].includes(list[at]?.value)) at++;
    else if (list[at]?.value === 'non' && list[at + 1]?.value === '-') at += 3;
    else break;
  }
  let generics = '';
  if (list[at]?.value === '<') { const from = list[at].start; let depth = 0; do { const { value } = list[at]; if (value === '<') depth++; else if (/^>+$/u.test(value)) depth -= value.length; at++; } while (depth > 0 && at < list.length); generics = text.slice(from, list[at - 1].end); }
  return { generics, start: list[at]?.start ?? name[0], text: list[at] ? oneLine(text.slice(list[at].start, list.at(-1).end)) : '' };
}

/** Tells where the parts of a file begin with their words. known: what all the types of a file ask about a list of parts is worked out once for them. */
function beginningsIn({ tokens }, known) {
  const once = (list, make) => { if (!known.has(list)) known.set(list, make()); return known.get(list); };
  const boundary = (around, start, before) => {
    let end = before ?? (around ? around.start + 1 : 0), depth = 0;
    // The last ; outside of brackets: behind the constants of an enum, or behind an import.
    for (let index = tokenFrom(tokens, end); index < tokens.length && tokens[index].start < start; index++) { const { value, end: to } = tokens[index]; if ('({['.includes(value)) depth++; else if (')}]'.includes(value)) depth--; else if (value === ';' && !depth) end = to; }
    return end;
  };
  // A part begins behind the one of its list that ends last before it. No part is empty, so its own end is never taken for that.
  return { once, fromOf: (list, around, item) => { const ends = once(list, () => list.map(other => other.end).sort((a, b) => a - b)); return boundary(around, item.start, ends[firstWhere(ends.length, index => ends[index] > item.start) - 1] || undefined); } };
}
/** A type of a file: where it begins with its words and comments, its head and its members in the order of the text. */
function classOf(file, node, known = new Map()) {
  const { text, parts, tokens } = file, owner = node.parent?.type === 'class-body' ? node.parent : undefined, { once, fromOf } = beginningsIn(file, known);
  const tops = () => once(parts, () => parts.filter(part => part.type === 'type' && !part.parent));
  // A class within a method begins behind the statement before it.
  const statementBefore = () => { let index = tokenBehind(tokens, node.start) - 1; while (index >= 0 && !['{', '}', ';'].includes(tokens[index].value)) index--; return tokens[index]?.end ?? node.start; };
  const from = !owner && node.parent ? statementBefore() : fromOf(owner ? owner.members : tops(), owner, node), start = tokens[tokenFrom(tokens, from)]?.start ?? node.start;
  const words = tokensIn(tokens, start, node.start).map(token => token.value), name = text.slice(...node.name), comments = commentsBefore(text, from, start), isInterface = node.word === 'interface' || node.word === '@interface';
  const own = { file, node, name, kind: node.word, start, end: node.end, at: comments.at, doc: comments.doc, modifiers: words, visibility: visibilityIn(words), isAbstract: isInterface || words.includes('abstract'), isInterface, head: headOf(file, node), indent: indentAt(text, start) };
  const names = []; for (let around = node; around; around = around.parent) if (around.type === 'type') names.unshift(text.slice(...around.name));
  own.path = names.join('.'); own.fullName = [file.package, own.path].filter(Boolean).join('.');
  own.members = node.body.members.flatMap(member => membersOf(own, member, fromOf(node.body.members, node.body, member)));
  return own;
}
function membersOf(own, node, from) {
  const { file, isInterface } = own, { text, tokens } = file, start = tokens[tokenFrom(tokens, from)]?.start ?? node.start, { at, doc } = commentsBefore(text, from, start), end = withTail(text, node.end);
  const words = node.modifiers ?? tokensIn(tokens, start, node.start).map(token => token.value), isNested = node.type === 'type';
  const base = { node, start, end, stop: node.end, at, doc, modifiers: words, visibility: visibilityIn(words) === 'package' && isInterface ? 'public' : visibilityIn(words), isOverriding: words.includes('Override') };
  // What has no name is told like a block. That is also a line the reader took for a field while it is being typed: ");" or "= 1;".
  if (node.type === 'initializer' || !isNested && !node.name && !node.names?.length) return [{ ...base, kind: 'initializer', name: '', label: '' }];
  if (isNested) { const name = text.slice(...node.name); return [{ ...base, kind: node.word === 'interface' ? 'interface' : 'class', name, nameAt: node.name, label: name, isStatic: words.includes('static') || node.word !== 'class' || isInterface }]; }
  if (node.type === 'method') {
    const name = text.slice(...node.name), { text: type, generics, start: typeAt } = typeBefore(file, start, node.name), isStatic = words.includes('static');
    return [{ ...base, kind: node.isConstructor ? 'constructor' : 'method', name, nameAt: node.name, type, typeAt, generics, parameters: node.parameters, isStatic, isAbstract: !node.body && !words.includes('native'),
      label: `${name}(${node.parameters.map(item => `${item.name ? text.slice(...item.name) : ''}: ${item.type}`).join(', ')})${node.isConstructor ? '' : `: ${type}`}` }];
  }
  const { text: type, start: typeAt } = typeBefore(file, start, node.names[0]);
  return node.names.map((range, index) => {
    const name = text.slice(...range), next = node.names[index + 1], until = next ? startingIn(tokens, range[1], next[0]).findLast(token => token.value === ',')?.start ?? next[0] : node.end - 1, sign = startingIn(tokens, range[1], until).find(token => token.value === '=');
    const brackets = text.slice(range[1], sign?.start ?? until).trim(), value = sign && text.slice(sign.end, until).trim();
    return { ...base, kind: 'field', name, nameAt: range, type: `${type}${brackets}`, typeAt, index, count: node.names.length, value, isStatic: isInterface || words.includes('static'), isFinal: isInterface || words.includes('final'), label: `${name}: ${type}${brackets}` };
  });
}
/** A member of a class without a name, as the members of the others are described. */
const memberOf = (file, node) => membersOf({ file, isInterface: false }, node, file.tokens[tokenBehind(file.tokens, node.start) - 1]?.end ?? 0);
/** Types of a file as classOf tells them, with what they ask in common worked out once. */
const classesFor = (file, nodes) => { const known = new Map(); return nodes.map(node => classOf(file, node, known)); };
/** The type around a place, with its words and comments; else the first type of the file. */
function classAt(text, offset, file = source(text)) {
  const list = classesFor(file, file.parts.filter(node => node.type === 'type' && node.body && ['class', 'interface', 'enum', 'record', '@interface'].includes(node.word)));
  return list.filter(item => item.at <= offset && offset <= item.end).sort((a, b) => (a.end - a.at) - (b.end - b.at))[0] ?? list.filter(item => !item.node.parent).sort((a, b) => a.at - b.at)[0];
}
const classLists = new WeakMap();
/** The same for a file that is asked often: its classes are read once. */
function classesOf(file) {
  if (!classLists.has(file)) classLists.set(file, classesFor(file, file.parts.filter(node => node.type === 'type' && node.body && ['class', 'interface', 'enum', 'record', '@interface'].includes(node.word))));
  return classLists.get(file);
}
function classIn(file, offset) {
  const list = classesOf(file); return list.filter(item => item.at <= offset && offset <= item.end).sort((a, b) => (a.end - a.at) - (b.end - b.at))[0] ?? list.filter(item => !item.node.parent).sort((a, b) => a.at - b.at)[0];
}
/** By its path; that of a class without a name is its number (unnamedAt). */
const classNamed = (text, path, file = source(text)) => typeof path === 'string' && path.startsWith('#') ? unnamedOf(file, bodiesOf(file)[Number(path.slice(1))], path) : classesFor(file, file.parts.filter(node => node.type === 'type' && node.body)).find(item => item.path === path);

/** The braces of the classes without a name, in the order of the text: those behind a `new` and behind a constant of an enum. */
const bodiesOf = file => file.parts.filter(node => node.type === 'class-body' && ['creation', 'constant'].includes(node.parent?.type)).sort((a, b) => a.start - b.start);
/** Such a class as classOf tells the others. The name of its node is that of the type that it is made of, or of the constant. */
function unnamedOf(file, body, path) {
  if (!body) return undefined; const { text, tokens } = file, { parent } = body, { fromOf } = beginningsIn(file, new Map()), isConstant = parent.type === 'constant';
  // "java.util.Map<String, Part>" is a Map.
  let name = parent.name; if (!isConstant) { let depth = 0; for (const token of tokensIn(tokens, ...parent.name)) { if (token.value === '<') depth++; else if (/^>+$/u.test(token.value)) depth -= token.value.length; else if (!depth && isName(token.value)) name = [token.start, token.end]; } }
  const own = { file, node: { ...parent, name, body }, name: '', kind: 'class', start: parent.start, end: body.end, at: parent.start, doc: undefined, modifiers: [], visibility: 'package', isAbstract: false, isInterface: false, isUnnamed: true, isConstant, head: { generics: '' }, indent: indentAt(text, body.start), path, fullName: '' };
  own.members = body.members.flatMap(member => membersOf(own, member, fromOf(body.members, body, member))); return own;
}
/** The class without a name whose braces are the nearest around a place, before those of any type with one. */
function unnamedAt(text, offset, file = source(text)) {
  const list = bodiesOf(file), inmost = file.parts.filter(node => node.type === 'class-body' && node.start < offset && offset < node.end).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0], index = list.indexOf(inmost);
  return index < 0 ? undefined : unnamedOf(file, inmost, `#${index}`);
}

/** The members in the order of the windows: what the class implements, types, static methods, methods, fields. */
function shownMembers(own, { isConstant = false } = {}) {
  const interfaces = (own.isInterface ? own.head.extends : own.head.implements)?.items ?? [], of = test => own.members.filter(test);
  return [...interfaces.map(item => ({ kind: 'implements', name: item.text, label: `implements ${item.text.replace(/<[\s\S]*$/u, '')}`, visibility: 'public', item })),
    ...of(item => ['class', 'interface'].includes(item.kind)), ...of(item => item.kind === 'method' && item.isStatic), ...of(item => item.kind === 'method' && !item.isStatic), ...of(item => item.kind === 'field' && (!isConstant || item.isStatic && item.isFinal && item.value !== undefined))];
}

// ----- What a piece of code names

/** The names in a range that stand for themselves, and those behind "this.". */
function namesIn({ text, tokens }, from, to) {
  const found = [];
  for (let index = tokenFrom(tokens, from), last = tokenBehind(tokens, to); index < last; index++) {
    const { value, start, end } = tokens[index];
    if (!isName(value)) continue;
    const before = tokens[index - 1]?.value, isOwn = before === '.' && ['this', 'super'].includes(tokens[index - 2]?.value) && tokens[index - 3]?.value !== '.';
    if (['.', '::'].includes(before) && !isOwn) continue;
    found.push({ name: value, start, end, isCall: tokens[index + 1]?.value === '(', isOwn, isSuper: isOwn && tokens[index - 2].value === 'super', isAnnotation: before === '@' });
  }
  return found.filter(item => text.slice(item.start, item.end) === item.name);
}
/** The variables that a member declares itself: parameters, locals and those of lambdas. */
const localsIn = (file, from, to) => new Set(localPlaces(file, from, to).map(item => item.name));
/** The same with the place of each. */
function localPlaces({ tokens }, from, to) {
  const found = [];
  for (let index = tokenFrom(tokens, from), last = tokenBehind(tokens, to); index < last; index++) {
    const { value, start, end } = tokens[index];
    if (!isName(value)) continue;
    const before = tokens[index - 1], next = tokens[index + 1]?.value;
    const isDeclared = (isWord(before?.value) && !['return', 'throw', 'new', 'else', 'do', 'case', 'assert', 'instanceof', 'extends', 'implements', 'throws', 'package', 'import', 'class', 'interface', 'enum', 'record', 'yield'].includes(before.value) || ['>', ']', '...'].includes(before?.value) && before.end < start) && ['=', ';', ',', ')', ':', '['].includes(next);
    if (isDeclared || next === '->' && ['(', ',', '=', 'return', undefined].includes(before?.value) || ['(', ','].includes(before?.value) && [',', ')'].includes(next) && isLambdaHead(tokens, index)) { found.push({ name: value, start, end }); if (isDeclared) found.push(...othersOf(tokens, index).filter(item => item.end <= to)); }
  }
  return found;
}
/** The variables behind the first one of a line: "b" and "c" of "int a = 1, b, c[];". */
function othersOf(tokens, index) {
  const found = []; let depth = 0, angle = 0;
  for (let at = index + 1; at < tokens.length; at++) {
    const { value } = tokens[at];
    if (value === ';' && !depth) return found;
    if ('([{'.includes(value)) depth++; else if (')]}'.includes(value)) { if (--depth < 0) return []; } else if (value === '<' && /^\p{Lu}/u.test(tokens[at - 1].value)) angle++; else if (/^>+$/u.test(value)) angle = Math.max(0, angle - value.length);
    else if (value === ',' && !depth && !angle && isName(tokens[at + 1]?.value ?? '')) { let next = at + 2; while (tokens[next]?.value === '[' && tokens[next + 1]?.value === ']') next += 2; if (['=', ',', ';'].includes(tokens[next]?.value)) found.push({ name: tokens[at + 1].value, start: tokens[at + 1].start, end: tokens[at + 1].end }); }
  }
  return [];
}
function isLambdaHead(tokens, index) { let at = index; while (at < tokens.length && (isWord(tokens[at].value) || tokens[at].value === ',')) at++; return tokens[at]?.value === ')' && tokens[at + 1]?.value === '->'; }
/** The other members of a class that a member names. */
function membersUsed(own, member) {
  const from = member.start, to = member.stop, hidden = localsIn(own.file, from, to), names = namesIn(own.file, from, to);
  // What a type inside declares itself, and what it has from the class around by extending it, isn't taken from outside.
  const types = member.node?.type === 'type' ? own.file.parts.filter(node => node.type === 'type' && node.body && node.start >= member.node.start && node.end <= member.node.end) : [], inherits = types.some(node => headOf(own.file, node).extends?.items.some(item => simpleName(item.text) === own.name));
  for (const node of types) for (const inner of node.body.members) for (const range of inner.names ?? (inner.name ? [inner.name] : [])) hidden.add(own.file.text.slice(...range));
  return own.members.filter(other => other !== member && other.name && !(inherits && !other.isStatic && other.visibility !== 'private') && names.some(item => item.name === other.name && !item.isSuper && (item.isOwn || !hidden.has(item.name)) && (other.kind === 'method' ? item.isCall : other.kind === 'field' ? !item.isCall : !item.isOwn && other.kind !== 'constructor') &&
    !(other.nameAt[0] === item.start)));
}

// ----- Imports

function importsOf({ text, tokens }) {
  const found = [];
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index].value !== 'import') { if (['class', 'interface', 'enum', '{'].includes(tokens[index].value)) break; continue; }
    const { start } = tokens[index], isStatic = tokens[index + 1]?.value === 'static', first = index + (isStatic ? 2 : 1); let at = first;
    while (tokens[at] && tokens[at].value !== ';') at++;
    if (!tokens[at]) break;
    const name = tokens.slice(first, at).map(token => token.value).join('');
    found.push({ start, end: tokens[at].end, name, isStatic, simple: name.slice(name.lastIndexOf('.') + 1), text: text.slice(start, tokens[at].end) }); index = at;
  }
  return found;
}
/**
 * The imports a class needs for code that comes from another one. siblings: the types of the package the code comes from.
 * Answers the names to import, and the names that would mean something else there.
 */
function importsFor(own, ranges, { file: target, siblings = new Set(), moved = new Set() }) {
  const { file } = own, imports = importsOf(file), there = target ? importsOf(target) : [], add = new Map(), conflicts = [], names = new Set(ranges.flatMap(([from, to]) => { const hidden = localsIn(file, from, to); return namesIn(file, from, to).filter(item => !item.isOwn && !(hidden.has(item.name) && !/^\p{Lu}/u.test(item.name))).map(item => item.name); }));
  const generics = new Set([...own.head.generics.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*/gu)].map(match => match[0])), toPackage = target?.package ?? '', nested = new Map(own.members.filter(item => ['class', 'interface'].includes(item.kind)).map(item => [item.name, item]));
  const topTypes = new Set(file.parts.filter(node => node.type === 'type' && !node.parent).map(node => file.text.slice(...node.name)));
  const take = (name, isStatic, simple) => {
    if (there.some(item => item.name === name && item.isStatic === isStatic) || !isStatic && name.slice(0, Math.max(0, name.lastIndexOf('.'))) === toPackage) return;
    if (!isStatic && simple !== '*' && there.some(item => !item.isStatic && item.simple === simple && item.name !== name)) { conflicts.push(simple); return; }
    add.set(`${isStatic ? 'static ' : ''}${name}`, { name, isStatic });
  };
  let isOpen = false;
  for (const name of names) {
    const direct = imports.filter(item => item.simple === name);
    if (direct.length) { for (const item of direct) take(item.name, item.isStatic, name); continue; }
    if (nested.has(name)) { if (!moved.has(name)) take(`${own.fullName}.${name}`, false, name); continue; }
    if (PLAIN_TYPES.has(name) || generics.has(name)) continue;
    if (siblings.has(name) || topTypes.has(name)) { if (file.package !== toPackage) { if (file.package) take(`${file.package}.${name}`, false, name); else conflicts.push(name); } continue; }
    if (/^\p{Lu}/u.test(name) || !own.members.some(item => item.name === name)) isOpen = true;
  }
  // A name that nothing tells the place of may come through a *.
  if (isOpen) for (const item of imports) if (item.simple === '*') take(item.name, item.isStatic, '*');
  return { add: [...add.values()], conflicts: [...new Set(conflicts)] };
}
const importText = ({ name, isStatic }) => `import ${isStatic ? 'static ' : ''}${name};`;
/** Imports stand in groups with an empty line between them: those of others, javax with java, static ones. */
const importRank = ({ name, isStatic }) => isStatic ? 3 : name.startsWith('java.') ? 2 : name.startsWith('javax.') ? 1 : 0, importGroup = item => [0, 1, 1, 2][importRank(item)];
const importOrder = (a, b) => importRank(a) - importRank(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
/** The edits that write imports into a file, each beside its neighbours in the alphabet. */
function importEdits(file, list) {
  const { text, tokens } = file, eol = eolOf(text), there = importsOf(file), fresh = list.filter(item => !there.some(other => other.name === item.name && other.isStatic === item.isStatic)).sort(importOrder);
  const between = (a, b) => importGroup(a) === importGroup(b) ? eol : eol + eol; if (!fresh.length) return [];
  if (!there.length) {
    const head = tokens[0]?.value === 'package' ? tokens.find(token => token.value === ';')?.end : undefined, lines = fresh.map((item, index) => `${index ? between(fresh[index - 1], item) : ''}${importText(item)}`).join('');
    if (head !== undefined) return [{ start: head, end: head, text: `${eol}${eol}${lines}${/^\s*\r?\n\s*\r?\n/u.test(text.slice(head)) ? '' : eol}` }];
    return [{ start: 0, end: 0, text: `${lines}${eol}${eol}` }];
  }
  const places = new Map();
  for (const item of fresh) {
    const own = there.filter(other => importGroup(other) === importGroup(item)), before = own.length ? own.filter(other => importOrder(other, item) < 0).at(-1) : there.filter(other => importGroup(other) < importGroup(item)).at(-1), next = own[0] ?? there[0], place = before ? before.end : next.start, key = `${place}:${before ? 1 : 0}`;
    places.set(key, { place, before, next, list: [...places.get(key)?.list ?? [], item] });
  }
  return [...places.values()].map(({ place, before, next, list: items }) => ({ start: place, end: place, text: items.map((item, index) => before ? `${between(items[index - 1] ?? before, item)}${importText(item)}` : `${importText(item)}${between(item, items[index + 1] ?? next)}`).join('') }));
}
/** The edits that take away imports nothing in the text uses any more. Those of before that were unused stay. */
function unusedImports(before, after) {
  const file = source(after), used = text => { const { tokens } = javaFile(text), names = new Map(); for (const [index, { value }] of tokens.entries()) if (isName(value) && tokens[index - 1]?.value !== '.') names.set(value, 1); for (const match of text.matchAll(/(?:\{@link(?:plain)?\s+|@(?:see|throws|exception)\s+)([\p{L}_$][\p{L}\p{N}_$]*)/gu)) names.set(match[1], 1); return names; };
  const body = value => { const list = importsOf(source(value)); return value.slice(list.at(-1)?.end ?? 0); }, was = used(body(before)), now = used(body(after));
  return importsOf(file).filter(item => item.simple !== '*' && was.has(item.simple) && !now.has(item.simple)).map(item => { const start = lineStart(after, item.start), next = /^[ \t]*\r?\n/u.exec(after.slice(item.end))?.[0].length ?? 0; return { start, end: item.end + next, text: '' }; });
}

// ----- Taking members out and putting them in

/** The edit that takes a range away with its line, and with one of the empty lines around it. */
function removal(text, from, to) {
  const begin = lineStart(text, from), isAlone = !text.slice(begin, from).trim(), rest = /^[ \t]*(?:\r?\n|$)/u.exec(text.slice(to));
  if (!isAlone || !rest) return { start: from, end: to, text: '' };
  let start = begin, end = to + rest[0].length;
  const after = /^(?:[ \t]*\r?\n)+/u.exec(text.slice(end))?.[0].length ?? 0, before = /(?:(?<=\n)[ \t]*\r?\n)+$/u.exec(text.slice(0, start))?.[0].length ?? 0, isLast = /^\s*\}/u.test(text.slice(end)), isFirst = /\{[ \t]*\r?\n\s*$/u.test(text.slice(0, start));
  if (isLast) { start -= before; end += after; } else if (before || isFirst) end += after;
  return { start, end, text: '' };
}
/** The edits that take members out of their class. Fields that were declared together are taken apart. */
function removals(own, members) {
  const { text } = own.file, done = new Set(), edits = [];
  for (const member of members) {
    if (done.has(member.node)) continue; done.add(member.node);
    const same = members.filter(item => item.node === member.node);
    if (member.kind !== 'field' || same.length === member.count) { edits.push(removal(text, member.at, member.end)); continue; }
    const all = own.members.filter(item => item.node === member.node), left = all.filter(item => !same.includes(item)), first = all[0].nameAt[0];
    edits.push({ start: first, end: member.stop - 1, text: left.map(item => `${item.name}${item.type.slice(item.type.length - (item.type.length - commonType(all).length))}${item.value === undefined ? '' : ` = ${item.value}`}`).join(', ') });
  }
  return together(text, edits);
}
/** Removals beside each other as one, without the empty lines that would stay after the head or before the end of the class. */
function together(text, edits) {
  const list = [];
  for (const edit of [...edits].sort((a, b) => a.start - b.start || a.end - b.end)) { const last = list.at(-1); if (last && !last.text && !edit.text && edit.start <= last.end) last.end = Math.max(last.end, edit.end); else list.push({ ...edit }); }
  for (const edit of list) if (!edit.text && lineStart(text, edit.start) === edit.start && /^\s*\}/u.test(text.slice(edit.end))) edit.start -= /(?:(?<=\n)[ \t]*\r?\n)+$/u.exec(text.slice(0, edit.start))?.[0].length ?? 0;
  for (const edit of list) if (!edit.text && /\{[ \t]*\r?\n$/u.test(text.slice(0, edit.start))) edit.end += /^(?:[ \t]*\r?\n)+/u.exec(text.slice(edit.end))?.[0].length ?? 0;
  return list;
}
const commonType = all => all.reduce((type, item) => item.type.length < type.length ? item.type : type, all[0].type);

/** Lines with another indent. A text block is only moved when all of its lines can be. */
function indented(text, from, to, eol = eolOf(text)) {
  const lines = text.split(/\r?\n/u), blocks = [...text.matchAll(/"""(?:\\[\s\S]|[^\\])*?"""/gu)].map(match => [text.slice(0, match.index).split('\n').length, text.slice(0, match.index + match[0].length).split('\n').length - 1]);
  const fixed = new Set(blocks.flatMap(([first, last]) => { const inner = lines.slice(first, last + 1); return inner.every(line => !line.trim() || line.startsWith(from)) ? [] : inner.map((_, index) => first + index); }));
  return lines.map((line, index) => !index || fixed.has(index) ? line : !line.trim() ? '' : to + (line.startsWith(from) ? line.slice(from.length) : line.trimStart())).join(eol);
}
/** Words before a declaration with another visibility and without some of them. "" is for package local. */
function headWords(text, member, { visibility, drop = [], add = [] }) {
  // Annotations and comments between the words stay where they are.
  const { modifiers } = member, head = text.slice(member.start, member.typeAt ?? member.node.start);
  let next = drop.reduce((now, word) => now.replace(new RegExp(`(^|[\\s)])${word}\\s+`, 'u'), '$1'), head);
  if (visibility !== undefined) { const old = VISIBILITIES.find(word => modifiers.includes(word)); next = old ? next.replace(new RegExp(`(^|[\\s)])${old}(\\s+)`, 'u'), visibility ? `$1${visibility}$2` : '$1') : visibility ? putWord(next, visibility) : next; }
  for (const word of add) if (!new RegExp(`(^|[\\s)])${word}\\s`, 'u').test(next)) next = `${next}${word} `;
  return next;
}
/** A word put behind the annotations, which stand first. */
function putWord(head, word) {
  const annotations = /^(?:@[\p{L}_$][\p{L}\p{N}_$.]*(?:\((?:[^()"']|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\([^()]*\))*\))?\s+)*/u.exec(head)[0];
  return `${annotations}${word} ${head.slice(annotations.length)}`;
}
/**
 * A member as it stands in another class. isAbstract: only its head. doc: whether its comment goes along.
 * The text begins in the first column of its line; the lines behind have the indent.
 */
function memberText(own, member, { indent, visibility, drop, add, isAbstract = false, withDoc = true, eol = eolOf(own.file.text) }) {
  const { text } = own.file, comment = withDoc ? text.slice(member.at, member.start) : '', head = headWords(text, member, { visibility, drop: [...drop ?? [], ...isAbstract ? ['synchronized', 'native', 'strictfp', 'final', 'default'] : []], add });
  const from = member.typeAt ?? member.node.start;
  let rest;
  if (member.kind === 'field' && member.count > 1) rest = `${member.type} ${member.name}${member.value === undefined ? '' : ` = ${member.value}`};`;
  else if (isAbstract && member.node.body) rest = `${text.slice(from, member.node.body.start).trimEnd()};`;
  else rest = text.slice(from, member.end);
  const generics = member.generics ? '' : undefined;
  // The type parameters of a method stand between its words and its type.
  const between = generics === undefined ? '' : text.slice(member.start, member.typeAt).includes(member.generics) ? '' : `${member.generics} `;
  return indented(`${comment}${head}${between}${rest}`, member.kind === 'field' && member.count > 1 ? indentAt(text, member.start) : indentAt(text, member.at), indent, eol);
}

/** One step of the indent in a class. */
function stepOf(own, options = {}) {
  const inner = own.members.find(item => /^[ \t]*$/u.test(own.file.text.slice(lineStart(own.file.text, item.start), item.start))), deep = inner && indentAt(own.file.text, inner.start);
  if (deep && deep.startsWith(own.indent) && deep.length > own.indent.length) return deep.slice(own.indent.length);
  return options.insertSpaces === false ? '\t' : ' '.repeat(options.tabSize ?? 4);
}
/** The edits that put texts into a class: fields behind the fields, the others at the end. texts: {kind, text}[] */
function insertions(own, texts, options) {
  const { text } = own.file, eol = eolOf(text), indent = own.indent + stepOf(own, options), { body } = own.node, fields = texts.filter(item => item.kind === 'field'), others = texts.filter(item => item.kind !== 'field'), edits = [];
  const isEmpty = !text.slice(body.start + 1, body.end - 1).trim(), close = body.end - 1, closeLine = lineStart(text, close), isOwnLine = !text.slice(closeLine, close).trim(), lastField = own.members.findLast(item => item.kind === 'field');
  const block = list => list.map(item => `${indent}${item.text}`).join(`${eol}${eol}`);
  if (isEmpty) return [{ start: body.start + 1, end: close, text: `${eol}${[fields.map(item => `${indent}${item.text}`).join(eol), block(others)].filter(Boolean).join(`${eol}${eol}`)}${eol}${own.indent}` }];
  if (fields.length) {
    const list = fields.map(item => `${indent}${item.text}`).join(eol), at = lastField ? lastField.end : body.start + 1;
    edits.push({ start: at, end: at, text: `${eol}${list}${lastField ? '' : eol}` });
  }
  if (others.length) {
    const last = own.members.at(-1), at = last ? last.end : isOwnLine ? closeLine : close;
    edits.push(last ? { start: at, end: at, text: `${eol}${eol}${block(others)}` } : { start: at, end: at, text: `${isOwnLine ? '' : eol}${block(others)}${eol}${isOwnLine ? '' : own.indent}` });
  }
  // Both at the same place: the fields first.
  return edits.length === 2 && edits[0].start === edits[1].start ? [{ ...edits[0], text: edits[0].text + edits[1].text }] : edits;
}
/** The edit that adds a name behind extends or implements. */
function headEdit(own, word, name) {
  const part = own.head[word];
  if (part?.items.length) { const at = part.items.at(-1).end; return { start: at, end: at, text: `, ${name}` }; }
  const after = word === 'extends' ? undefined : own.head.extends?.items.at(-1)?.end, at = after ?? own.head.genericsAt?.[1] ?? recordEnd(own) ?? own.node.name[1];
  return { start: at, end: at, text: ` ${word} ${name}` };
}
const recordEnd = own => own.kind === 'record' ? own.file.tokens.findLast(token => token.value === ')' && token.end <= (own.head.implements?.at ?? own.node.body.start))?.end : undefined;
/** The edits that take names out of implements or extends. */
function headRemovals(own, word, items) {
  const part = own.head[word]; if (!part || !items.length) return [];
  if (items.length === part.items.length) { const end = part.items.at(-1).end; return [{ start: part.at - (/[ \t]*$/u.exec(own.file.text.slice(0, part.at))[0].length), end, text: '' }]; }
  return items.map(item => { const index = part.items.indexOf(item), next = part.items[index + 1]; return next ? { start: item.start, end: next.start, text: '' } : { start: part.items[index - 1].end, end: item.end, text: '' }; });
}

module.exports = { changed, classAt, classIn, classNamed, classesOf, commentsBefore, eolOf, headEdit, headRemovals, headWords, importEdits, importsFor, importsOf, indented, insertions, localPlaces, localsIn, memberOf, memberText, membersUsed, namesIn, removal, removals, shownMembers, simpleName, source, stepOf, unnamedAt, unusedImports, visibilityIn };
