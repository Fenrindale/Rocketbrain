'use strict';

// What a rename leaves behind that Lombok makes from the renamed name (lombok-made.js): the methods of a builder, withOwner, accessors with a
// prefix, the constants of Fields, the class CrateBuilder. The engine knows such a member at the annotation that made it, and every place that
// uses it as soon as it is asked at one of them. So the places in question are asked for their declaration until one leads to the annotation.
// What can't be told, or won't work with the new name, is not changed but named: { uri, range, text }.

const fs = require('node:fs/promises');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { meaningAt } = require('./java-scope');
const { partsAround } = require('./java-syntax');
const { answerOf, between, builderOf, configFor, isSameName, madeByMethods, madeWith, membersOf, mentionsOf, nameOf, namesFrom, onType, originOf, partnersOf, placesIn, sourceOf, subjectAt, typeAround } = require('./lombok-made');
const { nameIn } = require('./usage-kind');
const { isOutput, offsetAt, packageOf, pointAt } = require('./usage-target');

const DEFINITION = 'textDocument/definition', REFERENCES = 'textDocument/references';
/** So many places are asked for their declaration, and so many at a time: the engine answers twelve together almost as fast as one. */
const MOST = 400, TOGETHER = 12;
/** How long the search may take, and how long it goes through files that don't name the class. */
const LIMIT = 20_000, FAR = 4_000;
/** So many classes above and below one are looked at. */
const FAMILY = 40;

const plain = text => text.replace(/\$/gu, '\\$'), isPart = sign => /^[\p{ID_Continue}$]/u.test(sign ?? '');
/** Where to ask about a name. Right behind the "::" of Crate::withOwner the engine speaks of the function that is wanted there, but not behind the first letter. */
const insideOf = (text, start) => text.slice(Math.max(0, start - 2), start) === '::' ? start + 1 : start;
/** One name for the addresses of a file: the engine and the editor don't write them the same. */
const keyOf = uri => { let text = String(uri); try { text = decodeURIComponent(text); } catch { /* It stays as it is. */ } return text.replace(/^file:\/\/\/[A-Z]:/u, start => start.toLowerCase()); };
const fromDisk = file => fs.readFile(file, 'utf8').then(text => text.replace(/^\uFEFF/u, ''), () => undefined);
/** The settings of Lombok for the file of an address. */
const settingsFor = (uri, read = fromDisk) => { let file; try { file = path.normalize(fileURLToPath(uri)); } catch { return configFor('lombok.java', async () => undefined); } return configFor(file, read); };
/** The accessor that the engine itself looks for. It changes the uses of those that Lombok makes under this name. */
function engineWord(role, { name, isFlag }) {
  const base = isFlag && /^is\p{Lu}/u.test(name) ? name.slice(2) : name; return (role === 'setter' ? 'set' : isFlag ? 'is' : 'get') + (/^\p{Ll}\p{Lu}/u.test(base) ? base : base.charAt(0).toUpperCase() + base.slice(1));
}
/** How many values a call gives: 0, or 1 for one and more. Nothing for a name without a call, as in Crate::owner. */
const valuesAt = (tokens, at) => tokens[at + 1]?.value !== '(' ? undefined : tokens[at + 2]?.value === ')' ? 0 : 1;
/** Whether a name may be used as what a role makes. */
function fits(role, tokens, at) {
  const before = tokens[at - 1]?.value, isCall = tokens[at + 1]?.value === '(';
  if (role.kind === 'type') return true;
  if (role.kind === 'method') return (isCall || before === '::') && (role.args === undefined || !isCall || valuesAt(tokens, at) === role.args);
  if (role.kind === 'part') return !isCall && before !== '::';
  return !isCall && (before === '.' ? tokens[at - 2]?.value === role.inner : tokens.some(token => token.value === role.inner));
}
/** What a file must have for a closer look, when nothing else tells that it is about the class. */
const looksLike = ({ kind, old, inner }) => new RegExp(kind === 'type' ? `(?<![\\p{ID_Continue}$])${plain(old)}(?![\\p{ID_Continue}$])` : kind === 'constant' ? `\\b${plain(inner)}\\b[\\s\\S]*(?<![\\p{ID_Continue}$])${plain(old)}(?![\\p{ID_Continue}$])` : `(?<![\\p{ID_Continue}$])${plain(old)}\\s*\\(|::\\s*${plain(old)}(?![\\p{ID_Continue}$])`, 'u');

