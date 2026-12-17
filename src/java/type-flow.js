'use strict';

// Which types the parts of Java code have, and what a declaration with another type asks of the code around it
// (docs/desktop-03270-types.md). What a name means is asked of a "world", in the app the Java engine:
//   define(file, offset)  what a name means: {file, offset, own, member, isType}; own and member as in class-members.js. isUnsure: only the
//                         file is known (the engine can't place a method of a library that names a type variable)
//   uses(file, offset)    the places that name a declaration: [{file, offset}]
//   family(file, offset)  a method with those that override it or that it overrides: {declarations: [{file, offset}], lambdas: [{file, offset}], isOpen}
//   classNamed(name)      the class with a full name
//   isOwn(file)           whether the file can be changed
// Every file is one of class-members.js with its uri.
//
// A type is {kind: 'primitive' | 'class' | 'array' | 'variable' | 'wild' | 'unknown' | 'null', …}. One that is written in a file of the
// project knows its place (key, file, range) and what it belongs to (owner). A "view" is a map of such keys to other types: the code is
// read as if these types stood there.

const M = require('./class-members');
const { partsAround } = require('./java-syntax');

const { source } = M;

const NUMBERS = ['byte', 'short', 'char', 'int', 'long', 'float', 'double'], PRIMITIVES = new Set([...NUMBERS, 'boolean', 'void']);
const BOXES = { byte: 'Byte', short: 'Short', char: 'Character', int: 'Integer', long: 'Long', float: 'Float', double: 'Double', boolean: 'Boolean' }, UNBOXED = new Map(Object.entries(BOXES).map(([name, box]) => [`java.lang.${box}`, name]));
const WIDER = { byte: ['short', 'int', 'long', 'float', 'double'], short: ['int', 'long', 'float', 'double'], char: ['int', 'long', 'float', 'double'], int: ['long', 'float', 'double'], long: ['float', 'double'], float: ['double'] };
const MODIFIERS = new Set(['public', 'protected', 'private', 'static', 'final', 'abstract', 'native', 'synchronized', 'transient', 'volatile', 'strictfp', 'default', 'sealed']);
const OBJECT = 'java.lang.Object', STRING = 'java.lang.String', NONE = new Map();
const isWord = value => value !== undefined && /^[\p{L}\p{Nl}_$]/u.test(value);
const primitive = name => ({ kind: 'primitive', name }), classType = (name, args) => ({ kind: 'class', name, ...args ? { args } : {} }), UNKNOWN = { kind: 'unknown' };
const isPrimitive = type => type?.kind === 'primitive', isReference = type => !!type && type.kind !== 'primitive';
const unboxed = type => isPrimitive(type) ? type.name : type?.kind === 'class' ? UNBOXED.get(type.name) : undefined;
const boxed = type => isPrimitive(type) && BOXES[type.name] ? classType(`java.lang.${BOXES[type.name]}`) : type;
const isNumber = name => NUMBERS.includes(name), isWhole = name => isNumber(name) && !['float', 'double'].includes(name), isString = type => type?.kind === 'class' && type.name === STRING;
/** Without its place, for what isn't the written type itself any more. */
const bare = type => { if (!type) return type; const { key: _key, file: _file, range: _range, owner: _owner, ...rest } = type; return rest; };
const keyOf = (file, [start, end]) => `${file.uri}:${start}-${end}`;

function same(a, b) {
  if (!a || !b || a.kind === 'unknown' || b.kind === 'unknown') return (!a || a.kind === 'unknown') && (!b || b.kind === 'unknown');
  if (a.kind !== b.kind || a.name !== b.name) return false;
  if (a.kind === 'array') return same(a.of, b.of);
  if (a.kind === 'wild') return !a.extends === !b.extends && !a.super === !b.super && (!a.extends || same(a.extends, b.extends)) && (!a.super || same(a.super, b.super));
  return a.kind !== 'class' || (a.args?.length ?? 0) === (b.args?.length ?? 0) && (a.args ?? []).every((item, index) => same(item, b.args[index]));
}
const hasUnknown = type => !type || type.kind === 'unknown' || type.kind === 'array' && hasUnknown(type.of) || (type.args ?? []).some(hasUnknown) || type.kind === 'wild' && [type.extends, type.super].some(item => item && hasUnknown(item));
/** A type as one reads it: "List<String>". isFull: with the packages. */
function textOf(type, isFull = false) {
  if (!type || type.kind === 'unknown') return '?';
  if (type.kind === 'array') return `${textOf(type.of, isFull)}[]`;
  if (type.kind === 'wild') return type.extends ? `? extends ${textOf(type.extends, isFull)}` : type.super ? `? super ${textOf(type.super, isFull)}` : '?';
  if (type.kind === 'null') return 'null';
  return `${isFull || type.kind !== 'class' ? type.name : type.name.slice(type.name.lastIndexOf('.') + 1)}${type.args?.length ? `<${type.args.map(item => textOf(item, isFull)).join(', ')}>` : ''}`;
}
/** The same type with other types in the place of variables. */
function filled(type, map) {
  if (!type || !map) return type;
  if (type.kind === 'variable') return map.has(type.id) ? map.get(type.id) ?? UNKNOWN : type;
  if (type.kind === 'array') return { ...type, of: filled(type.of, map) };
  if (type.kind === 'wild') return { ...type, ...type.extends ? { extends: filled(type.extends, map) } : {}, ...type.super ? { super: filled(type.super, map) } : {} };
  return type.args ? { ...type, args: type.args.map(item => filled(item, map)) } : type;
}
/** The type with what a view puts in its place. */
function seen(type, view) {
  if (!type || !view.size) return type;
  if (type.key && view.has(type.key)) { const { key, file, range, owner } = type; return { ...view.get(type.key), key, file, range, owner }; }
  if (type.kind === 'array') { const of = seen(type.of, view); return of === type.of ? type : { ...type, of }; }
  if (type.kind === 'wild') return { ...type, ...type.extends ? { extends: seen(type.extends, view) } : {}, ...type.super ? { super: seen(type.super, view) } : {} };
  return type.args ? { ...type, args: type.args.map(item => seen(item, view)) } : type;
}
/** What can be read from a value whose type is open, and what can be given to it. */
const upper = type => type?.kind === 'wild' ? type.extends ?? classType(OBJECT) : type, lower = type => type?.kind === 'wild' ? type.super ?? type.extends ?? UNKNOWN : type;

/** What two numbers give. */
function promoted(a, b) { for (const name of ['double', 'float', 'long']) if (a === name || b === name) return primitive(name); return primitive('int'); }
/** The type of an operator between two values; nothing when they don't fit. canBeSame: whether they can be compared. */
function operated(sign, left, right, canBeSame = () => true) {
  const a = unboxed(left), b = unboxed(right), truth = primitive('boolean');
  if (sign === '+' && (isString(left) || isString(right))) return classType(STRING);
  if (['==', '!='].includes(sign)) {
    if (!left || !right) return truth; if (isPrimitive(left) || isPrimitive(right)) return isNumber(a) && isNumber(b) || a === 'boolean' && b === 'boolean' ? truth : undefined;
    return canBeSame() ? truth : undefined;
  }
  if (['&&', '||'].includes(sign)) return (!left || a === 'boolean') && (!right || b === 'boolean') ? truth : undefined;
  if (['<', '>', '<=', '>='].includes(sign)) return (!left || isNumber(a)) && (!right || isNumber(b)) ? truth : undefined;
  if (['&', '|', '^'].includes(sign) && a === 'boolean' && b === 'boolean') return truth;
  if (['&', '|', '^', '<<', '>>', '>>>'].includes(sign) && !(isWhole(a) && isWhole(b)) || !isNumber(a) || !isNumber(b)) return undefined;
  return ['<<', '>>', '>>>'].includes(sign) ? promoted(a, a) : promoted(a, b);
}

// ----- Where things stand in a file

