'use strict';

// Invert Boolean, Make Static and Convert To Instance Method of the desktop build (docs/desktop-03220-more-refactorings.md). Text only:
// which places name a method or a variable is asked of the Java engine, and given to these as {uri, file, offset}.

const M = require('./class-members');
const { merged, typeParameters, usageOf } = require('./class-refactorings');
const { declarationAt, isName } = require('./introduce');
const { javaFile, partsAround } = require('./java-syntax');

const { changed } = M;
const isWord = value => value !== undefined && /^[\p{L}\p{Nl}_$]/u.test(value);
const lineOf = (text, offset) => text.slice(0, offset).split('\n').length;
const placeName = ({ uri, file, offset }) => `line ${lineOf(file.text, offset)} of ${decodeURIComponent(String(uri).replace(/^.*\//u, ''))}`;

// ----- Edits inside of each other

const contains = (outer, inner) => inner !== outer && outer.start <= inner.start && inner.end <= outer.end;
/**
 * Edits of which one can stand in another. An edit with build makes its text itself: build(part) gets a function that answers a piece of
 * the old text, from one place to another, with the edits in it.
 */
function composed(text, edits) {
  const order = [...edits].sort((a, b) => a.start - b.start || b.end - a.end || Number(!!b.build) - Number(!!a.build));
  const outermost = list => list.filter(edit => !list.some(other => other.build && contains(other, edit) && !(contains(edit, other) && order.indexOf(other) > order.indexOf(edit))));
  const textOf = (edit, list) => edit.build ? edit.build((from, to) => { const own = list.filter(item => contains(edit, item) && item.start >= from && item.end <= to); return made(from, to, own); }) : edit.text;
  const made = (from, to, list) => changed(text.slice(from, to), merged(outermost(list).map(edit => ({ start: edit.start - from, end: edit.end - from, text: textOf(edit, list) }))));
  return merged(outermost(order).map(edit => ({ start: edit.start, end: edit.end, text: textOf(edit, order) })));
}

// ----- What stands around a place

/**
 * The types around a place, the closest first: {node, name, isOpen}. isOpen: whether "this" of the type means something there.
 * An anonymous class has the name of what it makes and isAnonymous.
 */
function selvesAt(file, offset) {
  const { text } = file, list = []; let isOpen = true;
  for (const node of partsAround(file.parts, offset)) {
    if (node.type === 'class-body') {
      const owner = node.parent; if (!owner) break;
      list.push(owner.type === 'type' ? { node: owner, name: text.slice(...owner.name), isOpen } : { node: owner, name: owner.name ? M.simpleName(text.slice(...owner.name)) : '', isOpen, isAnonymous: true });
      if (owner.type === 'type' && owner.word !== 'class') isOpen = false;
    } else if (node.parent?.type === 'class-body') {
      const isInterface = ['interface', '@interface'].includes(node.parent.parent?.word), before = node.type === 'initializer' ? file.tokens.findLast(token => token.end <= (node.body?.start ?? node.start))?.value : undefined;
      if (node.modifiers?.includes('static') || before === 'static' || node.type === 'field' && isInterface || node.type === 'type' && (isInterface || wordsBefore(file, node).includes('static'))) isOpen = false;
    }
  }
  return list;
}
/** The words before the keyword of a type, such as "public static". */
function wordsBefore({ tokens }, node) {
  const words = []; let at = tokens.findIndex(token => token.start >= node.start);
  while (at > 0 && isWord(tokens[at - 1].value)) words.unshift(tokens[--at].value);
  return words;
}
/**
 * How the object of a class is written at a place where one of its methods is called by the name alone.
 * heirs: the names of the classes below it, whose objects are objects of the class too.
 */
function thisAt(file, offset, own, heirs = new Set()) {
  const selves = selvesAt(file, offset), found = selves.find(item => item.node === own.node || heirs.has(item.name) || item.isAnonymous && item.name === own.name);
  if (!found?.isOpen) return undefined;
  return found === selves[0] ? 'this' : found.isAnonymous ? undefined : `${found.name}.this`;
}

