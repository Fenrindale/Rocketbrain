'use strict';

// Which method of a type a method of a type below it stands for, as far as the two texts tell. The Java engine answers this for most
// methods; the marks beside the text (inheritance-marks-vscode.js) need it for those the engine leaves out. The names of the types are
// compared, not the types: "java.util.List<String>" is a "List".

const PRIMITIVES = new Set(['boolean', 'byte', 'short', 'int', 'long', 'char', 'float', 'double']);
const COMMENT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/gu, ANNOTATION = /@\s*[\p{L}_$][\p{L}\p{N}_$.]*(?:\s*\((?:[^()]|\([^()]*\))*\))?/gu, ARRAY = /\[\s*\]|\.\.\./gu;

const firstAt = (tokens, offset) => { let low = 0, high = tokens.length; while (low < high) { const middle = (low + high) >> 1; if (tokens[middle].start < offset) low = middle + 1; else high = middle; } return low; };

const isHidden = node => node.modifiers.includes('static') || node.modifiers.includes('private');
/** The methods of the body of a class, without its constructors. */
const methodsOf = body => body.members.filter(member => member.type === 'method' && !member.isConstructor && member.name);

/**
 * The names a class or a method declares for types in the brackets that begin at a token, each with the first type it has to be: T and K of
 * "<T extends Comparable<T>, K>" with Comparable<T> and Object.
 */
function declaredAt({ text, tokens }, at) {
  const names = new Map();
  for (let index = at, depth = 0; tokens[index] && !['{', ';'].includes(tokens[index].value); index++) {
    const { value } = tokens[index];
    if (value === '<') depth++; else if (value === '>') depth--;
    if (depth < 1) break;
    if (depth > 1 || value !== '<' && value !== ',') continue;
    // "<@Own(1) T>": the annotations before a name.
    while (tokens[index + 1]?.value === '@') {
      index += 2; while (tokens[index + 1]?.value === '.') index += 2;
      if (tokens[index + 1]?.value === '(') { let open = 0; do { index++; if (tokens[index]?.value === '(') open++; else if (tokens[index]?.value === ')') open--; } while (open && tokens[index]); }
    }
    const name = tokens[++index]?.value; if (name === undefined) break;
    let bound = 'Object';
    if (tokens[index + 1]?.value === 'extends') {
      const start = index += 2; let deep = 0;
      while (tokens[index] && (deep || ![',', '&', '>'].includes(tokens[index].value))) { if (tokens[index].value === '<') deep++; else if (tokens[index].value === '>') deep--; index++; }
      bound = text.slice(tokens[start]?.start ?? text.length, tokens[index]?.start); index--;
    }
    names.set(name, bound);
  }
  return names;
}
const ownNames = (file, method) => declaredAt(file, firstAt(file.tokens, method.start) + method.modifiers.length), classNames = (file, type) => declaredAt(file, firstAt(file.tokens, type.name[1]));
const scopes = new WeakMap();
/** The names for types at a method: those it declares itself (own), and those of the classes and methods around it (around). */
function namesAt(file, method) {
  if (!scopes.has(method)) {
    const around = new Set();
    for (let { parent: node } = method; node; node = node.parent) if (node.type === 'type' || node.type === 'method') for (const name of (node.type === 'type' ? classNames : ownNames)(file, node).keys()) around.add(name);
    scopes.set(method, { own: ownNames(file, method), around });
  }
  return scopes.get(method);
}
/** What a method is known by to those above it; types: the names it declares itself for types. */
const signatureOf = (file, node) => ({ name: file.text.slice(...node.name), parameters: node.parameters.map(item => item.type), types: ownNames(file, node), isOverride: node.modifiers.includes('Override') });

/** A type by its simple name (the last of its words), and how many arrays deep it is: "java.util.@Own List<String>..." is a List, one deep. */
function simpleType(type) {
  let text = type.replace(COMMENT, ' ').replace(ANNOTATION, ' ');
  for (let before; before !== text;) { before = text; text = text.replace(/<[^<>]*>/gu, ''); }
  const words = text.replace(ARRAY, '').replace(/\s+/gu, '').split('.');
  return { name: words.at(-1), words, depth: text.match(ARRAY)?.length ?? 0, isPlain: words.length === 1 };
}
const deeper = (type, { depth }) => ({ ...type, depth: type.depth + depth });
/** Whether two names may be those of one type: "Map.Entry" is "java.util.Map.Entry", but "java.sql.Date" is no "java.util.Date". */
const isAlike = (one, other) => one.depth === other.depth && one.words.slice(-other.words.length).join('.') === other.words.slice(-one.words.length).join('.');

