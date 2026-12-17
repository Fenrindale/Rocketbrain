'use strict';

// What the Quick Definition window shows of a Java file: the whole lines of the part whose name stands at a place, without the comment
// above it, and how that part is called there (_local/qa-0336/observed.md).

const { classesOf, source } = require('./class-members');
const { partsAround } = require('./java-syntax');
const { ownerKind } = require('./usage-owners');

const within = (range, offset) => range && range[0] <= offset && offset <= range[1];
const closest = list => list.sort((a, b) => a.length - b.length)[0];
/** Parts that a name of a variable can stand in and that are shown whole. Of all others only the line with the name is shown. */
const STATEMENTS = new Set(['declaration']);

const lineStart = (text, offset) => text.lastIndexOf('\n', offset - 1) + 1;
const lineOf = (text, offset) => { let line = 1; for (let at = text.indexOf('\n'); at >= 0 && at < offset; at = text.indexOf('\n', at + 1)) line++; return line; };
const wordStart = (text, offset) => offset - /[\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*$/u.exec(text.slice(Math.max(0, offset - 200), offset))[0].length;
/** "Tone in Flow": a class with the classes around it. */
const typeName = path => path.split('.').reverse().join(' in ');

/** The classes without a name of their own: behind "new", and behind a constant of an enum. */
const namelessOf = file => file.parts.filter(body => body.type === 'class-body' && ['creation', 'constant'].includes(body.parent?.type)).map(body => {
  const { parent: node } = body, around = closest(classesOf(file).filter(item => item.start <= node.start && node.end <= item.end).map(item => ({ path: item.path, length: item.end - item.start })));
  return { body, node, name: [node.type === 'constant' ? file.text.slice(...node.name) : 'Anonymous', around && typeName(around.path)].filter(Boolean).join(' in ') };
});

/** own: the class around the part; a method or a class stands in the list by the name of its class. */
function definitionAt(text, offset, file = source(text)) {
  const classes = classesOf(file), packageName = file.package ? `of ${file.package}` : '';
  const row = (from, to, name, kind, more) => ({ name, kind, line: lineOf(text, from), endLine: lineOf(text, Math.max(from, to - 1)), at: from + /^\s*/u.exec(text.slice(from))[0].length, ...more });
  const inClass = own => ({ owner: typeName(own.path), ownerKind: ownerKind(own), place: packageName, isType: false, ownerRange: { line: lineOf(text, own.start), endLine: lineOf(text, own.end - 1), at: own.start } });
  const type = closest(classes.filter(item => within(item.node.name, offset)).map(item => Object.assign(item, { length: item.end - item.start })));
  if (type) return row(type.start, type.end, typeName(type.path), ownerKind(type), { ...inClass(type), isType: true, canHaveMore: !type.modifiers.includes('final') });
  for (const own of classes) for (const member of own.members) if (within(member.nameAt, offset) && !['class', 'interface'].includes(member.kind)) {
    const isMethod = member.kind === 'method', isCode = isMethod || member.kind === 'constructor', isConstant = member.node.type === 'constant';
    return row(isConstant ? member.node.start : member.start, member.stop, isCode ? `${member.name}(${member.parameters.map(item => item.type).join(', ')})` : member.name, isConstant ? 'constant' : member.kind,
      { ...inClass(own), access: member.visibility, isStatic: member.isStatic === true, canHaveMore: isMethod && !member.isStatic && member.visibility !== 'private' && !member.modifiers.includes('final') });
  }
  for (const { body, node, name } of namelessOf(file)) {
    const method = file.parts.find(part => part.type === 'method' && part.parent === body && within(part.name, offset)); if (!method && !within(node.name, offset)) continue;
    const own = { owner: name, ownerKind: 'class', place: packageName, ownerRange: { line: lineOf(text, node.start), endLine: lineOf(text, node.end - 1), at: node.start }, isType: !method, canHaveMore: false };
    return method ? row(method.start, method.end, `${text.slice(...method.name)}(${method.parameters.map(item => item.type).join(', ')})`, 'method', own) : row(node.start, node.end, name, 'class', own);
  }
  const name = /^[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*/u.exec(text.slice(wordStart(text, offset)))?.[0]; if (!name) return undefined;
  const around = partsAround(file.parts, offset)[0], part = around && STATEMENTS.has(around.type) ? around : undefined, end = text.indexOf('\n', offset);
  return row(part?.start ?? lineStart(text, offset), part?.end ?? (end < 0 ? text.length : end), name, 'variable', { isType: false, canHaveMore: false, place: '' });
}

/** Where the name of the method stands that a place is in. */
function methodAround(text, offset) {
  const around = classesOf(source(text)).flatMap(item => item.members).filter(item => item.kind === 'method' && item.nameAt && item.start <= offset && offset <= item.stop); return around.sort((a, b) => a.stop - a.start - (b.stop - b.start))[0]?.nameAt[0];
}
/** What is called at a place, and with how many values. */
function calledAt(text, offset) {
  const name = /^[\p{L}\p{Nl}_$][\p{L}\p{Nl}\p{M}\p{N}\p{Pc}$]*/u.exec(text.slice(wordStart(text, offset)))?.[0];
  return name && { name, count: partsAround(source(text).parts, offset).find(node => node.args)?.args.length };
}
/** Where the member of that name stands in the text of a class. The engine doesn't say it for some methods of libraries. */
function placeOf(text, called) {
  const members = classesOf(source(text)).flatMap(item => item.members).filter(item => item.name === called.name && item.nameAt), fits = item => item.parameters?.length === called.count || item.parameters?.at(-1)?.type.endsWith('...');
  return (members.find(fits) ?? members[0])?.nameAt[0];
}

module.exports = { calledAt, definitionAt, methodAround, placeOf };
