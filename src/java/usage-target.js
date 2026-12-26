'use strict';

// What Find Usages looks for: the declaration a name stands for, what can be searched together with it, and where those things stand.

const { javaFile } = require('./java-syntax');

const TYPE_NAMES = { class: 'Class', interface: 'Interface', enum: 'Enum', record: 'Record', '@interface': 'Annotation' };
const upper = text => text.charAt(0).toUpperCase() + text.slice(1);

function pointAt(text, offset) {
  const start = text.lastIndexOf('\n', offset - 1) + 1;
  let line = 0;
  for (let at = text.indexOf('\n'); at >= 0 && at < start; at = text.indexOf('\n', at + 1)) line++;
  return { line, character: offset - start };
}
function offsetAt(text, { line, character }) {
  let start = 0;
  for (; line > 0; line--) { const next = text.indexOf('\n', start); if (next < 0) return text.length; start = next + 1; }
  const end = text.indexOf('\n', start);
  return Math.min(end < 0 ? text.length : end, start + character);
}
const packageOf = text => /^[ \t]*package\s+([\p{L}\p{N}_$.\s]+?)\s*;/mu.exec(text)?.[1].replace(/\s+/gu, '');

/**
 * Find Usages of a Project view row (docs/desktop-03990-find-usages-row.md): where the name of the top-level type a Java file is named
 * after stands, or, without a type name, where the name in its package statement stands.
 */
function rowPlace(text, typeName) {
  if (typeName === undefined) {
    const statement = /^[ \t]*package\s+([\p{L}\p{N}_$.\s]+?)\s*;/mu.exec(text);
    return statement ? statement.index + statement[0].lastIndexOf(statement[1]) : undefined;
  }
  return javaFile(text).parts.find(node => node.type === 'type' && node.parent?.type !== 'class-body' && text.slice(node.name[0], node.name[1]) === typeName)?.name[0];
}

/**
 * The name in the package statement of a Java file when it names the package, as [start, end]; undefined for another package or none.
 * IntelliJ IDEA 2026.3 counted these statements among the usages of a package (docs/desktop-03990-find-usages-row.md).
 */
function packageStatementName(text, name) {
  const start = rowPlace(text);
  if (start === undefined) return undefined;
  const written = /^[\p{L}\p{N}_$.\s]*[\p{L}\p{N}_$]/u.exec(text.slice(start))?.[0];
  return written !== undefined && written.replace(/\s+/gu, '') === name ? [start, start + written.length] : undefined;
}

/**
 * The declaration whose name stands at an offset. Without one it is a variable of a method.
 * title: the words after the kind in the window; name and detail: the row above the results; text: what files that are not Java are searched for.
 */