/**
 * what: { next, uri, position } of a rename. changed: what the engine changes, a list of { uri, text, edits }, an edit being { start, end, text }.
 * ask(method, params) asks the engine, textOf(uri) answers the text of a Java file, files() every Java file of the project, configText(file) a
 * lombok.config. isOver: whether nobody waits any more. Answers { files, unsure, isComplete }: files with all their edits where they change
 * otherwise, and whether every use was found. Nothing for a name that Lombok makes nothing from.
 */
async function restOfRename({ next, uri, position }, changed, { ask, textOf, files, wayTo = id => id, configText, isOver = () => false }) {
  const start = Date.now(), known = new Map(), unsure = [], asked = new Map(); let isComplete = true;
  const isLate = (from = start, limit = LIMIT) => isOver() || Date.now() - from > limit, quiet = (method, params) => Promise.resolve(ask(method, params)).catch(() => undefined);
  const fileOf = (id, text, edits = []) => { let source; const file = { uri: id, text, edits, get source() { return source ??= sourceOf(text); } }; known.set(keyOf(id), file); return file; };
  const open = async id => { const own = known.get(keyOf(id)); if (own) return own; const text = await textOf(id); return known.get(keyOf(id)) ?? (typeof text === 'string' ? fileOf(id, text) : undefined); };
  for (const file of changed) if (typeof file.text === 'string') fileOf(file.uri, file.text, [...file.edits]);
  const about = (file, offset) => ({ textDocument: { uri: file.uri }, position: pointAt(file.text, insideOf(file.text, offset)) }), isCovered = (file, from, to) => file.edits.some(one => one.start < to && from < one.end);
  /** Where a name is declared: { file, offset }, without a file when it can't be read. Nothing when the engine doesn't know it. */
  const define = (file, offset) => {
    const key = `${offset} ${keyOf(file.uri)}`; if (!asked.has(key)) asked.set(key, quiet(DEFINITION, about(file, offset)).then(async answer => {
      const [found] = [answer ?? []].flat(), range = found?.targetSelectionRange ?? found?.range; if (!range) return undefined;
      const target = await open(found.targetUri ?? found.uri).catch(() => undefined); return target ? { file: target, offset: offsetAt(target.text, range.start) } : {};
    }));
    return asked.get(key);
  };
  const doubt = (file, from, to, text) => { if (!unsure.some(item => item.file === file && item.from === from && item.text === text)) unsure.push({ file, from, to, text }); };

  /** The changes at the calls of an accessor. A field isOpen has the name of its getter, and is no call. */
  const callsIn = (file, { old }) => file.edits.filter(one => file.text.slice(one.start, one.end) === old && (/^\s*\(/u.test(file.text.slice(one.end, one.end + 200)) || /::\s*$/u.test(file.text.slice(Math.max(0, one.start - 200), one.start))));
  const isOwn = (role, place) => place?.file === role.home && (role.by.includes(place.offset) || role.hand.includes(place.offset) || place.offset === role.from);
  const drop = (file, one) => { file.edits.splice(file.edits.indexOf(one), 1); file.isOther = true; };
  const outcome = () => ({ files: [...known.values()].filter(file => file.isOther).map(file => ({ uri: file.uri, text: file.text, edits: file.edits.toSorted((a, b) => a.start - b.start || a.end - b.end) })), isComplete: isComplete && !isOver(),
    unsure: unsure.map(({ file, from, to, text }) => ({ uri: file.uri, range: { start: pointAt(file.text, from), end: pointAt(file.text, to) }, text })) });

  // ----- What is renamed
  const here = await open(uri); if (!here) return undefined;
  const caret = offsetAt(here.text, position), word = here.source.tokens.find(token => token.start <= caret && caret <= token.end && /^[\p{L}\p{Nl}_$]/u.test(token.value)); if (!word) return undefined;
  const isDeclared = subjectAt(here.source, word.start), found = isDeclared ? { file: here, offset: word.start } : await define(here, word.start); if (!found?.file) return undefined;
  const home = found.file, isMade = home.text[found.offset] === '@', named = isMade ? home.source.parts.find(node => node.type === 'type' && nameOf(home.source, node) === word.value) : partsAround(home.source.parts, found.offset).find(node => node.type === 'method' && node.isConstructor && node.name?.[0] === found.offset);
  const subject = subjectAt(home.source, named ? (named.type === 'type' ? named : typeAround(named))?.name[0] ?? -1 : found.offset);
  if (!subject) return ofMethod(home, partsAround(home.source.parts, found.offset).find(node => node.type === 'method' && node.name?.[0] === found.offset)); if (subject.name === next) return undefined;
  // At a use of a made member the engine changes nothing, and then the others may not change either.
  if (!isCovered(home, subject.offset, subject.offset + 1)) return undefined;
  const isType = subject.kind === 'type', typeName = nameOf(home.source, subject.type), roles = [];
  const rolesIn = async (file, make) => { if (/\blombok\b/u.test(file.text)) for (const role of make(await settingsFor(file.uri, configText))) roles.push({ ...role, home: file, from: ['getter', 'setter'].includes(role.role) ? subject.offset : undefined }); };
  await rolesIn(home, config => madeWith(home.source, subject, next, config));
  // A method with a builder names it after the type that it answers.
  if (isType) for (const file of [...known.values()]) if (/\bBuilder\b/u.test(file.text)) await rolesIn(file, config => madeByMethods(file.source, subject.name, next, config).filter(role => isCovered(file, role.start, role.start + 1)));
  const isEngines = role => (role.role === 'getter' || role.role === 'setter') && role.old === engineWord(role.role, subject), left = roles.filter(role => !isEngines(role));
  const lombok = /\blombok\b/u.test(home.text), mentions = lombok ? mentionsOf(home.source, subject) : [], partners = lombok ? partnersOf(home.source, subject) : [], fills = isType && lombok ? filled(home, subject) : undefined;
  if (!roles.length && !mentions.length && !partners.length && !fills) return undefined;

  for (const role of roles.filter(isEngines)) for (const file of [...known.values()]) for (const one of callsIn(file, role)) {
    // The engine takes isOpen(true) of the builder for the getter isOpen(). A comment is no value.
    if (role.args === 0 && /^\s*\(\s*[^\s)]/u.test(file.text.slice(one.end, one.end + 200)) && valuesAt(file.source.tokens, file.source.tokens.findIndex(token => token.start === one.start)) !== 0) drop(file, one);
    // And it makes getoName() from oName, where Lombok makes getOName().
    else if (one.text !== role.next) { drop(file, one); take(role, file, one.start); }
  }

  // ----- Its uses
  /** Changes a use, or says that nothing will have this name. */
  function take(role, file, from) {
    const to = from + role.old.length; if (isCovered(file, from, to)) return;
    if (role.next === undefined) return doubt(file, from, to, `Lombok makes no '${role.old}' any more when the name is '${next}'`);
    let text = role.next; const isAlone = ['part', 'constant'].includes(role.kind) && !/(?:\.|::)\s*$/u.test(file.text.slice(Math.max(0, from - 200), from)), owner = isAlone && role.kind === 'part' ? builderOf(home.source, subject, role) : undefined, meaning = isAlone && !role.hand.includes(from) ? meaningAt(file.source, from, text, owner) : undefined;
    if (meaning) {
      // In the builder itself the field can be told from a parameter of the same name.
      const [member] = partsAround(file.source.parts, from).filter(node => ['method', 'type', 'creation'].includes(node.type)); if (!owner || typeAround(member) !== owner || member.type !== 'method' || member.modifiers.includes('static')) return doubt(file, from, to, `There is a ${meaning} '${text}' here, so '${role.old}' keeps its name`);
      text = `this.${text}`;
    }
    file.edits.push({ start: from, end: to, text }); file.isOther = true;
  }
  /** Every use of the member at a place. Whether one of them shows that it is the one with, or the one without a value. */
  async function follow(role, file, from) {
    let isSure = role.args === undefined;
    for (const item of await quiet(REFERENCES, { ...about(file, from), context: { includeDeclaration: false } }) ?? []) {
      const target = await open(item.uri); if (!target) continue;
      let at = offsetAt(target.text, item.range.start); if (!target.text.startsWith(role.old, at)) [at] = nameIn(target.text, at, offsetAt(target.text, item.range.end));
      // Code that Lombok moves into a member of its own is known at the annotation only.
      if (!target.text.startsWith(role.old, at) || isPart(target.text[at + role.old.length])) { (role.moved ??= new Set()).add(target); continue; }
      const { tokens } = target.source, index = tokens.findIndex(token => token.start === at); if (index >= 0 && role.args !== undefined && valuesAt(tokens, index) !== undefined) { if (valuesAt(tokens, index) !== role.args) continue; isSure = true; }
      take(role, target, at);
    }
    return isSure;
  }
  const placesOf = (role, file) => role.kind === 'part' && file !== role.home || !file.text.includes(role.old) ? [] : file.source.tokens.flatMap((token, at, tokens) => token.value === role.old && !isCovered(file, token.start, token.end) && fits(role, tokens, at) &&
    (!role.within || role.within[0] <= token.start && token.end <= role.within[1]) ? [{ file, start: token.start, end: token.end, values: valuesAt(tokens, at) }] : []);
  /** Asks the names of some files for their declaration. isAll: also after a use was found, for those that the engine doesn't know. */
  async function look(role, list, { isAll = false, isEnough = isLate } = {}) {
    const places = list.flatMap(file => placesOf(role, file));
    for (let at = 0; at < places.length && (isAll || !role.isDone); at += TOGETHER) {
      if (isEnough() || asked.size > MOST) { isComplete = false; return; }
      const some = places.slice(at, at + TOGETHER).filter(item => !isCovered(item.file, item.start, item.end)), answers = await Promise.all(some.map(item => define(item.file, item.start)));
      for (const [index, { file, start: from, end: to, values }] of some.entries()) {
        const place = answers[index]; if (!place && isAll) doubt(file, from, to, `The Java engine can't tell what '${role.old}' is here. Lombok makes one from '${subject.name}'`);
        if (!isOwn(role, place) || isCovered(file, from, to)) continue;
        // The list of all uses takes the engine seconds when there are hundreds, so it is asked for once.
        take(role, file, from); if (!role.isSure && !role.moved?.has(file)) role.isSure = await follow(role, file, from); role.isDone ||= role.isSure || values !== undefined;
      }
    }
  }
  const near = new Set([home, ...[...known.values()].filter(file => file.edits.length)]);
  const naming = async (file, offset) => { for (const item of await quiet(REFERENCES, { ...about(file, offset), context: { includeDeclaration: false } }) ?? []) { const target = await open(item.uri).catch(() => undefined); if (target) near.add(target); } };
  const relatives = !isType && roles.length ? await family(home, subject.type) : { above: [], below: [] };
  if (left.some(role => role.kind !== 'part')) {
    if (!isType) for (const one of [{ file: home, node: subject.type }, ...relatives.below]) await naming(one.file, one.node.name[0]);
    for (const role of left) if (role.kind === 'type' && role.type !== subject.type) await naming(role.home, role.type.name[0]);
  }
  await Promise.all(left.map(async role => {
    // owner$set can be nothing else than what Lombok makes for the builder around it.
    if (role.kind === 'part' && role.old.includes('$')) { for (const item of placesOf(role, role.home)) take(role, role.home, item.start); return; }
    for (const from of role.hand) { take(role, role.home, from); await follow(role, role.home, from); role.isDone = true; }
    await look(role, [...near], { isAll: true });
    for (const file of role.moved ?? []) if (!near.has(file)) await look(role, [file], { isAll: true });
  }));
  await lookFar(left.filter(role => !role.isDone && role.kind !== 'part'));
  /** A file may use a member without naming its class: order.buyer().withOwner(..). Only for names that no use was found of. */
  async function lookFar(open) {
    if (!open.length) return; if (!files) { isComplete = false; return; }
    const from = Date.now(), isEnough = () => isLate() || isLate(from, FAR), ways = open.map(role => [role, looksLike(role)]), all = [...await files()].map(String).filter(id => ![...near].some(file => keyOf(file.uri) === keyOf(id)));
    for (let at = 0; at < all.length; at += TOGETHER * 2) {
      if (ways.every(([role]) => role.isDone)) return; if (isEnough()) { isComplete = false; return; }
      const some = await Promise.all(all.slice(at, at + TOGETHER * 2).map(async id => [id, await Promise.resolve(textOf(id)).catch(() => undefined)]));
      for (const [id, text] of some) for (const [role, way] of ways) if (!role.isDone && typeof text === 'string' && text.includes(role.old) && way.test(text) && !isOutput(wayTo(id), packageOf(text))) await look(role, [known.get(keyOf(id)) ?? fileOf(id, text)], { isEnough });
    }
  }

  // ----- What stands around it
  /** A method that somebody wrote, and that Lombok makes for a class of the same family from a field: Named.getName() and the getter of name. */
  async function ofMethod(file, node) {
    const type = node && typeAround(node), old = node && nameOf(file.source, node); if (!type || node.isConstructor || node.parameters.length > 1 || node.modifiers.some(word => ['private', 'static'].includes(word)) || !/^(?:get|set|is|with)\P{Ll}/u.test(old) || !isCovered(file, ...node.name)) return undefined;
    const { above, below } = await family(file, type), made = [];
    for (const { file: other, node: own, name } of [...above, ...below]) {
      if (!own || !/\blombok\b/u.test(other.text) || membersOf(own).some(one => one.type === 'method' && one.name && isSameName(nameOf(other.source, one), old))) continue;
      const config = await settingsFor(other.uri, configText);
      for (const offset of placesIn(other.source, own)) {
        const from = subjectAt(other.source, offset), item = from && namesFrom(other.source, from, from.name, config).find(one => one.word === old && one.kind === 'method' && !one.builder && (one.args ?? 1) === node.parameters.length); if (!item) continue;
        made.push({ ...item, old, home: other, hand: [offset] }); doubt(other, offset, offset + from.name.length, `Lombok makes '${old}' of '${name}' from the field '${from.name}', and it keeps its name`);
      }
    }
    if (!made.length) return undefined;
    for (const other of [...known.values()]) for (const one of callsIn(other, { old }).slice(0, MOST)) { const place = await define(other, one.start); if (made.some(role => isOwn(role, place))) drop(other, one); }
    return outcome();
  }
  /** The classes above and below a type, as { file, node, names }. names: the methods of one that is in a library, as [name, values]. */
  async function family(file, type) {
    const list = { above: [], below: [] }, [first] = await quiet('textDocument/prepareTypeHierarchy', about(file, type.name[0])) ?? []; if (!first) return list;
    const { tokens } = file.source, hasAbove = tokens.some(token => token.start > type.name[1] && token.end <= type.body.start && ['extends', 'implements'].includes(token.value));
    for (const [way, isWanted, into] of [['typeHierarchy/supertypes', hasAbove, list.above], ['typeHierarchy/subtypes', !['record', 'enum'].includes(type.word), list.below]]) {
      const seen = new Set(), queue = isWanted ? [first] : [];
      for (const item of queue) for (const other of queue.length > FAMILY || isLate() ? [] : await quiet(way, { item }) ?? []) {
        const id = `${other.uri} ${other.selectionRange?.start.line} ${other.selectionRange?.start.character} ${other.name}`; if (seen.has(id) || other.name === 'Object') continue; seen.add(id); queue.push(other);
        const own = await open(other.uri).catch(() => undefined), offset = own && offsetAt(own.text, other.selectionRange.start), node = own?.source.parts.find(part => part.type === 'type' && part.name[0] === offset);
        if (node) into.push({ file: own, node, name: other.name }); else if (!own && way.endsWith('supertypes')) into.push({ name: other.name, names: methodsIn(await quiet('textDocument/documentSymbol', { textDocument: { uri: other.uri } }) ?? []) });
      }
    }
    return list;
  }
  const accessors = roles.filter(item => ['getter', 'setter', 'with', 'withBy'].includes(item.role)), beside = [];
  // An interface of a class below may be fulfilled by what Lombok makes in this one.
  if (accessors.length) for (const { file, node } of relatives.below) if (between(file.source, node.name[1], node.body.start).some(token => token.value === 'implements')) beside.push(...(await family(file, node)).above.filter(one => one.node !== subject.type));
  for (const role of accessors) {
    const values = role.args ?? 1, isIt = (file, node) => node.type === 'method' && node.name && nameOf(file.source, node) === role.old && node.parameters.length === values;
    const above = [...relatives.above, ...beside].find(({ file, node, names }) => names ? names.some(([name, count]) => name === role.old && count === values) : membersOf(node).some(one => isIt(file, one)));
    // The engine changes a getter that somebody wrote in a class below, but not its uses.
    for (const { file, node, name } of relatives.below) for (const one of membersOf(node)) if (isIt(file, one)) if (isCovered(file, ...one.name)) await follow(role, file, one.name[0]); else doubt(file, ...one.name, `'${role.old}' in '${name}' overrides what Lombok makes from '${subject.name}', and won't any more`);
    if (role.next !== undefined) for (const [list, isAbove] of [[relatives.above, true], [relatives.below, false]]) for (const one of list) {
      const at = await memberIn(one, role); if (at === undefined) continue;
      if (isAbove) doubt(home, subject.offset, subject.offset + subject.name.length, `'${one.name}' has '${role.next}' already, and what Lombok makes from '${next}' takes its place in '${typeName}'`); else doubt(one.file, ...at, `'${role.next}' of '${one.name}' takes the place of what Lombok makes from '${next}' in '${typeName}'`);
    }
    if (!above) continue;
    doubt(home, subject.offset, subject.offset + subject.name.length, `'${role.old}' of '${typeName}' belongs to '${above.name}' as well, and Lombok won't make it any more`);
    // The engine changes the uses of the interface too, but not the interface.
    for (const file of [...known.values()]) for (const one of callsIn(file, role).slice(0, MOST)) {
      const place = await define(file, one.start);
      if (place && !roles.some(item => item.old === role.old && isOwn(item, place))) drop(file, one);
    }
  }

  await aroundBuilders(roles.filter(role => role.builder && role.kind === 'method'));
  /** Where a class has a member with the new name of a role that takes as many values: written, or made by Lombok. true for one in a library. */
  async function memberIn({ file, node, names }, role) {
    const values = role.args ?? 1; if (names) return names.some(([name, count]) => name === role.next && count === values) || undefined;
    const written = membersOf(node).find(one => one.type === 'method' && one.name && !one.isConstructor && nameOf(file.source, one) === role.next && one.parameters.length === values && !one.modifiers.includes('private')); if (written) return written.name;
    if (!/\blombok\b/u.test(file.text)) return undefined; const own = await settingsFor(file.uri, configText);
    for (const offset of placesIn(file.source, node)) { const from = subjectAt(file.source, offset); if (from && namesFrom(file.source, from, from.name, own).some(item => item.word === role.next && item.kind === 'method' && !item.builder && (item.args ?? 1) === values)) return [offset, offset + from.name.length]; }
    return undefined;
  }
  /** What somebody wrote in a builder of a class below, or asks for in an interface of a builder, goes by the names that Lombok makes. */
  async function aroundBuilders(members) {
    if (!members.length) return; const own = builderOf(home.source, subject, members[0]), above = [], below = []; if (own) { const around = await family(home, own); above.push(...around.above); below.push(...around.below); }
    if (members.some(role => role.builder.item.name === 'SuperBuilder')) for (const { file, node } of relatives.below) {
      const child = /\blombok\b/u.test(file.text) && subjectAt(file.source, node.name[0]), words = child ? namesFrom(file.source, child, child.name, await settingsFor(file.uri, configText)).map(item => item.word) : [];
      for (const one of membersOf(node)) if (one.type === 'type' && words.includes(nameOf(file.source, one)) && !below.some(item => item.node === one)) below.push({ file, node: one, name: nameOf(file.source, one) });
    }
    for (const role of members) {
      const isIt = count => role.role === 'clear' ? count === 0 : role.role === 'build' ? count === 1 : count > 0;
      for (const { file, node, name } of below) for (const one of membersOf(node)) {
        if (one.type !== 'method' || !one.name || one.isConstructor || nameOf(file.source, one) !== role.old || !isIt(one.parameters.length) || isCovered(file, ...one.name)) continue;
        if (role.next !== undefined && /@\s*(?:java\s*\.\s*lang\s*\.\s*)?Override\b/u.test(file.text.slice(one.start, one.name[0]))) { take(role, file, one.name[0]); await follow(role, file, one.name[0]); } else doubt(file, ...one.name, `'${role.old}' in '${name}' overrides what Lombok makes from '${subject.name}', and won't any more`);
      }
      const asks = above.find(({ file, node, names }) => names ? names.some(([name, count]) => name === role.old && isIt(count)) : membersOf(node).some(one => one.type === 'method' && one.name && nameOf(file.source, one) === role.old && isIt(one.parameters.length)));
      if (asks) doubt(home, subject.offset, subject.offset + subject.name.length, `'${role.old}' of '${role.builder.name}' belongs to '${asks.name}' as well, and Lombok won't make it any more`);
    }
  }

  // ----- What won't work with the new name
  const others = isType ? [] : placesIn(home.source, subject.type).filter(from => from !== subject.offset);
  const config = roles.length ? await settingsFor(home.uri, configText) : undefined, twins = new Map(config && subject.kind !== 'parameter' ? others.flatMap(from => { const other = subjectAt(home.source, from); return other ? namesFrom(home.source, other, other.name, config).filter(item => item.word && item.kind !== 'part').map(item => [`${item.kind === 'method' && !item.builder} ${item.args} ${item.word}`, [from, from + other.name.length, other.name]]) : []; }) : []);
  for (const role of roles) {
    if (role.next === undefined) { if (role.role === 'build one') doubt(home, subject.offset, subject.offset + subject.name.length, `Lombok finds no singular for '${next}'. @Singular has to name it`); continue; }
    const type = role.builder ? builderOf(home.source, subject, role) : role.type ?? subject.type, twin = role.kind === 'part' ? undefined : twins.get(`${role.kind === 'method' && !role.builder} ${role.args} ${role.next}`);
    if (twin) doubt(home, twin[0], twin[1], `Lombok makes '${role.next}' from the field '${twin[2]}' already`);
    if (role.kind === 'method' || role.kind === 'type') for (const node of membersOf(type)) if (node.type === role.kind && node.name && !node.isConstructor && !role.hand.includes(node.name[0]) && (role.kind === 'type' ? nameOf(role.home.source, node) === role.next : isSameName(nameOf(role.home.source, node), role.next)))
      doubt(role.home, ...node.name, `There is already a ${role.kind === 'type' ? 'class' : 'method'} '${nameOf(role.home.source, node)}' here, and Lombok makes no '${role.next}' beside it`);
  }
  for (const item of mentions) doubt(home, item.start, item.end, `@${item.name} names '${subject.name}' in a text, which is not changed`);
  for (const item of partners) doubt(home, item.start, item.end, `toBuilder() takes the parameter and the field '${subject.name}' for one by their name`);
  if (fills) doubt(home, fills.start, fills.end, `Lombok adds to '${subject.name}' because of its name, and will make a class of this name again`);
  return outcome();
}

/** The methods of a class in a library, as [name, how many values]. */
const methodsIn = symbols => symbols.flatMap(({ name, children }) => { const [, own, values] = /^([^(]+)\((.*)\)/u.exec(name) ?? []; return [...own ? [[own, values.trim() ? values.replace(/<[^>]*>/gu, '').split(',').length : 0]] : [], ...methodsIn(children ?? [])]; });
/** The annotation that makes Lombok add to a class of this name, when the renamed one is the builder of the class around it. */
function filled(home, subject) {
  const around = typeAround(subject.type); if (!around) return undefined;
  const isBuilt = onType(home.source, around).some(item => ['Builder', 'SuperBuilder'].includes(item.name) && !item.args.has('builderClassName')); return isBuilt && subject.name === `${nameOf(home.source, around)}Builder` ? { start: subject.offset, end: subject.offset + subject.name.length } : undefined;
}

/**
 * The declaration that Lombok made the name at a place from: { uri, offset, name, isNamed }. Nothing for a name that is written somewhere, and
 * for one that comes from no other, as the "log" of @Slf4j. isNamed: the engine leads to the declaration itself and not to an annotation, as it
 * does for the plain getters and for every use of a field.
 */
async function madeFrom({ uri, position }, { ask, textOf, configText }) {
  const text = await textOf(uri); if (typeof text !== 'string') return undefined;
  const here = sourceOf(text), caret = offsetAt(text, position), token = here.tokens.find(item => item.start <= caret && caret <= item.end && /^[\p{L}\p{Nl}_$]/u.test(item.value)); if (!token || subjectAt(here, token.start)) return undefined;
  const define = async (id, point) => {
    const [found] = [await ask(DEFINITION, { textDocument: { uri: id }, position: point }) ?? []].flat(), range = found?.targetSelectionRange ?? found?.range, target = found && (found.targetUri ?? found.uri), own = range && await textOf(target);
    return typeof own === 'string' ? { uri: target, text: own, offset: offsetAt(own, range.start), source: sourceOf(own) } : undefined;
  };
  const found = await define(uri, pointAt(text, insideOf(text, token.start))); if (!found || !/\blombok\b/u.test(found.text)) return undefined;
  const config = await settingsFor(found.uri, configText), origin = originOf(found.source, found.offset, token.value, config); if (origin) return { uri: found.uri, offset: origin.offset, name: origin.name, isNamed: found.text[found.offset] !== '@' };
  // The builder of a method is called after the type that the method answers.
  const at = answerOf(found.source, found.offset, token.value, config), type = at === undefined ? undefined : await define(found.uri, pointAt(found.text, at)), own = type && subjectAt(type.source, type.offset);
  return own?.kind === 'type' ? { uri: type.uri, offset: own.offset, name: own.name, isNamed: false } : undefined;
}

module.exports = { insideOf, madeFrom, restOfRename };