const trees = new WeakMap();
/** The parts of a file by the part around them, and the numbers of the words by their places. */
function treeOf(file) {
  if (!trees.has(file)) { const inside = new Map(); for (const node of file.parts) { if (!inside.has(node.parent)) inside.set(node.parent, []); inside.get(node.parent).push(node); } for (const list of inside.values()) list.sort((a, b) => a.start - b.start || b.end - a.end); trees.set(file, { inside, at: new Map(file.tokens.map((token, index) => [token.start, index])), ends: new Map(file.tokens.map((token, index) => [token.end, index])), places: undefined }); }
  return trees.get(file);
}
const childrenOf = (file, node) => treeOf(file).inside.get(node) ?? [], childAt = (file, node, start) => childrenOf(file, node).find(item => item.start === start);
const indexAt = (file, start) => treeOf(file).at.get(start), indexOfEnd = (file, end) => treeOf(file).ends.get(end);
function skipModifiers(tokens, index) {
  for (let at = index; ; at++) {
    const value = tokens[at]?.value;
    if (value === '@' && tokens[at + 1]?.value !== 'interface') { at++; while (tokens[at + 1]?.value === '.') at += 2; if (tokens[at + 1]?.value === '(') at = closingOf(tokens, at + 1); } else if (value === 'non' && tokens[at + 1]?.value === '-') at += 2; else if (!MODIFIERS.has(value)) return at;
  }
}
/** The number of the bracket that closes the one at a number. */
function closingOf(tokens, index) {
  const open = tokens[index].value, close = { '(': ')', '[': ']', '{': '}', '<': '>' }[open]; let depth = 0;
  for (let at = index; at < tokens.length; at++) if (tokens[at].value === open) depth++; else if (tokens[at].value === close && !--depth) return at;
  return tokens.length - 1;
}
function openingOf(tokens, index) {
  const close = tokens[index].value, open = { ')': '(', ']': '[', '>': '<' }[close]; let depth = 0;
  for (let at = index; at >= 0; at--) if (tokens[at].value === close) depth++; else if (tokens[at].value === open && !--depth) return at;
  return 0;
}
/** The first word behind the type that begins at a number. */
function behindType(tokens, index) {
  let at = skipModifiers(tokens, index);
  for (;;) { at++; if (tokens[at]?.value === '<') at = closingOf(tokens, at) + 1; if (tokens[at]?.value === '.' && isWord(tokens[at + 1]?.value)) { at++; continue; } break; }
  while (tokens[at]?.value === '[' && tokens[at + 1]?.value === ']') at += 2;
  return tokens[at]?.value === '...' ? at + 1 : at;
}
/** The place of the type that stands before the name at a number. */
function typeBefore(tokens, index) {
  let at = index - 1; const last = at;
  if (tokens[at]?.value === '...') at--; while (tokens[at]?.value === ']' && tokens[at - 1]?.value === '[') at -= 2;
  for (;;) { if (tokens[at]?.value === '>') at = openingOf(tokens, at) - 1; if (!isWord(tokens[at]?.value) || ['return', 'throw', 'new', 'else', 'case', 'instanceof', 'final'].includes(tokens[at].value)) return undefined; if (tokens[at - 1]?.value === '.' && (isWord(tokens[at - 2]?.value) || tokens[at - 2]?.value === '>')) { at -= 2; continue; } break; }
  return [tokens[at].start, tokens[last].end];
}
/** The names of the types that a class or a method declares for itself: {name, bound: [start, end]}. */
const ownVariables = new WeakMap();
function variablesOf(file, node) {
  if (ownVariables.has(node)) return ownVariables.get(node); const { tokens } = file, list = [];
  let at = node.type === 'type' ? indexAt(file, node.name[0]) + 1 : skipModifiers(tokens, indexAt(file, node.start));
  if (tokens[at]?.value === '<') for (const end = closingOf(tokens, at++); at < end; at++) {
    while (tokens[at].value === '@') at += 2; const name = tokens[at].value; let bound; at++;
    if (tokens[at]?.value === 'extends') { const from = at + 1; for (at = from; at < end && tokens[at].value !== ',' && tokens[at].value !== '&'; at++) if (tokens[at].value === '<') at = closingOf(tokens, at); bound = [tokens[from].start, tokens[at - 1].end]; while (at < end && tokens[at].value !== ',') { if (tokens[at].value === '<') at = closingOf(tokens, at); at++; } }
    list.push({ name, bound, id: `${file.uri}:${node.start} ${name}` });
  }
  ownVariables.set(node, list); return list;
}

/**
 * What the name at a place declares: {kind, file, offset, node, range, init, …}. range: the place of its type; none for "var", for the
 * parameters of most lambdas and for constants of an enum.
 */
function declared(file, offset) {
  const { tokens } = file, index = indexAt(file, offset); if (index === undefined) return undefined;
  const around = partsAround(file.parts, offset), base = { file, offset, name: tokens[index].value }, of = (kind, more, range = typeBefore(tokens, index)) => {
    const isOpen = range && file.text.slice(...range) === 'var', dims = range && tokens[index + 1]?.value === '[' && tokens[index + 2]?.value === ']';
    return { ...base, kind, ...more, ...range && !isOpen ? { range } : {}, ...isOpen ? { isOpen } : {}, ...dims ? { dims } : {} };
  };
  // "= value" behind the name.
  const valueIn = container => { let at = index + 1; while (tokens[at]?.value === '[') at += 2; return tokens[at]?.value === '=' ? childAt(file, container, tokens[at + 1].start) : undefined; };
  const shared = start => { const from = skipModifiers(tokens, indexAt(file, start)); return [tokens[from].start, tokens[behindType(tokens, from) - 1].end]; };
  const method = around.find(node => node.type === 'method' && node.name?.[0] === offset); if (method) return method.isConstructor ? { ...base, kind: 'constructor', node: method } : of('method', { node: method });
  const holder = around.find(node => node.type === 'method' && node.parameters.some(item => item.name?.[0] === offset)); if (holder) return of('parameter', { node: holder, index: holder.parameters.findIndex(item => item.name?.[0] === offset) });
  if (around.some(node => node.type === 'constant' && node.name[0] === offset)) return { ...base, kind: 'constant', node: around.find(node => node.type === 'constant') };
  const field = around.find(node => node.type === 'field' && node.names.some(range => range[0] === offset)); if (field) return of('field', { node: field, init: valueIn(field) }, shared(field.start));
  const record = around[0]?.type === 'type' && around[0].word === 'record' && offset < around[0].body.start ? around[0] : undefined; if (record) return record.name[0] === offset ? undefined : of('component', { node: record });
  const lambda = around.find(node => node.type === 'lambda' && offset < node.body?.start); if (lambda) {
    const list = lambdaNames(file, lambda), at = list.findIndex(item => item.start === offset); if (at < 0) return undefined; return list[at].range ? of('lambda', { node: lambda, index: at }, list[at].range) : { ...base, kind: 'lambda', node: lambda, index: at };
  }
  // "a > b" may look like a type and its name.
  if (around.some(node => node.type === 'value' && node.start === offset && node.end === tokens[index].end)) return undefined;
  if (tokens[index - 1]?.value === ',' || ['=', ';', ','].includes(tokens[index + 1]?.value) || tokens[index + 1]?.value === '[') {
    const line = around.find(node => node.type === 'declaration'); if (line) return of('local', { node: line, init: valueIn(line) }, shared(line.start));
    const loop = around.find(node => node.type === 'for'); if (loop && loop.init && offset < loop.init[1] && loop.init[0] <= offset) return of('local', { node: loop, init: valueIn(loop) }, shared(loop.init[0]));
    const attempt = around.find(node => node.type === 'try'), resource = attempt?.resources.find(([start, end]) => start <= offset && offset < end); if (resource) return of('resource', { node: attempt, init: valueIn(attempt) }, shared(resource[0]));
  }
  const loop = around.find(node => node.type === 'for'); if (loop && tokens[index + 1]?.value === ':') return of('each', { node: loop, init: childAt(file, loop, tokens[index + 2].start) });
  return of('pattern', { node: around[0] });
}
/** The parameters of a lambda: {start, range}. */
function lambdaNames(file, lambda) {
  const { tokens } = file, from = indexAt(file, lambda.start); if (tokens[from].value !== '(') return [{ start: tokens[from].start }]; const end = closingOf(tokens, from), list = [];
  for (let at = from + 1; at < end; at++) { const { value } = tokens[at]; if (value === '<') { at = closingOf(tokens, at); continue; } if (isWord(value) && [',', ')', '['].includes(tokens[at + 1]?.value) && tokens[at - 1].value !== '[') { const range = typeBefore(tokens, at); list.push({ start: tokens[at].start, ...range && file.text.slice(...range) !== 'var' ? { range } : {} }); } }
  return list;
}
/**
 * The written types of a file that can be changed: {range, owners}. An owner is {kind: 'declaration', offset} or {kind: 'expression', node},
 * a cast, an object or an array that is made, or "instanceof". "int a, b;" has two of them.
 */
function typedPlaces(file) {
  const tree = treeOf(file); if (tree.places) return tree.places; const { tokens } = file, list = [], add = (range, owner) => { if (!range) return; const known = list.find(item => item.range[0] === range[0] && item.range[1] === range[1]); if (known) known.owners.push(owner); else list.push({ range, owners: [owner] }); };
  const names = new Set(M.localPlaces(file, 0, file.text.length).map(item => item.start)); for (const node of file.parts) for (const range of node.type === 'field' ? node.names : node.type === 'method' && node.name ? [node.name, ...node.parameters.map(item => item.name).filter(Boolean)] : []) names.add(range[0]);
  for (const offset of names) { const item = declared(file, offset); if (item?.range) add(item.range, { kind: 'declaration', file, offset }); }
  for (const node of file.parts) {
    const from = indexAt(file, node.start), owner = { kind: 'expression', file, node };
    if (node.type === 'cast') add([tokens[from + 1].start, tokens[closingOf(tokens, from) - 1].end], owner);
    else if (node.type === 'creation') add(node.name, owner);
    else if (node.type === 'new-array') { let at = from + 1; while (tokens[at].value !== '[') at++; add([tokens[from + 1].start, tokens[at - 1].end], owner); }
    else if (node.type === 'instanceof') { const word = tokens.findIndex((token, at) => at > from && token.value === 'instanceof' && token.start >= (childrenOf(file, node)[0]?.end ?? node.start)), start = skipModifiers(tokens, word + 1), end = behindType(tokens, start); add([tokens[start].start, tokens[end - 1].end], owner); }
  }
  return tree.places = list;
}