function declaredAt(text, offset) {
  const name = packageOf(text), statement = /^[ \t]*package\s[^;]*;/mu.exec(text);
  if (name && statement && statement.index <= offset && offset < statement.index + statement[0].length) {
    return { kind: 'package', heading: 'Package', title: name, tab: name, name, text: name, usage: 'package' };
  }
  const { parts, tokens } = javaFile(text), at = range => range && range[0] <= offset && offset <= range[1], of = range => text.slice(range[0], range[1]);
  const typeName = node => {
    const names = [];
    for (let type = node; type; type = type.parent) {
      if (type.type === 'type') names.unshift(of(type.name));
      else if (type.type !== 'class-body') return names.join('.');
    }
    return [...name ? [name] : [], ...names].join('.');
  };
  const ownerOf = node => {
    const body = node.parent?.type === 'class-body' ? node.parent : undefined, type = body?.parent;
    if (type?.type === 'type') return { word: type.word === '@interface' ? 'annotation' : type.word, name: typeName(type), node: type, members: body.members };
    return body ? { word: 'anonymous class', name: '', members: body.members } : undefined;
  };
  for (const node of parts) {
    if (node.type === 'type' && at(node.name)) {
      const full = typeName(node), own = of(node.name), members = node.body.members, list = kind => members.filter(kind);
      const outer = full.slice(0, -own.length - 1), nested = node.parent?.type === 'class-body' && node.parent.parent?.type === 'type' ? of(node.parent.parent.name) : undefined;
      return {
        kind: node.word === 'interface' || node.word === '@interface' ? 'interface' : 'class', heading: TYPE_NAMES[node.word], usage: 'type', title: full, tab: full, name: own, text: full,
        word: own, detail: nested ? `in ${nested}${name ? ` of ${name}` : ''}` : outer ? `of ${outer}` : undefined,
        constructors: list(item => item.type === 'method' && item.isConstructor && item.name).map(item => item.name[0]),
        methods: list(item => item.type === 'method' && !item.isConstructor).map(item => item.name[0]),
        fields: [...list(item => item.type === 'field').flatMap(item => item.names.map(range => range[0])),
          ...parts.filter(item => item.type === 'constant' && item.parent === node.body).map(item => item.name[0])],
      };
    }
    if (node.type === 'method' && at(node.name)) {
      const own = of(node.name), owner = ownerOf(node), label = `${own}(${node.parameters.map(item => item.type).join(', ')})`, has = word => node.modifiers.includes(word);
      const isAbstract = !node.body && !has('native') && !node.isConstructor, same = item => item !== node && item.type === 'method' && item.name && of(item.name) === own;
      return {
        kind: node.isConstructor ? 'constructor' : 'method', heading: node.isConstructor ? 'Constructor' : isAbstract ? 'Abstract method' : 'Method', usage: node.isConstructor ? 'constructor' : 'method',
        title: `${label}${owner?.name ? ` of ${owner.word} ${owner.name}` : ''}`, tab: label, name: label, detail: owner?.name ? `of ${owner.name}` : undefined, text: own, word: own,
        isAbstract, inherits: !node.isConstructor && !has('static') && !has('private'), overloads: (owner?.members ?? []).filter(same).map(item => item.name[0]),
      };
    }
    const field = node.type === 'field' ? node.names.find(at) : node.type === 'constant' && at(node.name) ? node.name : undefined;
    if (field) {
      const own = of(field), owner = ownerOf(node), accessors = new Set(['get', 'set', 'is'].map(word => word + upper(own)));
      return {
        kind: 'field', heading: node.type === 'constant' ? 'Enum constant' : 'Field', usage: 'field', title: `${own}${owner?.name ? ` of ${owner.word} ${owner.name}` : ''}`, tab: own, name: own,
        detail: owner?.name ? `of ${owner.name}` : undefined, text: own, word: own,
        accessors: (owner?.members ?? []).filter(item => item.type === 'method' && !item.isConstructor && item.name && accessors.has(of(item.name))).map(item => item.name[0]),
      };
    }
  }
  const token = tokens.find(item => item.start <= offset && offset <= item.end && /^[\p{L}\p{Nl}_$]/u.test(item.value));
  if (!token) return undefined;
  const method = parts.find(node => node.type === 'method' && node.parameters.some(item => at(item.name)));
  if (method) {
    const index = method.parameters.findIndex(item => at(item.name));
    return { kind: 'parameter', heading: 'Parameter', usage: 'field', title: token.value, tab: token.value, name: token.value, text: token.value,
      method: method.name?.[0], index, inherits: !method.isConstructor && !method.modifiers.includes('static') && !method.modifiers.includes('private') };
  }
  return { kind: 'local', heading: 'Local variable', usage: 'field', title: token.value, tab: token.value, name: token.value, text: token.value };
}
/** The place of a method's parameter, when the method's name stands at an offset. */
function parameterAt(text, offset, index) {
  const method = javaFile(text).parts.find(node => node.type === 'method' && node.name && node.name[0] <= offset && offset <= node.name[1]);
  return method?.parameters[index]?.name[0];
}
/** The kind of type whose name stands at an offset: class, interface and so on. */
const typeWordAt = (text, offset) => javaFile(text).parts.find(node => node.type === 'type' && node.name[0] <= offset && offset <= node.name[1])?.word;

/** A name whose declaration is not known. */
const unknownTarget = name => ({ kind: 'symbol', heading: 'Symbol', usage: 'method', title: name, tab: name, name, text: name });

