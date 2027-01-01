'use strict';

// Asks the Java engine what the marks of inheritance and recursion need (inheritance-marks.js) and hands the marks of the Java files on
// screen to the workbench, which draws them and comes back for a tooltip or a click (desktop/workbench/rocketbrainGutterMarks.ts).
// The engine is asked little: only about the lines on screen and those around them, a few questions at a time, and no longer once the
// text has changed. An answer holds until something it rests on has changed: a declaration in this text or in another one (outline),
// a file on the disk, or the project. What is written within a method makes no answer old. Until it is asked again an old answer is
// still drawn; a tooltip and a click never use the places of an answer that is older than the last edit.
// Where the engine names too much or nothing, the texts of the classes decide: a lambda is no class, a method of an interface is
// implemented in classes below it alone, and the engine leaves out what stands above such a method and what is declared below without a body.

const fs = require('node:fs/promises');
const path = require('node:path');
const { isFunctionAt } = require('../code-vision');
const { onDidChangeModel } = require('../project-model-changes');
const { source } = require('./class-members');
const { localUri } = require('./dependency-workspace');
const { MOST_LISTED, bodiesOf, bodyAt, byName, difference, identities, keyOf, listTitle, marksOf, methodAt, moveFound, namedMethod, outline, plan, questions, rowOf, scan, targetAt, targetName, targetNamed, tooltip } = require('./inheritance-marks');
const { superOfInterface } = require('./interface-supers');
const { destination, requestLocations } = require('./navigation-symbols');
const { placeNames } = require('./quick-definition-vscode');
const { countedPlaces, declaredAgain, fileKey, standsIn } = require('./real-implementations');
const { offsetAt, pointAt } = require('./usage-target');

const START = 'rocketbrain.desktop.gutterMarks.start', SET = 'rocketbrain.desktop.gutterMarks.set', FIND = 'rocketbrain.desktop.findUsagesWindow';
const DESCRIBE = 'rocketbrain.java.inheritanceMarks.describe', NAVIGATE = 'rocketbrain.java.inheritanceMarks.navigate';
// Settings > Editor > General > Gutter Icons: the row that shows each kind of mark. A class is shown with the methods of its kind.
const SETTINGS = { implemented: 'gutterImplementedMethod', implementing: 'gutterImplementingMethod', overridden: 'gutterOverriddenMethod', overriding: 'gutterOverridingMethod', recursive: 'gutterRecursiveCall' };
const QUESTION = { implementing: 'super', overriding: 'super', implemented: 'implementation', overridden: 'implementation' };
// A longer text gets no marks; of more targets than MOST the rest is left out; the engine has TIMEOUT for an answer.
const MAX_TEXT = 512 * 1024, MOST = 500, TIMEOUT = 15000;
// Texts kept: those on screen and the ones seen last. The files with the targets are kept until they change on the disk, up to so many letters in all.
const MOST_TEXTS = 24, MOST_LETTERS = 8 * 1024 * 1024;
const KINDS = ['super', 'implementation', 'declaration'];

/**
 * most: the questions one round may ask; reach: the lines around those on screen that are asked about; delay: how long the text has to
 * rest before it is read again; together: the questions under way at a time; retry: how long a question the engine could not answer is
 * left alone. After that it is asked again, and each time it fails once more it rests twice as long.
 */
