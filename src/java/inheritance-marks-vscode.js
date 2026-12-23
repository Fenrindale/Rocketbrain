'use strict';

// Asks the Java engine what the marks of inheritance and recursion need (inheritance-marks.js) and hands the marks of the Java files on
// screen to the workbench, which draws them and comes back for a tooltip or a click (desktop/workbench/rocketbrainGutterMarks.ts).
// The engine is asked little: only about the lines on screen and those around them, once for a version of a text, a few questions at
// a time, and no longer once the text has changed. What was known about a declaration stays with it until it is asked about again.

const fs = require('node:fs/promises');
const path = require('node:path');
const { implementations } = require('../code-vision');
const { source } = require('./class-members');
const { localUri } = require('./dependency-workspace');
const { MOST_LISTED, byName, identities, keyOf, listTitle, marksOf, plan, questions, rowOf, scan, targetAt, targetName, tooltip } = require('./inheritance-marks');
const { destination, requestLocations } = require('./navigation-symbols');
const { placeNames } = require('./quick-definition-vscode');
const { offsetAt } = require('./usage-target');

const START = 'rocketbrain.desktop.gutterMarks.start', SET = 'rocketbrain.desktop.gutterMarks.set', FIND = 'rocketbrain.desktop.findUsagesWindow';
const DESCRIBE = 'rocketbrain.java.inheritanceMarks.describe', NAVIGATE = 'rocketbrain.java.inheritanceMarks.navigate', REFRESH = 'rocketbrain.java.inheritanceMarks.refresh';
// Settings > Editor > General > Gutter Icons: the row that shows each kind of mark. A class is shown with the methods of its kind.
const SETTINGS = { implemented: 'gutterImplementedMethod', implementing: 'gutterImplementingMethod', overridden: 'gutterOverriddenMethod', overriding: 'gutterOverridingMethod', recursive: 'gutterRecursiveCall' };
const QUESTION = { implementing: 'super', overriding: 'super', implemented: 'implementation', overridden: 'implementation' };
// A longer text gets no marks; of more targets than MOST the rest is left out; the engine has TIMEOUT for an answer.
const MAX_TEXT = 512 * 1024, MOST = 500, TIMEOUT = 15000;
// Texts kept: those on screen and the ones seen last. Files read to tell a lambda from a class.
const MOST_TEXTS = 24, MOST_READ = 100;

/**
 * most: the questions one round may ask; reach: the lines around those on screen that are asked about; delay: how long the text has to
 * rest before it is read again; together: the questions under way at a time.
 */
