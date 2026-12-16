'use strict';

// What becomes an object of its own: Introduce Parameter Object, Extract Method Object, Extract Delegate and Replace Inheritance With
// Delegation (docs/desktop-03260-object-refactorings.md). Text only: which places name a method or a class is asked of the Java engine.

const M = require('./class-members');
const { getterName, setterName, typeParameters, usageOf } = require('./class-refactorings');
const { componentsOf } = require('./generate');
const { isName } = require('./introduce');
const { partsAround } = require('./java-syntax');
const { SCOPES, callAt, filesOf, hiddenIn, objectNames, placeName, selvesAt, startOfParameter } = require('./method-refactorings');

const lowerFirst = text => { const name = /^\p{Lu}{2}/u.test(text) ? text.toLowerCase() : text.slice(0, 1).toLowerCase() + text.slice(1); return isName(name) ? name : `${name}Object`; };
const free = (name, taken) => { let next = name, count = 1; while (taken.has(next)) next = `${name}${++count}`; return next; };
const wordsOf = text => new Set(text.match(/[\p{L}_$][\p{L}\p{N}_$]*/gu) ?? []);
/** The text of an assigned value as a part of a longer one. */
const asPart = value => /[\s?:=]|->|[+\-*/%&|^<>]/u.test(value) && !/^[\p{L}\p{N}_$.]*\([^()]*\)$/u.test(value) ? `(${value})` : value;

/**
 * Pieces between commas with one of them in the place of several. ranges: where each begins and ends; taken: the numbers that go away;
 * first: the one whose place text takes. What stands between the others stays.
 */
