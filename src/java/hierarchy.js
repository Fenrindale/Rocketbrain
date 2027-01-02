'use strict';

// What the rows of the Hierarchy window say about a Java file: the member or the type at a place, the names around it, what a body calls
// and how a type stands to a method. It reads the text only; which names belong together is asked of the Java engine.

const { javaFile, partsAround } = require('./java-syntax');
const { packageOf } = require('./usage-target');

const TYPE_KINDS = { class: 'class', interface: 'interface', enum: 'enum', record: 'record', '@interface': 'annotation' };
const PRIMITIVE = new Set(['boolean', 'byte', 'short', 'int', 'long', 'char', 'float', 'double']);

/** A Java file as the functions below take it. */
function javaSource(text) {
  const { parts, tokens } = javaFile(text);
  return { text, parts, tokens, package: packageOf(text) };
}
const word = (source, range) => source.text.slice(range[0], range[1]);
const holds = (range, offset) => Boolean(range) && range[0] <= offset && offset <= range[1];
/** The name of a field that a place belongs to: "int a = 1, b = call()" has two. */
const fieldName = (node, offset) => node.names.findLast(name => name[0] <= offset) ?? node.names[0];

/** The names around a part, the package first: "demo.Calls.inner" or "demo.More.lots().Local". */
function placeOf(source, node) {
  const names = [];
  for (let around = node.parent; around; around = around.parent) {
    if (around.type === 'type' || around.type === 'constant') names.unshift(word(source, around.name));
    else if (around.type === 'method' && around.name) names.unshift(`${word(source, around.name)}()`);
    else if (around.type === 'field' && around.names.length) names.unshift(word(source, fieldName(around, node.start)));
  }
  return [...source.package ? [source.package] : [], ...names].join('.');
}
const inPlace = (source, node, name) => [placeOf(source, node), name].filter(Boolean).join('.');

/** The parts between the brackets after a record's name, as a method's parameters. */
function components(source, type) {
  if (type.word !== 'record') return [];
  const list = [], tokens = source.tokens.filter(token => token.start >= type.name[1] && token.end <= type.body.start);
  let depth = 0, generic = 0, from;
  const close = until => {
    const part = tokens.slice(from, until);
    // Annotations of a component are not part of its type.
    while (part[0]?.value === '@') { part.splice(0, 2); while (part[0]?.value === '.') part.splice(0, 2); if (part[0]?.value === '(') part.splice(0, part.findIndex(token => token.value === ')') + 1); }
    if (part.length > 1) list.push({ type: source.text.slice(part[0].start, part.at(-2).end).replace(/\s+/gu, ' '), name: [part.at(-1).start, part.at(-1).end] });
  };
  for (const [index, { value }] of tokens.entries()) {
    if (value === '<') generic++;
    else if (value === '>') generic--;
    else if (value === '(') { if (!depth++ && from === undefined && generic <= 0) from = index + 1; }
    else if (value === ')') { if (!--depth && from !== undefined) { close(index); break; } }
    else if (value === ',' && depth === 1 && generic <= 0 && from !== undefined) { close(index); from = index + 1; }
  }
  return list;
}

/** Written before the word class: "abstract" or not. */
function isAbstract(source, type) {
  if (type.word !== 'class') return type.word === 'interface' || type.word === '@interface';
  const before = /(?:(?:public|protected|private|static|final|abstract|strictfp|sealed|non-sealed)\s+)*$/u.exec(source.text.slice(Math.max(0, type.start - 200), type.start))[0];
  return /\babstract\b/u.test(before);
}

/** Who can see a type or a member, and whether it is static or final. */
function signsOf(source, node) {
  if (!['type', 'method', 'field', 'constant'].includes(node?.type)) return undefined;
  const words = node.type === 'type' ? /(?:(?:public|protected|private|static|final|abstract|strictfp|sealed|non-sealed)\s+)*$/u.exec(source.text.slice(Math.max(0, node.start - 200), node.start))[0].split(/\s+/u) : node.modifiers ?? [], owner = typeAround(node);
  const isOfInterface = owner?.type === 'type' && /interface$/u.test(owner.word), visibility = ['public', 'protected', 'private'].find(item => words.includes(item)) ?? (node.type === 'constant' || isOfInterface ? 'public' : 'package');
  return { visibility, ...(words.includes('static') || node.type === 'constant' || isOfInterface && node.type !== 'method') && node.word !== 'enum' && { isStatic: true }, ...(words.includes('final') || node.type === 'constant') && { isFinal: true } };
}

