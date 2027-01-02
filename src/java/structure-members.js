'use strict';

// What a Java text holds as the Structure window and the File Structure popup of IntelliJ IDEA 2026.3 tell it
// (docs/desktop-06010-tool-windows.md): the classes, their members with who can see them, the classes without a name and the lambdas in
// them, and what a class has from the classes above it. Text only: which classes stand above one is asked of the Java engine
// (structure-members-vscode.js). desktop/workbench/rocketbrainStructureWindow.ts makes the rows of it.

const { classesOf, membersIn, source } = require('./class-members');

// More members than these are not told; a generated class of ten thousand methods is no list to read.
const MOST_ROWS = 6000, MOST_VALUE = 80;
const KINDS = { class: 'class', interface: 'interface', enum: 'enum', record: 'record', '@interface': 'annotation' };
const oneLine = text => text.replace(/\s+/gu, ' ').trim();
const firstWhere = (length, holds) => { let low = 0, high = length; while (low < high) { const middle = (low + high) >> 1; if (holds(middle)) high = middle; else low = middle + 1; } return low; };
const tokenFrom = (tokens, offset) => firstWhere(tokens.length, index => tokens[index].start >= offset);
const tokensIn = (tokens, from, to) => tokens.slice(tokenFrom(tokens, from), tokenFrom(tokens, to));

/** A type without its type arguments, packages and annotations, for a comparison: "java.util.List<String>..." is "List[]". */
function plainType(text) {
  let depth = 0, plain = '';
  for (const sign of text.replace(/@[\w.]+(?:\([^)]*\))?/gu, '').replace(/\.\.\./gu, '[]')) { if (sign === '<') depth++; else if (sign === '>') depth--; else if (!depth && !/\s/u.test(sign)) plain += sign; }
  return plain.replace(/[\p{L}\p{N}_$]+\./gu, '');
}
/** The value of a field in a few words: what stands in the brackets of a call and in braces is left out. */
function valueOf(text) {
  let depth = 0, short = '';
  for (let at = 0; at < text.length; at++) {
    const sign = text[at];
    // A string or a character is copied as it stands, with the brackets in it.
    if (!depth && (sign === '"' || sign === '\'')) { const from = at; for (at++; at < text.length && text[at] !== sign; at++) if (text[at] === '\\') at++; short += text.slice(from, at + 1); continue; }
    if (depth && (sign === '"' || sign === '\'')) { for (at++; at < text.length && text[at] !== sign; at++) if (text[at] === '\\') at++; continue; }
    // What is cast to, and the names before an arrow, are no arguments.
    if (!depth && sign === '(' && !/[\p{L}\p{N}_$>]\s*$/u.test(text.slice(0, at))) { short += sign; continue; }
    if (sign === '(' || sign === '{') { if (!depth) short += /^[({]\s*[)}]/u.test(text.slice(at)) ? sign : `${sign}...`; depth++; } else if (sign === ')' || sign === '}') { if (depth) depth--; if (!depth) short += sign; } else if (!depth) short += sign;
  }
  short = oneLine(short); return short.length > MOST_VALUE ? `${short.slice(0, MOST_VALUE)}...` : short;
}
const isOld = ({ modifiers, doc, file }) => modifiers.includes('Deprecated') || Boolean(doc) && /@deprecated\b/u.test(file.text.slice(...doc));

/** The class bodies and lambdas of a file by the class body they stand in, the nearest one. */
function innerParts(file) {
  const found = new Map();
  for (const part of file.parts) {
    if (part.type !== 'lambda' && !(part.type === 'class-body' && ['creation', 'constant'].includes(part.parent?.type))) continue;
    let around = part.parent; while (around && around.type !== 'class-body') around = around.parent;
    if (!around) continue; if (!found.has(around)) found.set(around, []); found.get(around).push(part);
  }
  for (const list of found.values()) list.sort((a, b) => a.start - b.start || b.end - a.end);
  return found;
}
/** The type that a lambda is made for, as far as the code around it says so; else undefined, and the engine knows it. */
function lambdaType(file, lambda, member, own) {
  const { text, tokens } = file, index = tokenFrom(tokens, lambda.start), before = tokens[index - 1]?.value, { parent } = lambda;
  if (parent?.type === 'cast') { const inner = /^\(\s*([\s\S]*?)\s*\)\s*$/u.exec(text.slice(parent.start, lambda.start)); return inner ? oneLine(inner[1]) : undefined; }
  if (before === '=' && parent?.type === 'field') return own.members.find(item => item.node === parent && item.kind === 'field')?.type;
  if (before === '=' && parent?.type === 'declaration') {
    // "final Supplier<String> name = () -> ...": what stands before the first name.
    const list = tokensIn(tokens, parent.start, lambda.start), equals = list.findIndex(token => token.value === '='), name = list[equals - 1]; let at = 0;
    while (list[at]?.value === 'final' || list[at]?.value === '@') at += list[at].value === '@' ? 2 : 1;
    const type = name && list[at] && list[at].start < name.start ? oneLine(text.slice(list[at].start, name.start)) : ''; return type && type !== 'var' ? type : undefined;
  }
  if (before === '=' && parent?.type === 'assignment') { const name = tokens[index - 2]?.value; return own.members.find(item => item.kind === 'field' && item.name === name)?.type; }
  if (before === 'return') { let around = parent; while (around && !['lambda', 'class-body'].includes(around.type) && around !== member.node) around = around.parent; return around === member.node && member.kind === 'method' ? member.type : undefined; }
  return undefined;
}

