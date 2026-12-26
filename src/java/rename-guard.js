'use strict';

const { smallChange } = require('./introduce');
const { javaFile } = require('./java-syntax');
const { insideOf, restOfRename } = require('./lombok-rename');
const { offsetAt, pointAt } = require('./usage-target');

// With Lombok in the engine the members that it makes stand, for the engine, at the annotation that made them. A rename of a field changes the
// getter as well, and the engine writes the new name of the getter over "@Getter". What Lombok puts into a class never stands anywhere else than
// at an annotation, so a change there is left out unless it is the annotation that gets another name.
// The same happens to a name in code that Lombok moves into a member of its own, as the value of a lazy getter: the engine knows it at the annotation
// only. Asked for the declaration of the name where it really stands, it answers right, so these names are looked up and changed as well.

const RENAME = 'textDocument/rename', DEFINITION = 'textDocument/definition', FILES = 'workspace/willRenameFiles', WORD = /[\p{ID_Start}_$][\p{ID_Continue}$]*/u;
/** What people read when the comparison of the two texts gave up, see smallChange. */
const TOO_MUCH = 'This changes too much in a file with Lombok to be sure that nothing breaks. Nothing was renamed.';
/** At a use of a name that is declared nowhere: the engine would change the uses, and Lombok makes the old name again. */
const MADE = 'Lombok makes this name, so it can\'t be changed here. Nothing was renamed.';
/** So many places of one file are asked for their declaration. */
const MOST = 400;

/** The words of the name at a place, with those that qualify it: a package that is renamed may qualify an annotation. */
function namesAt(text, offset) {
  const before = /[\p{ID_Continue}$.]*$/u.exec(text.slice(0, offset))[0], after = /^[\p{ID_Continue}$.]*/u.exec(text.slice(offset))[0];
  return new Set((before + after).split('.').filter(Boolean));
}
/** Every part of the paths of files that get another place, for the same reason. */
const namesOf = files => new Set((files ?? []).flatMap(({ oldUri }) => { let text = String(oldUri); try { text = decodeURIComponent(text); } catch { /* It stays as it is. */ } return text.replace(/\.java$/iu, '').split('/'); }).filter(Boolean));

/** Where the package statement and the imports of a file end. */
const headEnd = text => { const type = javaFile(text).parts.find(node => node.type === 'type' && !node.parent)?.start ?? 0; return [...text.slice(0, type).matchAll(/^[ \t]*(?:import|package)\b[^;]*;/gmu)].reduce((end, item) => item.index + item[0].length, 0); };
/** Behind the sign of an annotation, also with the package before its name: @lombok.Getter. */
const BEHIND = /@\s*(?:[\p{ID_Continue}$]+\s*\.\s*)*$/u;
/**
 * what: { old, next } of a rename. Behind the imports no other word goes than the name and those that are made from it, and each becomes its own
 * new one: in a lazy value with a lambda the engine writes the new name of a getter over a word in the lambda, or over the whole of it.
 * head: where the imports end.
 */
function isDamage(text, { start, end, text: now }, names, what, head) {
  const old = text.slice(start, end), words = old.match(new RegExp(WORD, 'gu')) ?? [];
  if ((old.trimStart()[0] === '@' || BEHIND.test(text.slice(Math.max(0, start - 200), start))) && !names.has(words[0])) return true;
  if (!what?.old || start < head) return false;
  if (/[^\p{ID_Continue}$.\s]/u.test(old)) return true; if (!words.length) return false;
  if (!words.some(word => names.has(word) || word.toLowerCase().endsWith(baseOf(what.old, true).toLowerCase()))) return true;
  const own = [[], [{ isFlag: true }], [{ isFlag: true, isCall: true }]].map(way => wordFor(old, what, ...way)).filter(Boolean);
  return own.length > 0 && !own.includes(now) && WORD.exec(now)?.[0] === now;
}