function registerInheritanceMarks(vscode, { java, output, mode = () => 'intellij', most = 120, reach = 60, delay = 350, together = 4 } = {}) {
  const states = new Map(), timers = new Map(), due = new Map(), library = new Map(), listeners = [];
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

  // ---- Texts of the targets -------------------------------------------------------------------------------------------------
  // seen: what one question has read. A text of a library never changes, so a few of those are kept.
  const openText = uri => vscode.workspace.textDocuments.find(document => !document.isClosed && isSame(document.uri, uri))?.getText();
  async function textAt(uri, seen) {
    const key = uri.toString(), kept = seen.get(key) ?? library.get(key); if (kept) return kept;
    const reading = (async () => {
      const text = openText(uri) ?? (uri.scheme === 'file' ? await fs.readFile(uri.fsPath, 'utf8') : (await vscode.workspace.openTextDocument(uri)).getText());
      return typeof text === 'string' && text.length <= MAX_TEXT ? { text, file: source(text) } : undefined;
    })().catch(() => undefined);
    seen.set(key, reading);
    if (uri.scheme !== 'file') { for (const old of library.keys()) { if (library.size < MOST_TEXTS) break; library.delete(old); } library.set(key, reading); }
    return reading;
  }
  /** What stands at a place the engine named; of a text that cannot be read the name of the file tells it. */
  async function targetOf(place, seen) {
    const read = await textAt(place.uri, seen), found = read && targetAt(read.text, offsetAt(read.text, place.range.start), read.file);
    if (found) return found;
    const name = place.label.replace(/\.(?:java|class)$/iu, '');
    return { segments: [{ text: name, look: 'chip' }], label: name, icon: 'symbol-class', package: '' };
  }
  /**
   * The places that are classes or methods: a lambda and a method reference implement an interface, too, but they are no targets.
   * need: how many have to be found before the rest is taken as it comes.
   */
  async function real(places, own, need, seen) {
    const kept = []; let read = 0;
    for (const [index, place] of places.entries()) {
      if (kept.length >= need) return [...kept, ...places.slice(index)];
      const text = place.uri.scheme === 'file' && (seen.has(place.uri.toString()) || read++ < MOST_READ) ? (await textAt(place.uri, seen))?.text : undefined;
      if (implementations([{ uri: place.uri.toString(), range: place.range }], own, () => text?.split(/\r?\n/u)).length) kept.push(place);
    }
    return kept;
  }

  // ---- What is known about a text ---------------------------------------------------------------------------------------------
  const known = (state, kind, item) => { const key = keyOf(kind, item); return state.answers.has(key) ? state.answers.get(key) : state.kept.get(state.ids.get(item))?.[kind]; };
  const answerOf = state => (kind, item) => {
    if (kind !== 'implementation') return known(state, kind, item) ?? undefined;
    // Nothing overrides a method of a class that nothing extends any more, whatever was known of the method before.
    const below = item.ownerAt === undefined ? undefined : state.answers.get(`implementation:${item.ownerAt}`);
    return below && !below.places.length ? 0 : known(state, kind, item)?.places.length;
  };
  /** The answers of a text by what they are about, for the next version of it. */
  function carried(state) {
    const kept = new Map();
    for (const [item, id] of state.ids) {
      const all = {}; for (const kind of ['super', 'implementation', 'declaration']) { const value = known(state, kind, item); if (value !== undefined) all[kind] = value; }
      if (Object.keys(all).length) kept.set(id, all);
    }
    return kept;
  }
  function publish(state) {
    const kinds = shownKinds(); state.marks = marksOf(state.found, answerOf(state));
    const marks = state.marks.filter(mark => kinds.has(mark.kind)).map(({ line, kind }) => ({ line, kind })), sent = JSON.stringify([state.version, marks]);
    if (sent === state.sent) return;
    state.sent = sent; void quiet(execute(SET, { uri: state.key, version: state.version, marks }));
  }
  function drop(key) {
    const state = states.get(key); if (!state) return;
    states.delete(key); state.cancel?.cancel(); clearTimeout(timers.get(key)); timers.delete(key); due.delete(key);
    if (state.sent !== undefined) void quiet(execute(SET, { uri: key, version: state.version, marks: [] }));
  }

  // ---- Asking -----------------------------------------------------------------------------------------------------------------
  /** One question to the engine. Its answer goes to the version of the text it was asked for. */
  async function ask(state, item, token, seen = new Map()) {
    const { answers, asked, document } = state, own = { uri: document.uri.toString(), position: { line: item.line, character: item.character } };
    let found; asked.add(item.key);
    try { found = await requestLocations(vscode, inner => java.navigationLocations(item.kind, { textDocument: { uri: own.uri }, position: own.position }, inner), token, TIMEOUT); }
    // A question that was called off may be asked again; one the engine could not answer is left alone for this text.
    catch { if (token.isCancellationRequested) asked.delete(item.key); return; }
    const places = (found === null || found === undefined ? [] : [found].flat()).slice(0, MOST).map(place => destination(vscode, place, true)).filter(Boolean);
    if (item.kind === 'super') {
      const [place] = places; answers.set(item.key, place ? { place, isAbstract: (await targetOf(place, seen)).method?.isAbstract === true } : null);
    } else if (item.kind === 'declaration') {
      // The call goes to the method it stands in when the engine names the name of that method.
      const [place] = places, at = document.positionAt(item.item.method);
      answers.set(item.key, Boolean(place) && isSame(place.uri, document.uri) && place.range.start.line === at.line && place.range.start.character <= at.character && at.character <= place.range.end.character);
    } else {
      // A method with a body is named among those that implement it; nothing is its own target.
      const once = new Set(), others = places.filter(place => { const key = `${place.uri} ${place.range.start.line}:${place.range.start.character}`; if (once.has(key) || isSame(place.uri, document.uri) && holds(place.range, own.position)) return false; once.add(key); return true; });
      answers.set(item.key, { places: await real(others, own, 1, seen), isChecked: false });
    }
  }
  const inTurns = async (list, lanes, run) => { let next = 0; await Promise.all(Array.from({ length: Math.min(lanes, list.length) }, async () => { while (next < list.length) await run(list[next++]); })); };
  /** Asks what the lines on screen need, the nearest first, and shows what comes of it. */
  async function round(state) {
    const { document, version } = state, cancellation = new vscode.CancellationTokenSource(), seen = new Map();
    state.cancel?.cancel(); state.cancel = cancellation;
    const isOver = () => disposed || cancellation.token.isCancellationRequested || document.isClosed || document.version !== version || states.get(state.key) !== state;
    try {
      await java.start?.();
      if (isOver() || typeof java.whenIndexed === 'function' && !java.getState?.()?.ready && !await java.whenIndexed(cancellation.token)) return;
      for (let left = most; !isOver();) {
        const visible = linesOf(document); if (!visible.length) return;
        const batch = left > 0 ? plan(state.found, { visible, asked: state.asked, count: key => state.answers.get(key)?.places.length, reach, most: left }) : [];
        // Other lines have come on screen meanwhile: they get questions of their own.
        if (!batch.length) { if (!state.again) break; state.again = false; left = most; continue; }
        left -= batch.length;
        await inTurns(batch, together, item => isOver() ? undefined : ask(state, item, cancellation.token, seen));
        if (!isOver()) publish(state);
      }
    } catch { /* Whether the engine runs is told by the Java status and its log. */ }
    finally { if (state.cancel === cancellation) state.cancel = undefined; cancellation.dispose(); }
  }
  /** Reads a text that is on screen again when it has changed, shows what is known of it at once, and asks for the rest. */
  async function refresh(document) {
    const key = document.uri.toString();
    if (disposed || !isDrawn) return;
    if (vscode.workspace.isTrusted === false || mode() !== 'intellij' || !usable(document) || !shownKinds().size) { drop(key); return; }
    // What is known of a text that has left the screen waits for its return.
    if (!editorsOf(document).length) return;
    let state = states.get(key);
    if (!state || state.document !== document || state.version !== document.version || state.isOld) {
      const text = document.getText(); if (text.length > MAX_TEXT) { drop(key); return; }
      state?.cancel?.cancel();
      const found = scan(text), kept = state?.found ? carried(state) : new Map();
      states.delete(key); states.set(key, state = { key, document, version: document.version, found, ids: identities(found), kept, answers: new Map(), asked: new Set(), lists: new Map(), marks: [], sent: state?.sent, cancel: undefined, isOld: false });
      // The classes an enum has below it are the constants with a body, which the text shows.
      for (const item of [...found.types, ...found.methods]) if (item.local?.length && (item.isLocal ?? true)) state.answers.set(keyOf('implementation', item), { places: item.local.map(point => ({ uri: document.uri, range: { start: point, end: point }, label: '' })), isChecked: true });
      for (const old of states.keys()) { if (states.size <= MOST_TEXTS) break; if (old !== key) drop(old); }
    }
    publish(state);
    // A round that is under way takes the lines that are on screen now when it has done with the others.
    if (state.cancel) state.again = true; else await round(state);
  }
  /** Reads a text again after a while. A wait that is under way is never cut short: the text rests before it is read. */
  function schedule(document, wait) {
    const key = document.uri.toString(), at = Math.max(Date.now() + wait, due.get(key) ?? 0); due.set(key, at); clearTimeout(timers.get(key));
    const timer = setTimeout(() => { timers.delete(key); due.delete(key); void refresh(document).catch(error => note('a text was not read', error)); }, Math.max(0, at - Date.now())); timer.unref?.(); timers.set(key, timer);
  }
  const shown = () => [...new Set((vscode.window.visibleTextEditors ?? []).map(editor => editor.document))].filter(document => document?.languageId === 'java');
  /** Other texts may tell another story now: what is known stays until it has been asked again. */
  const outdate = (wait, except) => { for (const state of states.values()) if (state.document !== except) { state.isOld = true; if (editorsOf(state.document).length) schedule(state.document, wait); } };

  // ---- What the workbench asks ----------------------------------------------------------------------------------------------
  function markOf({ uri, version, line, kind } = {}) {
    const state = typeof uri === 'string' ? states.get(uri) : undefined;
    if (disposed || !state || state.version !== version || state.document.isClosed || state.document.version !== version) return {};
    return { state, mark: state.marks.find(mark => mark.line === line && mark.kind === kind) };
  }
  /** What a mark points at, asked now when the last answer is one of an earlier text, and without lambdas. */
  async function settled(state, mark, seen) {
    const kind = QUESTION[mark.kind], key = keyOf(kind, mark.item), cancellation = new vscode.CancellationTokenSource();
    try {
      if (!state.answers.has(key)) { const item = questions(state.found).find(other => other.key === key); if (item) await ask(state, item, cancellation.token, seen); }
      const value = state.answers.get(key);
      if (kind === 'implementation' && value && !value.isChecked) { value.places = await real(value.places, { uri: state.key, position: { line: mark.item.line, character: mark.item.character } }, Infinity, seen); value.isChecked = true; }
      return value;
    } finally { cancellation.dispose(); }
  }
  async function describe(request) {
    const { state, mark } = markOf(request), seen = new Map(); if (!mark) return undefined;
    if (mark.kind === 'recursive') return tooltip({ kind: mark.kind });
    const value = await settled(state, mark, seen), isCurrent = () => markOf(request).state === state;
    if (QUESTION[mark.kind] === 'super') { const target = value?.place && await targetOf(value.place, seen); return isCurrent() ? tooltip({ kind: mark.kind, of: mark.of, own: mark.item, targets: target ? [target] : [] }) : undefined; }
    const places = value?.places ?? [], targets = places.length > MOST_LISTED ? [] : await Promise.all(places.map(place => targetOf(place, seen)));
    return isCurrent() && places.length ? tooltip({ kind: mark.kind, of: mark.of, targets, count: places.length }) : undefined;
  }
  const show = async ({ uri, range: { start } }) => { const point = new vscode.Position(start.line, start.character); await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { selection: new vscode.Range(point, point), preview: false }); };
  /** The rows of "Choose Implementation of …" by name, each with its place. They stay as they are while the text does. */
  async function listOf(state, mark, places, seen) {
    const key = keyOf('implementation', mark.item), kept = state.lists.get(key); if (kept) return kept;
    const names = await placeNames(vscode, java), rows = [];
    for (const place of places) rows.push({ place, row: { ...rowOf(await targetOf(place, seen)), ...names(place.uri, state.document.uri) } });
    rows.sort((a, b) => byName(a.row.label, b.row.label));
    const list = { name: targetName(mark.item), title: listTitle(mark.item, rows.length), rows }; state.lists.set(key, list); return list;
  }
  /**
   * A click on a mark. One target is opened. Of several the list is answered ({ title, rows }), and the next call names the row that
   * was chosen (row) or asks for the Find tool window (find).
   */
  async function navigate(request) {
    const { state, mark } = markOf(request), seen = new Map(); if (!mark) return { status: 'stale' };
    if (mark.kind === 'recursive') return { status: 'none' };
    try {
      const value = await settled(state, mark, seen); if (markOf(request).state !== state) return { status: 'stale' };
      const places = QUESTION[mark.kind] === 'super' ? value?.place ? [value.place] : [] : value?.places ?? [];
      if (!places.length) { publish(state); return { status: 'none' }; }
      if (places.length === 1) { await show(places[0]); return { status: 'opened' }; }
      const list = await listOf(state, mark, places, seen);
      if (request.find === true) {
        const tab = `Implementations of ${list.name}`;
        await execute(FIND, { id: `targets ${list.name}`, title: tab, caption: tab, name: list.name, icon: 'symbol-class', where: 'Project Files', heading: `Implementations (${list.rows.length})`,
          places: list.rows.map(({ place: { uri, range: { start, end } } }) => ({ uri: uri.toString(), line: start.line + 1, column: start.character + 1, endLine: end.line + 1, endColumn: end.character + 1, type: 'Class' })) });
        return { status: 'listed' };
      }
      if (request.row !== undefined) { const chosen = list.rows[request.row]; if (!chosen) return { status: 'none' }; await show(chosen.place); return { status: 'opened' }; }
      return { status: 'several', title: list.title, rows: list.rows.map(item => item.row) };
    } catch (error) { note('a target was not opened', error); return { status: 'error' }; }
  }

  // ---- Start ----------------------------------------------------------------------------------------------------------------
  const on = (event, run) => { const listener = event?.(run); if (listener) listeners.push(listener); };
  listeners.push(vscode.commands.registerCommand(DESCRIBE, describe), vscode.commands.registerCommand(NAVIGATE, navigate));
  // The workbench has seen the window change between Java and the database; this side hears of the new mode a moment later.
  listeners.push(vscode.commands.registerCommand(REFRESH, () => { for (const document of shown()) schedule(document, soon); }));
  on(vscode.window.onDidChangeVisibleTextEditors, () => { const now = shown(); for (const state of states.values()) if (!now.includes(state.document)) state.cancel?.cancel(); for (const document of now) schedule(document, 0); });
  on(vscode.window.onDidChangeTextEditorVisibleRanges, event => { if (event.textEditor?.document?.languageId === 'java') schedule(event.textEditor.document, soon); });
  on(vscode.workspace.onDidChangeTextDocument, event => {
    const { document } = event; if (document?.languageId !== 'java' || !event.contentChanges?.length) return;
    // Nothing more is asked about a text that is being typed, and typing never waits for an answer.
    states.get(document.uri.toString())?.cancel?.cancel(); outdate(late, document);
    if (editorsOf(document).length) schedule(document, delay);
  });
  on(vscode.workspace.onDidCloseTextDocument, document => drop(document.uri.toString()));
  on(vscode.workspace.onDidChangeConfiguration, event => { if (event.affectsConfiguration('rocketbrain.editor')) for (const document of new Set([...shown(), ...[...states.values()].map(state => state.document)])) schedule(document, 0); });
  on(vscode.workspace.onDidGrantWorkspaceTrust, () => { for (const document of shown()) schedule(document, 0); });
  for (const event of [vscode.workspace.onDidCreateFiles, vscode.workspace.onDidDeleteFiles, vscode.workspace.onDidRenameFiles]) on(event, () => outdate(late));
  // The engine has read the project anew. The same event tells of a program that starts or ends, which changes no class.
  const projectsNow = () => { try { return JSON.stringify(java.workbench?.getSnapshot?.()?.projects ?? null); } catch { return ''; } };
  let projects = projectsNow();
  on(java.workbench?.onDidChange, () => { const now = projectsNow(); if (now === projects) return; projects = now; outdate(soon); for (const document of shown()) if (!states.has(document.uri.toString())) schedule(document, soon); });
  // The workbench keeps the settings of the marks. Outside Rocketbrain's own window nothing draws them, and then nothing is asked for them.
  void execute(START).then(() => { if (disposed) return; isDrawn = true; for (const document of shown()) schedule(document, 0); }, () => undefined);

  return { dispose() { disposed = true; for (const timer of timers.values()) clearTimeout(timer); timers.clear(); due.clear(); for (const state of states.values()) state.cancel?.cancel(); states.clear(); for (const listener of listeners.splice(0)) listener.dispose(); } };
}

module.exports = { DESCRIBE, NAVIGATE, REFRESH, SET, SETTINGS, START, registerInheritanceMarks };