/** The types a name carries in its last brackets: String and List<K> of "java.util.Map<String, List<K>>". */
function typesIn(name) {
  const code = name.replace(COMMENT, ' ').replace(ANNOTATION, ' ').trimEnd(), types = []; if (!code.endsWith('>')) return types;
  for (let at = code.length - 1, end = at, depth = 0; at >= 0; at--) {
    if (code[at] === '>') depth++; else if (code[at] === '<') depth--;
    if (depth === 1 && code[at] === ',' || !depth) { types.unshift(code.slice(at + 1, end)); end = at; }
    if (!depth) break;
  }
  return types;
}
/**
 * What a class puts in for the names that one right above it declares: T is a String for "extends Above<String>". Both are classes as
 * class-members.js tells them. filled: the same for the names of the lower class; without it they stand for themselves.
 * A name nothing is known of is left out.
 */
function filledBy(above, below, filled) {
  const found = new Map(), own = classNames(below.file, below.node), path = simpleType(above.fullName);
  const types = typesIn([below.head.extends, below.head.implements].flatMap(part => part?.items ?? []).find(({ text }) => isAlike(simpleType(text), path))?.text ?? ''), names = [...classNames(above.file, above.node).keys()];
  if (names.length !== types.length) return found;
  for (const [index, name] of names.entries()) {
    const type = simpleType(types[index]), known = filled && type.isPlain && own.has(type.name) ? filled.get(type.name) : type;
    if (known) found.set(name, known === type ? type : deeper(known, type));
  }
  return found;
}

/**
 * The one of some methods of a type (nodes of its file) that a method with this signature in a type below it stands for, and whether that
 * is sure: they take the same. A name the type above declares (T) is what the lower one puts in for it (filled, see filledBy); as long as
 * that is not known it may be any type but a number. A name the method above declares itself is one that the lower method declares, too, or
 * the type it has to be: "<T> void put(T a)" is overridden by "<X> void put(X a)" and "void put(Object a)", not by "void put(String a)".
 * With @Override the only method of the name with as many parameters is meant, however their types are written; that is not sure.
 */
function overriddenIn(file, methods, { name, parameters, types, isOverride }, filled = new Map()) {
  const same = methods.filter(node => !isHidden(node) && node.parameters.length === parameters.length && file.text.slice(...node.name) === name); if (!same.length) return undefined;
  const own = parameters.map(simpleType), above = new Map(same.map(node => [node, node.parameters.map(item => simpleType(item.type))]));
  const isAny = (one, other) => other.depth >= one.depth && (other.depth > one.depth || !PRIMITIVES.has(other.name));
  const fits = (names, one, other) => {
    if (isAlike(one, other)) return true;
    if (!one.isPlain) return false;
    if (names.own.has(one.name)) {
      // Of a method that is known by its words alone nobody says what it declares.
      if (!types) return isAny(one, other);
      if (other.isPlain && types.has(other.name) && one.depth === other.depth) return true;
      // The type a name has to be may be another one of these names: each is looked at once.
      const rest = new Map(names.own); rest.delete(one.name); return fits({ ...names, own: rest }, deeper(simpleType(names.own.get(one.name)), one), other);
    }
    return names.around.has(one.name) && (filled.has(one.name) ? isAlike(deeper(filled.get(one.name), one), other) : isAny(one, other));
  };
  const found = same.find(node => above.get(node).every((type, index) => isAlike(type, own[index]))) ?? same.find(node => { const names = namesAt(file, node); return above.get(node).every((type, index) => fits(names, type, own[index])); });
  return found ? { node: found, isSure: true } : isOverride && same.length === 1 ? { node: same[0], isSure: false } : undefined;
}

module.exports = { filledBy, isHidden, methodsOf, overriddenIn, signatureOf };