const upper = text => text.charAt(0).toUpperCase() + text.slice(1), isSame = (a, b) => { try { return a === b || decodeURIComponent(a) === decodeURIComponent(b); } catch { return false; } };
/** The name that Lombok takes for the accessors of a field: isOpen of a boolean counts as open. */
const baseOf = (name, isBoolean) => upper(isBoolean && /^is\P{Ll}/u.test(name) ? name.slice(2) : name);
/** The new word for one that may stand for the renamed name: the name itself, or an accessor that Lombok makes from it. A field isOpen has the getter isOpen(). */
function wordFor(word, { old, next }, { isFlag = false, isCall = false } = {}) {
  if (word === old && !(isFlag && isCall)) return next;
  const [, kind, rest] = /^(get|set|is)(.+)$/u.exec(word) ?? [];
  return kind && [baseOf(old, false), baseOf(old, true)].includes(rest) ? kind + baseOf(next, isFlag) : undefined;
}
/** Whether a boolean field is declared at a place. */
const isFlagAt = (text, at, name) => /\bboolean\s+$/u.test(text.slice(Math.max(0, at - 200), at)) && !/^\s*\(/u.test(text.slice(at + name.length));
const PIECES = /[\p{ID_Continue}$]+|[^\p{ID_Continue}$]+/gu, written = (text, edits) => edits.toReversed().reduce((now, one) => now.slice(0, one.start) + one.text + now.slice(one.end), text);
/**
 * The words that a change writes over. The engine answers with one piece from the first place of a file to the last, however many lines lie between
 * them. Nothing when it changes more than words: then it stands on something that is no name.
 */
function wordsOf(text, { start, end, text: now }) {
  const old = text.slice(start, end).match(PIECES) ?? [], next = now.match(PIECES) ?? []; if (old.length !== next.length) return undefined;
  const words = []; let at = start;
  for (const [index, piece] of old.entries()) { if (piece !== next[index]) { if (!WORD.test(piece) || !WORD.test(next[index])) return undefined; words.push({ start: at, end: at + piece.length, text: next[index] }); } at += piece.length; }
  return words;
}
/** The changes of a text of which some, `later`, name places of the text after the others. Those that touch each other become one. */
function together(before, first, later) {
  const after = written(before, first), items = [...later.map(one => ({ ...one, isLater: true }))], groups = []; let shift = 0;
  for (const one of first) { items.push({ start: one.start + shift, end: one.start + shift + one.text.length, from: one }); shift += one.text.length - (one.end - one.start); }
  for (const item of items.sort((a, b) => a.start - b.start || a.end - b.end)) { const last = groups.at(-1); if (last && item.start <= last.end) { last.items.push(item); last.end = Math.max(last.end, item.end); } else groups.push({ start: item.start, end: item.end, items: [item] }); }
  let moved = 0;
  return groups.map(({ start, end, items: own }) => {
    const from = start - moved, changes = own.filter(item => item.isLater).map(item => ({ ...item, start: item.start - start, end: item.end - start })); for (const { from: one } of own) if (one) moved += one.text.length - (one.end - one.start);
    return { start: from, end: end - moved, text: written(after.slice(start, end), changes) };
  });
}
/** Where a declaration really stands. A constructor that Lombok makes stands at an annotation; the class has its name. Nothing for a name that Lombok makes. */
const realPlace = (text, offset, old) => text[offset] === '@' ? javaFile(text).parts.find(node => node.type === 'type' && text.slice(...node.name) === old)?.name[0] : offset;

/**
 * The answer of the engine to a rename without the changes that would destroy annotations. `textOf(uri)` answers the text of a Java file, that
 * of the editor when it is open. An answer without such a change goes on as it came. The parts of an answer count one after the other: the
 * places in a second one for a file are those after the first, and a file may have another address by then.
 * what: { old, next, uri, position, declared } of a rename. `declared(uri, position)` asks where a name is declared: { uri, start }.
 * rest: what else has to change, asked with the files as they are changed so far: { files, unsure, isComplete }, see lombok-rename.js.
 */
async function withoutDamage(edit, names, textOf, what, rest) {
  const hasLombok = file => file.hasLombok ??= /\blombok\b/u.test(file.before);
  const isList = Array.isArray(edit?.documentChanges), items = isList ? edit.documentChanges : Object.entries(edit?.changes ?? {}).map(([uri, edits]) => ({ textDocument: { uri }, edits }));
  const files = new Map(), moved = [];
  const first = uri => moved.reduceRight((now, [from, to]) => now === to ? from : now.startsWith(to + '/') ? from + now.slice(to.length) : now, uri);
  for (const item of items) {
    if (item.kind === 'rename') { moved.push([item.oldUri, item.newUri]); continue; }
    if (!item.edits?.length) continue;
    const uri = first(item.textDocument.uri), file = files.get(uri) ?? { uri, items: [], before: await textOf(uri) }; files.set(uri, file); file.items.push(item);
    if (typeof file.before !== 'string') continue;
    const text = file.after ?? file.before, eol = text.includes('\r\n') ? '\r\n' : '\n';
    const edits = item.edits.map(one => ({ start: offsetAt(text, one.range.start), end: offsetAt(text, one.range.end), text: one.newText.replace(/\r\n|\r|\n/gu, eol) })).sort((a, b) => a.start - b.start || a.end - b.end);
    let at = 0, after = ''; for (const one of edits) { after += text.slice(at, one.start) + one.text; at = one.end; } file.after = after + text.slice(at);
    file.edits = file.edits ? together(file.before, file.edits, edits) : edits;
  }
  /** What changes in a file word by word, and what of it is no damage. Only a file with Lombok can have some. */
  const look = file => {
    if (file.small) return file.small; const { before, edits } = file, words = edits.map(one => [one, wordsOf(before, one)]), large = words.filter(([, own]) => !own).map(([one]) => one), split = words.flatMap(([, own]) => own ?? []); let isLost = false;
    if (large.length) {
      const { edits: small, fresh, stayed } = smallChange(before, written(before, large)); isLost = !stayed.size && fresh.length > 50;
      if (isLost && !hasLombok(file)) return file.small = { isLost: false, all: edits, good: edits };
      split.push(...small.flatMap(one => wordsOf(before, one) ?? [one]));
    }
    const all = split.sort((a, b) => a.start - b.start || a.end - b.end), head = headEnd(before); return file.small = { isLost, all, good: hasLombok(file) ? all.filter(one => !isDamage(before, one, names, what, head)) : all };
  };
  const given = new Map(), hurt = [];
  for (const file of files.values()) {
    if (file.after === undefined || file.after === file.before || !hasLombok(file)) continue;
    const { isLost, all, good } = look(file); if (isLost) throw Error(TOO_MUCH);
    if (good.length < all.length) hurt.push(file);
  }
  if (hurt.length && what?.old) {
    const target = await what.declared(what.uri, what.position), text = target && await textOf(target.uri);
    if (typeof text === 'string' && realPlace(text, offsetAt(text, target.start), what.old) === undefined) throw Error(MADE);
    for (const file of hurt) file.more = await hidden(file, what, [...files].map(([uri, own]) => ({ uri, own })), look);
  }
  const all = file => [...look(file).good, ...file.more ?? []].sort((a, b) => a.start - b.start || a.end - b.end), more = await rest?.([...files.values()].map(file => ({ uri: file.uri, text: file.before, edits: file.after === undefined ? [] : all(file) }))), others = new Map(more?.files.map(file => [file.uri, file])), added = [];
  const answered = (before, edits, note) => edits.map(one => ({ range: { start: pointAt(before, one.start), end: pointAt(before, one.end) }, newText: one.text, ...note !== undefined && { annotationId: note } }));
  for (const file of new Set([...hurt, ...[...files.values()].filter(({ uri }) => others.has(uri))])) {
    const good = others.get(file.uri)?.edits ?? all(file), [head, ...later] = file.items, note = head.edits[0].annotationId; for (const item of later) given.set(item, undefined);
    given.set(head, good.length ? { ...head, edits: answered(file.before, good, note) } : undefined);
  }
  for (const { uri, text, edits } of others.values()) if (!files.has(uri)) added.push({ textDocument: { uri, ...isList && { version: null } }, edits: answered(text, edits) });
  if (more) edit = { ...edit, lombok: { unsure: more.unsure, isComplete: more.isComplete } };
  if (!given.size && !added.length) return edit;
  // A file that gets another place has its old one only before that.
  const left = [...added, ...items.flatMap(item => given.has(item) ? given.get(item) ?? [] : [item])];
  return isList ? { ...edit, documentChanges: left } : { ...edit, changes: Object.fromEntries(left.map(item => [item.textDocument.uri, item.edits])) };
}

/** The places in a file that stand for the renamed name although the engine did not say so. */
async function hidden(file, what, files, look) {
  const { good } = look(file), { tokens } = javaFile(file.before), places = tokens.filter(token => wordFor(token.value, what) && !good.some(one => one.start < token.end && token.start < one.end));
  const found = await Promise.all(places.slice(0, MOST).map(async token => {
    const target = await what.declared(file.uri, pointAt(file.before, insideOf(file.before, token.start))), other = target && files.find(({ uri }) => isSame(uri, target.uri))?.own;
    if (typeof other?.after !== 'string') return undefined;
    const at = realPlace(other.before, offsetAt(other.before, target.start), what.old), small = look(other); if (at === undefined || small.isLost || !small.good.some(one => one.start <= at && at < one.end)) return undefined;
    return { start: token.start, end: token.end, text: wordFor(token.value, what, { isFlag: isFlagAt(other.before, at, what.old), isCall: tokens[tokens.indexOf(token) + 1]?.value === '(' }) };
  }));
  return found.filter(Boolean);
}

/**
 * Goes around the way of a request to the engine, for the renames of Rocketbrain and those of the editor itself. A rename also changes what
 * Lombok makes from the name; its answer has a part "lombok" then: { unsure, isComplete }. With engineOnly it doesn't, and is what the engine says.
 * files() answers the Java files of the project, wayTo(uri) the way to one from the folder of the project, configText(file) the text of a lombok.config, which is read from the disk without it.
 */
const guardRenames = (next, textOf, { files, wayTo, configText } = {}) => async (type, asked, token, send) => {
  const method = type.method ?? type; if (method !== RENAME && method !== FILES) return next(type, asked, token, send);
  const { engineOnly = false, ...param } = asked, answer = await next(type, param, token, send); if (!answer) return answer;
  if (method === FILES) return withoutDamage(answer, namesOf(param.files), textOf);
  const { uri } = param.textDocument, text = await textOf(uri); if (typeof text !== 'string') return withoutDamage(answer, new Set(), textOf);
  const declared = async (id, position) => {
    const [found] = [await Promise.resolve(next(DEFINITION, { textDocument: { uri: id }, position }, token, send)).catch(() => undefined) ?? []].flat(), range = found?.targetSelectionRange ?? found?.range;
    return range && { uri: found.targetUri ?? found.uri, start: range.start };
  };
  const offset = offsetAt(text, param.position), old = javaFile(text).tokens.find(item => item.start <= offset && offset <= item.end && /^[\p{ID_Start}_$]/u.test(item.value))?.value;
  // A search that breaks off leaves the answer of the engine as it is, and the places that are missing are looked for afterwards.
  const ask = (name, value) => next(name, value, token, send), rest = changed => restOfRename({ next: param.newName, uri, position: param.position }, changed, { ask, textOf, files, wayTo, configText, isOver: () => token?.isCancellationRequested === true }).catch(() => ({ files: [], unsure: [], isComplete: false }));
  return withoutDamage(answer, namesAt(text, offset), textOf, { old, next: param.newName, uri, position: param.position, declared }, engineOnly || !old ? undefined : rest);
};

module.exports = { MADE, TOO_MUCH, guardRenames, namesAt, namesOf, realPlace, withoutDamage, wordsOf };
