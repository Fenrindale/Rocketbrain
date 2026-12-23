'use strict';

// What the Java engine names around a method, put right with the texts of the classes. For a method of an interface it looks for those that
// implement it also in the types above the interface, in the classes around those it knows and in the classes within them; only a method
// whose own class is one of those below the interface counts. It leaves out what is declared anew below without a body, and what stands
// above a method of an interface. The marks beside the text (inheritance-marks-vscode.js) use the rules with answers of their own, and
// everything else that asks for implementations or for the method above gets them through java.navigationLocations (createMethodRelations).

const fs = require('node:fs/promises');
const path = require('node:path');
const { isFunctionAt } = require('../code-vision');
const { classesOf, source } = require('./class-members');
const { calledAt, placeOf } = require('./definition-rows');
const { bodyAt, declaredAnew, methodAt } = require('./inheritance-marks');
const { superOfInterface } = require('./interface-supers');
const { isHidden } = require('./method-overriding');
const { definitionPoint } = require('./navigation-symbols');
const { offsetAt, pointAt } = require('./usage-target');

// Of more classes than MOST nobody knows all, and a longer text is not read. What was read and asked serves the questions of a MOMENT:
// code vision asks about every method of a file, one after the other.
const MOST = 500, MAX_TEXT = 512 * 1024, MOMENT = 1000;

/** The same address for a file however it is written. */
const fileKey = uri => uri.scheme !== 'file' ? uri.toString() : process.platform === 'win32' ? path.resolve(uri.fsPath).toLowerCase() : path.resolve(uri.fsPath);

/** Goes through places, each with the text it stands in (read): one first, then ever more at a time, for as long as the next one is asked for. `check` throws when nobody waits any longer. */
async function* withTexts(places, read, check) {
  for (let from = 0, size = 1; from < places.length; from += size, size = Math.min(16, 2 * size)) {
    const some = places.slice(from, from + size), texts = await Promise.all(some.map(read)); check?.();
    for (const [index, place] of some.entries()) yield { place, read: texts[index], behind: from + index + 1 };
  }
}

/** The places that count: (place, read, offset) => boolean. need: how many have to be found before the rest is taken as it comes. */
async function countedPlaces(places, { need = Infinity, read: readOf, check, counts }) {
  const kept = [];
  for await (const { place, read, behind } of withTexts(places, readOf, check)) {
    if (!counts(place, read, read && offsetAt(read.text, place.range.start))) continue;
    kept.push(place); if (kept.length >= need) return [...kept, ...places.slice(behind)];
  }
  return kept;
}

/** Whether a method stands right in one of these classes. classIn: the body of the class at such a place of a text. */
function standsIn(classes, classIn) {
  const files = new Map(), bodies = new Map();
  for (const place of classes) { const key = fileKey(place.uri); if (files.has(key)) files.get(key).push(place); else files.set(key, [place]); }
  return (place, read, offset) => {
    const key = fileKey(place.uri), others = files.get(key);
    // Without any of these classes in its file it is told at once, as for a method of a library.
    if (!others) return false;
    // Nothing is told by a method that cannot be read, as while a statement around it is being typed.
    const body = read && bodyAt(read.file, offset); if (!body) return true;
    if (!bodies.has(key)) bodies.set(key, new Set(others.map(other => classIn(other, read))));
    return bodies.get(key).has(body);
  };
}

/** Where the classes declare a method of a class above them anew without a body. own: { file, at, name }, the method above. */
async function declaredAgain(classes, own, { need = Infinity, read: readOf, check, classIn }) {
  const kept = [];
  for await (const { place, read } of withTexts(classes, readOf, check)) {
    // Most files are done with after a look at their words.
    if (!read || !read.text.includes(own.name) || !/\b(?:abstract|interface)\b/u.test(read.text)) continue;
    const body = classIn(place, read), name = body && declaredAnew(own.file, own.at, read.file, body); if (!name) continue;
    kept.push({ ...place, range: { start: pointAt(read.text, name[0]), end: pointAt(read.text, name[1]) } }); if (kept.length >= need) break;
  }
  return kept;
}