/** The row of a type, an anonymous class or a constant with a body of its own. */
function typeRow(source, node) {
  if (node.type !== 'type') return { kind: 'anonymous', name: 'Anonymous class', container: placeOf(source, node) };
  const kind = TYPE_KINDS[node.word];
  return { kind: kind === 'class' && isAbstract(source, node) ? 'abstract' : kind, name: word(source, node.name), container: placeOf(source, node) };
}
/** The type a part stands in: a type, the expression that makes an anonymous class, or a constant with a body. */
function typeAround(node) {
  for (let around = node.parent; around; around = around.parent) if (around.type === 'class-body') return around.parent;
  return undefined;
}
/** The type whose name stands at an offset, or the anonymous class that is made there. */
const typeAt = (source, offset) => source.parts.find(node => node.type === 'type' && holds(node.name, offset)) ??
  source.parts.filter(node => node.type === 'creation' && node.body && holds(node.name, offset)).at(-1) ?? source.parts.find(node => node.type === 'constant' && holds(node.name, offset));
/** The type around an offset, else the first one of the file. */
function typeNear(source, offset) {
  const around = partsAround(source.parts, offset).find(node => node.type === 'type');
  return around ?? source.parts.filter(node => node.type === 'type').sort((a, b) => a.start - b.start)[0];
}
/** Where the name of a type or of a member begins. */
const nameStart = node => node.name?.[0] ?? node.names?.[0]?.[0] ?? node.start;

const types = parameters => parameters.map(item => item.type).join(', ');
/** What stands for a constructor that is not written. */
function constructorRow(source, type) {
  const name = word(source, type.name);
  return { row: { kind: 'constructor', name: `${name}(${types(components(source, type))})`, container: inPlace(source, type, name) }, at: type.name[0], word: name, node: type, kind: 'constructor', parameters: components(source, type) };
}
const constructorsOf = type => type.body.members.filter(member => member.type === 'method' && member.isConstructor && member.name);
/**
 * The row of a member and what can be asked about it. kind: 'method', 'constructor', 'field', 'constant' or 'type' for a block of the type.
 * at: where its name stands, or a name of a field with several.
 */
function memberRow(source, node, offset = node.start) {
  if (node.type === 'initializer') {
    const type = typeAround(node);
    return { row: typeRow(source, type), at: nameStart(type), word: type.type === 'type' ? word(source, type.name) : '', node: type, kind: 'type' };
  }
  if (node.type === 'method') {
    const owner = typeAround(node), isRecord = node.isConstructor && !node.parameters.length && owner?.type === 'type' && owner.word === 'record' && !source.text.slice(node.name[1]).trimStart().startsWith('('),
      parameters = isRecord ? components(source, owner) : node.parameters, name = word(source, node.name), kind = node.isConstructor ? 'constructor' : 'method';
    return { row: { kind, name: `${name}(${types(parameters)})`, container: placeOf(source, node) }, at: node.name[0], word: name, node, kind, parameters,
      inherits: !node.isConstructor && !node.modifiers.includes('static') && !node.modifiers.includes('private') };
  }
  const range = node.type === 'field' ? fieldName(node, offset) : node.name, name = word(source, range);
  return { row: { kind: node.type, name, container: placeOf(source, node) }, at: range[0], word: name, node, kind: node.type };
}
/** The member whose name stands at an offset. A record's component is a field. A type stands for its constructor when none is written. */
function memberNamed(source, offset, count) {
  for (const node of source.parts) {
    if (node.type === 'method' && holds(node.name, offset) || node.type === 'field' && node.names.some(name => holds(name, offset)) || node.type === 'constant' && holds(node.name, offset)) return memberRow(source, node, offset);
    if (node.type !== 'type') continue;
    const part = components(source, node).find(item => holds(item.name, offset));
    if (part) return { row: { kind: 'field', name: word(source, part.name), container: inPlace(source, node, word(source, node.name)) }, at: part.name[0], word: word(source, part.name), node, kind: 'field' };
    if (holds(node.name, offset)) {
      // The engine may name the type although a constructor of it is called. The number of values tells which one.
      const written = constructorsOf(node), one = written.find(item => item.parameters.length === count) ?? (count === undefined ? undefined : written[0]);
      return one ? memberRow(source, one) : !written.length && (node.word === 'class' || node.word === 'record') ? constructorRow(source, node) : undefined;
    }
  }
  return undefined;
}
/** The member a call stands in. A block of a type, and a constant that makes itself, belong to the type. */
function memberAround(source, offset) {
  for (const node of partsAround(source.parts, offset)) {
    if (node.type === 'constant' && node.name[0] === offset) return memberRow(source, { type: 'initializer', start: node.start, parent: node.parent });
    if (['method', 'field', 'constant', 'initializer'].includes(node.type) && (node.type !== 'method' || node.name)) return memberRow(source, node, offset);
    if (node.type === 'type') return holds(node.name, offset) && node.word !== 'interface' && node.word !== '@interface' ? constructorRow(source, node) : memberRow(source, { type: 'initializer', start: node.start, parent: node.body });
  }
  return undefined;
}

