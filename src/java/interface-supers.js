'use strict';

// The method of an interface above another interface's method. The Java engine names what stands above a method of a class
// (java/findLinks) but answers nothing about one of an interface. It does tell the types above a type, and their texts tell the rest.

const { classesOf } = require('./class-members');
const { filledBy, methodsOf, overriddenIn, signatureOf } = require('./method-overriding');
const { pointAt } = require('./usage-target');

/** More types than these are not looked at. */
const MOST = 200;

/** The type of a file that the engine calls "Map$Entry<K,V>"; one within a method "Outer$1Inner". */
function typeOf(file, { name = '' }) {
  const names = name.replace(/<[\s\S]*$/u, '').split('$'), types = classesOf(file);
  return types.find(type => type.path === names.join('.')) ?? types.find(type => type.name === names.at(-1).replace(/^\d+/u, ''));
}

/**
 * file and node: the text of an interface and its method; position: where the name of the interface stands.
 * request(method, params) asks the engine about the hierarchy, read(uri) answers { text, file } of a file or nothing.
 * known: what the engine has said about the types above. It holds for all methods of the interface, until something changes.
 * The answer is { uri, range, isAbstract } of the method above, the first one the way the engine looks for that of a class: a type, all
 * above it, then the next type. Without any it is { isUnread }: whether a text that may have one could not be read.
 */
async function superOfInterface({ uri, file, node, position }, { request, read }, known = new Map()) {
  const own = signatureOf(file, node), seen = new Set(); let isUnread = false, unsure;
  const ask = async item => { const [type] = item ? [item] : await request('textDocument/prepareTypeHierarchy', { textDocument: { uri }, position }) ?? []; return type ? await request('typeHierarchy/supertypes', { item: type }) ?? [] : []; };
  /** The types right above one, or above the interface itself. What the engine could not answer is asked again. */
  const above = (key, item) => { if (!known.has(key)) { const types = ask(item); known.set(key, types); types.catch(() => known.delete(key)); } return known.get(key); };
  // below: the type that is known to stand right below these, and what it puts in for the names it declares itself.
  const look = async (items, below, filled) => {
    for (const item of items) {
      const key = `${item.uri} ${item.name}`; if (seen.has(key) || seen.size >= MOST) continue;
      seen.add(key); const text = await read(item.uri), type = text && typeOf(text.file, item); isUnread ||= !text;
      const names = type && below && filledBy(type, below, filled), found = type && overriddenIn(text.file, methodsOf(type.node.body), own, names);
      if (found) {
        const [start, end] = found.node.name, target = { uri: item.uri, range: { start: pointAt(text.text, start), end: pointAt(text.text, end) }, isAbstract: !found.node.body };
        if (found.isSure) return target; unsure ??= target;
      }
      // Only a type that extends another one is asked about.
      const next = type && !type.head.extends ? undefined : await look(await above(key, item), type, names ?? new Map()); if (next) return next;
    }
    return undefined;
  };
  return await look(await above(''), classesOf(file).find(type => type.node.body === node.parent)) ?? unsure ?? { isUnread };
}

module.exports = { superOfInterface };