/** The answers of the engine to "implementation" and "super" as its locations, for java.navigationLocations. ask(method, params) asks the engine. */
function createMethodRelations(vscode) {
  let kept; const forget = () => { kept = undefined; }, listener = vscode.workspace.onDidChangeTextDocument?.(forget);
  const now = () => kept && Date.now() < kept.until ? kept : kept = { until: Date.now() + MOMENT, asked: new Map(), texts: new Map(), above: new Map() };
  /** What several questions need is asked once. A question that failed is asked again. */
  const once = (map, key, run) => { if (!map.has(key)) { const made = Promise.resolve().then(run); map.set(key, made); made.catch(() => map.delete(key)); } return map.get(key); };
  const textAt = (uri, moment) => once(moment.texts, uri.toString(), async () => {
    const opened = vscode.workspace.textDocuments?.find(document => !document.isClosed && fileKey(document.uri) === fileKey(uri));
    const text = opened ? opened.getText() : uri.scheme === 'file' ? await fs.readFile(uri.fsPath, 'utf8') : (await vscode.workspace.openTextDocument(uri)).getText(); let file;
    return text.length <= MAX_TEXT ? { text, get file() { return file ??= source(text); } } : undefined;
  }).catch(() => undefined);
  const placesOf = found => [found ?? []].flat().map(item => { const uri = item?.targetUri ?? item?.uri, range = item?.targetSelectionRange ?? item?.targetRange ?? item?.range; return uri && range && { item, uri: vscode.Uri.parse(uri), range }; }).filter(Boolean);
  const classIn = (place, { text, file }) => bodyAt(file, offsetAt(text, place.range.start)), ownerOf = node => node.parent.parent;

  /** The method a question is about: the one whose name stands there, else the one that is called there. Nothing at a type. */
  async function methodOf({ textDocument, position }, ask, moment) {
    const uri = vscode.Uri.parse(textDocument.uri), read = await textAt(uri, moment); if (!read) return undefined;
    const offset = offsetAt(read.text, position), node = methodAt(read.file, offset); if (node) return { uri, read, node };
    if (bodyAt(read.file, offset)) return undefined;
    const [place] = placesOf(await ask('textDocument/definition', { textDocument, position: definitionPoint(read.text.split('\n', position.line + 1)[position.line] ?? '', position) })), there = place && await textAt(place.uri, moment); if (!there) return undefined;
    // The engine names only the file for some methods of libraries.
    const start = offsetAt(there.text, place.range.start), called = !start && calledAt(read.text, offset), found = methodAt(there.file, called ? placeOf(there.text, called) ?? 0 : start);
    return found && { uri: place.uri, read: there, node: found };
  }

  /** The lambdas that the engine names stay: each of those who ask knows whether they count. `check` throws when nobody waits any longer. */
  async function implementations(params, found, ask, check) {
    const moment = now(), places = placesOf(found), own = await methodOf(params, ask, moment), owner = own && ownerOf(own.node); if (!own || owner.type !== 'type' || own.node.isConstructor || isHidden(own.node)) return found;
    const { uri, read, node } = own, isInterface = owner.word === 'interface', key = fileKey(uri);
    // A method with a body is named among those that implement it.
    const isOwn = place => fileKey(place.uri) === key && methodAt(read.file, offsetAt(read.text, place.range.start)) === node;
    if (!isInterface && places.some(place => !isOwn(place)) || [node, owner].some(({ modifiers }) => modifiers?.includes('final'))) return found;
    const at = owner.name[0], classes = placesOf(await once(moment.asked, `${key} ${at}`, () => ask('textDocument/implementation', { textDocument: { uri: uri.toString() }, position: pointAt(read.text, at) }))); if (classes.length > MOST) return found;
    const readOf = place => place.uri.scheme === 'file' ? textAt(place.uri, moment) : undefined, isBelow = standsIn(classes, classIn);
    const real = !isInterface ? places : await countedPlaces(places, { read: readOf, check, counts: (place, text, offset) => isOwn(place) || Boolean(text) && isFunctionAt(text.text, offset) === true || isBelow(place, text, offset) });
    if (real.some(place => !isOwn(place))) return real.map(place => place.item);
    const again = await declaredAgain(classes, { file: read.file, at: node.name[0], name: read.text.slice(...node.name) }, { read: readOf, check, classIn }); return [...real.map(place => place.item), ...again.map(place => ({ uri: place.uri.toString(), range: place.range }))];
  }

  /** The method above one of an interface, about which the engine says nothing. */
  async function superOf({ textDocument, position }, ask) {
    const moment = now(), uri = vscode.Uri.parse(textDocument.uri), read = await textAt(uri, moment), node = read && methodAt(read.file, offsetAt(read.text, position)), owner = node && ownerOf(node);
    if (owner?.word !== 'interface' || isHidden(node) || !classesOf(read.file).find(type => type.node === owner)?.head.extends) return [];
    const key = `${fileKey(uri)} ${owner.name[0]}`; if (!moment.above.has(key)) moment.above.set(key, new Map());
    const found = await superOfInterface({ uri: uri.toString(), file: read.file, node, position: pointAt(read.text, owner.name[0]) }, { request: ask, read: value => textAt(vscode.Uri.parse(value), moment) }, moment.above.get(key));
    return found.uri ? [{ uri: found.uri, range: found.range }] : [];
  }

  return { implementations, superOf, dispose() { listener?.dispose?.(); forget(); } };
}

module.exports = { countedPlaces, createMethodRelations, declaredAgain, fileKey, standsIn };