const BASE_HINT = 'Also finds the calls made through the method that is overridden';
/** The boxes of the window for a declaration. on: how they stand the first time. */
function usageBoxes(target) {
  const text = on => ({ id: 'text', label: 'Text occurrences', on }), single = { id: 'single', label: 'Skip results tab with one usage' }, usages = { id: 'usages', label: 'Usages', on: true };
  switch (target.kind) {
    case 'method': return [usages, ...target.inherits ? [{ id: 'base', label: 'Search for base method usages', hint: BASE_HINT, on: true },
      { id: 'overriding', label: target.isAbstract ? 'Implementing methods' : 'Overriding methods' }] : [], ...target.isLibrary && target.overloads.length ? [{ id: 'overloads', label: 'Overloaded methods' }] : [], text(), single];
    case 'constructor': return [usages, ...target.isLibrary && target.overloads.length ? [{ id: 'overloads', label: 'Overloaded methods' }] : [], text(), single];
    case 'class': return [usages, { id: 'constructors', label: 'Usages of constructors', on: true }, { id: 'methods', label: 'Usages of methods' }, { id: 'fields', label: 'Usages of fields' },
      { id: 'derived', label: 'Derived classes' }, text(true), single];
    case 'interface': return [usages, { id: 'methods', label: 'Usages of methods' }, { id: 'fields', label: 'Usages of fields' }, { id: 'implementing', label: 'Implementing classes' },
      { id: 'derivedInterfaces', label: 'Derived interfaces' }, text(true), single];
    case 'field': return [{ id: 'accessors', label: 'Search for accessors' }, text(), single];
    case 'parameter': return [{ id: 'inOverriding', label: 'Search in overriding methods' }, single];
    case 'symbol': return [usages, text(), single];
    case 'package': return [usages, { id: 'classes', label: 'Usages of classes and interfaces' }, text(true), single];
    default: return [single];
  }
}
/** A class and an interface share what was chosen, and so do a method and a constructor, as in the original. */
const settingsKey = target => ({ class: 'type', interface: 'type', constructor: 'method' })[target.kind] ?? target.kind;
const chosenBoxes = (target, saved) => new Set(usageBoxes(target).filter(box => saved?.[settingsKey(target)]?.[box.id] ?? box.on ?? false).map(box => box.id));
const savedBoxes = (target, chosen, saved = {}) => ({ ...saved, [settingsKey(target)]: { ...saved[settingsKey(target)], ...Object.fromEntries(usageBoxes(target).map(box => [box.id, chosen.has(box.id)])) } });

/** The words above the results: what they may be, as it was chosen. */
function usageHeading(target, chosen) {
  const also = { overriding: target.isAbstract ? 'implementing methods' : 'overriding methods', derived: 'derived classes', implementing: 'implementing classes', derivedInterfaces: 'derived interfaces', base: 'usages of base method' };
  const plain = !usageBoxes(target).some(box => box.id === 'usages') || ['usages', 'constructors', 'methods', 'fields', 'classes', 'overloads'].some(id => chosen.has(id));
  const words = [...plain ? ['usages'] : [], ...['overriding', 'derived', 'implementing', 'derivedInterfaces', 'base'].filter(id => chosen.has(id) && (id !== 'base' || plain)).map(id => also[id])];
  if (!words.length) return 'Usages';
  return upper(words.length < 3 ? words.join(' or ') : `${words.slice(0, -1).join(', ')}, or ${words.at(-1)}`);
}

/**
 * Whether a build wrote a file: a folder of that kind stands above those of its package. A package may have one of these names itself, and so may
 * a folder above the project: file is the way to it from there.
 */
function isOutput(file, packageName) {
  const isOwn = name => /^(?:target|build|out|bin)$/u.test(name), folders = file.split(/[\\/]/u).slice(0, -1); if (!folders.some(isOwn)) return false;
  const own = packageName ? packageName.split('.') : [], isPlaced = own.length > 0 && folders.slice(-own.length).join('.') === packageName;
  return (isPlaced ? folders.slice(0, -own.length) : folders).some(isOwn);
}

module.exports = { chosenBoxes, declaredAt, isOutput, offsetAt, packageOf, packageStatementName, parameterAt, pointAt, rowPlace, savedBoxes, typeWordAt, unknownTarget, usageBoxes, usageHeading };