/** What is done with the value of an expression: {kind, node, …}, where node is the part around it. */
function roleOf(file, node) {
  const around = node.parent, { tokens } = file, first = indexAt(file, node.start), last = indexOfEnd(file, node.end), before = tokens[first - 1]?.value, after = tokens[last + 1]?.value; if (!around) return { kind: 'other' };
  const of = (kind, more) => ({ kind, node: around, ...more }), initializer = () => { let at = first - 2; while (tokens[at]?.value === ']') at -= 2; return of('initializer', { offset: tokens[at].start }); };
  switch (around.type) {
    case 'value':
      if (around.start === node.start) { if (after === '[') return of('indexed'); if (after === '::') return of('reference'); if (after === '.') return of('member', { name: tokens[indexOfEnd(file, around.end)].start }); }
      if (before === '(' && after === ')') return of('same'); return before === '[' ? of('index') : of('other');
    case 'call': return node.end <= around.name[1] ? of('member', { name: tokens[indexOfEnd(file, around.name[1])].start, isCall: true }) : of('argument', { index: around.args.indexOf(node) });
    case 'creation': return around.args.includes(node) ? of('argument', { index: around.args.indexOf(node) }) : of('other');
    case 'new-array': return before === '[' ? of('index') : of('other');
    case 'array': return of('element'); case 'lambda': return of('result'); case 'chain': return of('operand');
    case 'assignment': return around.start === node.start && around.value !== node ? of('target', { sign: after }) : of('assigned', { sign: before, other: childrenOf(file, around).find(item => item !== node) });
    case 'ternary': return around.condition === node ? of('condition') : of('branch'); case 'unary': return of('unary', { sign: before === '++' || before === '--' || ['+', '-', '!', '~'].includes(before) ? before : after });
    case 'cast': return of('cast'); case 'instanceof': return of('tested'); case 'declaration': case 'field': return initializer();
    case 'for': return before === '=' ? initializer() : before === ':' && around.init === undefined ? of('each', { offset: tokens[first - 2].start }) : after === ';' && around.init?.[0] !== node.start ? of('condition') : of('statement');
    case 'try': return before === '=' ? initializer() : of('statement'); case 'return': return of('returned'); case 'throw': return of('thrown'); case 'if': case 'while': case 'do': return of('condition');
    case 'assert': return before === ':' ? of('statement') : of('condition'); case 'switch': return of('selector'); case 'yield': return of('branch', { node: partsAround(file.parts, node.start).find(item => item.type === 'switch' && item.isExpression && item !== node) ?? around });
    case 'case': return around.parent?.isExpression ? of('branch', { node: around.parent }) : of('statement');
    case 'constant': return of('argument', { index: argumentsOf(file, around).indexOf(node) });
    case 'expression': case 'synchronized': return of('statement'); default: return of('other');
  }
}
/** The values of a call, of an object that is made and of a constant of an enum. */
const argumentsOf = (file, node) => node.args ?? childrenOf(file, node).filter(item => item.type !== 'class-body');
/** The expression that a name ends: "a.b" for the b of "a.b.c()". */
function expressionAt(file, offset) {
  const index = indexAt(file, offset); if (index === undefined) return undefined; const { end } = file.tokens[index];
  return partsAround(file.parts, offset).find(node => node.type === 'call' && node.name[1] === end || node.type === 'value' && node.end === end || node.type === 'creation' && node.name[0] <= offset && offset < node.name[1]);
}
/** The values that a lambda or a method gives back. */
const answersOf = (file, node) => node.body?.type !== 'block' ? node.type === 'lambda' && node.body ? [node.body] : [] : file.parts.filter(item => item.type === 'return' && item.value && item.start >= node.body.start && item.end <= node.body.end && bodyAround(file, item) === node).map(item => item.value);
const bodyAround = (file, node) => { let around = node.parent; while (around && !['lambda', 'method', 'initializer', 'class-body'].includes(around.type)) around = around.parent; return around; };
/** The values of a switch that is an expression. */
const branchesOf = (file, node) => node.cases.flatMap(item => item.arrow && !item.isStatement ? [item.body] : file.parts.filter(one => one.type === 'yield' && one.value && one.start >= item.start && one.end <= item.end && partsAround(file.parts, one.start).find(around => around.type === 'switch' && around.isExpression) === node).map(one => one.value));

const typesOf = file => file.parts.filter(node => node.type === 'type' && node.body).map(node => M.classIn(file, node.name[0]));

// ----- The types