/**
 * The places in a member where something is called, as the original puts them in order: what is ready first stands first.
 * ask: where to ask the engine. Right after "::" it answers with the method of the interface instead of the one that is named.
 */
function callsIn(source, node) {
  const list = [], inside = part => part !== node && part.start >= node.start && part.end <= node.end;
  const lastName = range => {
    let depth = 0, found;
    for (const token of source.tokens) {
      if (token.start < range[0]) continue;
      if (token.end > range[1]) break;
      if (token.value === '<') depth++; else if (token.value === '>') depth--; else if (token.value === '>>') depth -= 2; else if (!depth && /^[\p{L}\p{Nl}_$]/u.test(token.value)) found = token;
    }
    return found;
  };
  for (const part of source.parts) {
    if (!inside(part) || part.type !== 'call' && part.type !== 'creation') continue;
    const name = lastName(part.name);
    if (name) list.push({ at: name.start, end: part.end, count: part.args?.length ?? 0 });
  }
  for (const [index, token] of source.tokens.entries()) {
    if (token.value !== '::' || token.start < node.start || token.end > node.end) continue;
    const name = source.tokens[index + 1];
    if (name && /^[\p{L}\p{Nl}_$]/u.test(name.value) && name.value !== 'new') list.push({ at: name.start, end: name.end, ask: name.start + 1 });
  }
  return list.sort((a, b) => a.end - b.end || b.at - a.at);
}
const simple = type => type.replace(/<.*>/u, '').replace(/^.*\./u, '').trim();
/** 'body', 'abstract' or undefined: how a type holds a method of a name and these parameters. */
function declares(source, type, { word: name, parameters }) {
  const members = (type.body ?? source.parts.find(node => node.type === 'class-body' && node.parent === type))?.members ?? [];
  const fits = members.filter(item => item.type === 'method' && !item.isConstructor && item.name && word(source, item.name) === name && item.parameters.length === parameters.length && !item.modifiers.includes('static') &&
    // A number is never an object. Other names may differ, as T and String.
    item.parameters.every((own, index) => simple(own.type) === simple(parameters[index].type) || !PRIMITIVE.has(simple(own.type)) && !PRIMITIVE.has(simple(parameters[index].type))));
  const exact = fits.find(item => item.parameters.every((own, index) => simple(own.type) === simple(parameters[index].type))) ?? fits[0];
  if (exact) return exact.body || exact.modifiers.includes('native') ? 'body' : 'abstract';
  if (!parameters.length && type.type === 'type' && components(source, type).some(item => word(source, item.name) === name)) return 'body';
  return undefined;
}
const mustDeclare = (source, type) => type.type !== 'type' || !isAbstract(source, type);

/** The same rows for a class of a library, from the words the engine uses for it. */
function libraryType({ name = '', detail = '' }) {
  if (/^new\s/u.test(name)) return { kind: 'anonymous', name: 'Anonymous class', container: detail };
  const names = name.replace(/<.*$/u, '').split('$').filter(Boolean);
  return { kind: 'class', name: names.at(-1) ?? name, container: [detail, ...names.slice(0, -1)].filter(Boolean).join('.') };
}
function libraryMember({ name = '', detail = '' }) {
  const container = detail.replace(/(?:\$\d+)+(?=$|\$)/gu, '').replace(/\$/gu, '.'), end = name.lastIndexOf(')');
  if (name.startsWith('{')) return { kind: 'class', name: container.slice(container.lastIndexOf('.') + 1), container: container.slice(0, Math.max(0, container.lastIndexOf('.'))) };
  return { kind: end > 0 ? 'method' : 'field', name: end > 0 ? name.slice(0, end + 1) : name.replace(/ : .*$/u, ''), container };
}

module.exports = { callsIn, constructorRow, constructorsOf, declares, javaSource, libraryMember, libraryType, memberAround, memberNamed, memberRow, mustDeclare, nameStart, signsOf, placeOf, typeAround, typeAt, typeNear, typeRow };