/** A call by the place of its name: what stands before the dot, the brackets and the values. isReference for "a::b". Nothing in a comment. */
function callAt(file, offset) {
  const { text, tokens, parts } = file, index = tokens.findIndex(token => token.start === offset); if (index < 0) return undefined;
  const { end } = tokens[index]; let at = index - 1;
  // Types that are given to the method stand between the dot and its name: "Refs.<String>first()".
  if (tokens[at]?.value?.startsWith('>')) { let depth = 0; do { depth += tokens[at].value === '<' ? -1 : /^>+$/u.test(tokens[at].value) ? tokens[at].value.length : 0; at--; } while (depth > 0 && at >= 0); if (!['.', '::'].includes(tokens[at]?.value)) at = index - 1; }
  const before = tokens[at], types = at < index - 1 ? text.slice(tokens[at + 1].start, tokens[index - 1].end) : '';
  if (before?.value === '::') {
    const node = parts.filter(item => item.type === 'value' && item.end === end && item.start < offset).sort((a, b) => a.start - b.start).find(item => item.start <= before.start);
    return node && { isReference: true, start: node.start, end, qualifier: [node.start, before.start] };
  }
  const node = parts.find(item => item.type === 'call' && item.name[1] === end) ?? parts.find(item => item.type === 'creation' && item.name[0] <= offset && offset < item.name[1]); if (!node) return undefined;
  const open = tokens.find(token => token.value === '(' && token.start >= node.name[1] && token.start >= end); if (!open) return undefined;
  return { node, types, start: node.start, end: node.end, name: [offset, end], open: open.start, args: node.args.map(item => [item.start, item.end]), isStatement: parts.some(item => item.type === 'expression' && item.value === node), ...before?.value === '.' && node.type === 'call' ? { qualifier: [node.start, before.start] } : {} };
}
/** Whether a value can stand before a dot as it is. */
const isPlainValue = text => {
  const head = 'class X { Object x = ', { parts } = javaFile(`${head}${text}; }`), from = head.length, node = parts.filter(item => item.start === from && item.end === from + text.length && item.type !== 'field');
  return node.length > 0 && node.every(item => ['value', 'call', 'creation'].includes(item.type)) && !/^new\s[^(]*\[/u.test(text);
};
const inBrackets = text => isPlainValue(text) ? text : `(${text})`;
const ownerNames = own => new Set([own.name, own.path, own.fullName]);

// ----- Invert Boolean

const CHAINED = { '==': '!=', '!=': '==' };
/** A condition as its opposite, as short as it can be without another meaning. */
function negated(value) {
  const lead = /^\s*/u.exec(value)[0], text = value.trim(), head = 'class X { boolean x = ', { parts, tokens } = javaFile(`${head}${text}; }`), from = head.length, full = `${head}${text}`;
  const nodes = parts.filter(item => item.start === from && item.end === from + text.length && item.type !== 'field'), of = node => full.slice(node.start, node.end);
  const result = () => {
    if (text === 'true') return 'false'; if (text === 'false') return 'true';
    const ternary = nodes.find(item => item.type === 'ternary'); if (ternary) return `${full.slice(from, ternary.then.start)}${negated(of(ternary.then))}${full.slice(ternary.then.end, ternary.otherwise.start)}${negated(of(ternary.otherwise))}`;
    const chain = nodes.find(item => item.type === 'chain');
    if (chain) {
      const [left, right] = chain.operands, sign = chain.operands.length === 2 && tokens.find(token => token.start >= left.end && token.end <= right.start && CHAINED[token.value]);
      return sign ? `${full.slice(from, sign.start)}${CHAINED[sign.value]}${full.slice(sign.end, chain.end)}` : `!(${text})`;
    }
    if (nodes.some(item => item.type === 'unary') && text.startsWith('!')) {
      const inner = text.slice(1).trim(), end = from + text.length, start = end - inner.length, around = inner.startsWith('(') && parts.find(item => item.type === 'value' && item.start === start && item.end === end);
      // Brackets that were only there for the "!" go away with it.
      const bare = around && inner.slice(1, -1).trim(), isLoose = around && parts.some(item => ['assignment', 'lambda'].includes(item.type) && item.start === full.indexOf(bare, start + 1) && item.end === full.indexOf(bare, start + 1) + bare.length);
      return around && !isLoose ? bare : inner;
    }
    return nodes.length && nodes.every(item => ['value', 'call', 'cast'].includes(item.type)) ? `!${text}` : `!(${text})`;
  };
  return lead + result() + value.slice(lead.length + text.length);
}
const negation = (start, end) => ({ start, end, build: part => negated(part(start, end)) });
/** "!" before a value that is read, or the one that is there goes away. */
function toggled(file, start) {
  const before = file.tokens.findLast(token => token.end <= start);
  return before?.value === '!' ? { start: before.start, end: start, text: '' } : { start, end: start, text: '!' };
}
/** The returns of a method or a lambda, without those of code in it that answers for itself. */
const returnsOf = (file, node) => file.parts.filter(item => item.type === 'return' && item.value && partsAround(file.parts, item.start).find(around => ['method', 'lambda', 'class-body'].includes(around.type)) === node);
/** The edits of each file, and the classes that it has to import for them. */
function filesOf() {
  const files = new Map(), of = ({ uri, file }) => files.get(String(uri)) ?? files.set(String(uri), { uri, file, edits: [], imports: new Set() }).get(String(uri));
  return { of, use: (place, name) => of(place).imports.add(name), done: () => [...files.values()].filter(item => item.edits.length).map(({ uri, file, edits, imports }) => ({ uri, file, edits: composed(file.text, [...edits, ...M.importEdits(file, [...imports].map(name => ({ name, isStatic: false })))]) })) };
}

/**
 * A method that answers the opposite. declarations: the method and all that override it; usages: where it is called. next: its new name.
 * lambdas: those that stand for the method, by where they start. references: method references that do, by the place of "::", each with
 * isStatic for the method that it names and isByType for a type before it.
 */
function invertMethod({ declarations, usages, name, next, isStatic = false, parameters = [], lambdas = [], references = [] }) {
  const files = filesOf(), conflicts = [], renamed = place => { if (next !== name) files.of(place).edits.push({ start: place.offset, end: place.offset + name.length, text: next }); };
  for (const place of declarations) {
    const { file, offset } = place, method = file.parts.find(item => item.type === 'method' && item.name?.[0] === offset);
    renamed(place); if (!method?.body) continue;
    for (const { value } of returnsOf(file, method)) files.of(place).edits.push(negation(value.start, value.end));
  }
  for (const place of lambdas) {
    const node = place.file.parts.find(item => item.type === 'lambda' && item.start === place.offset), { edits } = files.of(place); if (!node) continue;
    if (node.body?.type === 'block') for (const { value } of returnsOf(place.file, node)) edits.push(negation(value.start, value.end)); else if (node.body) edits.push(negation(node.body.start, node.body.end));
  }
  for (const place of references) {
    const { file } = place, at = file.tokens.findIndex(token => token.start === place.offset), node = file.parts.filter(item => item.type === 'value' && item.start < place.offset && item.end > place.offset).sort((a, b) => a.end - a.start - b.end + b.start)[0], word = file.tokens[at + 1]?.value;
    const owner = node && file.text.slice(node.start, place.offset).trim(), [first, ...rest] = parameters; if (!node || !isName(word) || !place.isByType && !/^[\p{L}\p{N}_$.]+$/u.test(owner)) { conflicts.push(`'${name}' is given by a method reference in ${placeName(place)}.`); continue; }
    const isFirst = place.isByType && !place.isStatic; files.of(place).edits.push({ start: node.start, end: node.end, text: `${parameters.length === 1 ? first : `(${parameters.join(', ')})`} -> !${isFirst ? first : owner}.${word}(${(isFirst ? rest : parameters).join(', ')})` });
  }
  for (const place of usages) {
    const { file, offset } = place, call = callAt(file, offset), { edits } = files.of(place);
    if (call?.isReference) {
      const owner = file.text.slice(...call.qualifier), isType = !isStatic && /^\p{Lu}/u.test(M.simpleName(owner)) && !/\W(?:this|super)$|^(?:new)\s/u.test(owner), first = isType ? free(M.simpleName(owner).slice(0, 1).toLowerCase() + M.simpleName(owner).slice(1), parameters) : undefined, names = [...first ? [first] : [], ...parameters];
      edits.push({ start: call.start, end: call.end, text: `${names.length === 1 ? names[0] : `(${names.join(', ')})`} -> !${first ?? owner}.${next}(${parameters.join(', ')})` }); continue;
    }
    renamed(place); if (call && !call.isStatement) edits.push(toggled(file, call.start));
  }
  return { files: files.done(), conflicts };
}
const free = (name, taken) => { let found = isName(name) ? name : `${name}Value`; while (taken.includes(found)) found = `${found}1`; return found; };

/**
 * A variable that holds the opposite. declaration: where it is made, kind: 'field', 'local' or 'parameter'. usages: where it is read or
 * written. calls: of the method of a parameter, with index for which value it is.
 */
function invertVariable({ declaration, kind, usages, name, next, calls = [], index = 0 }) {
  const files = filesOf(), conflicts = [], own = files.of(declaration), { file, offset } = declaration, { text, tokens } = file, say = (place, what) => conflicts.push(`'${name}' ${what} in ${placeName(place)}.`);
  const renamed = place => { if (next !== name) files.of(place).edits.push({ start: place.offset, end: place.offset + name.length, text: next }); };
  const at = tokens.findIndex(token => token.start === offset), sign = tokens[at + 1]?.value, node = partsAround(file.parts, offset).find(item => ['field', 'declaration', 'method', 'for', 'lambda', 'try'].includes(item.type)); renamed(declaration);
  if (kind !== 'parameter') {
    if (sign === '=') { const range = valueAfter(file, at + 1); if (range) own.edits.push(negation(...range)); }
    else if (sign === ':') say(declaration, 'gets its value from a list');
    else if (kind === 'field' && node?.type === 'field' && !node.modifiers.includes('final') && declaredType(file, offset) === 'boolean') own.edits.push({ start: tokens[at].end, end: tokens[at].end, text: ' = true' });
  }
  for (const place of usages) {
    const use = usageOf(place.file, place.offset), { edits } = files.of(place), list = place.file.tokens; renamed(place); if (!use) continue;
    const word = list.findIndex(token => token.start === place.offset);
    if (use.kind === 'read') {
      if (list[word + 1]?.value === '.') { say(place, 'is used as an object'); continue; }
      edits.push(toggled(place.file, use.start)); continue;
    }
    if (use.kind !== 'write') { say(place, 'is used in a way that can\'t be inverted'); continue; }
    // What the change answers is the old value for the code around it.
    if (!use.isAlone) edits.push({ start: use.start, end: use.end, build: part => `!(${part(use.start, use.end)})` });
    const range = valueAfter(place.file, word + 1), token = list[word + 1]; if (!range) { say(place, 'is used in a way that can\'t be read'); continue; }
    if (use.sign === '^') continue;
    if (use.sign) edits.push({ start: token.start, end: token.end, text: use.sign === '|' ? '&=' : '|=' });
    edits.push(negation(...range));
  }
  for (const place of calls) {
    const call = callAt(place.file, place.offset); if (!call) continue;
    if (call.isReference) { say(place, 'is handed over by a method reference'); continue; }
    const value = call.args[index]; if (value) files.of(place).edits.push(negation(...value));
  }
  return { files: files.done(), conflicts };
}
/** The value behind "=" at a token. */
function valueAfter({ tokens, parts }, at) {
  const first = tokens[at + 1]; if (!first) return undefined; let depth = 0;
  for (let index = at + 1; index < tokens.length; index++) {
    const { value } = tokens[index];
    if ('([{'.includes(value)) depth++; else if (')]}'.includes(value)) { if (!depth) return [first.start, tokens[index - 1].end]; depth--; }
    else if (!depth && value === ';') return [first.start, tokens[index - 1].end];
    // A comma in <> belongs to the value: a part of it goes on behind.
    else if (!depth && value === ',' && !parts.some(item => item.start === first.start && item.end > tokens[index].end && !['declaration', 'field'].includes(item.type))) return [first.start, tokens[index - 1].end];
  }
  return undefined;
}
/** The type that stands before a variable: "boolean". Nothing for a lambda's parameter without one. */
function declaredType(file, offset) {
  const { text, parts } = file, method = parts.find(item => item.type === 'method' && item.parameters.some(one => one.name?.[0] === offset)); if (method) return method.parameters.find(one => one.name?.[0] === offset).type;
  const node = partsAround(parts, offset).find(item => ['field', 'declaration', 'for', 'try', 'lambda', 'method'].includes(item.type)), declaration = declarationAt(text, offset), from = node?.type === 'field' || node?.type === 'declaration' ? node.start : declaration?.start ?? offset;
  return /^(?:(?:@[\p{L}\p{N}_$.]+(?:\([^)]*\))?|public|protected|private|static|final|transient|volatile)\s+)*([\p{L}_$][\p{L}\p{N}_$.]*)/u.exec(text.slice(from, offset))?.[1];
}

// ----- Make Static

const SCOPES = new Set(['block', 'for', 'method', 'lambda', 'try', 'catch', 'switch', 'initializer']);
/** Whether a name in a piece of code means a variable of the code, or a member of a class that stands in the code. */
function hiddenIn(file, start, end) {
  const locals = M.localPlaces(file, start, end).map(item => ({ ...item, to: partsAround(file.parts, item.start).find(node => SCOPES.has(node.type))?.end ?? end }));
  const nested = file.parts.filter(node => node.type === 'class-body' && node.start > start && node.end <= end).map(node => ({ node, names: node.members.flatMap(inner => (inner.names ?? (inner.name ? [inner.name] : [])).map(range => ({ name: file.text.slice(...range), isCall: inner.type === 'method' }))) }));
  const isNested = item => nested.some(({ node }) => node.start < item.start && item.start < node.end);
  return { isNested, isHidden: item => !item.isCall && locals.some(local => local.name === item.name && local.start <= item.start && item.start < local.to) || nested.some(({ node, names }) => node.start < item.start && item.start < node.end && names.some(one => one.name === item.name && one.isCall === item.isCall)) };
}
/** The names in a method that belong to its object, and those that its class doesn't declare itself. */
function objectNames(own, member) {
  const { file } = own, { start, end } = member.node, { isHidden, isNested } = hiddenIn(file, start, end), types = new Set(typeParameters(own).map(item => item.name)), known = [], open = [];
  const imports = M.importsOf(file);
  for (const item of M.namesIn(file, member.node.body?.start ?? start, end)) {
    if (item.isAnnotation || item.isSuper || item.isOwn && isNested(item) || !item.isOwn && isHidden(item)) continue;
    const others = own.members.filter(other => other.name === item.name && (other.kind === 'method') === item.isCall && other.kind !== 'constructor');
    if (others.length) { if (!others.every(other => other.isStatic || other.kind === 'class' || other.kind === 'interface')) known.push(item); continue; }
    if (isMade(file, item) || types.has(item.name) || imports.some(other => other.simple === item.name) || isLabel(file, item)) continue;
    if (item.isOwn) known.push(item); else if (item.isCall || /^\p{Ll}/u.test(item.name)) open.push(item);
  }
  return { known, open };
}
const isMade = ({ tokens }, { start }) => tokens[tokens.findIndex(token => token.start === start) - 1]?.value === 'new';
/** Words that look like a name and are none: the start of a package, a label, a name in an annotation. */
function isLabel({ tokens }, { start }) {
  const at = tokens.findIndex(token => token.start === start), next = tokens[at + 1]?.value, before = tokens[at - 1]?.value;
  return next === ':' && [';', '{', '}'].includes(before) || ['break', 'continue'].includes(before) || next === '.' && isWord(tokens[at + 2]?.value) && tokens[at + 3]?.value === '.' && /^\p{Lu}/u.test(tokens[at + 4]?.value ?? '');
}

/**
 * A method without its object. object: the name of the parameter that gets it. fields: the fields that are handed over instead.
 * isDelegated: the old method stays and calls the new one. inherited: names of objectNames().open that belong to the object too.
 * heirs: the names of the classes below. isOwnerKept: what stands before the calls stays, when nothing is handed over.
 */
function makeStatic(own, member, { object, fields = [], isDelegated = false, isOwnerKept = false, calls, inherited = [], heirs, options }) {
  const files = filesOf(), conflicts = [], { file } = own, { text, tokens } = file, mine = files.of({ uri: own.uri, file }), { known } = objectNames(own, member), handed = new Map(fields.map(item => [item.name, item])), body = member.node.body, say = (offset, what) => conflicts.push(`'${member.name}' ${what} in ${placeName({ uri: own.uri, file, offset })}.`);
  const isInside = offset => offset >= member.node.start && offset < member.node.end, uses = [...known, ...inherited].filter(item => !calls.some(place => place.file === file && place.offset === item.start)), starts = new Set(uses.filter(item => item.isOwn).map(item => item.start)), edits = [];
  const own_ = own.head.generics ? `<${typeParameters(own).map(item => item.name).join(', ')}>` : '';
  for (const item of uses) {
    const field = !item.isCall && handed.get(item.name), from = item.isOwn ? tokens[tokens.findIndex(token => token.start === item.start) - 2].start : item.start;
    if (field) {
      const use = usageOf(file, item.start); if (use && use.kind !== 'read') { if (object === undefined) { say(item.start, `changes '${item.name}'`); continue; } }
      else { if (field.name !== (field.as ?? field.name) || from !== item.start) edits.push({ start: from, end: item.end, text: field.as ?? field.name }); continue; }
    }
    if (object === undefined) { say(item.start, `uses '${item.name}' of its object`); continue; }
    edits.push({ start: from, end: item.start, text: `${object}.` });
  }
  for (const [index, token] of tokens.entries()) {
    if (!body || token.start < body.start || token.end > body.end) continue;
    // A class of the object is made with it: "refs.new Inner()".
    if (token.value === 'new' && tokens[index - 1]?.value !== '.' && own.members.some(item => item.kind === 'class' && !item.isStatic && item.name === tokens[index + 1]?.value) && !own.isInterface) { if (object === undefined) say(token.start, `makes '${tokens[index + 1].value}' of its object`); else edits.push({ start: token.start, end: token.start, text: `${object}.` }); continue; }
    if (!['this', 'super'].includes(token.value)) continue;
    if (tokens[index + 1]?.value === '.' && starts.has(tokens[index + 2]?.start)) continue;
    const isNamed = tokens[index - 1]?.value === '.', around = partsAround(file.parts, token.start).find(node => node.type === 'class-body'), isOther = around?.start > body.start;
    if (isNamed ? tokens[index - 2]?.value !== own.name : isOther) continue;
    if (token.value === 'super') { say(token.start, 'calls what it has from the class above'); continue; }
    // A call of the method itself is written with its object below.
    if (calls.some(place => place.file === file && place.offset === tokens[index + 2]?.start)) continue;
    if (object === undefined) { say(token.start, 'uses its object'); continue; }
    edits.push({ start: isNamed ? tokens[index - 2].start : token.start, end: token.end, text: object });
  }
  const added = [...object === undefined ? [] : [`${own.name}${own_} ${object}`], ...fields.map(item => `${item.type} ${item.as ?? item.name}`)], from = member.typeAt, open = tokens.find(token => token.value === '(' && token.start >= member.nameAt[1]);
  const generics = needed(own, member, object === undefined ? fields.map(item => item.type) : undefined), words = M.headWords(text, member, { drop: ['default', 'final'], add: ['static'] });
  const isOwnLeft = isDelegated && added.length > 0;
  const head = member.generics && generics.length ? words.replace(member.generics, `<${[...generics, member.generics.slice(1, -1)].join(', ')}>`) : generics.length ? `${words}<${generics.join(', ')}> ` : words;
  // The word "static" stands before the type parameters of the method.
  const ordered = member.generics ? head.replace(/(<[\s\S]*>\s*)static\s$/u, 'static $1') : head;
  edits.push({ start: member.start, end: from, text: ordered }); if (added.length) edits.push({ start: open.end, end: open.end, text: `${added.join(', ')}${member.parameters.length ? ', ' : ''}` });
  if (isOwnLeft) {
    const indent = own.indent + M.stepOf(own, options), eol = M.eolOf(text), args = [...object === undefined ? [] : ['this'], ...fields.map(item => item.name), ...member.parameters.map(item => text.slice(...item.name))].join(', ');
    edits.push({ start: member.at, end: member.at, text: `${M.memberText(own, { ...member, node: { ...member.node, body: undefined }, end: body.start }, { indent, withDoc: false }).trimEnd()} {${eol}${indent}${M.stepOf(own, options)}${member.type === 'void' ? '' : 'return '}${member.name}(${args});${eol}${indent}}${eol}${eol}${indent}` });
  }
  mine.edits.push(...edits);
  const types = [...object === undefined ? [] : [own.name], ...fields.map(item => item.type), ...member.parameters.map(item => item.type)].map(M.simpleName).join(), same = own.members.find(item => item !== member && item.kind === 'method' && item.name === member.name && item.parameters.map(one => M.simpleName(one.type)).join() === types);
  if (same) conflicts.push(`'${own.name}' already has '${same.label.replace(/: [^:]*$/u, '')}'.`);
  if (member.modifiers.includes('synchronized')) conflicts.push(`'${member.name}' is synchronized and would lock the class instead of the object.`);
  for (const place of calls) {
    const call = callAt(place.file, place.offset); if (!call || call.node?.type === 'creation') continue;
    const isOwnFile = place.file === file, isHere = isOwnFile && isInside(place.offset); if (isOwnLeft && !isHere && !call.isReference) continue;
    if (isOwnerKept && call.qualifier && !call.isReference) continue;
    const { edits: list } = files.of(place), isIn = selvesAt(place.file, place.offset).some(item => item.node === own.node), name = member.name, code = place.file.text, before = call.qualifier && code.slice(...call.qualifier), owner = isIn ? '' : `${own.name}.`;
    if (!isIn && (place.file.package !== file.package || own.path.includes('.'))) files.use(place, own.fullName);
    for (const item of isHere ? [] : fields) if (!canSee(own, item, place.file, place.offset)) conflicts.push(`'${item.name}' can't be reached in ${placeName(place)}.`);
    if (call.isReference && isOwnLeft) {
      // "Refs::isEmpty" could mean both methods from now on.
      if (object !== undefined && !fields.length && ownerNames(own).has(before.replace(/<[\s\S]*>|\s/gu, ''))) { const values = member.parameters.map(item => text.slice(...item.name)), first = free(object, values); list.push({ start: call.start, end: call.end, text: `${values.length ? `(${[first, ...values].join(', ')})` : first} -> ${first}.${name}(${values.join(', ')})` }); }
      continue;
    }
    if (call.isReference) {
      if (ownerNames(own).has(before.replace(/<[\s\S]*>|\s/gu, ''))) { if (object === undefined || fields.length) conflicts.push(`'${name}' is handed over as a method reference in ${placeName(place)}.`); continue; }
      const given = ['this', 'super'].includes(before) ? 'this' : before; if (!/^[\p{L}\p{N}_$.]+$/u.test(given)) { conflicts.push(`'${name}' is handed over as a method reference in ${placeName(place)}.`); continue; }
      const values = member.parameters.map(item => text.slice(...item.name)); list.push({ start: call.start, end: call.end, text: `${values.length === 1 ? values[0] : `(${values.join(', ')})`} -> ${owner}${name}(${[...object === undefined ? [] : [given], ...fields.map(item => `${given}.${item.name}`), ...values].join(', ')})` }); continue;
    }
    const isSimple = before === undefined || /^[\p{L}\p{N}_$.\s]+$/u.test(before), count = (object === undefined ? 0 : 1) + fields.length;
    if (!isSimple && count === 0 && /\(|\+\+|--/u.test(before)) conflicts.push(`The value before '${name}' is no longer asked for in ${placeName(place)}.`);
    if (!isSimple && count > 1 && /\(|\+\+|--/u.test(before)) conflicts.push(`The value before '${name}' would be asked for ${count} times in ${placeName(place)}.`);
    const self = isHere && (before === undefined || before === 'this') && object === undefined ? undefined : isHere && (before === undefined || before === 'this') ? object : before === undefined ? thisAt(place.file, place.offset, own, heirs) : before === 'super' ? 'this' : undefined;
    if (before === undefined && self === undefined && count && !isHere) { conflicts.push(`'${name}' has no object in ${placeName(place)}.`); continue; }
    list.push({ start: call.start, end: call.open + 1, build: part => {
      const value = self ?? (call.qualifier ? part(...call.qualifier) : undefined), values = [...object === undefined ? [] : [value], ...fields.map(item => isHere && value === undefined ? item.as ?? item.name : value === 'this' ? item.name : `${inBrackets(value)}.${item.name}`)];
      return `${call.types && !generics.length ? `${own.name}.${call.types}` : owner}${name}(${values.join(', ')}${values.length && call.args.length ? ', ' : ''}`;
    } });
  }
  return { files: files.done(), conflicts: [...new Set(conflicts)] };
}
/** Whether a member of a class can be named at a place. */
function canSee(own, member, file, offset) {
  const topOf = (source, at) => source.parts.find(node => node.type === 'type' && !node.parent && node.start <= at && at < node.end);
  return member.visibility === 'public' || file === own.file && topOf(file, offset) === topOf(file, own.node.name[0]) || member.visibility !== 'private' && file.package === own.file.package;
}
/** The type parameters of the class that the method needs as its own. texts: of what is handed over, or nothing for the whole object. */
function needed(own, member, texts) {
  const all = typeParameters(own); if (!all.length) return []; if (!texts) return all.map(item => item.text);
  const words = new Set([own.file.text.slice(member.typeAt, member.node.end), ...texts].join(' ').match(/[\p{L}_$][\p{L}\p{N}_$]*/gu) ?? []); return all.filter(item => words.has(item.name)).map(item => item.text);
}

// ----- Convert To Instance Method

/**
 * A static method that belongs to an object. index: the parameter that is the object from now on, or nothing for the object of the class
 * the method stands in, which is made where there is none. visibility: a word, '' for package local, or nothing to keep it.
 * target: the class the method goes to when its parameter is of another one. heirs: the names of the classes below that one.
 */
function makeInstance(own, member, { index, visibility, calls, target, siblings, heirs, options }) {
  const files = filesOf(), conflicts = [], { file } = own, { text, tokens } = file, { node } = member, parameter = index === undefined ? undefined : member.parameters[index], name = parameter && text.slice(...parameter.name), goes = target && target.node !== own.node, home = goes ? target : own, edits = [];
  const isInside = offset => offset >= node.start && offset < node.end, isOwnCall = offset => calls.some(place => place.file === file && place.offset === offset);
  if (parameter) {
    const at = member.parameters.length === 1 ? undefined : index, list = member.parameters.map(item => item.name), from = startOfParameter(file, member, index), next = at === undefined ? undefined : member.parameters[at + 1];
    edits.push(next ? { start: from, end: startOfParameter(file, member, index + 1), text: '' } : at === undefined ? { start: from, end: parameter.name[1], text: '' } : { start: list[at - 1][1], end: parameter.name[1], text: '' });
    const hidden = M.localsIn(file, node.body?.start ?? node.end, node.end);
    for (const [position, token] of tokens.entries()) {
      if (!node.body || token.value !== name || token.start < node.body.start || token.end > node.body.end || ['.', '::', '@'].includes(tokens[position - 1]?.value)) continue;
      const use = usageOf(file, token.start), next = tokens[position + 1]; if (tokens[position + 1]?.value === '(' ) continue;
      if (use && use.kind !== 'read') { conflicts.push(`'${name}' gets another value in ${placeName({ uri: own.uri, file, offset: token.start })}.`); continue; }
      const isOther = partsAround(file.parts, token.start).find(item => item.type === 'class-body')?.start > node.body.start, self = isOther ? `${home.name}.this` : 'this', after = tokens[position + 2];
      // "other.count" needs no object before it any more, unless a variable has the same name.
      if (next?.value === '.' && isWord(after?.value) && !isOther && !hidden.has(after.value) && !member.parameters.some(item => item !== parameter && text.slice(...item.name) === after.value)) edits.push({ start: token.start, end: after.start, text: '' });
      else edits.push({ start: token.start, end: token.end, text: self });
    }
  }
  const isFace = home.isInterface;
  if (isFace && !member.node.body) conflicts.push(`'${member.name}' has no code.`);
  const words = M.headWords(text, member, { visibility: isFace ? '' : visibility, drop: ['static', 'final'] });
  // A static method of an interface goes on as one that a class can replace.
  const type = member.generics ? text.indexOf(member.generics, member.start) : -1, head = isFace ? type >= 0 && words.includes(member.generics) ? words.replace(member.generics, `default ${member.generics}`) : `${words}default ` : words;
  if (!goes) edits.push({ start: member.start, end: member.typeAt, text: head });
  const made = home.kind === 'class' && !home.isAbstract && (constructorsOf(home).length === 0 || constructorsOf(home).some(item => !item.parameters.length)), maker = `new ${home.name}${home.head.generics ? '<>' : ''}()`;
  for (const place of calls) {
    const call = callAt(place.file, place.offset); if (!call) continue; const isOwnFile = place.file === file, isHere = isOwnFile && isInside(place.offset), list = isHere ? edits : files.of(place).edits, code = place.file.text, before = call.qualifier && code.slice(...call.qualifier), where = placeName(place);
    const isByType = before === undefined || ownerNames(own).has(before.replace(/\s/gu, '')), self = isHere && !goes ? 'this' : thisAt(place.file, place.offset, home, heirs);
    if (M.importsOf(place.file).some(item => item.isStatic && item.start <= place.offset && place.offset < item.end)) { conflicts.push(`'${member.name}' is imported in ${where}.`); continue; }
    if (call.isReference) {
      if (parameter && index === 0 && isByType) { if (goes) list.push({ start: call.start, end: call.qualifier[1], text: home.name }); continue; }
      if (parameter) { conflicts.push(`'${member.name}' is handed over as a method reference in ${where}.`); continue; }
      if (!isByType) continue;
      if (self || made) list.push({ start: call.start, end: call.qualifier[1], text: self ?? maker }); else conflicts.push(`'${member.name}' has no object in ${where}.`); continue;
    }
    if (!parameter) {
      if (!isByType) continue;
      if (self) { if (before !== undefined) list.push({ start: call.start, end: call.name[0], text: call.types ? `${self}.${call.types}` : '' }); continue; }
      if (!made) { conflicts.push(`'${member.name}' has no object in ${where}, and '${home.name}' can't be made without values.`); continue; }
      list.push({ start: call.start, end: call.name[0], text: `${maker}.${call.types}` }); if (before === undefined && place.file.package !== file.package) files.use(place, own.fullName); continue;
    }
    const value = call.args[index]; if (!value) { conflicts.push(`'${member.name}' is called without its object in ${where}.`); continue; }
    if (code.slice(...value) === 'null') conflicts.push(`'${member.name}' gets null for its object in ${where}.`);
    const rest = call.args.filter((_, at) => at !== index), isFunction = place.file.parts.some(item => item.type === 'lambda' && item.start === value[0] && item.end === value[1]) || /::\s*[\p{L}\p{N}_$]+$/u.test(code.slice(...value));
    // A lambda is an object only when it is said of which type.
    if (isFunction && /</u.test(parameter.type)) conflicts.push(`'${member.name}' gets a lambda for its object in ${where}.`);
    if (isFunction && place.file.package !== home.file.package) files.use(place, home.fullName);
    list.push({ start: call.start, end: call.end, build: part => { const given = isFunction ? `((${parameter.type.replace(/<[\s\S]*$/u, '')}) ${part(...value)})` : part(...value), receiver = given === 'this' || isHere && given === name ? selvesAt(place.file, place.offset)[0]?.node === home.node ? '' : 'this.' : `${inBrackets(given)}.`; return `${call.types && !receiver ? 'this.' : receiver}${call.types}${member.name}(${rest.map(range => part(...range)).join(', ')})`; } });
  }
  if (!goes) { files.of({ uri: own.uri, file }).edits.push(...edits); return { files: files.done(), conflicts: [...new Set(conflicts)] }; }
  // The method goes to the class of its parameter: what it uses of its old one is named with it.
  const staying = new Map();
  for (const other of M.membersUsed(own, member)) { if (other === member) continue; staying.set(other.name, other); }
  const hidden = M.localsIn(file, node.start, node.end);
  for (const item of M.namesIn(file, node.start, node.end)) { const other = staying.get(item.name); if (other && !item.isOwn && !hidden.has(item.name) && item.isCall === (other.kind === 'method') && !isOwnCall(item.start)) edits.push({ start: item.start, end: item.start, text: `${own.name}.` }); }
  for (const other of staying.values()) if (other.visibility === 'private' && own.path.split('.')[0] !== home.path.split('.')[0] || other.visibility === 'package' && file.package !== home.file.package) conflicts.push(`'${other.name}' of '${own.name}' can't be reached from '${home.name}'.`);
  const same = home.members.find(item => item.kind === 'method' && item.name === member.name && item.parameters.length === member.parameters.length - 1); if (same) conflicts.push(`'${home.name}' already has '${same.label.replace(/: [^:]*$/u, '')}'.`);
  const inner = composed(text, edits), shift = (offset, isEnd) => inner.filter(edit => isEnd ? edit.end <= offset : edit.end <= offset && edit.start < offset).reduce((sum, edit) => sum + edit.text.length - (edit.end - edit.start), offset);
  const after = M.source(changed(text, inner)), type2 = M.classNamed(after.text, own.path, after), moved = type2?.members.find(item => item.kind === 'method' && item.nameAt[0] === shift(member.nameAt[0])); if (!moved) return { files: [], conflicts: [`'${member.name}' can't be read after the change.`] };
  const { add, conflicts: names } = M.importsFor(own, [[member.start, member.stop]], { file: home.file, siblings, moved: new Set() }); for (const word of names) conflicts.push(`'${word}' means another type in '${home.name}'.`);
  const textThere = M.memberText(type2, moved, { indent: home.indent + M.stepOf(home, options), eol: M.eolOf(home.file.text), visibility: isFace ? '' : visibility, drop: ['static', 'final'], add: isFace ? ['default'] : [] });
  files.of({ uri: own.uri, file }).edits.push(...M.removals(own, [member]));
  files.of({ uri: home.uri, file: home.file }).edits.push(...M.insertions(home, [{ kind: 'method', text: textThere }], options), ...M.importEdits(home.file, [...add, ...staying.size && file.package !== home.file.package ? [{ name: own.fullName, isStatic: false }] : []].filter(item => item.name !== home.fullName)));
  return { files: files.done(), conflicts: [...new Set(conflicts)] };
}
const constructorsOf = own => own.members.filter(item => item.kind === 'constructor');
/** Where a parameter begins, with its words and annotations. */
function startOfParameter({ tokens }, member, index) {
  const open = tokens.findIndex(token => token.value === '(' && token.start >= member.nameAt[1]); if (!index) return tokens[open + 1].start;
  const before = member.parameters[index - 1].name[1]; return tokens[tokens.findIndex(token => token.start >= before && token.value === ',') + 1].start;
}

module.exports = { SCOPES, callAt, composed, declaredType, filesOf, hiddenIn, invertMethod, invertVariable, makeInstance, makeStatic, negated, objectNames, placeName, selvesAt, startOfParameter, thisAt };