/**
 * The classes of a text with all they hold. Each has kind, name, text (what its row says), who can see it, isStatic, isFinal, isAbstract,
 * isOld, name's place at, where it begins and ends with its comment, and rows. Members may have unnamed: the classes without a name and the
 * lambdas in their code. A lambda whose type the code doesn't say has arrow, the place to ask the engine about.
 */
function structureOf(file) {
  const inner = innerParts(file), classes = new Map(classesOf(file).map(own => [own.node, own])), { text, tokens } = file; let count = 0;
  const from = own => own.at ?? own.start, base = (own, kind) => ({ kind, name: own.name, visibility: own.visibility, isStatic: !!own.isStatic, isFinal: own.modifiers.includes('final') || !!own.isFinal, isAbstract: !!own.isAbstract, isOld: isOld({ modifiers: own.modifiers, doc: own.doc, file }), from: from(own), to: own.stop ?? own.end });
  const unnamedIn = (member, own, body, numbers) => {
    const list = (inner.get(body) ?? []).filter(part => part.start >= member.start && part.end <= member.end + 1), rows = [];
    for (const part of list.filter(item => item.type === 'class-body')) {
      const { parent } = part, isConstant = parent.type === 'constant', name = isConstant ? own.name : oneLine(text.slice(...parent.name)), at = isConstant ? parent.name[0] : tokensIn(tokens, parent.start, parent.name[1])[1]?.start ?? parent.start;
      const unnamed = { file, node: { ...parent, body: part }, isInterface: false, name: '', kind: 'class' };
      unnamed.members = membersIn(unnamed, part);
      rows.push({ kind: 'anonymous', name: `$${++numbers.classes}`, text: `$${numbers.classes}`, type: name, at, from: parent.start, to: part.end, rows: rowsOf(unnamed, part) });
    }
    const under = (lambdas, around) => lambdas.filter(part => { let at = part.parent; while (at && at.type !== 'lambda' && at.type !== 'class-body') at = at.parent; return (at?.type === 'lambda' ? at : undefined) === around; });
    const lambdas = list.filter(item => item.type === 'lambda'), place = member.kind === 'method' ? member.name : member.kind === 'constructor' || !member.isStatic ? 'new' : 'static';
    const lambdaRows = around => under(lambdas, around).map(part => {
      const number = numbers.lambdas++, type = lambdaType(file, part, member, own), name = `lambda$${place}$${number}`, arrow = tokensIn(tokens, part.start, part.end).find(token => token.value === '->')?.start, rows = lambdaRows(part);
      return { kind: 'lambda', name, text: name, ...type ? { type } : { arrow }, at: part.start, from: part.start, to: part.end, ...rows.length && { unnamed: rows } };
    });
    return [...rows, ...lambdaRows()];
  };
  const isStaticBlock = member => /^static\b/u.test(text.slice(member.node.start, member.node.start + 7));
  const memberRow = (member, own, body, numbers) => {
    if (member.node.type === 'type') { const nested = classes.get(member.node); return nested ? classRow(nested, member.isStatic) : undefined; }
    const unnamed = unnamedIn(member, own, body, numbers), more = unnamed.length ? { unnamed } : {};
    if (member.kind === 'initializer') return member.node.type === 'initializer' ? { ...base(member, 'initializer'), text: isStaticBlock(member) ? 'static class initializer' : 'class initializer', isStatic: isStaticBlock(member), at: member.node.start, ...more } : undefined;
    if (member.kind === 'field') return { ...base(member, 'field'), text: `${member.name}: ${member.type}${member.value ? ` = ${valueOf(member.value)}` : ''}`, type: member.type, at: member.nameAt[0], ...more };
    const parameters = member.parameters.map(item => item.type);
    return { ...base(member, member.kind), text: `${member.name}(${parameters.join(', ')})${member.kind === 'constructor' ? '' : `: ${member.type}`}`, type: member.type, parameters, generics: namesIn(member.generics), at: member.nameAt[0], ...more };
  };
  const rowsOf = (own, body) => {
    const numbers = { classes: 0, lambdas: 0 }, rows = [];
    // The constants of an enum stand before its members, the components of a record with its fields.
    if (own.kind === 'enum') for (const part of file.parts.filter(item => item.type === 'constant' && item.parent === body).sort((a, b) => a.start - b.start)) {
      const name = text.slice(...part.name), unnamed = unnamedIn({ start: part.start, end: part.end, kind: 'field', isStatic: true, node: part }, own, body, numbers);
      if (count++ < MOST_ROWS) rows.push({ kind: 'constant', name, text: name, visibility: 'public', isStatic: true, isFinal: true, type: own.name, at: part.name[0], from: part.start, to: part.end, ...unnamed.length && { unnamed } });
    }
    if (own.kind === 'record') rows.push(...components(own));
    for (const member of own.members) { if (count++ >= MOST_ROWS) break; const row = memberRow(member, own, body, numbers); if (row) rows.push(row); }
    return rows;
  };
  /** The parts in the head of a record: "record Point(int x, int y)". */
  const components = own => {
    const list = tokensIn(tokens, own.node.name[1], own.node.body.start), open = list.findIndex(token => token.value === '('); if (open < 0) return [];
    const rows = []; let depth = 0, start = open + 1;
    for (let at = open; at < list.length; at++) {
      const { value } = list[at]; if ('(<['.includes(value)) depth++; else if (/^>+$/u.test(value)) depth -= value.length; else if (')]'.includes(value)) depth--;
      if (!(value === ',' && depth === 1 || value === ')' && depth === 0)) continue;
      const name = list[at - 1]; let first = start; while (list[first]?.value === '@') first += 2;
      if (name && first < at - 1) { const type = oneLine(text.slice(list[first].start, name.start)); rows.push({ kind: 'field', name: name.value, text: `${text.slice(name.start, name.end)}: ${type}`, type, visibility: 'private', isStatic: false, isFinal: true, at: name.start, from: list[start].start, to: name.end }); }
      if (value === ')') break; start = at + 1;
    }
    return rows;
  };
  const classRow = (own, isStatic = false) => ({ ...base(own, KINDS[own.kind] ?? 'class'), text: own.name, isStatic: isStatic || own.modifiers.includes('static'), isAbstract: own.modifiers.includes('abstract'), path: own.path, generics: namesIn(own.head.generics), at: own.node.name[0], rows: rowsOf(own, own.node.body) });
  return classesOf(file).filter(own => !own.node.parent).sort((a, b) => a.start - b.start).map(own => classRow(own));
}
/** The names of the type variables in "<K extends Comparable<K>, V>". */
function namesIn(generics = '') {
  const names = []; let depth = 0, isNext = true;
  for (const [word] of generics.matchAll(/[\p{L}\p{Nl}_$][\p{L}\p{N}_$]*|[<>,]/gu)) { if (word === '<') depth++; else if (word === '>') depth--; else if (word === ',') isNext = depth === 1 || isNext; else if (isNext && depth === 1) { names.push(word); isNext = false; } }
  return names;
}