function rewritten(ranges, taken, first, text, part) {
  let result = '', last;
  ranges.forEach((range, index) => {
    if (taken.has(index) && index !== first) return;
    if (last !== undefined) result += part(ranges[index - 1][1], range[0]);
    result += index === first ? text : part(...range); last = index;
  });
  return result;
}
/** A comment without what it says about some parameters. */
function withoutParameters(doc, names) {
  const eol = doc.includes('\r\n') ? '\r\n' : '\n', lines = doc.split(/\r?\n/u), kept = [], said = new Map(); let current;
  for (const line of lines) {
    const tag = /^\s*(?:\/\*\*|\*)?\s*@(\p{L}+)(?:\s+([\p{L}\p{N}_$]+)(.*))?/u.exec(line);
    if (tag) current = tag[1] === 'param' && names.has(tag[2]) ? tag[2] : undefined; else if (/\*\/\s*$/u.test(line)) current = undefined;
    if (current === undefined) { kept.push(line); continue; }
    said.set(current, `${said.has(current) ? `${said.get(current)} ` : ''}${(tag ? tag[3] : line.replace(/^\s*\*?\s*/u, '')).replace(/\*\/\s*$/u, '').trim()}`.trim());
  }
  // An empty line that stood before the parameters would be the last one now.
  if (said.size && kept.length > 2 && /^\s*\*\s*$/u.test(kept.at(-2))) kept.splice(-2, 1);
  return { text: kept.join(eol), said, isEmpty: !kept.join('').replace(/[\s/*]/gu, '') };
}

// ----- Introduce Parameter Object

/** The type of a parameter as a field has it. */
const fieldType = type => type.replace(/\s*\.\.\.$/u, '[]');
/**
 * The text of a class that only holds values. fields: {type, name, isWritten}[]; docs: what is said about each name. A record can't change
 * its values. step: one step of the indent; indent: that of the class itself.
 */
function objectText({ isRecord, name, generics = '', visibility = 'public', isNested = false, fields, docs = new Map(), step, indent = '', eol }) {
  const word = visibility && visibility !== 'package' ? `${visibility} ` : '', said = fields.filter(item => docs.get(item.name));
  const doc = isRecord && said.length ? `/**${eol}${said.map(item => `${indent} * @param ${item.name} ${docs.get(item.name)}${eol}`).join('')}${indent} */${eol}${indent}` : '';
  if (isRecord) return `${doc}${word}record ${name}${generics}(${fields.map(item => `${item.type} ${item.name}`).join(', ')}) {${eol}${indent}}`;
  const inner = indent + step, block = (head, lines) => `${inner}${head} {${eol}${lines.map(line => `${inner}${step}${line}${eol}`).join('')}${inner}}`;
  const parts = [fields.map(item => `${inner}private ${item.isWritten ? '' : 'final '}${fieldType(item.type)} ${item.name};`).join(eol),
    block(`${word}${name}(${fields.map(item => `${item.type} ${item.name}`).join(', ')})`, fields.map(item => `this.${item.name} = ${item.name};`)),
    ...fields.flatMap(item => { const field = { ...item, type: fieldType(item.type) }; return [block(`public ${field.type} ${getterName(field)}()`, [`return ${item.name};`]), ...item.isWritten ? [block(`public void ${setterName(field)}(${field.type} ${item.name})`, [`this.${item.name} = ${item.name};`])] : []]; })];
  return `${word}${isNested ? 'static ' : ''}class ${name}${generics} {${eol}${parts.join(`${eol}${eol}`)}${eol}${indent}}`;
}
/** The parameters of a method that get another value in its code. */
function writtenParameters({ file, member }) {
  const found = new Set(), { body } = member.node; if (!body) return found;
  const names = new Map(member.parameters.map((item, index) => [file.text.slice(...item.name), index])), { isHidden } = hiddenIn(file, body.start, body.end);
  for (const item of M.namesIn(file, body.start, body.end)) if (names.has(item.name) && !item.isCall && !item.isOwn && !isHidden(item) && usageOf(file, item.start)?.kind !== 'read') found.add(names.get(item.name));
  return found;
}
/**
 * The type parameters that a class of its own needs for some types: those of the method and those of the classes around it.
 * Answers them as they are declared and as they are named.
 */
function genericsOf({ own, member }, types) {
  const all = [...typeParameters({ head: { generics: member.generics ?? '' } }), ...typeParameters(own)], needed = new Set(); let words = new Set(types.flatMap(type => [...wordsOf(type)]));
  while (words.size) { const next = new Set(); for (const item of all) if (words.has(item.name) && !needed.has(item)) { needed.add(item); for (const word of wordsOf(item.text)) next.add(word); } words = next; }
  const list = all.filter(item => needed.has(item)); return list.length ? { declared: `<${list.map(item => item.text).join(', ')}>`, names: `<${list.map(item => item.name).join(', ')}>` } : { declared: '', names: '' };
}

/**
 * Parameters that are handed over as one object. declarations: {uri, file, own, member}[] of the method and of all that override it, the
 * method itself first. calls: {uri, file, offset}[]. fields: {from, type, name}[] in the order in which the object is made.
 * object: {name, fullName, generics, home, read(field), write(field, value)}; home: the class it stands in, or nothing for one of its own;
 * write answers nothing when the object can't be changed. isDelegated: the old method stays and calls the new one.
 */
function introduceObject({ declarations, calls, fields, object, isDelegated = false, options }) {
  const files = filesOf(), conflicts = [], [base] = declarations, taken = new Set(fields.map(item => item.from)), first = Math.min(...taken), docs = new Map(), variables = new Map(), passed = new Map();
  const use = place => {
    const there = M.importsOf(place.file).find(item => !item.isStatic && item.simple === object.name); if (there && there.name !== object.fullName) { conflicts.push(`'${object.name}' means another type in ${decodeURIComponent(String(place.uri).replace(/^.*\//u, ''))}.`); return; }
    const isNear = object.home ? place.file === object.home.file && selvesAt(place.file, place.offset).some(item => item.node === object.home.node) : place.file.package === object.fullName.slice(0, Math.max(0, object.fullName.lastIndexOf('.')));
    if (!isNear) files.use(place, object.fullName);
  };
  for (const declaration of declarations) {
    const { file, member } = declaration, { text, tokens } = file, { edits } = files.of(declaration), { body } = member.node, names = member.parameters.map(item => text.slice(...item.name));
        const open = tokens.find(token => token.value === '(' && token.start >= member.nameAt[1]), ranges = member.parameters.map((item, index) => { const next = member.parameters[index + 1]; return [startOfParameter(file, member, index), next ? tokens.findLast(token => token.value === ',' && token.end <= startOfParameter(file, member, index + 1)).start : closing(tokens, open)]; });
    for (const range of ranges) while (/\s/u.test(text[range[1] - 1])) range[1]--;
    // A name that goes away with its parameter can be taken again.
    const { isHidden } = body ? hiddenIn(file, body.start, body.end) : {}, inBody = body ? M.namesIn(file, body.start, body.end) : [], gone = new Set(names.filter((name, index) => taken.has(index) && (!body || !M.localsIn(file, body.start, body.end).has(name) && !inBody.some(item => item.name === name && (item.isOwn || isHidden(item))))));
    const variable = free(lowerFirst(object.name), new Set([...names, ...body ? M.localsIn(file, body.start, body.end) : [], ...inBody.map(item => item.name)].filter(name => !gone.has(name)))); variables.set(declaration, variable);
    const isFinal = /^final\s/u.test(text.slice(...ranges[first]));
    edits.push({ start: ranges[0][0], end: ranges.at(-1)[1], text: rewritten(ranges, taken, first, `${isFinal ? 'final ' : ''}${object.name}${object.generics} ${variable}`, (from, to) => text.slice(from, to)) });
    use({ ...declaration, offset: member.nameAt[0] });
    const own = new Map(fields.map(item => [names[item.from], item]));
    if (member.doc) {
      const made = withoutParameters(text.slice(...member.doc), own); for (const [name, what] of made.said) if (declaration === base && what) docs.set(own.get(name).name, what);
      if (made.said.size) edits.push(made.isEmpty ? { start: member.doc[0], end: member.start, text: '' } : { start: member.doc[0], end: member.doc[1], text: made.text });
    }
    const written = writtenParameters(declaration), unchanged = new Set(fields.filter(item => !written.has(item.from)).map(item => names[item.from])); passed.set(declaration, unchanged);
    for (const item of inBody) {
      const field = !item.isCall && !item.isOwn && !item.isAnnotation && own.get(item.name); if (!field || isHidden(item)) continue;
      const usage = usageOf(file, item.start); if (!usage || usage.kind === 'read') { edits.push({ start: item.start, end: item.end, text: `${variable}${object.read(field)}` }); continue; }
      const what = `'${item.name}' is changed ${usage.isAlone ? '' : 'inside of a longer expression '}in ${placeName({ ...declaration, offset: item.start })}`;
      if (!usage.isAlone || !object.write(field, '')) { conflicts.push(`${what}${usage.isAlone ? ', and the object can\'t be changed' : ''}.`); continue; }
      const short = /^(?:byte|short|char)$/u.test(field.type), wrap = value => short ? `(${field.type}) (${value})` : value, before = `${variable}${object.read(field)}`;
      if (usage.kind === 'step') { edits.push({ start: usage.start, end: usage.end, text: `${variable}${object.write(field, wrap(`${before} ${usage.sign} 1`))}` }); continue; }
      const from = tokens[tokens.findIndex(token => token.start === item.start) + 2].start;
      edits.push({ start: usage.start, end: usage.end, build: part => { const value = part(from, usage.end); return `${variable}${object.write(field, usage.sign ? wrap(`${before} ${usage.sign} ${asPart(value)}`) : value)}`; } });
    }
    if (isDelegated && declaration === base) {
      const { own: around } = declaration, step = M.stepOf(around, options), indent = around.indent + step, eol = M.eolOf(text), isMaker = member.kind === 'constructor';
      const head = M.memberText(around, { ...member, node: { ...member.node, body: undefined }, end: body?.start ?? member.stop - 1 }, { indent, drop: ['abstract'], add: around.isInterface ? ['default'] : [] }).trimEnd(), made = `new ${object.name}${object.generics ? '<>' : ''}(${fields.map(item => names[item.from]).join(', ')})`;
      const args = names.flatMap((name, index) => index === first ? [made] : taken.has(index) ? [] : [name]).join(', ');
      edits.push({ start: member.at, end: member.at, text: `${head} {${eol}${indent}${step}${isMaker ? 'this' : member.type === 'void' ? member.name : `return ${member.name}`}(${args});${eol}${indent}}${eol}${eol}${indent}` });
    }
  }
  for (const place of calls) {
    const { file, offset } = place, call = callAt(file, offset) ?? makerCall(file, offset), around = declarations.find(item => item.file === file && item.member.node.start <= offset && offset < item.member.node.end);
    if (!call) { if (!isDelegated && file.tokens.some(token => token.start === offset) && !M.importsOf(file).some(item => item.start <= offset && offset < item.end)) conflicts.push(`The values for '${base.member.name}' can't be read in ${placeName(place)}.`); continue; }
    const isSuper = call.qualifier && file.text.slice(...call.qualifier) === 'super' || call.isMaker;
    // The old method still takes the values, but the one above would call this one again.
    if (isDelegated && !(isSuper && around)) continue;
    if (call.isReference) { conflicts.push(`'${base.member.name}' is handed over as a method reference in ${placeName(place)}.`); continue; }
    const { parameters } = base.member, isOpen = /\.\.\.$/u.test(parameters.at(-1).type), count = parameters.length, ranges = call.args.slice(0, isOpen ? count - 1 : count); if (isOpen && call.args.length >= count) ranges.push([call.args[count - 1][0], call.args.at(-1)[1]]);
    if (ranges.length < (isOpen ? count - 1 : count)) { conflicts.push(`The values for '${base.member.name}' can't be read in ${placeName(place)}.`); continue; }
    const values = fields.map(item => ranges[item.from]).filter(Boolean), names = around?.member.parameters.map(item => file.text.slice(...item.name));
    const isPassed = !!around && values.length === fields.length && fields.every((item, index) => { const name = file.text.slice(...values[index]); return name === names[item.from] && passed.get(around).has(name); });
    if (!isPassed) use(place);
    const make = part => isPassed ? variables.get(around) : `new ${object.name}${object.generics ? '<>' : ''}(${values.map(range => part(...range)).join(', ')})`;
    if (!ranges.length) { files.of(place).edits.push({ start: call.open + 1, end: call.open + 1, text: make() }); continue; }
    // A list of values that is empty has no place of its own.
    const isMissing = first >= ranges.length;
    files.of(place).edits.push({ start: ranges[0][0], end: ranges.at(-1)[1], build: part => isMissing ? `${part(ranges[0][0], ranges.at(-1)[1])}, ${make(part)}` : rewritten(ranges, taken, first, make(part), part) });
  }
  return { files: files.done(), docs, conflicts: [...new Set(conflicts)] };
}
/** The place of the bracket that closes another one. */
function closing(tokens, open) { let depth = 0; for (const token of tokens) { if (token.start < open.start) continue; if (token.value === '(') depth++; else if (token.value === ')' && --depth === 0) return token.start; } return open.end; }
/** "this(…)" or "super(…)" at the start of a constructor. */
function makerCall(file, offset) {
  const { tokens, parts } = file, index = tokens.findIndex(token => token.start === offset); if (!['this', 'super'].includes(tokens[index]?.value) || tokens[index + 1]?.value !== '(') return undefined;
  const open = tokens[index + 1], end = closing(tokens, open), node = parts.find(item => item.type === 'call' && item.start === offset);
  const args = node?.args?.map(item => [item.start, item.end]) ?? splitArguments(tokens, open, end); return { isMaker: true, start: offset, end: end + 1, open: open.start, args };
}
function splitArguments(tokens, open, end) {
  const found = []; let depth = 0, from;
  for (const token of tokens) {
    if (token.start < open.end || token.start > end) continue;
    if (token.start === end || token.value === ',' && !depth) { if (from !== undefined) found.push([from.start, from.end]); from = undefined; continue; }
    if ('([{<'.includes(token.value)) depth++; else if (')]}'.includes(token.value)) depth--; else if (/^>+$/u.test(token.value)) depth -= token.value.length;
    from = from ? { start: from.start, end: token.end } : { start: token.start, end: token.end };
  }
  return found;
}

/**
 * How a class that is there already takes some values. fields: {type, name}[]. Answers the order in which its constructor wants them, how
 * they are read and changed, and the edits that the class needs for it, or says what is missing. makes: accessors may be written.
 * isNear: whether the method stands in the same package.
 */
function existingObject(target, fields, { makes = true, isNear = true, written = new Set(), options } = {}) {
  const { text } = target.file, components = componentsOf(target), matching = list => {
    if (list.length !== fields.length) return undefined;
    const order = [];
    for (const item of list) { const same = fields.filter(field => !order.includes(field) && M.simpleName(field.type) === M.simpleName(item.type) && field.type.endsWith('[]') === item.type.endsWith('[]')); const next = same.find(field => field.name === item.as) ?? same[0]; if (!next) return undefined; order.push(next); }
    return order;
  };
  if (target.kind === 'record') {
    const list = components.map(item => ({ type: item.type, as: item.name })), order = matching(list);
    return order ? { order, names: list.map(item => item.as), reads: list.map(item => `.${item.as}()`), writes: list.map(() => undefined), edits: [] } : { problem: `The record '${target.name}' doesn't take these values.` };
  }
  if (target.kind !== 'class' || target.isAbstract) return { problem: `'${target.name}' is no class that can be made.` };
  for (const maker of target.members.filter(item => item.kind === 'constructor')) {
    const names = maker.parameters.map(item => text.slice(...item.name)), order = matching(maker.parameters.map((item, index) => ({ type: item.type, as: names[index] }))); if (!order) continue;
    const body = text.slice(maker.node.body.start, maker.node.body.end), found = names.map(name => target.members.find(item => item.kind === 'field' && !item.isStatic && new RegExp(`(?:this\\s*\\.\\s*${item.name}|(?<![\\p{L}\\p{N}_$.])${item.name})\\s*=\\s*${name}\\s*;`, 'u').test(body)));
    if (found.some(item => !item)) continue;
    const added = [], reads = [], writes = [], step = M.stepOf(target, options), indent = target.indent + step, eol = M.eolOf(text), method = (head, line) => added.push({ kind: 'method', text: `public ${head} {${eol}${indent}${step}${line}${eol}${indent}}` });
    for (const [index, field] of found.entries()) {
      const code = item => text.slice(item.node.body?.start ?? item.stop, item.node.body?.end ?? item.stop).replace(/\s+/gu, ' '), isSeen = item => item.visibility === 'public' || isNear && item.visibility !== 'private';
      const getter = target.members.find(item => item.kind === 'method' && !item.parameters.length && isSeen(item) && new RegExp(`^\\{ ?return (?:this\\.)?${field.name}; ?\\}$`, 'u').test(code(item))), setter = target.members.find(item => item.kind === 'method' && item.parameters.length === 1 && isSeen(item) && new RegExp(`^\\{ ?(?:this\\.)?${field.name} = ${text.slice(...item.parameters[0].name)}; ?\\}$`, 'u').test(code(item)));
      if (getter) reads.push(`.${getter.name}()`); else if (isSeen(field)) reads.push(`.${field.name}`); else if (makes) { method(`${field.type} ${getterName(field)}()`, `return ${field.name};`); reads.push(`.${getterName(field)}()`); } else return { problem: `'${field.name}' of '${target.name}' can't be read.` };
      if (setter) writes.push(value => `.${setter.name}(${value})`); else if (isSeen(field) && !field.isFinal) writes.push(value => `.${field.name} = ${value}`); else if (written.has(order[index]) && !field.isFinal && makes) { method(`void ${setterName(field)}(${field.type} ${field.name})`, `this.${field.name} = ${field.name};`); writes.push(value => `.${setterName(field)}(${value})`); } else writes.push(undefined);
    }
    return { order, maker, names, reads, writes, edits: added.length ? M.insertions(target, added, options) : [] };
  }
  return { problem: `'${target.name}' has no constructor that takes these values and keeps them.` };
}

/** A new file with one class. ranges: the pieces of the old file that its text names types from. */
function newFile(own, text, ranges, { toPackage, siblings, moved = new Set() }) {
  const eol = M.eolOf(own.file.text), { add, conflicts } = M.importsFor(own, ranges, { file: { package: toPackage, text: '', tokens: [] }, siblings, moved });
  const imports = add.sort((a, b) => Number(a.isStatic) - Number(b.isStatic) || (a.name < b.name ? -1 : 1)).map(item => `import ${item.isStatic ? 'static ' : ''}${item.name};`).join(eol);
  return { text: `${[toPackage && `package ${toPackage};`, imports, text].filter(Boolean).join(`${eol}${eol}`)}${eol}`, conflicts: conflicts.map(word => `'${word}' has no package and can't be named in '${toPackage}'.`) };
}

// ----- Extract Method Object

/** Methods that every object has: in a class of its own their names mean another object. */
const OF_OBJECT = new Set(['toString', 'equals', 'hashCode', 'getClass', 'clone', 'finalize', 'notify', 'notifyAll', 'wait']);
/**
 * Code of a class that goes into a class inside of it: "this" and the methods that the inner one has too are said to be those of the
 * class around. names: the methods of the inner one.
 */
function outward(own, from, to, names) {
  const { file } = own, { tokens, text } = file, edits = [], { isHidden, isNested } = hiddenIn(file, from, to);
  for (const [index, token] of tokens.entries()) {
    if (token.start < from || token.end > to || !['this', 'super'].includes(token.value) || tokens[index - 1]?.value === '.' || isNested(token)) continue;
    edits.push({ start: token.start, end: token.start, text: `${own.name}.` });
  }
  for (const item of M.namesIn(file, from, to)) {
    if (!item.isCall || item.isOwn || isHidden(item) || !names.has(item.name) && !OF_OBJECT.has(item.name) || tokens[tokens.findIndex(token => token.start === item.start) - 1]?.value === 'new') continue;
    const isStatic = own.members.some(other => other.kind === 'method' && other.name === item.name && other.isStatic); edits.push({ start: item.start, end: item.start, text: `${own.name}.${isStatic ? '' : 'this.'}` });
  }
  return { edits: edits.sort((a, b) => a.start - b.start), text };
}
/** Whether code names the object of its class: its fields and methods, "this", or what its class has from above. */
function needsObject(own, member, from, to) {
  const { tokens } = own.file, { known, open } = objectNames(own, member), inside = item => item.start >= from && item.start < to;
  return known.some(inside) || open.some(inside) || tokens.some(token => inside(token) && ['this', 'super'].includes(token.value));
}
/** The part of a text with edits made in it. */
const partOf = (text, from, to, edits) => M.changed(text.slice(from, to), edits.map(edit => ({ start: edit.start - from, end: edit.end - from, text: edit.text })));
/**
 * The class that does what a piece of code did. inputs: {type, name, isWritten}[] for the constructor; loose: fields that nothing is
 * handed over for; outputs: what is read with a getter afterwards. body: the statements with their brackets, indented for the class.
 */
function workClass({ name, visibility = 'private', isStatic = false, generics = '', inputs, loose = [], outputs = [], type, throwing = '', body, indent, step, eol }) {
  const inner = indent + step, deep = inner + step, parts = [];
  const fields = [...inputs.map(item => `private ${item.isWritten ? '' : 'final '}${fieldType(item.type)} ${item.name};`), ...[...loose, ...outputs.filter(item => !inputs.some(other => other.name === item.name) && !loose.some(other => other.name === item.name))].map(item => `private ${fieldType(item.type)} ${item.name};`)];
  if (fields.length) parts.push(fields.map(line => inner + line).join(eol));
  if (inputs.length) parts.push(`${inner}public ${name}(${inputs.map(item => `${item.type} ${item.name}`).join(', ')}) {${eol}${inputs.map(item => `${deep}this.${item.name} = ${item.name};${eol}`).join('')}${inner}}`);
  for (const item of outputs) parts.push(`${inner}public ${fieldType(item.type)} ${getterName(item)}() {${eol}${deep}return ${item.name};${eol}${inner}}`);
  parts.push(`${inner}public ${type} invoke()${throwing ? ` throws ${throwing}` : ''} ${body}`);
  return `${visibility && visibility !== 'package' ? `${visibility} ` : ''}${isStatic ? 'static ' : ''}class ${name}${generics} {${eol}${parts.join(`${eol}${eol}`)}${eol}${indent}}`;
}
const throwsOf = (text, member) => /^\s*throws\s+([^{]+)/u.exec(text.slice(text.indexOf(')', member.parameters.at(-1)?.name[1] ?? member.nameAt[1]) + 1, member.node.body.start))?.[1].trim() ?? '';
/**
 * A method that was just made of a piece of code becomes a class, or an object without one. offset: where the method has its name.
 * name: of the class, or of the method of the object; isAnonymous: the object is made where the code stood.
 */
function methodToObject(text, offset, { name, isAnonymous = false, visibility = 'private', options }) {
  const file = M.source(text), own = M.classAt(text, offset, file), member = own?.members.find(item => item.kind === 'method' && item.nameAt[0] === offset); if (!member?.node.body) return undefined;
  const eol = M.eolOf(text), step = M.stepOf(own, options), indent = own.indent + step, { body } = member.node, calls = file.parts.filter(node => node.type === 'call' && node.name[1] - node.name[0] === member.name.length && text.slice(...node.name) === member.name);
  const inner = partOf(text, body.start, body.end, outward(own, body.start, body.end, new Set([isAnonymous ? name : 'invoke'])).edits), args = node => text.slice(file.tokens.find(token => token.start >= node.name[1]).end, node.end - 1), throwing = throwsOf(text, member), edits = [];
  const written = writtenParameters({ file, member }), inputs = member.parameters.map((item, index) => ({ type: item.type, name: text.slice(...item.name), isWritten: written.has(index) }));
  if (isAnonymous) {
    edits.push(...M.removals(own, [member]));
    for (const node of calls) {
      const line = /^[ \t]*/u.exec(text.slice(text.lastIndexOf('\n', node.start - 1) + 1))[0], code = M.indented(inner, indent, line + step, eol);
      edits.push({ start: node.start, end: node.end, text: `new Object() {${eol}${line}${step}private ${member.generics ? `${member.generics} ` : ''}${member.type} ${name}(${inputs.map(item => `${item.type} ${item.name}`).join(', ')})${throwing ? ` throws ${throwing}` : ''} ${code}${eol}${line}}.${name}(${args(node)})` });
    }
  } else {
    edits.push({ start: member.start, end: member.stop, text: workClass({ name, visibility: own.isInterface ? '' : visibility, isStatic: member.isStatic && !own.isInterface, generics: member.generics, inputs, type: member.type, throwing, body: M.indented(inner, indent, indent + step, eol), indent, step, eol }) });
    for (const node of calls) edits.push({ start: node.start, end: node.end, text: `new ${name}${member.generics ? '<>' : ''}(${args(node)}).invoke()` });
  }
  return M.changed(text, edits.sort((a, b) => a.start - b.start));
}

/** The variables of a method: where each is declared, and up to where its name stands for it. */
const variablesOf = (file, { start, end }) => M.localPlaces(file, start, end).map(item => ({ ...item, to: partsAround(file.parts, item.start).find(node => SCOPES.has(node.type))?.end ?? end }));
/** The names of variables in a method, each with the variable that it stands for. */
function usesOf(file, node, variables = variablesOf(file, node)) {
  return M.namesIn(file, node.start, node.end).filter(item => !item.isCall && !item.isOwn && !item.isAnnotation)
    .map(item => ({ ...item, variable: variables.findLast(one => one.name === item.name && one.start <= item.start && item.start < one.to) })).filter(item => item.variable && item.variable.start !== item.start);
}
/** The variable that a name at a place of a method means: {name, start, isChanged}. isChanged: a lambda can't take it from around. */
function variableAt(file, node, name, offset) {
  const variables = variablesOf(file, node), found = variables.findLast(one => one.name === name && one.start <= offset && offset < one.to); if (!found) return undefined;
  const writes = usesOf(file, node, variables).filter(item => item.variable === found && usageOf(file, item.start)?.kind !== 'read').length, isEmpty = partsAround(file.parts, found.start)[0]?.type === 'declaration' && /^\s*(?:\[\s*\]\s*)*[;,]/u.test(file.text.slice(found.end));
  return { ...found, isChanged: writes > (isEmpty ? 1 : 0) };
}
const LOOPS = new Set(['for', 'while', 'do']);
/** The whole type of a variable as its line says it. Nothing when it isn't written there, as with a parameter of a lambda. */
function typeOfVariable(file, offset) {
  const { text, tokens, parts } = file, index = tokens.findIndex(token => token.start === offset); let brackets = '', at = index - 1;
  for (let next = index + 1; tokens[next]?.value === '[' && tokens[next + 1]?.value === ']'; next += 2) brackets += '[]';
  if (tokens[at]?.value === ',') {
    const node = partsAround(parts, offset).find(item => item.type === 'declaration' || item.type === 'for' || item.type === 'lambda'); if (!node || node.type === 'lambda') return undefined;
    const [first] = M.localPlaces(file, node.start, offset), type = first && typeOfVariable({ ...file, tokens: tokens.filter(token => token.start <= first.start) }, first.start); return type && type + brackets;
  }
  const last = at; if (last < 0) return undefined;
  for (;;) {
    if (tokens[at]?.value === '...') at--;
    while (tokens[at]?.value === ']') at -= 2;
    if (/^>+$/u.test(tokens[at]?.value ?? '')) { let depth = 0; do { const { value } = tokens[at]; if (value === '<') depth--; else if (/^>+$/u.test(value)) depth += value.length; at--; } while (depth > 0 && at >= 0); }
    if (!/^[\p{L}_$]/u.test(tokens[at]?.value ?? '') || ['final', 'return', 'instanceof', 'case'].includes(tokens[at].value)) return undefined;
    if (tokens[at - 1]?.value !== '.' && tokens[at - 1]?.value !== '|') break; at -= 2;
  }
  return `${text.slice(tokens[at].start, tokens[last].end).replace(/\s+/gu, ' ')}${brackets}`;
}
/**
 * What statements of a method need and what they leave behind: {statements, inputs, loose, outputs, throwing, problem}. inputs: variables from
 * before; loose: those that had no value yet; outputs: those that are read afterwards. Each is {name, type, isWritten, isNew}.
 */
function valuesOf(own, member, from, to) {
  const { file } = own, { text, parts, tokens } = file, isInside = at => from <= at && at < to, around = partsAround(parts, from), list = parts.filter(node => Array.isArray(node.statements)).map(node => node.statements.filter(item => item.start >= from && item.end <= to)).filter(items => items.length).sort((a, b) => b.at(-1).end - b[0].start - (a.at(-1).end - a[0].start))[0];
  const single = parts.find(node => node.type !== 'block' && node.start === from && node.end === to && ['expression', 'if', 'for', 'while', 'do', 'switch', 'try'].includes(node.type)), statements = list ?? (single ? [single] : []), refuse = problem => ({ statements, inputs: [], loose: [], outputs: [], problem });
  if (!statements.length || tokens.some(token => isInside(token.start) && !statements.some(node => node.start <= token.start && token.end <= node.end))) return refuse('Select whole statements or an expression.');
  const variables = variablesOf(file, member.node), uses = usesOf(file, member.node, variables);
  const loop = around.findLast(node => LOOPS.has(node.type) && node.start < from && node.end >= to && node.start > member.node.start), found = { inputs: [], loose: [], outputs: [] };
  for (const variable of variables) {
    const mine = uses.filter(item => item.variable === variable), here = mine.filter(item => isInside(item.start)), isNew = isInside(variable.start); if (!isNew && !here.length) continue;
    const isWritten = here.some(item => usageOf(file, item.start)?.kind !== 'read'), isLater = mine.some(item => item.start >= to || !isNew && loop && variable.start < loop.start && loop.start <= item.start && item.start < from);
    if (isNew && !isLater) continue;
    const type = typeOfVariable(file, variable.start), item = { name: variable.name, type, isWritten, isNew, start: variable.start }; if (!type || type === 'var') return refuse(`The type of '${variable.name}' isn't written where it is declared.`);
    const isEmpty = partsAround(parts, variable.start)[0]?.type === 'declaration' && /^\s*(?:\[\s*\]\s*)*[;,]/u.test(text.slice(variable.end)), hasValue = !isNew && (!isEmpty || mine.some(one => one.start < from && usageOf(file, one.start)?.kind !== 'read'));
    if (!isNew) found[hasValue ? 'inputs' : 'loose'].push(item); if (isNew || isWritten && isLater) found.outputs.push(item);
  }
  const ends = node => node.type === 'lambda' || node.type === 'class-body' || node.type === 'method';
  for (const node of parts) {
    if (!isInside(node.start) || node.type !== 'return' && node.type !== 'jump' && node.type !== 'yield') continue;
    const outer = partsAround(parts, node.start).filter(other => other !== node), target = outer.find(other => ends(other) || node.type === 'jump' && (LOOPS.has(other.type) || other.type === 'switch' && !/^continue/u.test(text.slice(node.start, node.end)))); if (!isInside(target?.start ?? -1) || node.type === 'jump' && /^\p{L}+\s+[\p{L}_$]/u.test(text.slice(node.start, node.end))) return { ...refuse('The selected code leaves the method or a loop.'), ...found, statements };
  }
  const caught = around.filter(node => node.type === 'try' && node.start > member.node.start && node.body.start < from && to <= node.body.end).flatMap(node => node.catches.flatMap(item => /^catch\s*\(\s*(?:final\s+)?([\s\S]*?)\s+[\p{L}_$][\p{L}\p{N}_$]*\s*\)/u.exec(text.slice(item.start, item.body.start))?.[1].split('|').map(type => type.trim()) ?? []));
  return { statements, ...found, throwing: [...new Set([...throwsOf(text, member).split(',').map(type => type.trim()).filter(Boolean), ...caught])].filter(type => !['RuntimeException', 'Error'].includes(type)).join(', ') };
}
/** Statements that leave several values behind become a class whose object keeps them. values: from valuesOf, with the names from a window. */
function statementsToObject(own, member, { from, to, values, name, visibility = 'private', isStatic = false, options }) {
  const { file } = own, { text, parts } = file, eol = M.eolOf(text), step = M.stepOf(own, options), indent = own.indent + step, inner = indent + step, deep = inner + step, { inputs, loose, outputs, throwing } = values, renamed = new Map(inputs.filter(item => item.as && item.as !== item.name).map(item => [item.name, item.as])), nameOf = item => renamed.get(item.name) ?? item.name;
  const edits = outward(own, from, to, new Set(['invoke', ...outputs.map(item => getterName({ ...item, name: nameOf(item) }))])).edits, kept = [];
  for (const item of renamed.size ? M.namesIn(file, from, to) : []) if (renamed.has(item.name) && !item.isCall && !item.isOwn) edits.push({ start: item.start, end: item.end, text: renamed.get(item.name) });
  // A variable that is read afterwards is a field from the start, when its line declares nothing else.
  for (const item of outputs.filter(one => one.isNew)) {
    const node = parts.find(one => one.type === 'declaration' && one.start <= item.start && item.start < one.end && !parts.some(other => other !== one && other.type === 'declaration' && other.start > one.start && other.start <= item.start && item.start < other.end)), end = item.start + item.name.length, rest = text.slice(end, node.end);
    if (values.statements.includes(node) && /^\s*=(?!\s*\{)/u.test(rest) && node.values.length === 1 && !hasSecond(file, node, end)) edits.push({ start: node.start, end: item.start, text: '' }); else kept.push(item);
  }
  const line = /^[ \t]*/u.exec(text.slice(text.lastIndexOf('\n', from - 1) + 1))[0], code = M.indented(partOf(text, from, to, edits.sort((a, b) => a.start - b.start)), line, deep, eol);
  const body = `{${eol}${deep}${code}${eol}${kept.map(item => `${deep}this.${item.name} = ${item.name};${eol}`).join('')}${deep}return this;${eol}${inner}}`, fit = item => ({ ...item, name: nameOf(item) }), generics = genericsOf({ own: isStatic ? own : { ...own, head: { ...own.head, generics: '' } }, member }, [...inputs, ...loose, ...outputs].map(item => item.type));
  const made = workClass({ name, visibility: own.isInterface ? '' : visibility, isStatic: isStatic && !own.isInterface, generics: generics.declared, inputs: inputs.map(fit), loose, outputs: outputs.map(fit), type: `${name}${generics.names}`, throwing, body, indent, step, eol });
  const variable = free(lowerFirst(name), new Set([...M.localsIn(file, member.node.start, member.node.end), ...M.namesIn(file, member.node.start, member.node.end).map(item => item.name)])), isLoose = !['block', 'case', 'switch'].includes(values.statements[0].parent?.type);
  const lines = [`${name}${generics.names} ${variable} = new ${name}${generics.names ? '<>' : ''}(${inputs.map(item => item.name).join(', ')}).invoke();`, ...outputs.map(item => `${item.isNew ? `${item.type} ` : ''}${item.name} = ${variable}.${getterName(fit(item))}();`)];
  const call = isLoose ? `{${eol}${lines.map(item => `${line}${step}${item}${eol}`).join('')}${line}}` : lines.join(`${eol}${line}`);
  return [{ start: from, end: to, text: call }, { start: member.end, end: member.end, text: `${eol}${eol}${indent}${made}` }];
}
/** Whether a line declares a second variable behind a place. */
function hasSecond({ tokens }, node, from) { let depth = 0, angle = 0; for (const { value, start } of tokens) { if (start < from) continue; if (start >= node.end) break; if ('([{'.includes(value)) depth++; else if (')]}'.includes(value)) depth--; else if (value === '<') angle++; else if (/^>+$/u.test(value)) angle = Math.max(0, angle - value.length); else if (value === ',' && !depth && !angle) return true; } return false; }

module.exports = { existingObject, fieldType, genericsOf, introduceObject, lowerFirst, methodToObject, needsObject, newFile, objectText, statementsToObject, partOf, throwsOf, typeOfVariable, usesOf, valuesOf, variableAt, variablesOf, writtenParameters };