function registerInheritanceMarks(vscode, { java, output, mode = () => 'intellij', most = 120, reach = 60, delay = 350, together = 4, retry = 30000 } = {}) {
  const states = new Map(), timers = new Map(), due = new Map(), library = new Map(), disk = new Map(), listeners = []; let letters = 0;
  // A scroll is answered sooner than typing; texts that were not typed in wait longest.
  const soon = Math.min(150, delay), late = 3 * delay;
  // isDrawn: the workbench has said that it draws the marks.
  let disposed = false, isDrawn = false;
  const execute = (...args) => Promise.resolve(vscode.commands.executeCommand(...args)), quiet = promise => promise.then(undefined, () => undefined);
  const isSame = (a, b) => a.toString() === b.toString() || a.scheme === 'file' && b.scheme === 'file' && !path.relative(a.fsPath, b.fsPath);
  const holds = ({ start, end }, { line, character }) => (start.line < line || start.line === line && start.character <= character) && (line < end.line || line === end.line && character <= end.character);
  const setting = name => vscode.workspace.getConfiguration('rocketbrain.editor').get(name, true) !== false;
  const shownKinds = () => new Set(setting('gutterIcons') ? Object.keys(SETTINGS).filter(kind => setting(SETTINGS[kind])) : []);
  const editorsOf = document => (vscode.window.visibleTextEditors ?? []).filter(editor => editor.document === document);
  const linesOf = document => editorsOf(document).flatMap(editor => (editor.visibleRanges ?? []).map(range => [range.start.line, range.end.line]));
  const usable = document => Boolean(document) && !document.isClosed && document.languageId === 'java' && localUri(document.uri) && Boolean(vscode.workspace.getWorkspaceFolder(document.uri));
  const note = (what, error) => output?.appendLine?.(`Inheritance marks: ${what}: ${error instanceof Error ? error.message : String(error)}`);

  // ---- What the answers rest on ---------------------------------------------------------------------------------------------
  // What happens is counted, and an answer knows when it was asked for. moved: the last edit of a text or change of a file, from which on
  // the places in an answer may be others. last and named: since when the answers are old, all of them or those that rest on a name; saved,
  // read and whole concern the answers that were asked for before a text was saved, read again or had its brackets closed.
  // typed: the last edit of a text, and taken: the last one that the engine is known to have taken in.
  let clock = 0, moved = 0, passing, passesAt = 0, typed = 0, taken = 0, taking;
  const last = { all: 0, saved: 0, read: 0, whole: 0 }, named = new Map(), passed = new Set();
  // What was read of each text, which ones were edited since, and which are not saved.
  const outlines = new Map(), unread = new Set(), unsaved = new Set();
  // Since when the places in a file are others: edited of one that is open, changed of all the others.
  const edited = new Map(); let changed = 0;
  const isNamed = (name, at) => at < (named.get(name) ?? 0);
  // Whether a class has others below it is told by the heads of the classes alone, a method by its name too, and where a call goes by the code
  // before it and the methods and fields which that code names. The same holds for a method whose class takes its types from such code.
  const isOld = ({ basis: now, uses, parameters, name }, { at, rests, basis, until = Infinity }) => at < last.all || rests.some(what => at < last[what]) || Date.now() >= until ||
    basis !== now || Boolean(uses) && [...named].some(([word, since]) => at < since && uses(word)) || Boolean(parameters) && isNamed(name, at);
  const isBroken = () => [...outlines.values()].some(text => text && !text.isWhole);
  /** When a question is asked, and in which case its answer has to be asked for again later. */
  const stamp = item => ({ at: clock, basis: item.basis, rests: [unsaved.size && 'saved', unread.size && 'read', isBroken() && 'whole'].filter(Boolean) });
  /** An answer that was found with the help of another one is as old as that one becomes. */
  const restOn = (asked, { rests }) => { for (const what of rests) if (!asked.rests.includes(what)) asked.rests.push(what); };
  const forget = () => { outlines.clear(); unread.clear(); named.clear(); edited.clear(); last.all = ++clock; };
  /** Reads a text that is new here or was edited, and makes the answers old that rest on what has changed. Nothing for one that is too long. */
  function read(document) {
    const key = document.uri.toString(), before = outlines.get(key), isEdited = unread.has(key), isNew = !outlines.has(key); let file, after;
    try {
      // Nothing is known of a text behind the others that was edited before it was ever read, as by a refactoring.
      if (before || editorsOf(document).length) { const text = document.getText(); if (text.length <= MAX_TEXT) { file = source(text); after = outline(file); } }
      // What an open bracket hides is neither gone nor changed: until it is closed the declarations count as they were before.
      if (before && after?.isOpen) after = { ...after, frame: before.frame, names: before.names };
    } finally {
      clock++; outlines.set(key, after); unread.delete(key); const isUnsaved = isNew && document.isDirty === true; if (isUnsaved) unsaved.add(key);
      const { isAll, names } = before && after ? difference(before, after) : { isAll: isEdited || isUnsaved, names: [] };
      if (isAll) { last.all = clock; named.clear(); } else for (const name of names) named.set(name, clock);
      if (isEdited) last.read = clock;
      if (after?.isWhole && before?.isWhole === false) last.whole = clock;
    }
    return file;
  }
  /** Makes answers old after a while: the engine hears of what happened to a file or to the project a moment later than this side. */
  function renew(wait, what = 'all') {
    if (what === 'all') changed = moved = ++clock;
    passed.add(what); passesAt = Math.max(Date.now() + wait, passesAt); clearTimeout(passing);
    passing = setTimeout(() => { clock++; for (const name of passed) last[name] = clock; passed.clear(); passesAt = 0; for (const document of shown()) schedule(document, 0); }, passesAt - Date.now()); passing.unref?.();
  }

  // ---- Texts of the targets -------------------------------------------------------------------------------------------------
  // seen: what one question has read, for as long as no text changes. A text of a library never does, so a few of those are kept.
  // asked: the questions it needs first, each asked once for all that need it. mayStart: whether the engine is started for it.
  const reading = (mayStart = false) => ({ at: moved, texts: new Map(), asked: new Map(), mayStart }), made = text => { let file; return text.length <= MAX_TEXT ? { text, get file() { return file ??= source(text); } } : undefined; };
  const openText = uri => vscode.workspace.textDocuments.find(document => !document.isClosed && isSame(document.uri, uri))?.getText();
  async function textAt(uri, seen) {
    const key = uri.toString(); if (seen.at !== moved) { seen.at = moved; seen.texts.clear(); seen.asked.clear(); }
    const kept = seen.texts.get(key) ?? library.get(key); if (kept) return kept;
    const text = (async () => {
      const opened = openText(uri); if (opened !== undefined) return made(opened);
      if (uri.scheme !== 'file') return made((await vscode.workspace.openTextDocument(uri)).getText());
      // A file is read again only when it is another one on the disk.
      const { mtimeMs, size } = await fs.stat(uri.fsPath), old = disk.get(key), isKept = old?.mtimeMs === mtimeMs && old.size === size, text = isKept ? old.text : await fs.readFile(uri.fsPath, 'utf8');
      letters -= disk.get(key)?.text.length ?? 0; disk.delete(key);
      if (text.length <= MAX_TEXT) { disk.set(key, { mtimeMs, size, text }); letters += text.length; }
      for (const [first, { text: { length } }] of disk) { if (letters <= MOST_LETTERS) break; letters -= length; disk.delete(first); }
      return made(text);
    })().catch(() => undefined);
    seen.texts.set(key, text);
    if (uri.scheme !== 'file') { for (const old of library.keys()) { if (library.size < MOST_TEXTS) break; library.delete(old); } library.set(key, text); void text.then(value => { if (!value && library.get(key) === text) library.delete(key); }); }
    return text;
  }
  /** What stands at a place the engine named; of a text that cannot be read the name of the file tells it. */
  async function targetOf(place, seen) {
    const read = await textAt(place.uri, seen), found = read && targetAt(read.text, offsetAt(read.text, place.range.start), read.file);
    // Without a text nobody knows whether the method has a body (isUnread): that is asked again.
    return found ?? { ...targetNamed(place.uri.path, place.label, place.uri.scheme === 'jdt'), isUnread: !read };
  }
  /** How the places of the project are read one after the other (real-implementations.js). */
  const reader = (seen, token) => ({ read: place => place.uri.scheme === 'file' ? textAt(place.uri, seen) : undefined, check: () => { if (token.isCancellationRequested) throw Error('called off'); } });
  /**
   * The places that are classes or methods: a lambda and a method reference implement an interface, too, but they are no targets.
   * need: how many have to be found before the rest is taken as it comes; bounds: which of them count for a method of an interface.
   * Of a file that cannot be read the word of the engine is taken.
   */
  const real = (places, need, seen, token, bounds) => countedPlaces(places, { need, ...reader(seen, token), counts: (place, read, offset) => !(read && isFunctionAt(read.text, offset)) && (!bounds || bounds(place, read, offset)) });
  /**
   * The class at a place of an answer about a class, also when it has moved in its text since. While no head of a class changes, and only
   * so long the answer holds, the classes of a text keep their numbers (outline). number: null at a lambda, nothing in a file that is not open.
   */
  const numbers = new WeakMap(), numbersOf = file => { if (!numbers.has(file)) numbers.set(file, outline(file).classes); return numbers.get(file); };
  async function numberIn(place, seen) {
    const read = openText(place.uri) === undefined ? undefined : await textAt(place.uri, seen); if (!read) return;
    const body = bodyAt(read.file, offsetAt(read.text, place.range.start)); place.number = body ? numbersOf(read.file).get(body.start) ?? null : null;
  }
  const classIn = (place, { text, file }) => place.number === undefined ? bodyAt(file, offsetAt(text, place.range.start)) : bodiesOf(file).find(({ body }) => numbersOf(file).get(body.start) === place.number)?.body;
  /** Which methods count for one of an interface: those of the classes below it, if all of these are known. */
  async function boundsOf(state, item, seen, token, asked) {
    const { places, isCut } = await classAnswer(state, item, seen, token, asked); return isCut ? undefined : standsIn(places, classIn);
  }
  /** Where the classes below declare a method anew without a body. The engine names only methods that have one. */
  async function declaredBelow(state, item, need, seen, token, asked) {
    const { places } = await classAnswer(state, item, seen, token, asked), above = await textAt(state.document.uri, seen);
    return above ? declaredAgain(places, { file: above.file, at: item.at, name: item.name }, { need, ...reader(seen, token), classIn }) : [];
  }

  // ---- What is known about a text ---------------------------------------------------------------------------------------------
  // values: the answers by their question; failed: the questions the engine could not answer; kept: what is known of declarations that
  // cannot be read at the moment, because a statement around them is still being typed.
  /** The number of targets below a class, while that is known. */
  const countOf = (state, key) => { const value = state.values.get(key); return value && !isOld({}, value) ? value.answer.places.length : undefined; };
  const answerOf = state => (kind, item) => {
    const answer = state.values.get(keyOf(kind, item))?.answer;
    if (kind !== 'implementation') return answer ?? undefined;
    // Nothing overrides a method of a class that nothing extends any more, whatever was known of the method before.
    return countOf(state, `implementation:${item.ownerAt}`) === 0 ? 0 : answer?.places.length;
  };
  /** The questions about the lines on screen and around them that have no answer, or one that is old. */
  const open = (state, count) => {
    const isKnown = ({ key, item }) => [state.values.get(key), state.failed.get(key)].some(value => value && !isOld(item, value));
    return plan(state.found, { visible: linesOf(state.document), asked: new Set(questions(state.found).filter(isKnown).map(item => item.key)), count: key => countOf(state, key), reach, most: count });
  };
  /** Hands what is known of a text to its next version. moved: the declarations and calls that were taken over from it (moveFound). */
  function carry(before, after, moved = new Map()) {
    const isSame = before.outline.frame === after.outline.frame && before.outline.classes.size === after.outline.classes.size, idsOf = ({ found, outline: { classes } }) => identities(found, isSame ? classes : undefined), kept = new Map(isSame ? before.kept : []);
    // The constants with a body, which never get old (at: Infinity), are read from the text itself each time: a class that was an enum has none.
    const ids = idsOf(before), taken = new Map([...moved].map(([item, now]) => [now, ids.get(item)]));
    for (const [item, id] of ids) {
      const own = {}; for (const kind of KINDS) for (const list of ['values', 'failed']) { const value = before[list].get(keyOf(kind, item)); if (value && value.at !== Infinity) own[`${list} ${kind}`] = [list, kind, value]; }
      kept.set(id, { item, own: Object.values(own), supers: before.supers.get(item.at) });
    }
    const asked = new Set(questions(after.found).map(item => item.key));
    for (const [item, id] of [...taken, ...[...idsOf(after)].filter(([item]) => !taken.has(item))]) { const supers = kept.get(id)?.supers; if (supers) after.supers.set(item.at, supers); for (const [list, kind, value] of kept.get(id)?.own ?? []) if (asked.has(keyOf(kind, item))) after[list].set(keyOf(kind, item), value); kept.delete(id); }
    if (isSame) for (const [id, { item, own }] of kept) if (own.some(([, , value]) => !isOld(item, value))) after.kept.set(id, { item, own });
  }
  function publish(state) {
    const kinds = shownKinds(); state.marks = marksOf(state.found, answerOf(state));
    const marks = state.marks.filter(mark => kinds.has(mark.kind)).map(({ line, kind }) => ({ line, kind })), sent = JSON.stringify([state.version, marks]);
    if (sent === state.sent) return;
    state.sent = sent; void quiet(execute(SET, { uri: state.key, version: state.version, marks }));
  }
  function drop(key) {
    const state = states.get(key); if (!state) return;
    states.delete(key); state.cancel?.cancel(); clearTimeout(state.back);
    if (state.sent !== undefined) void quiet(execute(SET, { uri: key, version: state.version, marks: [] }));
  }

  // ---- Asking -----------------------------------------------------------------------------------------------------------------
  /** Whether the engine runs or is starting. One that has ended is not started for the marks: the user is told so and starts it again. */
  const isUp = () => ['running', 'starting'].includes(java.getState?.()?.state);
  // The rules for its answers are applied here, where the answers about the classes are kept.
  const locations = (...question) => (java.engineLocations ?? java.navigationLocations)(...question);
  /** One question may need several requests, and the engine may end between two of them. */
  const request = async (send, { mayStart }, token) => { if (!mayStart && !isUp()) throw Error('the engine has ended'); return requestLocations(vscode, send, token, TIMEOUT); };
  /** Where the name of a method of a library stands, when the place the engine told is not that of a name. */
  const nameAt = ({ text, file }, { range, label }, item) => {
    const [from, to] = [range.start, range.end].map(point => offsetAt(text, point)); if (methodAt(file, from)) return undefined;
    const inside = file.parts.filter(({ type, name }) => type === 'method' && name && from <= name[0] && name[1] <= to && text.slice(...name) === item.name);
    return inside.length === 1 ? inside[0].name : namedMethod(file, label, item);
  };
  /**
   * The method above one: { place, isAbstract }, or null. isUnread: its text could not be read.
   * The engine is asked once for the types above an interface, for all its methods and for as long as no head of a class changes.
   */
  async function above(state, { item, kind }, own, seen, token, asked) {
    let place;
    if (item.isInterface) {
      const read = await textAt(state.document.uri, seen), node = read && methodAt(read.file, item.at); if (!node) throw Error('the text has changed');
      let known = state.supers.get(item.ownerAt); if (!known || isOld({}, known)) state.supers.set(item.ownerAt, known = { ...stamp({}), types: new Map() }); restOn(asked, known);
      const found = await superOfInterface({ uri: own.uri, file: read.file, node, position: pointAt(read.text, item.ownerAt) },
        // What all its methods need is not called off with the lines on screen.
        { request: (method, params) => request(inner => java.hierarchy(method, params, inner), seen), read: value => textAt(vscode.Uri.parse(value), seen) }, known.types);
      if (!found.uri) return { answer: null, isUnread: found.isUnread };
      place = destination(vscode, found, true); return { answer: place ? { place, isAbstract: found.isAbstract } : null };
    }
    place = placesIn(await request(inner => locations(kind, { textDocument: { uri: own.uri }, position: own.position }, inner), seen, token))[0]; if (!place) return { answer: null };
    // Of a library without its sources the engine tells the whole declaration, or only the file: the name is looked for in the text.
    if (!place.local) {
      const read = await textAt(place.uri, seen), name = read && nameAt(read, place, item); if (name) place.range = { start: pointAt(read.text, name[0]), end: pointAt(read.text, name[1]) };
    }
    const target = await targetOf(place, seen); return { answer: { place, isAbstract: target.method?.isAbstract === true }, isUnread: target.isUnread };
  }
  /**
   * The engine takes an edited text in with a delay of its own, and with a much longer one when it is busy. What stands above or below a method
   * it tells from the text it has, so of a method that an undo has just brought back it knows nothing. Where a name is declared it tells only when
   * it has every text as it is now. So after an edit one such question goes ahead of the others, whatever comes of it, and they wait for it.
   */
  async function takenIn(position, { mayStart }, token) {
    if (taken >= typed || !mayStart && !isUp()) return;
    const at = typed; if (taking?.at !== at) taking = { at, run: Promise.resolve(locations('declaration', position)).catch(() => undefined).then(() => { taken = Math.max(taken, at); }) };
    const { run } = taking; await requestLocations(vscode, () => run, token, TIMEOUT);
  }
  const placesIn = found => (found === null || found === undefined ? [] : [found].flat()).slice(0, MOST).map(place => destination(vscode, place, true)).filter(Boolean);
  /** What stands below a type or a method. isAnew: the places are not those of the engine, which named none. */
  async function below(state, { kind, of, item }, own, seen, token, asked) {
    const found = await request(inner => locations(kind, { textDocument: { uri: own.uri }, position: own.position }, inner), seen, token), isMethod = of === 'method';
    // A method with a body is named among those that implement it; nothing is its own target.
    const once = new Set(), others = placesIn(found).filter(place => { const key = `${place.uri} ${place.range.start.line}:${place.range.start.character}`; if (once.has(key) || isSame(place.uri, state.document.uri) && holds(place.range, own.position)) return false; once.add(key); return true; });
    const places = await real(others, 1, seen, token, isMethod && item.isInterface && others.length ? await boundsOf(state, item, seen, token, asked) : undefined), anew = places.length || !isMethod ? [] : await declaredBelow(state, item, 1, seen, token, asked);
    if (!isMethod) for (const place of places) await numberIn(place, seen);
    return { places: anew.length ? anew : places, isAnew: anew.length > 0, isChecked: false, isCut: Array.isArray(found) && found.length > MOST };
  }
  /** The answer to the question about the class of a method, asked again when its places cannot be found in the texts as they are now. */
  async function classAnswer(state, { ownerAt }, seen, token, asked) {
    const key = `implementation:${ownerAt}`, isPlaced = ({ at }, place) => place.number !== undefined || at >= Math.max(changed, edited.get(fileKey(place.uri)) ?? 0);
    const now = () => { const value = state.values.get(key); return value && !isOld({}, value) && (value.at >= moved || !unread.size && value.answer.places.every(place => isPlaced(value, place))) ? value : undefined; };
    if (!now()) {
      if (!seen.asked.has(key)) { const item = questions(state.found).find(other => other.key === key); seen.asked.set(key, item ? ask(state, item, token, seen) : Promise.resolve()); }
      await seen.asked.get(key);
    }
    const value = now(); if (!value) throw Error('nothing is known of the class');
    if (asked) restOn(asked, value); return value.answer;
  }
  /** One question to the engine. Its answer goes to the version of the text it was asked for. */
  async function ask(state, item, token, seen = reading()) {
    const { document } = state, own = { uri: document.uri.toString(), position: { line: item.line, character: item.character } }, asked = stamp(item.item), before = state.failed.get(item.key) ?? state.values.get(item.key);
    // How long it is left alone. When something has changed since the last time, that may have been the reason.
    const pause = () => { const tries = before?.tries !== undefined && !isOld(item.item, { ...before, until: Infinity }) ? before.tries + 1 : 0; return { tries, until: Date.now() + retry * 2 ** Math.min(tries, 10) }; };
    // While the engine looked a text may have changed: then neither side can say to which of its versions the answer belongs.
    const told = isSure => { if (moved > asked.at) asked.rests.push('read'); return isSure ? asked : { ...asked, ...pause() }; };
    const keep = (answer, isSure = true) => { state.failed.delete(item.key); state.values.set(item.key, { ...told(isSure), answer }); };
    try {
      if (item.kind !== 'declaration') await takenIn({ textDocument: { uri: own.uri }, position: own.position }, seen, token);
      if (item.kind === 'super') { const { answer, isUnread } = await above(state, item, own, seen, token, asked); keep(answer, !isUnread); }
      else if (item.kind === 'implementation') keep(await below(state, item, own, seen, token, asked));
      else {
        // The call goes to the method it stands in when the engine names the name of that method.
        const [place] = placesIn(await request(inner => locations(item.kind, { textDocument: { uri: own.uri }, position: own.position }, inner), seen, token)), at = document.positionAt(item.item.method);
        keep(Boolean(place) && isSame(place.uri, document.uri) && place.range.start.line === at.line && place.range.start.character <= at.character && at.character <= place.range.end.character);
      }
    // A question that was called off may be asked again; one the engine could not answer is left alone for a while.
    } catch { if (!token.isCancellationRequested) state.failed.set(item.key, told(false)); }
  }
  const inTurns = async (list, lanes, run) => { let next = 0; await Promise.all(Array.from({ length: Math.min(lanes, list.length) }, async () => { while (next < list.length) await run(list[next++]); })); };
  /** Asks what the lines on screen need, the nearest first, and shows what comes of it. */
  async function round(state) {
    const { document, version } = state, cancellation = new vscode.CancellationTokenSource(), seen = reading();
    state.cancel?.cancel(); state.cancel = cancellation; state.again = false; clearTimeout(state.back);
    const isOver = () => disposed || cancellation.token.isCancellationRequested || document.isClosed || document.version !== version || states.get(state.key) !== state;
    try {
      if (!isUp() || typeof java.whenIndexed === 'function' && !java.getState?.()?.ready && !await java.whenIndexed(cancellation.token)) return;
      // An engine that ends meanwhile is asked nothing more: each question would start it again.
      for (let left = most; !isOver() && isUp();) {
        if (!linesOf(document).length) return;
        const batch = left > 0 ? open(state, left) : [];
        // Other lines have come on screen meanwhile: they get questions of their own.
        if (!batch.length) { if (!state.again) break; state.again = false; left = most; continue; }
        left -= batch.length;
        await inTurns(batch, together, item => isOver() || !isUp() ? undefined : ask(state, item, cancellation.token, seen));
        if (!isOver()) publish(state);
      }
      if (!isOver() && isUp()) comeBack(state);
    } catch { /* Whether the engine runs is told by the Java status and its log. */ }
    finally { if (state.cancel === cancellation) state.cancel = undefined; cancellation.dispose(); }
  }
  /** Asks again what the engine could not answer, or not surely, about the lines on screen, once the first of these questions may be asked. */
  function comeBack(state) {
    const near = plan(state.found, { visible: linesOf(state.document), count: key => countOf(state, key), reach }); let first = Infinity;
    for (const { key, item } of near) for (const value of [state.values.get(key), state.failed.get(key)]) if (value?.until < first && !isOld(item, { ...value, until: Infinity })) first = value.until;
    if (first < Infinity) { state.back = setTimeout(() => { if (states.get(state.key) === state) schedule(state.document, 0); }, Math.max(0, first - Date.now())); state.back.unref?.(); }
  }
  /** Reads a text again when it has changed, shows what is known of it at once when it is on screen, and asks for what is missing. */
  async function refresh(document) {
    const key = document.uri.toString();
    if (disposed || !isDrawn) return;
    if (vscode.workspace.isTrusted === false || mode() !== 'intellij' || !shownKinds().size) { drop(key); forget(); return; }
    let state = states.get(key), file; const isShown = editorsOf(document).length > 0, isNew = !state || state.document !== document || state.version !== document.version;
    if (unread.has(key) || isNew && isShown && usable(document)) {
      file = read(document);
      // Other texts may tell another story now.
      for (const other of states.values()) if (other !== state && editorsOf(other.document).length && open(other, 1).length) schedule(other.document, late - delay);
    }
    if (!usable(document)) { drop(key); return; }
    // What is known of a text that has left the screen waits for its return.
    if (!isShown) return;
    if (isNew) {
      if (!file) { drop(key); return; }
      state?.cancel?.cancel();
      const before = state, now = outlines.get(key), scanned = scan(file.text, file);
      // While a statement is being typed, what stands behind it may not be readable: it keeps its marks, and nothing is asked for it.
      const { found, moved } = before?.outline.frame === now.frame ? moveFound(before.found, before.text, file, scanned, now.isWhole) : { found: scanned };
      states.delete(key); states.set(key, state = { key, document, version: document.version, text: file.text, found, outline: now, values: new Map(), failed: new Map(), kept: new Map(), supers: new Map(), lists: new Map(), marks: [], sent: before?.sent, cancel: undefined, back: undefined });
      clearTimeout(before?.back);
      if (before) carry(before, state, moved);
      // The classes an enum has below it are the constants with a body, which the text shows.
      for (const item of [...found.types, ...found.methods]) if (item.local?.length && (item.isLocal ?? true)) state.values.set(keyOf('implementation', item), { at: Infinity, rests: [], answer: { places: item.local.map(point => ({ uri: document.uri, range: { start: point, end: point }, label: '' })), isChecked: true } });
      for (const old of states.keys()) { if (states.size <= MOST_TEXTS) break; if (old !== key) drop(old); }
    }
    publish(state);
    // A round that is under way takes the lines that are on screen now when it has done with the others. One that was called off, because
    // the text had left the screen, takes none any more.
    if (state.cancel && !state.cancel.token.isCancellationRequested) state.again = true; else await round(state);
  }
  /** Reads a text again after a while. A wait that is under way is never cut short: the text rests before it is read. */
  function schedule(document, wait) {
    const key = document.uri.toString(), at = Math.max(Date.now() + wait, due.get(key) ?? 0); due.set(key, at); clearTimeout(timers.get(key));
    const timer = setTimeout(() => { timers.delete(key); due.delete(key); void refresh(document).catch(error => note('a text was not read', error)); }, Math.max(0, at - Date.now())); timer.unref?.(); timers.set(key, timer);
  }
  const shown = () => [...new Set((vscode.window.visibleTextEditors ?? []).map(editor => editor.document))].filter(document => document?.languageId === 'java');

  // ---- What the workbench asks ----------------------------------------------------------------------------------------------
  function markOf({ uri, version, line, kind } = {}) {
    const state = typeof uri === 'string' ? states.get(uri) : undefined;
    if (disposed || !state || state.version !== version || state.document.isClosed || state.document.version !== version) return {};
    return { state, mark: state.marks.find(mark => mark.line === line && mark.kind === kind) };
  }
  /** What a mark points at, asked now when the last answer is older than the last edit, and without lambdas. */
  async function settled(state, mark, seen) {
    const kind = QUESTION[mark.kind], key = keyOf(kind, mark.item), cancellation = new vscode.CancellationTokenSource();
    try {
      let value = state.values.get(key);
      if (!value || value.at < moved || isOld(mark.item, value)) {
        if (!seen.mayStart && !isUp()) return undefined;
        const item = questions(state.found).find(other => other.key === key); if (item) await ask(state, item, cancellation.token, seen);
        const old = value, isNone = ({ answer }) => !(answer?.places ? answer.places.length : answer); value = state.values.get(key); if (value === old) return undefined;
        // The engine may miss in a text with an open bracket what it knew before: then the old answer stays until it is closed.
        if (state.outline.isOpen && old && !isNone(old) && isNone(value) && !isOld(mark.item, old)) { state.values.set(key, old); return undefined; }
        if (states.get(state.key) === state && state.document.version === state.version) publish(state);
      }
      if (kind !== 'implementation' || value.answer.isChecked) return value.answer;
      const { places, isAnew } = value.answer, { item } = mark, { token } = cancellation, isBound = mark.of === 'method' && item.isInterface;
      const answer = { ...value.answer, places: isAnew ? await declaredBelow(state, item, Infinity, seen, token) : await real(places, Infinity, seen, token, isBound ? await boundsOf(state, item, seen, token) : undefined), isChecked: true };
      if (value.at >= moved) value.answer = answer;
      return answer;
    } catch { return undefined; }
    finally { cancellation.dispose(); }
  }
  async function describe(request) {
    const { state, mark } = markOf(request), seen = reading(); if (!mark) return undefined;
    if (mark.kind === 'recursive') return tooltip({ kind: mark.kind });
    const value = await settled(state, mark, seen), isCurrent = () => markOf(request).state === state;
    if (QUESTION[mark.kind] === 'super') { const target = value?.place && await targetOf(value.place, seen); return isCurrent() ? tooltip({ kind: mark.kind, of: mark.of, own: mark.item, targets: target ? [target] : [] }) : undefined; }
    const places = value?.places ?? [], targets = places.length > MOST_LISTED ? [] : await Promise.all(places.map(place => targetOf(place, seen)));
    return isCurrent() && places.length ? tooltip({ kind: mark.kind, of: mark.of, targets, count: places.length }) : undefined;
  }
  const show = async ({ uri, range: { start } }) => { const point = new vscode.Position(start.line, start.character); await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { selection: new vscode.Range(point, point), preview: false }); };
  /** The rows of "Choose Implementation of …" by name, each with its place. They stay as they are while the answer does. */
  async function listOf(state, mark, places, seen) {
    const key = keyOf('implementation', mark.item), kept = state.lists.get(key); if (kept?.places === places) return kept;
    const names = await placeNames(vscode, java), rows = [];
    for (const place of places) rows.push({ place, row: { ...rowOf(await targetOf(place, seen)), ...names(place.uri, state.document.uri) } });
    rows.sort((a, b) => byName(a.row.label, b.row.label));
    const list = { name: targetName(mark.item), title: listTitle(mark.item, rows.length), places, rows }; state.lists.set(key, list); return list;
  }
  /**
   * A click on a mark. One target is opened. Of several the list is answered ({ title, rows }), and the next call names the row that
   * was chosen (row) or asks for the Find tool window (find).
   */
  async function navigate(request) {
    const { state, mark } = markOf(request), seen = reading(true); if (!mark) return { status: 'stale' };
    if (mark.kind === 'recursive') return { status: 'none' };
    // A class may have come or gone since the list was shown: the row is known by what it shows, not by its number in the list of now.
    const before = request.row === undefined ? undefined : state.lists.get(keyOf('implementation', mark.item)), chosen = before?.rows[request.row];
    const isChosen = ({ place, row }) => row.label === chosen.row.label && isSame(place.uri, chosen.place.uri);
    try {
      const value = await settled(state, mark, seen); if (markOf(request).state !== state) return { status: 'stale' };
      const places = QUESTION[mark.kind] === 'super' ? value?.place ? [value.place] : [] : value?.places ?? [];
      if (!places.length) { publish(state); return { status: 'none' }; }
      if (request.row !== undefined) {
        const target = chosen && (await listOf(state, mark, places, seen)).rows.filter(isChosen)[before.rows.filter(isChosen).indexOf(chosen)];
        if (!target) return { status: 'none' }; await show(target.place); return { status: 'opened' };
      }
      if (places.length === 1) { await show(places[0]); return { status: 'opened' }; }
      const list = await listOf(state, mark, places, seen);
      if (request.find === true) {
        const tab = `Implementations of ${list.name}`;
        await execute(FIND, { id: `targets ${list.name}`, title: tab, caption: tab, name: list.name, icon: 'symbol-class', where: 'Project Files', heading: `Implementations (${list.rows.length})`,
          places: list.rows.map(({ place: { uri, range: { start, end } } }) => ({ uri: uri.toString(), line: start.line + 1, column: start.character + 1, endLine: end.line + 1, endColumn: end.character + 1, type: 'Class' })) });
        return { status: 'listed' };
      }
      return { status: 'several', title: list.title, rows: list.rows.map(item => item.row) };
    } catch (error) { note('a target was not opened', error); return { status: 'error' }; }
  }

  // ---- Start ----------------------------------------------------------------------------------------------------------------
  const on = (event, run) => { const listener = event?.(run); if (listener) listeners.push(listener); };
  listeners.push(vscode.commands.registerCommand(DESCRIBE, describe), vscode.commands.registerCommand(NAVIGATE, navigate));
  on(vscode.window.onDidChangeVisibleTextEditors, () => { const now = shown(); for (const state of states.values()) if (!now.includes(state.document)) state.cancel?.cancel(); for (const document of now) schedule(document, 0); });
  on(vscode.window.onDidChangeTextEditorVisibleRanges, event => { if (event.textEditor?.document?.languageId === 'java') schedule(event.textEditor.document, soon); });
  on(vscode.workspace.onDidChangeTextDocument, event => {
    // The text of a library or of an earlier version from Git is not one of the project.
    const { document } = event; if (document?.languageId !== 'java' || !event.contentChanges?.length || !localUri(document.uri)) return;
    // Nothing more is asked about a text that is being typed, and typing never waits for an answer.
    const key = document.uri.toString(); states.get(key)?.cancel?.cancel(); unsaved.add(key); if (!isDrawn) return;
    moved = typed = ++clock; edited.set(fileKey(document.uri), clock); unread.add(key); schedule(document, delay);
  });
  // An answer that was asked for before a text was saved rests on what the engine made of the unsaved one.
  on(vscode.workspace.onDidSaveTextDocument, document => { if (unsaved.delete(document.uri.toString())) renew(late, 'saved'); });
  on(vscode.workspace.onDidCloseTextDocument, document => {
    const key = document.uri.toString(); drop(key); clearTimeout(timers.get(key)); timers.delete(key); due.delete(key); outlines.delete(key);
    // What was not saved is gone, and from now on the file on the disk counts.
    const isLost = [unread.delete(key), unsaved.delete(key)].some(Boolean); if (isLost) renew(late);
  });
  on(vscode.workspace.onDidChangeConfiguration, event => { if (event.affectsConfiguration('rocketbrain.editor')) for (const document of new Set([...shown(), ...[...states.values()].map(state => state.document)])) schedule(document, 0); });
  on(vscode.workspace.onDidGrantWorkspaceTrust, () => { for (const document of shown()) schedule(document, 0); });
  for (const event of [vscode.workspace.onDidCreateFiles, vscode.workspace.onDidDeleteFiles, vscode.workspace.onDidRenameFiles, vscode.workspace.onDidChangeWorkspaceFolders]) on(event, () => renew(late));
  // What Git, a build or another program does to the files. Of a file that is open its text counts, not the disk.
  const watcher = vscode.workspace.createFileSystemWatcher?.('**/*.java');
  if (watcher) { listeners.push(watcher); on(watcher.onDidCreate, () => renew(late)); on(watcher.onDidDelete, () => renew(late)); on(watcher.onDidChange, uri => { if (openText(uri) === undefined) renew(late); }); }
  // The engine has read the project anew, or is another one that knows nothing of what the last one could not answer. The same event tells
  // of a program that starts or ends, which changes no class. The classes of a library can have other texts then: those of another version, or
  // the sources in place of what was made from the class files.
  if (java.workbench?.onDidChange) listeners.push(onDidChangeModel(java.workbench, projects => [java.getState?.()?.ready, java.engineProcess?.()?.pid, projects], () => { library.clear(); renew(soon); }));
  // The workbench keeps the settings of the marks. Outside Rocketbrain's own window nothing draws them, and then nothing is asked for them.
  void execute(START).then(() => { if (disposed) return; isDrawn = true; for (const document of shown()) schedule(document, 0); }, () => undefined);

  return {
    /** Reads the texts on screen again when the window has changed between Java and the database. */
    refresh() { for (const document of shown()) schedule(document, 0); },
    dispose() { disposed = true; clearTimeout(passing); for (const timer of timers.values()) clearTimeout(timer); timers.clear(); due.clear(); for (const state of states.values()) { state.cancel?.cancel(); clearTimeout(state.back); } states.clear(); for (const listener of listeners.splice(0)) listener.dispose(); },
  };
}

module.exports = { DESCRIBE, NAVIGATE, SET, SETTINGS, START, registerInheritanceMarks };