/** Whether a method of a class stands for a method of a class above it: the same name, and the same types or type variables of the other. */
function isSameMethod(own, above, variables = []) {
  if (own.name !== above.name || own.parameters.length !== above.parameters.length) return false; const free = new Set([...variables, ...above.generics ?? []]);
  return above.parameters.every((type, index) => { const a = plainType(type), b = plainType(own.parameters[index]); return a === b || free.has(a.replace(/(?:\[\])+$/u, '')); });
}
/**
 * What a class has from the classes above it. own: its rows. above: [{ name, kind, isNear, generics, rows, uri }] in the order of the engine;
 * isNear: of the same package. Gives for each method that stands for another the name of the nearest class with it (by the row), and the
 * members it has without declaring them: those of the chain of classes first, then those of the interfaces.
 */
function inheritedOf(own, above) {
  const order = [...above.filter(one => one.kind !== 'interface' && one.kind !== 'annotation'), ...above.filter(one => one.kind === 'interface' || one.kind === 'annotation')], over = new Map(), inherited = [], known = own.filter(row => row.kind === 'method'), names = new Set(own.filter(row => row.kind !== 'method').map(row => row.name));
  for (const one of order) {
    const isInterface = one.kind === 'interface' || one.kind === 'annotation', own = [];
    for (const row of one.rows) {
      if (row.visibility === 'private' || row.visibility === 'package' && !one.isNear || ['constructor', 'initializer'].includes(row.kind)) continue;
      if (row.kind === 'method') {
        const same = known.filter(other => isSameMethod(other, row, one.generics));
        if (same.length) { for (const other of same) if (!other.isInherited && !other.isStatic && !over.has(other)) over.set(other, { name: one.name, isInterface, isAbstract: row.isAbstract }); continue; }
        // A static method of an interface belongs to the interface alone.
        if (isInterface && row.isStatic) continue;
      } else { if (names.has(row.name)) continue; names.add(row.name); }
      const { unnamed, rows, from, to, ...shown } = row; own.push({ ...shown, uri: one.uri, place: one.placeOf?.(row.at), of: one.name, isInherited: true });
    }
    known.push(...own.filter(row => row.kind === 'method')); inherited.push(...own);
  }
  return { over, inherited };
}

module.exports = { inheritedOf, isSameMethod, lambdaType, namesIn, plainType, structureOf, valueOf, structure: text => structureOf(source(text)) };