function createTypeFlow(world) {
  const named = new Map(), sought = new Map(), classes = new Map(), written = new Map(), meanings = new Map();
  const define = (file, offset) => { const key = `${file.uri}:${offset}`; if (!meanings.has(key)) meanings.set(key, Promise.resolve(world.define(file, offset)).then(found => found?.isUnsure ? maker(found, file, offset) : found).catch(() => undefined)); return meanings.get(key); };
  /** "new HashMap<>(other)" of which only the file is known. */
  const maker = (found, file, offset) => { const word = file.tokens.find(token => token.start === offset)?.value, own = typesOf(found.file).find(item => item.name === word); return own ? { ...found, own, isMaker: true } : found; };
  const classNamed = name => { if (!classes.has(name)) classes.set(name, Promise.resolve(world.classNamed(name)).catch(() => undefined)); return classes.get(name); };
  const ownOf = async type => type?.kind === 'class' ? type.own ?? await classNamed(type.name) : undefined;

  /** The variable that a name means as a type, if it means one. */
  function variableAt(file, offset, name) {
    for (const node of partsAround(file.parts, offset)) if (['type', 'method'].includes(node.type)) { const found = variablesOf(file, node).find(item => item.name === name); if (found) return { kind: 'variable', name, id: found.id, file_: file, bound: found.bound }; }
    return undefined;
  }
  async function boundOf(type) { return type.bound ? await typeIn(type.file_, ...type.bound) : classType(OBJECT); }
  /** The class type that a name means. Names of one file mean the same wherever they stand. */
  async function nameIn(file, token, text) {
    const variable = variableAt(file, token.start, token.value); if (variable && text === token.value) return variable;
    const key = `${file.uri} ${text}`; if (!named.has(key) && !world.isOwn(file)) { const own = await classFrom(text, file, token.start); if (own) return { kind: 'class', name: own.fullName, own }; }
    if (!named.has(key)) named.set(key, define(file, token.start).then(found => found?.isType || found?.isMaker || found?.member?.kind === 'constructor' ? { kind: 'class', name: found.own.fullName, own: found.own } : undefined));
    const found = await named.get(key); if (!found) named.delete(key); return found ?? UNKNOWN;
  }
  /** The type that is written at a place of a file. owner: what it belongs to, when it can be changed. */
  async function typeIn(file, start, end, owner) {
    const key = `${file.uri}:${start}-${end} ${owner ? 1 : 0}`; if (written.has(key)) return written.get(key);
    const from = indexAt(file, start); if (from === undefined) return undefined; const { tokens } = file; let at = from; const isIn = () => tokens[at] && tokens[at].end <= end;
    const placed = (type, range) => owner && world.isOwn(file) ? { ...type, file, range, key: keyOf(file, range), owner } : type;
    const one = async () => {
      at = skipModifiers(tokens, at); const first = tokens[at]; if (!isIn()) return UNKNOWN; let type;
      if (first.value === '?') { at++; const word = isIn() ? tokens[at].value : ''; if (!['extends', 'super'].includes(word)) return { kind: 'wild' }; at++; return { kind: 'wild', [word]: await one() }; }
      if (PRIMITIVES.has(first.value)) { at++; type = placed(primitive(first.value), [first.start, first.end]); } else {
        let last, args; for (;;) { last = tokens[at++]; args = undefined; if (isIn() && tokens[at].value === '<') { args = []; at++; while (isIn() && tokens[at].value !== '>') { args.push(await one()); while (isIn() && tokens[at].value === '&') { at++; await one(); } if (tokens[at]?.value === ',') at++; else if (tokens[at]?.value !== '>') break; } at++; } if (isIn() && tokens[at].value === '.' && isWord(tokens[at + 1]?.value)) { at++; continue; } break; }
        const name = tokens.slice(from + (tokens.indexOf(first) - from), tokens.indexOf(last) + 1).map(token => token.value).join('').replace(/<.*>(?=\.)/gu, ''); type = placed({ ...await nameIn(file, last, name), ...args ? args.length ? { args } : { isDiamond: true } : {} }, [first.start, tokens[at - 1].end]);
      }
      while (isIn() && (tokens[at].value === '[' && tokens[at + 1]?.value === ']' || tokens[at].value === '...')) { at += tokens[at].value === '[' ? 2 : 1; type = placed({ kind: 'array', of: type }, [first.start, tokens[at - 1].end]); }
      return type;
    };
    const type = await one(); written.set(key, type); return type;
  }
  /** A class with its own variables as arguments. */
  const itself = own => ({ kind: 'class', name: own.fullName, own, ...variablesOf(own.file, own.node).length ? { args: variablesOf(own.file, own.node).map(item => ({ kind: 'variable', name: item.name, id: item.id, file_: own.file, bound: item.bound })) } : {} });
  const mapFor = (own, type) => { const list = variablesOf(own.file, own.node); return list.length ? new Map(list.map((item, index) => [item.id, type.args?.[index] ?? UNKNOWN])) : undefined; };
  async function parentsOf(type) {
    const own = await ownOf(type); if (!own) return undefined; const list = [], map = mapFor(own, type);
    for (const item of [...own.head.extends?.items ?? [], ...own.head.implements?.items ?? []]) { const parent = await typeIn(own.file, item.start, item.end); if (parent?.kind === 'class') list.push(filled(parent, map)); }
    if (own.kind === 'enum') list.push(classType('java.lang.Enum', [type])); if (own.kind === 'record') list.push(classType('java.lang.Record')); return list;
  }
  /** A type as one of the classes above it: ArrayList<String> as Collection<String>. */
  async function asSuper(type, name, known = new Set()) {
    if (type?.kind === 'variable') return asSuper(await boundOf(type), name, known); if (type?.kind === 'wild') return asSuper(upper(type), name, known); if (type?.kind !== 'class' || known.has(type.name)) return undefined;
    if (type.name === name) return type; if (name === OBJECT) return classType(OBJECT); known.add(type.name);
    for (const parent of await parentsOf(type) ?? []) { const found = await asSuper(parent, name, known); if (found) return found; } return undefined;
  }
  /** Whether an argument of a type stands for another one: "? extends Number" for Integer. */
  async function holds(value, target) {
    if (!value || !target || value.kind === 'unknown' || target.kind === 'unknown') return true; if (target.kind !== 'wild') return same(value, target);
    if (target.extends) return assignable(upper(value), target.extends); return target.super ? value.kind === 'wild' ? !!value.super && assignable(target.super, value.super) : assignable(target.super, value) : true;
  }
  /** Whether a value can be given to a variable. isConstant: a number that is written there. */
  async function assignable(value, target, { isConstant = false, isStrict = false } = {}) {
    if (!value || !target || value.kind === 'unknown' || target.kind === 'unknown') return true; if (isPrimitive(value) && value.name === 'void' || isPrimitive(target) && target.name === 'void') return same(value, target);
    if (value.kind === 'null') return !isPrimitive(target); if (value.kind === 'wild') return assignable(upper(value), target); if (target.kind === 'wild') return !!target.super && assignable(value, target.super);
    if (isPrimitive(target)) { if (isStrict && !isPrimitive(value)) return false; const name = unboxed(value.kind === 'variable' ? await boundOf(value) : value); return name === target.name || !!WIDER[name]?.includes(target.name) || isConstant && name === 'int' && ['byte', 'short', 'char'].includes(target.name); }
    if (isPrimitive(value)) { if (isStrict) return false; return isConstant && value.name === 'int' && ['java.lang.Byte', 'java.lang.Short', 'java.lang.Character'].includes(target.name) || assignable(boxed(value), target); }
    if (target.kind === 'class' && target.name === OBJECT) return true; if (value.kind === 'array') return target.kind === 'array' ? isPrimitive(value.of) || isPrimitive(target.of) ? same(value.of, target.of) : assignable(value.of, target.of) : ['java.lang.Cloneable', 'java.io.Serializable'].includes(target.name);
    if (target.kind === 'variable') return value.kind === 'variable' && (value.id === target.id || assignable(await boundOf(value), target)); if (target.kind !== 'class') return false;
    const found = await asSuper(value, target.name); if (!found) return false; if (!found.args || !target.args) return true;
    for (const [index, item] of target.args.entries()) if (!await holds(found.args[index], item)) return false; return true;
  }
  /** Whether one object can be of both types. */
  async function canBeSame(a, b) {
    if (!isReference(a) || !isReference(b) || a.kind !== 'class' || b.kind !== 'class') return true; const [first, second] = [bare({ ...a, args: undefined }), bare({ ...b, args: undefined })];
    if (await assignable(first, second) || await assignable(second, first)) return true; const list = [await ownOf(a), await ownOf(b)]; if (list.some(item => !item)) return true;
    const isFinal = own => own.modifiers.includes('final') || ['record', 'enum'].includes(own.kind); return list.some(own => own.isInterface) && !list.some(isFinal);
  }

  // ----- Names, values and calls

  /** The type of a declaration as a view has it. */
  async function declaredType(item, view = NONE) {
    if (!item) return undefined;
    if (item.kind === 'constant') return itself(hereOf(item.file, item.offset)); if (item.range) { const type = seen(await typeIn(item.file, ...item.range, { kind: 'declaration', file: item.file, offset: item.offset }), view); return item.dims ? { kind: 'array', of: type } : type; }
    if (item.kind === 'each') return elementOf(await typeOf(item.file, item.init, view)); if (item.isOpen && item.init) return upper(bare(await typeOf(item.file, item.init, view)));
    if (item.kind === 'lambda') { const target = await targetOf(item.file, item.node, view), shape = target && await functional(target, view); return upper(lower(shape?.parameters[item.index])); }
    return undefined;
  }
  /** What a loop takes out of a value. */
  async function elementOf(type) { if (type?.kind === 'array') return type.of; const found = await asSuper(type, 'java.lang.Iterable'); return found ? found.args ? upper(found.args[0]) : classType(OBJECT) : undefined; }
  /** The only open method of an interface: {parameters, result}. */
  async function functional(type_, view = NONE, known = new Set()) {
    // "Function<? super T, ? extends R>" takes a T and gives an R.
    const type = type_?.args ? { ...type_, args: type_.args.map(item => item.kind === 'wild' ? item.extends ?? item.super ?? classType(OBJECT) : item) } : type_;
    const own = await ownOf(type); if (!own?.isInterface || known.has(own.fullName)) return undefined; known.add(own.fullName); const map = mapFor(own, type), list = own.members.filter(item => item.kind === 'method' && item.isAbstract && !item.isStatic && !/^(?:equals|hashCode|toString)$/u.test(item.name) && !item.modifiers.includes('default'));
    if (list.length > 1) return undefined; if (!list.length) { for (const parent of await parentsOf(type)) { const found = await functional(parent, view, known); if (found) return found; } return undefined; }
    return { own, member: list[0], parameters: (await parameterTypes(own, list[0], view)).map(item => filled(item, map)), result: filled(await resultOf(own, list[0], view), map) };
  }
  const parameterTypes = (own, member, view) => Promise.all(member.parameters.map(async item => item.name ? declaredType(declared(own.file, item.name[0]), view) : UNKNOWN)), resultOf = (own, member, view) => declaredType(declared(own.file, member.nameAt[0]), view);

  async function typeOf(file, node, view = NONE) {
    if (!node) return undefined; const { tokens } = file, first = indexAt(file, node.start), last = indexOfEnd(file, node.end), inside = childrenOf(file, node), word = tokens[last]?.value, owner = { kind: 'expression', file, node };
    switch (node.type) {
      case 'call': { const use = await called(file, node, view); return use && upper(use.result); }
      case 'creation': { const type = seen(await typeIn(file, ...node.name, owner), view); return type && { ...bare(type), ...type.isDiamond ? { args: undefined, isDiamond: true } : {} }; }
      case 'new-array': { let at = first + 1; while (tokens[at].value !== '[') at++; let type = seen(await typeIn(file, tokens[first + 1].start, tokens[at - 1].end, owner), view); for (; tokens[at]?.value === '[' && at <= last; at = closingOf(tokens, at) + 1) type = { kind: 'array', of: type }; return type; }
      case 'assignment': return typeOf(file, inside[0], view); case 'instanceof': return primitive('boolean'); case 'cast': return bare(seen(await typeIn(file, tokens[first + 1].start, tokens[closingOf(tokens, first) - 1].end, owner), view));
      case 'unary': { const sign = ['+', '-', '++', '--', '!', '~'].includes(tokens[first].value) ? tokens[first].value : word, type = await typeOf(file, inside[0], view), name = unboxed(type); if (sign === '!') return primitive('boolean'); return !isNumber(name) ? undefined : ['++', '--'].includes(sign) ? bare(type) : promoted(name, name); }
      case 'chain': return chained(file, node, view); case 'ternary': return joined(file, [node.then, node.otherwise], view); case 'switch': return node.isExpression ? joined(file, branchesOf(file, node), view) : undefined;
      case 'value': break; default: return undefined;
    }
    if (word === ')' && tokens[first].value === '(') return typeOf(file, inside[0], view); if (word === ']') { const type = await typeOf(file, inside[0], view); return type?.kind === 'array' ? type.of : undefined; }
    if (tokens[last - 1]?.value === '::' || word === 'new') return undefined; if (word === 'class') return classType('java.lang.Class', [UNKNOWN]);
    if (first === last) { if (/^["]/u.test(word)) return classType(STRING); if (word.startsWith("'")) return primitive('char'); if (/^\.?\d/u.test(word)) return primitive(/^0x/iu.test(word) ? /l$/iu.test(word) ? 'long' : 'int' : /l$/iu.test(word) ? 'long' : /f$/iu.test(word) ? 'float' : /[.ed]/iu.test(word) ? 'double' : 'int'); if (['true', 'false'].includes(word)) return primitive('boolean'); if (word === 'null') return { kind: 'null' }; }
    if (word === 'this') { if (first === last) return selfOf(file, node.start); const own = (await define(file, tokens[last - 2].start))?.own; return own && itself(own); } if (word === 'super') return (await parentsOf(itself(hereOf(file, node.start))))?.[0] ?? classType(OBJECT);
    const meaning = await define(file, tokens[last].start), before = inside[0]?.start === node.start ? inside[0] : undefined;
    if (before && !await isTypeName(file, before)) {
      const type = await typeOf(file, before, view); if (type?.kind === 'array') return word === 'length' ? primitive('int') : undefined; const old = await typeOf(file, before); if (!type) return undefined;
      if (type.name === old?.name && meaning?.member) { const found = await asSuper(type, meaning.own.fullName); return filled(await declaredType(declared(meaning.file, meaning.offset), view), found && mapFor(meaning.own, found)); }
      for (const item of await membersOf(type, word, 'field')) return filled(await declaredType(declared(item.own.file, item.member.nameAt[0]), view), item.map); return undefined;
    }
    if (!meaning || meaning.isType) return undefined; const item = declared(meaning.file, meaning.offset), type = await declaredType(item, view); if (!item || item.kind !== 'field' || item.file === file) return type;
    const found = variablesOf(meaning.own.file, meaning.own.node).length ? await asSuper(itself(hereOf(file, node.start)), meaning.own.fullName) : undefined; return found ? filled(type, mapFor(meaning.own, found)) : type;
  }
  const hereOf = (file, offset) => M.classIn(file, offset);
  /** The type of the object that the code at a place belongs to, also in an anonymous class. */
  const selfOf = async (file, offset) => { const body = partsAround(file.parts, offset).find(node => node.type === 'class-body'); return body?.parent?.type === 'creation' ? typeOf(file, body.parent) : itself(hereOf(file, offset)); };
  async function isTypeName(file, node) { if (node.type !== 'value') return false; const token = file.tokens[indexOfEnd(file, node.end)]; return isWord(token.value) && !['this', 'super', 'class'].includes(token.value) && (await define(file, token.start))?.isType === true; }
  async function chained(file, node, view) {
    const { tokens } = file; let type = await typeOf(file, node.operands[0], view);
    for (const [index, operand] of node.operands.entries()) { if (!index) continue; const sign = tokens.slice(indexOfEnd(file, node.operands[index - 1].end) + 1, indexAt(file, operand.start)).map(token => token.value).join(''), right = await typeOf(file, operand, view), can = await canBeSame(type, right); type = operated(sign, type, right, () => can); if (!type) return undefined; }
    return type;
  }
  async function joined(file, nodes, view) {
    const list = []; for (const node of nodes) { const type = await typeOf(file, node, view); if (!type) return undefined; if (type.kind !== 'null') list.push(type); } const [one, ...others] = list; if (!one) return { kind: 'null' }; if (others.every(item => same(item, one))) return others.length ? bare(one) : one;
    if (list.every(item => isNumber(unboxed(item)))) return bare(list.reduce((a, b) => unboxed(a) === unboxed(b) ? primitive(unboxed(a)) : promoted(unboxed(a), unboxed(b))));
    for (const item of list) { let isAll = true; for (const other of list) if (!await assignable(other, item)) isAll = false; if (isAll) return bare(item); } return undefined;
  }
  /** The members of a class and of those above it with a name, near ones first: {own, member, map}. */
  async function membersOf(type, name, kind, known = new Set()) {
    if (type?.kind === 'variable') return membersOf(await boundOf(type), name, kind, known); if (type?.kind === 'wild') return membersOf(upper(type), name, kind, known); if (type?.kind !== 'class' || known.has(type.name)) return []; known.add(type.name);
    const own = await ownOf(type); if (!own) return []; const map = mapFor(own, type), list = own.members.filter(item => item.kind === kind && item.name === name).map(member => ({ own, member, map }));
    for (const parent of await parentsOf(type) ?? []) list.push(...await membersOf(parent, name, kind, known)); if (known.size && type.name !== OBJECT && !known.has(OBJECT)) list.push(...await membersOf(classType(OBJECT), name, kind, known)); return list;
  }
  const isFunction = (file, node) => node.type === 'lambda' || node.type === 'value' && file.tokens[indexOfEnd(file, node.end) - 1]?.value === '::';
  /** The type that the parameter for an argument has. */
  function wanted(types, member, index, count, values) {
    const last = types.length - 1, isOpen = /\.\.\.$/u.test(member.parameters.at(-1)?.type ?? ''); if (!isOpen || index < last) return types[index];
    return count === types.length && (!values?.[index] || ['array', 'null'].includes(values[index].kind)) ? types[last] : types[last]?.of;
  }
  const takes = (member, count) => /\.\.\.$/u.test(member.parameters.at(-1)?.type ?? '') ? count >= member.parameters.length - 1 : count === member.parameters.length;
  /** Whether a method takes values of these types. */
  async function applies({ own, member, map }, file, args, values, isStrict) {
    const types = (await parameterTypes(own, member)).map(item => filled(filled(item, map), new Map(variablesOf(own.file, member.node).map(one => [one.id, UNKNOWN]))));
    for (const [index, node] of args.entries()) { const target = wanted(types, member, index, args.length, values); if (isFunction(file, node)) { if (!target || target.kind === 'unknown' || target.kind === 'variable') continue; const shape = await functional(target); if (!shape || node.type === 'lambda' && lambdaNames(file, node).length !== shape.parameters.length) return false; continue; } if (!await assignable(values[index], target, { isConstant: false, isStrict })) return false; }
    return true;
  }
  /** Of several methods the one that takes these values. first: the one to keep when it still does. */
  async function best(list, file, args, values, first) {
    for (const isStrict of [true, false]) { if (first && await applies(first, file, args, values, isStrict)) return first; const fits = []; for (const item of list) if (await applies(item, file, args, values, isStrict)) fits.push(item); if (fits.length) return closest(fits, args.length); }
    return first ?? (list.length === 1 ? list[0] : undefined);
  }
  /** The methods that a name can mean of which only the file is known. The parameters of the right one name a type variable: all others are found. */
  async function unsure(meaning, word, count, receiver) {
    const list = [], open = [], isMaker = meaning.isMaker || word === 'super' || word === 'this';
    for (const own of isMaker ? [meaning.own] : typesOf(meaning.file)) for (const member of own.members) {
      if (isMaker ? member.kind !== 'constructor' : member.kind !== 'method' || member.name !== word) continue; if (count !== undefined && !takes(member, count)) continue;
      const above = receiver && !member.isStatic && !isMaker ? await asSuper(receiver, own.fullName) : undefined; if (receiver && !member.isStatic && !isMaker && !above) continue;
      const item = { own, member, map: above ? mapFor(own, above) : new Map(variablesOf(own.file, own.node).map(one => [one.id, UNKNOWN])) }; list.push(item); if ((await parameterTypes(own, member)).some(hasVariable)) open.push(item);
    }
    return open.length ? open : list;
  }
  /**
   * The method or the constructor that a call means in a view, and what it takes and gives: {own, member, parameters, result}. isEarly: before
   * the lambdas among the values are read, to find the types of their parameters.
   */
  async function called(file, node, view = NONE, { isEarly = false } = {}) {
    if (node.type === 'constant') { const own = hereOf(file, node.start), args = argumentsOf(file, node), list = own.members.filter(item => item.kind === 'constructor' && takes(item, args.length)); if (list.length !== 1) return undefined; const types = await parameterTypes(own, list[0], view); return { own, member: list[0], values: [], parameters: args.map((_, index) => wanted(types, list[0], index, args.length)), result: itself(own) }; }
    const isNew = node.type === 'creation', nameAt = isNew ? undefined : file.tokens[indexOfEnd(file, node.name[1])], { args } = node, meaning = await define(file, isNew ? lastName(file, node.name) : nameAt.start); if (!meaning) return undefined;
    const before = isNew ? undefined : childrenOf(file, node).find(item => item.start === node.start && item.end <= nameAt.start), isStatic = before && await isTypeName(file, before), type = isNew ? await typeOf(file, node, view) : before && !isStatic ? await typeOf(file, before, view) : undefined;
    if (before && !isStatic && !type) return undefined; const values = []; for (const item of args) values.push(isFunction(file, item) ? undefined : await typeOf(file, item, view));
    const old = []; if (view.size) for (const item of args) old.push(isFunction(file, item) ? undefined : await typeOf(file, item)); const oldType = before && !isStatic && view.size ? await typeOf(file, before) : undefined;
    let own = meaning.own, { member } = meaning; if (meaning.isUnsure) { const word = isNew ? undefined : nameAt.value, from = isNew ? undefined : before ? isStatic ? undefined : oldType ?? type : itself(hereOf(file, node.start)); let list = await unsure(meaning, word, args.length, from); if (!list.length && !before && !isNew) list = await unsure(meaning, word, args.length); const found = await best(list, file, args, view.size ? old : values); if (!found) return undefined; ({ own, member } = found); }
    if (isNew && member?.kind !== 'constructor') { const list = own.members.filter(item => item.kind === 'constructor' && takes(item, args.length)); if (!list.length) return args.length ? undefined : { own, parameters: [], result: type, values }; member = (await best(list.map(item => ({ own, member: item, map: mapFor(own, type ?? itself(own)) })), file, args, view.size ? old : values))?.member ?? list[0]; } if (!member || !['method', 'constructor'].includes(member.kind)) return undefined;
    const isMoved = oldType && (oldType.name !== type.name || oldType.kind !== type.kind), isChanged = view.size && values.some((item, index) => !same(item, old[index])); if (type?.kind === 'array') return member.name === 'clone' ? { own, member, parameters: [], result: type, values } : undefined;
    const receiver = type && !isNew ? type : !before && !isNew && !member.isStatic ? itself(hereOf(file, node.start)) : undefined, above = receiver && await asSuper(receiver, own.fullName); let map = isNew ? type.args || type.isDiamond ? mapFor(own, type) : undefined : above && mapFor(own, above), chosen = { own, member, map };
    if (isMoved || isChanged) {
      const signature = item => item.member.parameters.map(one => M.simpleName(one.type)).join(), all = isNew || member.kind === 'constructor' ? own.members.filter(item => item.kind === 'constructor').map(item => ({ own, member: item, map })) : await membersOf(isMoved ? type : receiver ?? itself(own), member.name, 'method'), list = all.filter(item => takes(item.member, args.length)), twin = isMoved ? list.find(item => signature(item) === signature(chosen)) : chosen;
      chosen = await best(list, file, args, values, twin); if (!chosen) return undefined; ({ own, member, map } = chosen);
    }
    const types = (await parameterTypes(own, member)).map(item => filled(seen(item, view), map)), free = variablesOf(own.file, member.node), bound = new Map();
    if (free.length) {
      const isFree = new Set(free.map(item => item.id)); for (const [index] of args.entries()) if (values[index]) await infer(wanted(types, member, index, args.length, values), values[index], isFree, bound);
      if (!isEarly) for (const [index, item] of args.entries()) if (item.type === 'lambda') { const shape = await functional(filled(wanted(types, member, index, args.length), bound), view); if (!shape) continue; const gives = []; for (const value of answersOf(file, item)) gives.push(await typeOf(file, value, view)); if (gives.length && gives.every(one => one && same(one, gives[0]))) await infer(shape.result, gives[0], isFree, bound); } else if (item.type === 'value' && isFunction(file, item)) { const shape = await functional(filled(wanted(types, member, index, args.length), bound), view), gives = shape && await givenBy(file, item, view, shape); if (gives) await infer(shape.result, gives, isFree, bound); }
    }
    const rest = new Map(free.map(item => [item.id, bound.get(item.id) ?? UNKNOWN])), result = isNew ? type : member.kind === 'constructor' ? primitive('void') : member.name === 'getClass' && own.fullName === OBJECT ? classType('java.lang.Class', [UNKNOWN]) : filled(filled(seen(await resultOf(own, member), view), map), rest);
    return { own, member, map, values, parameters: args.map((_, index) => filled(wanted(types, member, index, args.length, values), isEarly ? bound : rest)), result };
  }
  /** The method behind a "::". */
  async function referred(file, node, shape) {
    const before = childrenOf(file, node)[0], word = file.tokens[indexOfEnd(file, node.end)], meaning = await define(file, word.start); if (!meaning?.isUnsure) return meaning; const isType = await isTypeName(file, before), count = shape.parameters.length, list = await unsure(meaning, word.value, undefined, isType ? undefined : await typeOf(file, before));
    const found = list.find(({ member }) => takes(member, isType && !member.isStatic ? count - 1 : count)); return found && { file: found.own.file, offset: found.member.nameAt[0], own: found.own, member: found.member };
  }
  /** What the method behind a "::" gives. */
  async function givenBy(file, node, view, shape, chosen) {
    const before = childrenOf(file, node)[0], word = file.tokens[indexOfEnd(file, node.end)]; if (!before) return undefined; if (word.value === 'new') { const meaning = await define(file, file.tokens[indexOfEnd(file, before.end)].start); return meaning?.isType ? bare({ ...itself(meaning.own), args: undefined }) : undefined; }
    const meaning = chosen ?? await referred(file, node, shape); if (meaning?.member?.kind !== 'method') return undefined; const { own, member } = meaning, isType = await isTypeName(file, before), receiver = member.isStatic ? undefined : isType ? upper(lower(shape.parameters[0])) : await typeOf(file, before, view), above = receiver && await asSuper(receiver, own.fullName), result = filled(await resultOf(own, member, view), above && mapFor(own, above));
    return filled(result, new Map(variablesOf(own.file, member.node).map(item => [item.id, UNKNOWN])));
  }
  const lastName = (file, [start, end]) => { let at = indexAt(file, start); for (let next = at; file.tokens[next]?.end <= end; next++) { if (file.tokens[next].value === '<') break; if (isWord(file.tokens[next].value)) at = next; } return file.tokens[at].start; };
  /** Of several methods the one whose parameters all the others would take as well. */
  async function closest(list, count) {
    if (list.length < 2) return list[0]; const types = []; for (const item of list) types.push((await parameterTypes(item.own, item.member)).map(one => filled(one, item.map)));
    for (const [index, item] of list.entries()) { let isBest = true; for (const [other, all] of types.entries()) for (let at = 0; at < count && isBest; at++) if (other !== index && !await assignable(wanted(types[index], item.member, at, count), wanted(all, list[other].member, at, count), { isStrict: true })) isBest = false; if (isBest) return item; } return list[0];
  }
  /** Finds what the variables of a method stand for. */
  async function infer(target, value, free, bound) {
    if (!target || !value || ['unknown', 'null'].includes(value.kind)) return;
    if (target.kind === 'variable' && free.has(target.id)) { const next = bare(boxed(value)), old = bound.get(target.id); if (!old || !same(old, next) && await assignable(old, next)) bound.set(target.id, next); return; }
    if (target.kind === 'wild') return infer(target.extends ?? target.super, upper(value), free, bound); if (target.kind === 'array') return value.kind === 'array' ? infer(target.of, value.of, free, bound) : undefined; if (target.kind !== 'class' || !target.args) return;
    const found = await asSuper(boxed(value), target.name); for (const [index, item] of target.args.entries()) await infer(item, found?.args?.[index], free, bound);
  }
  /** The type that a place asks of the value that stands there. */
  async function targetOf(file, node, view = NONE) {
    const role = roleOf(file, node);
    switch (role.kind) {
      case 'same': case 'branch': return targetOf(file, role.node, view);
      case 'argument': return (await called(file, role.node, view, { isEarly: true }))?.parameters[role.index];
      case 'initializer': return declaredType(declared(file, role.offset), view); case 'assigned': return typeOf(file, role.other, view); case 'cast': return typeOf(file, role.node, view);
      case 'returned': case 'result': { const around = role.kind === 'result' ? role.node : bodyAround(file, role.node); if (around?.type === 'method') return around.name && declaredType(declared(file, around.name[0]), view); const target = around?.type === 'lambda' && await targetOf(file, around, view); return target ? (await functional(target, view))?.result : undefined; }
      case 'element': { const { node: list } = role; if (list.parent?.type === 'new-array') { const type = await typeOf(file, list.parent, view); return type?.of; } return (await targetOf(file, list, view))?.of; }
      default: return undefined;
    }
  }

  // ----- What another type asks of the code around it

  /**
   * Follows a value whose type is another one in a view. out gets {kind: 'need', type, to, file, start, end, why} for a written type that has to
   * become another one, and {kind: 'conflict', file, start, end, from, to} for a place that no longer fits.
   */
  async function follow(file, node, view, out, known = new Set()) {
    const key = `${file.uri}:${node.start}-${node.end} ${node.type}`; if (known.has(key)) return; known.add(key);
    const now = await typeOf(file, node, view), old = await typeOf(file, node), role = roleOf(file, node), conflict = (at = node, to = now, from = old) => { out.push({ kind: 'conflict', file, start: at.start, end: at.end, from, to }); };
    if (now && old && same(now, old)) return; if (!now && ['statement', 'other'].includes(role.kind) && node.type !== 'value') return; if (!now && node.type === 'call' && !old) return conflict();
    const up = () => follow(file, role.node, view, out, known);
    switch (role.kind) {
      case 'same': case 'branch': return up();
      case 'member': {
        if (!role.isCall) return await typeOf(file, role.node, view) ? up() : conflict();
        const use = await called(file, role.node, view); if (!use) return conflict(); await checkCall(file, role.node, use, view, out, known); return hasUnknown(use.result) && !hasUnknown((await called(file, role.node))?.result) || hasUnknown(use.result) && roleOf(file, role.node).kind !== 'statement' ? conflict(role.node) : up();
      }
      case 'argument': { const use = await called(file, role.node, view); if (!use) return conflict(); await fit(file, node, use.parameters[role.index], view, out, known, false, true); return role.node.type !== 'call' ? undefined : hasUnknown(use.result) && roleOf(file, role.node).kind !== 'statement' ? conflict(role.node) : up(); }
      case 'operand': return await typeOf(file, role.node, view) ? up() : conflict(); case 'unary': return await typeOf(file, role.node, view) && (role.sign !== '!' || unboxed(now) === 'boolean') ? up() : conflict();
      case 'cast': { const target = await typeOf(file, role.node, view); return isPrimitive(target) || isPrimitive(now) ? isPrimitive(now) && isPrimitive(target) && isNumber(now.name) && isNumber(target.name) || await assignable(now, target) || !isPrimitive(now) && ['java.lang.Object', 'java.lang.Number', 'java.lang.Comparable'].includes(now?.name) ? undefined : conflict() : await canBeSame(now, target) ? undefined : conflict(); }
      case 'tested': return isPrimitive(now) ? conflict() : undefined; case 'index': return ['byte', 'short', 'char', 'int'].includes(unboxed(now)) ? undefined : conflict(); case 'condition': return unboxed(now) === 'boolean' ? undefined : conflict();
      case 'selector': return ['byte', 'short', 'char', 'int'].includes(unboxed(now)) && ['byte', 'short', 'char', 'int'].includes(unboxed(old)) ? undefined : conflict(); case 'thrown': return await asSuper(now, 'java.lang.Throwable') ? undefined : conflict();
      case 'indexed': return await typeOf(file, role.node, view) ? up() : conflict(); case 'reference': return (await membersOf(now, file.tokens[indexOfEnd(file, role.node.end)].value, 'method')).length ? undefined : conflict();
      case 'target': { const { value } = role.node; if (role.sign === '=') return fit(file, value, now, view, out, known, true); const sign = role.sign.slice(0, -1), right = await typeOf(file, value, view), type = operated(sign, now, right); return !type || isString(type) && !isString(now) ? conflict(role.node) : undefined; }
      case 'assigned': { const target = await typeOf(file, role.other, view); if (role.sign === '=') return fit(file, node, target, view, out, known); return operated(role.sign.slice(0, -1), target, now) ? undefined : conflict(); }
      case 'initializer': { const item = declared(file, role.offset); if (!item) return conflict(); if (item.isOpen) return followUses(item, view, out, known); return fit(file, node, await declaredType(item, view), view, out, known); }
      case 'each': { const item = declared(file, role.offset), type = await elementOf(now); if (!item || !type) return conflict(); if (!item.range) return followUses(item, view, out, known); return settle(type, await declaredType(item, view), { file, start: node.start, end: node.end }, view, out); }
      case 'returned': case 'result': {
        const around = role.kind === 'result' ? role.node : bodyAround(file, role.node); if (around?.type === 'method') return fit(file, node, await targetOf(file, node, view), view, out, known); if (around?.type !== 'lambda') return conflict(); const target = await targetOf(file, node, view);
        if (target && !hasUnknown(target) && !hasVariable(target)) return isPrimitive(target) && target.name === 'void' ? undefined : fit(file, node, target, view, out, known); let call = around; while (['same', 'branch'].includes(roleOf(file, call).kind)) call = roleOf(file, call).node; const use = roleOf(file, call); return use.kind === 'argument' && use.node.type === 'call' ? follow(file, use.node, view, out, known) : conflict();
      }
      case 'element': return fit(file, node, await targetOf(file, node, view), view, out, known); case 'statement': return undefined; default: return conflict();
    }
  }
  const hasVariable = type => type?.kind === 'variable' || (type?.args ?? []).some(hasVariable) || [type?.of, type?.extends, type?.super].some(item => item && hasVariable(item));
  async function followUses(item, view, out, known) { for (const use of await world.uses(item.file, item.offset)) { const node = expressionAt(use.file, use.offset); if (node && use.offset !== item.offset) await follow(use.file, node, view, out, known); } }
  /** The values that a call hands over, when the method takes other types now. */
  async function checkCall(file, node, use, view, out, known) { for (const [index, item] of argumentsOf(file, node).entries()) await fit(file, item, use.parameters[index], view, out, known, false, true); }
  /** Looks whether a value goes into a place with a type, and says what has to change when it doesn't. isWrite: the place is the one that changed. */
  async function fit(file, node, target, view, out, known = new Set(), isWrite = false, isArgument = false) {
    if (!node || !target) return; const place = { file, start: node.start, end: node.end }, again = next => fit(file, next, target, view, out, known, isWrite, isArgument);
    // Two numbers are one value, anything else is looked at branch by branch.
    if (node.type === 'ternary') { const list = [await typeOf(file, node.then, view), await typeOf(file, node.otherwise, view)]; const areNumbers = list.every(item => isNumber(unboxed(item))); if (areNumbers && await assignable(await typeOf(file, node, view), target)) return; for (const next of [node.then, node.otherwise]) await fit(file, next, target, view, out, known, isWrite, isArgument || areNumbers); return; } if (node.type === 'switch') { for (const item of branchesOf(file, node)) await again(item); return; } if (node.type === 'value' && file.tokens[indexAt(file, node.start)].value === '(' && childrenOf(file, node).length === 1 && childrenOf(file, node)[0].start > node.start) return again(childrenOf(file, node)[0]);
    if (node.type === 'array') { if (target.kind !== 'array') return void out.push({ kind: 'conflict', ...place, to: target }); for (const item of childrenOf(file, node)) await fit(file, item, target.of, view, out, known, isWrite); return; }
    if (isFunction(file, node)) return fitFunction(file, node, target, view, out, known);
    const value = await typeOf(file, node, view); if (!value) return void out.push({ kind: 'conflict', ...place, to: target });
    if (!await assignable(value, target) && await givesWanted(file, node, target, view)) return; if (value.isDiamond) await fitDiamond(file, node, value, target, view, out, known);
    const isConstant = !isArgument && /^(?:[-+~(]|\s)*(?:\d[\d_]*|0[xb][\da-f_]+|'(?:\\.[^']*|[^'\\])')\)*$/iu.test(file.text.slice(node.start, node.end)); return settle(value, target, place, view, out, { isConstant, isWrite });
  }
  /** "new Box<>(value)": what the place asks for decides what the constructor takes. */
  async function fitDiamond(file, node, value, target, view, out, known) {
    const own = await ownOf(value), { member } = await called(file, node, view) ?? {}; if (!own || !member || !target.args) return; const free = new Set(variablesOf(own.file, own.node).map(item => item.id)), above = await asSuper(itself(own), target.name), bound = new Map();
    for (const [index, item] of target.args.entries()) if (item.kind !== 'wild') await infer(above?.args?.[index], item, free, bound);
    const types = (await parameterTypes(own, member, view)).map(item => filled(item, new Map([...free].map(id => [id, bound.get(id) ?? UNKNOWN])))); for (const [index, item] of node.args.entries()) await fit(file, item, wanted(types, member, index, node.args.length), view, out, known, false, true);
  }
  async function fitFunction(file, node, target, view, out, known) {
    const shape = await functional(target, view), place = { file, start: node.start, end: node.end }; if (!shape) return hasUnknown(target) ? undefined : void out.push({ kind: 'conflict', ...place, to: target });
    if (node.type !== 'lambda') {
      // "Crate::name": the first value is the object when the name before it is a class.
      const before = childrenOf(file, node)[0], word = file.tokens[indexOfEnd(file, node.end)]; if (!before) return; if (word.value === 'new') return fitResult(await givenBy(file, node, view, shape), shape, place, view, out); let meaning = await referred(file, node, shape); if (!meaning?.member) return void out.push({ kind: 'conflict', ...place, to: target });
      const isType = await isTypeName(file, before), named_ = isType ? (await define(file, file.tokens[indexOfEnd(file, before.end)].start))?.own : undefined;
      // The first value that the method doesn't take.
      const refused = async ({ own, member }) => { const types = await parameterTypes(own, member), list = isType && !member.isStatic ? [named_ ? { ...itself(named_), args: undefined } : itself(own), ...types] : types; for (const [index, item] of shape.parameters.entries()) if (list[index] && !hasVariable(list[index]) && !await assignable(upper(lower(item)), seen(list[index], view))) return { from: list[index], to: item }; return undefined; };
      const trouble = await refused(meaning); if (trouble) {
        // "out::println" may mean the method for another type now.
        const others = (await membersOf(itself(meaning.own), word.value, 'method')).filter(({ member }) => member !== meaning.member && takes(member, shape.parameters.length - (isType && !member.isStatic ? 1 : 0))); let other; for (const item of others) if (!other && !await refused(item)) other = item;
        if (!other) return void out.push({ kind: 'conflict', ...place, ...trouble }); meaning = other;
      }
      return fitResult(await givenBy(file, node, view, shape, meaning), shape, place, view, out);
    }
    for (const [index, name] of lambdaNames(file, node).entries()) { const item = declared(file, name.start); if (!item) continue; const type = upper(lower(shape.parameters[index])); if (name.range) { const own = await declaredType(item, view); if (!same(own, type)) await settle(type, own, place, view, out, { isEqual: true }); } else await followUses(item, view, out, known); }
    if (isPrimitive(shape.result) && shape.result.name === 'void' || hasVariable(shape.result)) return; for (const value of answersOf(file, node)) await fit(file, value, shape.result, view, out, known);
  }
  const fitResult = async (gives, shape, place, view, out) => { const { result } = shape; if (gives && result && !hasUnknown(gives) && !hasUnknown(result) && !hasVariable(result) && !(isPrimitive(result) && result.name === 'void') && !await assignable(gives, result)) await settle(gives, result, place, view, out); };
  /** The pairs of types in two types that would have to be one. */
  async function apart(value, target) {
    if (value.kind === 'array' && target.kind === 'array') return (await apart(value.of, target.of)).map(([one, other, how]) => [one, other, how === 'top' ? 'element' : how]); if (value.kind !== 'class' || target.kind !== 'class' || !value.args && !target.args) return [[value, target, 'top']]; const found = await asSuper(value, target.name); if (!found?.args || !target.args) return [[value, target, 'top']]; const list = [];
    for (const [index, item] of target.args.entries()) if (!await holds(found.args[index], item)) { const a = found.args[index], b = item.kind === 'wild' ? item.extends ?? item.super : item, inner = a.kind === 'class' && b.kind === 'class' && a.name === b.name || a.kind === 'array' && b.kind === 'array' ? await apart(a, b) : [[a, b, 'argument']]; list.push(...inner.map(([one, other, how]) => [one, other, how === 'element' ? how : 'argument'])); } return list.length ? list : [[value, target, 'top']];
  }
  /** Whether a call of a method with types of its own gives what a place asks for: "List<Object> all = List.of(text)". */
  async function givesWanted(file, node, target, view) {
    const use = node.type === 'call' && target.args && await called(file, node, view), free = use?.member ? variablesOf(use.own.file, use.member.node) : []; if (!free.length) return false;
    const bound = new Map(), ids = new Set(free.map(item => item.id)), result = await asSuper(filled(await resultOf(use.own, use.member, view), use.map), target.name); if (!result?.args) return false;
    for (const [index, item] of target.args.entries()) if (item.kind !== 'wild') await infer(result.args[index], item, ids, bound); if (!bound.size) return false; const types = (await parameterTypes(use.own, use.member, view)).map(item => filled(filled(item, use.map), bound));
    for (const [index, item] of node.args.entries()) { const one = filled(wanted(types, use.member, index, node.args.length, use.values), new Map(free.map(other => [other.id, UNKNOWN]))), trouble = []; if (isFunction(file, item)) { await fitFunction(file, item, one, view, trouble, new Set()); if (trouble.length) return false; } else if (!await assignable(use.values[index], one)) return false; }
    return assignable(filled(result, bound), target);
  }
  async function settle(value, target, place, view, out, { isConstant = false, isWrite = false, isEqual = false } = {}) {
    if (isEqual ? same(value, target) : await assignable(value, target, { isConstant })) return;
    const canChange = type => type?.key && !view.has(type.key);
    for (const [from, to, how] of isEqual ? [[value, target, 'top']] : await apart(value, target)) {
      const [item, next] = canChange(to) && !isWrite ? [to, from] : canChange(from) ? [from, to] : canChange(to) ? [to, from] : [];
      if (!item || hasUnknown(next) || next.kind === 'null' || hasVariable(next) && !hasVariable(item)) { out.push({ kind: 'conflict', ...place, from: value, to: target }); continue; }
      // A number stays a number, and an object an object.
      const type = how === 'element' ? next : how === 'top' && !isPrimitive(next) && isPrimitive(item) && unboxed(next) ? primitive(unboxed(next)) : isPrimitive(next) && !isPrimitive(item) ? boxed(next) : next; out.push({ kind: 'need', to: item, type: withoutPlaces(bare(type)), ...place, why: item === to ? 'read' : 'write' });
    }
  }
  const withoutPlaces = type => !type ? type : { ...bare(type), ...type.args ? { args: type.args.map(withoutPlaces) } : {}, ...type.of ? { of: withoutPlaces(type.of) } : {}, ...type.extends ? { extends: withoutPlaces(type.extends) } : {}, ...type.super ? { super: withoutPlaces(type.super) } : {} };

  /** What the changed types of a view ask for, at one written type: the declaration it belongs to, or the expression. */
  async function effects(owner, view) {
    const out = [], known = new Set(); if (owner.kind === 'expression') { await follow(owner.file, owner.node, view, out, known); return out; }
    const item = declared(owner.file, owner.offset), type = await declaredType(item, view), place = { file: item.file, start: item.offset, end: item.offset + item.name.length }; if (!type) return [{ kind: 'conflict', ...place }];
    const follows = async (file, offset) => { const node = expressionAt(file, offset); if (node) await follow(file, node, view, out, known); else if (indexAt(file, offset) !== undefined && !M.importsOf(file).some(one => one.start <= offset && offset < one.end)) out.push({ kind: 'conflict', file, start: offset, end: offset + item.name.length, to: type }); };
    if (item.kind === 'component') return [{ kind: 'conflict', ...place, to: type }]; if (item.kind === 'each') { const element = await elementOf(await typeOf(item.file, item.init, view)); if (element) await settle(element, type, { file: item.file, start: item.init.start, end: item.init.end }, view, out, { isWrite: true }); } else if (item.init) await fit(item.file, item.init, type, view, out, known, true);
    if (item.kind === 'resource' && !await asSuper(type, 'java.lang.AutoCloseable')) out.push({ kind: 'conflict', ...place, to: type }); if (item.kind === 'pattern' && item.node?.type === 'catch') out.push({ kind: 'conflict', ...place, to: type });
    if (item.kind === 'lambda') { const target = await targetOf(item.file, item.node, view), shape = target && await functional(target, view); if (shape) await settle(upper(lower(shape.parameters[item.index])), type, place, view, out, { isEqual: true, isWrite: true }); else out.push({ kind: 'conflict', ...place, to: type }); }
    if (item.kind === 'method') {
      for (const value of answersOf(item.file, item.node)) await fit(item.file, value, type, view, out, known, true); const { declarations, lambdas, isOpen } = await world.family(item.file, item.offset); if (isOpen) out.push({ kind: 'conflict', ...place, to: type });
      for (const other of declarations) if (other.file !== item.file || other.offset !== item.offset) { const result = await declaredType(declared(other.file, other.offset), view), at = { file: other.file, start: other.offset, end: other.offset + item.name.length }; if (other.isAbove ? !(isPrimitive(type) || isPrimitive(result) ? same(type, result) : await assignable(type, result)) : !(isPrimitive(type) || isPrimitive(result) ? same(type, result) : await assignable(result, type))) await settle(type, result, at, view, out, { isEqual: true }); }
      for (const one of lambdas) { const node = one.file.parts.find(part => part.type === 'lambda' && part.start === one.offset); for (const value of node ? answersOf(one.file, node) : []) await fit(one.file, value, type, view, out, known, true); }
    }
    if (item.kind === 'parameter') {
      const { node, index } = item, isLast = /\.\.\.$/u.test(node.parameters.at(-1).type) && index === node.parameters.length - 1, name = node.name?.[0] ?? node.start, { declarations, lambdas, isOpen } = node.isConstructor || !node.name ? { declarations: [{ file: item.file, offset: name }], lambdas: [], isOpen: false } : await world.family(item.file, name); if (isOpen) out.push({ kind: 'conflict', ...place, to: type });
      for (const other of declarations) if (other.file !== item.file || other.offset !== name) { const twin = declared(other.file, other.offset)?.node.parameters[index], result = twin?.name && await declaredType(declared(other.file, twin.name[0]), view); if (result && !same(result, type)) await settle(type, result, { file: other.file, start: twin.name[0], end: twin.name[1] }, view, out, { isEqual: true }); }
      for (const one of lambdas) { const part = one.file.parts.find(part_ => part_.type === 'lambda' && part_.start === one.offset), names = part ? lambdaNames(one.file, part) : []; if (names[index] && !names[index].range) await followUses(declared(one.file, names[index].start), view, out, known); }
      // The constants of an enum call its constructor without its name.
      const own = hereOf(item.file, item.offset); if (node.isConstructor && own.kind === 'enum') for (const part of item.file.parts) if (part.type === 'constant' && hereOf(item.file, part.start) === own) { const use = await called(item.file, part, view); if (use?.member.nameAt[0] === name) await checkCall(item.file, part, use, view, out, known); }
      for (const use of await world.uses(item.file, name)) {
        if (use.file === item.file && use.offset === name) continue; const call = expressionAt(use.file, use.offset); if (!call || indexAt(use.file, use.offset) === undefined) continue; if (!['call', 'creation'].includes(call.type)) { if (call.type === 'value') await fit(use.file, call, await targetOf(use.file, call, view), view, out, known); continue; }
        // What this method takes now, even where another one of the name would fit better.
        const target = isLast && (call.args.length !== node.parameters.length || type.kind !== 'array') ? type.of ?? type : type; for (const value of isLast ? call.args.slice(index) : call.args.slice(index, index + 1)) await fit(use.file, value, isLast && call.args.length === node.parameters.length && (await typeOf(use.file, value))?.kind !== 'array' ? type.of ?? target : target, view, out, known, true, true);
      }
    }
    for (const use of await world.uses(item.file, item.offset)) if (use.file !== item.file || use.offset !== item.offset) await follows(use.file, use.offset); return out;
  }
  /** Reads a type that somebody typed, as if it stood at a place of a file. Nothing when it can't be read. */
  async function typeFrom(text, file, offset) {
    const { tokens } = source(text); let at = 0; const value = () => tokens[at]?.value;
    const one = async () => {
      let type; if (value() === '?') { at++; const word = value(); if (!['extends', 'super'].includes(word)) return { kind: 'wild' }; at++; const bound = await one(); return bound && { kind: 'wild', [word]: bound }; }
      if (PRIMITIVES.has(value())) { type = primitive(value()); at++; } else {
        if (!isWord(value())) return undefined; let name = value(); at++; while (value() === '.' && isWord(tokens[at + 1]?.value)) { name += `.${tokens[at + 1].value}`; at += 2; }
        type = name.includes('.') ? undefined : variableAt(file, offset, name); if (!type) { const own = await classFrom(name, file, offset); if (!own) return undefined; type = { kind: 'class', name: own.fullName, own }; }
        if (value() === '<') { const args = []; do { at++; const item = await one(); if (!item || isPrimitive(item)) return undefined; args.push(item); } while (value() === ','); if (value() !== '>' || type.kind !== 'class' || variablesOf(type.own.file, type.own.node).length !== args.length) return undefined; at++; type = { ...type, args }; }
      }
      for (;;) { if (value() === '[' && tokens[at + 1]?.value === ']') at += 2; else if (value() === '...') at++; else return type.name === 'void' && type.kind === 'primitive' && tokens.length > 1 ? undefined : type; type = { kind: 'array', of: type }; }
    };
    const type = tokens.length ? await one() : undefined; return at === tokens.length ? type : undefined;
  }
  /** The class that a name means at a place of a file. */
  async function classFrom(name, file, offset) {
    const key = `${file.uri} ${name}`; if (!world.isOwn(file) && sought.has(key)) return sought.get(key); const found = classBy(name, file, offset); if (!world.isOwn(file)) sought.set(key, found); return found;
  }
  async function classBy(name, file, offset) {
    const [head, ...rest] = name.split('.'), end = rest.length ? `.${rest.join('.')}` : '', imports = M.importsOf(file).filter(item => !item.isStatic), direct = imports.find(item => item.simple === head), names = [];
    const types = new Set(typesOf(file).map(own => own.fullName)); for (const node of partsAround(file.parts, offset)) if (node.type === 'type') { const around = `${M.classIn(file, node.name[0]).fullName}.${name}`; if (types.has(around)) names.push(around); }
    if (direct) names.push(direct.name + end); else names.push(...file.package ? [`${file.package}.${name}`] : [name], `java.lang.${name}`, ...imports.filter(item => item.simple === '*').map(item => `${item.name.slice(0, -2)}.${name}`)); if (rest.length) names.push(name);
    for (const item of names) { const own = await classNamed(item); if (own) return own; } return undefined;
  }
  return { asSuper, assignable, called, classNamed, declaredType, effects, functional, itself, membersOf, targetOf, typeFrom, typeIn, typeOf };
}

module.exports = { NONE, boxed, classType, createTypeFlow, declared, keyOf, primitive, roleOf, same, seen, textOf, typedPlaces };
