'use strict';

// The marks of inheritance and recursion as the Java engine tells them: what is asked and how little, what the workbench is handed,
// and what a tooltip and a click answer (src/java/inheritance-marks-vscode.js).

const assert = require('node:assert/strict');
const files = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: sleep } = require('node:timers/promises');
const { Position, Range, fakeDocument } = require('./helpers/fake-document');
const { DESCRIBE, NAVIGATE, SET, START, registerInheritanceMarks } = require('../src/java/inheritance-marks-vscode');

const valveText = `package shop;

public interface Valve {
    int flow(int rate);

    default String label() {
        return "valve";
    }
}

abstract class Pipe implements Valve {
    abstract void bend();

    public int flow(int rate) {
        return rate;
    }
}
`;
const tapText = `package shop;

import java.util.Comparator;

class Tap extends Pipe implements Comparator<String> {
    private final Valve backup = new Valve() {
        @Override
        public int flow(int rate) {
            return rate + 1;
        }
    };
    private final Valve quick = rate -> rate;

    @Override
    void bend() {
    }

    @Override
    public int flow(int rate) {
        return rate <= 0 ? 0 : flow(rate - 1);
    }

    @Override
    public int compare(String first, String second) {
        return first.compareTo(second);
    }

    void plain() {
    }
}

class Drip extends Tap {
    @Override
    void bend() {
    }
}
`;
// A class of a library as the engine shows its text.
const comparatorText = 'package java.util;\n\npublic interface Comparator<T> {\n    int compare(T o1, T o2);\n}\n';
const COMPARATOR = 'jdt://contents/java.base/java.util/Comparator.class';

// Two or three waits of a few milliseconds, one after the other, on a clock that ticks every 16.
const REST = 80;

/** The place of some words in a text; add: how far behind their start. */
const placeIn = (text, words, add = 0, length = 1) => { const at = text.indexOf(words); assert.ok(at >= 0, words); const before = text.slice(0, at + add).split('\n'), start = { line: before.length - 1, character: before.at(-1).length }; return { start, end: { line: start.line, character: start.character + length } }; };

/** A window with Valve.java and Tap.java open, and an engine that knows how the classes of both belong together. */
function world({ visible = 'tap', settings = {}, mode = 'intellij', ready = true, draws = true, options = {}, libraryText = comparatorText } = {}) {
  const valve = fakeDocument(valveText, { path: '/p/src/shop/Valve.java' }), tap = fakeDocument(tapText, { path: '/p/src/shop/Tap.java' }), documents = { valve, tap };
  const library = { uri: { scheme: 'jdt', authority: 'contents', path: '/java.base/java.util/Comparator.class', fsPath: '/java.base/java.util/Comparator.class', toString: () => COMPARATOR }, languageId: 'java', isClosed: false, version: 1, getText: () => libraryText };
  const listeners = {}, event = name => run => { (listeners[name] ??= []).push(run); return { dispose() { listeners[name] = listeners[name].filter(other => other !== run); } }; };
  const fire = (name, value) => { for (const run of listeners[name] ?? []) run(value); };
  const commands = new Map(), sent = [], shown = [], found = [], asked = [], waited = [], cancelled = [], watched = [];
  const editor = { document: documents[visible], visibleRanges: [new Range(new Position(0, 0), new Position(60, 0))] };
  const state = { ready, engine: 'running', trusted: true, mode, slow: undefined, projects: [], more: undefined, takes: undefined };
  class CancellationTokenSource {
    constructor() { const runs = []; this.token = { isCancellationRequested: false, onCancellationRequested: run => { runs.push(run); return { dispose() {} }; } }; this.runs = runs; }
    cancel() { if (this.token.isCancellationRequested) return; this.token.isCancellationRequested = true; for (const run of this.runs) run(); }
    dispose() {}
  }
  const parse = value => { const known = [valve, tap, library].find(document => document.uri.toString() === value); if (known) return known.uri; const url = new URL(value); return { scheme: url.protocol.slice(0, -1), authority: url.host, path: url.pathname, fsPath: url.pathname, query: '', fragment: '', toString: () => value }; };
  const vscode = { Position, Range, CancellationTokenSource, Uri: { parse },
    workspace: { textDocuments: [valve, tap], get isTrusted() { return state.trusted; }, getWorkspaceFolder: uri => uri.scheme === 'file' ? { name: 'shop', uri: { fsPath: '/p' } } : undefined,
      getConfiguration: section => ({ get: (key, fallback) => settings[`${section}.${key}`] ?? fallback }),
      openTextDocument: async uri => { const document = [valve, tap, library].find(other => other.uri.toString() === uri.toString()); if (!document) throw Error(`no text at ${uri}`); return document; },
      onDidChangeTextDocument: event('text'), onDidCloseTextDocument: event('close'), onDidChangeConfiguration: event('settings'), onDidGrantWorkspaceTrust: event('trust'), onDidCreateFiles: event('files'),
      onDidDeleteFiles: event('deleted'), onDidRenameFiles: event('renamed'), onDidChangeWorkspaceFolders: event('folders'), onDidSaveTextDocument: event('save'),
      createFileSystemWatcher: pattern => { watched.push(pattern); return { onDidCreate: event('disk created'), onDidDelete: event('disk deleted'), onDidChange: event('disk changed'), dispose() {} }; } },
    window: { visibleTextEditors: [editor], onDidChangeVisibleTextEditors: event('editors'), onDidChangeTextEditorVisibleRanges: event('lines'), showTextDocument: async (document, how) => { shown.push([document.uri.toString(), how.selection.start.line, how.selection.start.character]); } },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      executeCommand: async (id, ...args) => { if (id === SET) { sent.push(args[0]); return true; } if (id === START && draws) { sent.push('start'); return true; } if (id === 'rocketbrain.project.findModules') return [{ folder: '/p', name: 'shop-app' }]; if (id === 'rocketbrain.desktop.findUsagesWindow') { found.push(args[0]); return undefined; } throw Error(`command '${id}' not found`); } } };
  // What the engine answers, by the place it is asked at. It knows nothing about words that are no longer in a text.
  const has = (document, words) => document.getText().includes(words);
  const at = (document, words) => { if (!has(document, words)) return 'nowhere'; const { start } = placeIn(document.getText(), words); return `${document.uri} ${start.line}:${start.character}`; };
  const to = (document, words, add, length) => has(document, words) ? { uri: document.uri.toString(), range: placeIn(document.getText(), words, add, length) } : undefined;
  // An engine may write the address of a file in another way than the editor does.
  const spelled = place => place && { ...place, uri: place.uri.replace('/shop/', '/shop/../shop/') };
  const answers = () => ({
    [`implementation ${at(valve, 'Valve {')}`]: [to(tap, 'rate -> rate'), to(tap, 'new Valve() {', 4, 5), to(valve, 'Pipe implements', 0, 4), to(tap, 'Tap extends', 0, 3), to(tap, 'Drip extends', 0, 4)],
    [`implementation ${at(valve, 'flow(int rate);')}`]: [to(valve, 'flow(int rate) {', 0, 4), to(tap, 'flow(int rate) {\n            return rate + 1', 0, 4), to(tap, 'flow(int rate) {\n        return rate <= 0', 0, 4), to(tap, 'rate -> rate')],
    [`implementation ${at(valve, 'Pipe implements')}`]: [to(tap, 'Tap extends', 0, 3), to(tap, 'Drip extends', 0, 4)],
    [`implementation ${at(valve, 'bend();')}`]: [to(tap, 'bend() {\n    }\n\n    @Override\n    public', 0, 4), to(tap, 'bend() {\n    }\n}', 0, 4)],
    [`implementation ${at(valve, 'flow(int rate) {')}`]: [to(valve, 'flow(int rate) {', 0, 4), to(tap, 'flow(int rate) {\n        return rate <= 0', 0, 4)],
    [`super ${at(valve, 'flow(int rate) {')}`]: [to(valve, 'flow(int rate);', 0, 4)],
    [`implementation ${at(tap, 'Tap extends')}`]: [to(tap, 'Drip extends', 0, 4)],
    [`super ${at(tap, 'flow(int rate) {\n            return rate + 1')}`]: [to(valve, 'flow(int rate);', 0, 4)],
    [`super ${at(tap, 'bend() {\n    }\n\n    @Override\n    public')}`]: [to(valve, 'bend();', 0, 4)],
    [`implementation ${at(tap, 'bend() {\n    }\n\n    @Override\n    public')}`]: [to(tap, 'bend() {\n    }\n\n    @Override\n    public', 0, 4), to(tap, 'bend() {\n    }\n}', 0, 4)],
    [`super ${at(tap, 'flow(int rate) {\n        return rate <= 0')}`]: [to(valve, 'flow(int rate) {', 0, 4)],
    [`implementation ${at(tap, 'flow(int rate) {\n        return rate <= 0')}`]: [spelled(to(tap, 'flow(int rate) {\n        return rate <= 0', 0, 4))],
    [`declaration ${at(tap, 'flow(rate - 1)')}`]: [to(tap, 'flow(int rate) {\n        return rate <= 0', 0, 4)],
    [`super ${at(tap, 'compare(String')}`]: [{ uri: COMPARATOR, range: placeIn(comparatorText, 'compare(T', 0, 7) }],
    [`implementation ${at(tap, 'compare(String')}`]: [to(tap, 'compare(String', 0, 7)],
    [`super ${at(tap, 'bend() {\n    }\n}')}`]: [to(tap, 'bend() {\n    }\n\n    @Override\n    public', 0, 4)],
  });
  const isWait = (kind, { uri }, { line, character }) => { const before = (uri === valve.uri.toString() ? valve : tap).getText().split('\n')[line].slice(0, character); return kind === 'declaration' && /[\w>\]] +$/u.test(before) && !/\breturn +$/u.test(before); };
  const java = { start: async () => {}, getState: () => ({ ready: state.ready, state: state.engine }), whenIndexed: () => new Promise(resolve => { state.index = resolve; }), workbench: { onDidChange: event('import'), getSnapshot: () => ({ projects: state.projects }) },
    async navigationLocations(kind, { textDocument, position }, token) {
      // Asked at the name of a class or a method, not at a call, it only tells when the engine has every text as it is now. takes: how that goes.
      if (isWait(kind, textDocument, position)) { waited.push(position.line + 1); await state.takes?.(); return []; }
      const key = `${kind} ${textDocument.uri} ${position.line}:${position.character}`; asked.push(`${kind} ${position.line + 1}`);
      if (state.slow) await new Promise((resolve, reject) => { token.onCancellationRequested(() => { cancelled.push(key); reject(Error('cancelled')); }); state.slow.push(resolve); });
      // more: what a test wants the engine to say beyond that.
      return [...answers()[key] ?? [], ...state.more?.(kind, textDocument.uri, position) ?? []].filter(Boolean);
    } };
  const marks = registerInheritanceMarks(vscode, { java, mode: () => state.mode, delay: 5, ...options });
  const last = () => sent.findLast(item => item !== 'start'), lines = document => { const all = document.getText().split('\n'); return (sent.findLast(item => item.uri === document.uri.toString())?.marks ?? []).map(mark => `${mark.kind}: ${all[mark.line].trim()}`); };
  /** An edit as the editor tells it, and a rest behind it. */
  const type = async (document, value) => { document.set(value); fire('text', { document, contentChanges: [{}] }); await sleep(REST); };
  return { vscode, java, marks, commands, sent, shown, found, asked, waited, cancelled, watched, isWait, state, editor, valve, tap, fire, last, lines, type, settle: () => sleep(40),
    mark: (document, words, kind) => ({ uri: document.uri.toString(), version: document.version, line: placeIn(document.getText(), words).start.line, kind }) };
}
const plain = model => model.lines.map(line => line.map(part => part.text).join(' '));

test('the marks of a class that extends and implements: up, down and the call of itself, each on its line', async () => {
  const { marks, sent, asked, lines, tap, last, settle } = world(); await settle();
  assert.equal(sent[0], 'start', 'the workbench is told to keep the settings of the marks');
  assert.deepEqual(lines(tap), ['overridden: class Tap extends Pipe implements Comparator<String> {', 'implementing: public int flow(int rate) {', 'implementing: void bend() {', 'overridden: void bend() {',
    'overriding: public int flow(int rate) {', 'recursive: return rate <= 0 ? 0 : flow(rate - 1);', 'implementing: public int compare(String first, String second) {', 'overriding: void bend() {']);
  assert.deepEqual([last().uri, last().version], ['file:///p/src/shop/Tap.java', 1]);
  // The lambda in "quick" has no mark, a method that overrides nothing neither, and nothing asks about the methods of Drip: no class
  // extends it. A method that the engine names as its own implementation is not overridden, however the engine writes the file's address.
  assert.equal(asked.filter(item => item.startsWith('implementation')).length, 6, 'Tap, Drip and the four methods of Tap');
  assert.equal(asked.includes('implementation 33'), false);
  assert.equal(asked.length, new Set(asked).size, 'nothing is asked twice');
  marks.dispose();
});

test('the marks of an interface and of an abstract class; a lambda is no implementation', async () => {
  const { marks, commands, lines, valve, mark, settle } = world({ visible: 'valve' }); await settle();
  assert.deepEqual(lines(valve), ['implemented: public interface Valve {', 'implemented: int flow(int rate);', 'overridden: abstract class Pipe implements Valve {', 'implemented: abstract void bend();',
    'implementing: public int flow(int rate) {', 'overridden: public int flow(int rate) {']);
  // The tooltip lists the classes by name; the lambda the engine named first is left out.
  const describe = commands.get(DESCRIBE), tip = await describe(mark(valve, 'interface Valve', 'implemented'));
  assert.deepEqual(plain(tip), ['Is implemented by', 'Anonymous in backup in Tap (shop)', 'Drip (shop)', 'Pipe (shop)', 'Tap (shop)']);
  assert.deepEqual(tip.lines[1].map(part => part.look), ['chip', undefined, 'field', undefined, 'chip', 'place']);
  assert.deepEqual(tip.foot, { text: 'Ctrl+Alt+B', command: 'rocketbrain.java.goToImplementation' });
  assert.deepEqual(plain(await describe(mark(valve, 'int flow(int rate);', 'implemented'))), ['Is implemented in', 'Anonymous in backup in Tap (shop)', 'Pipe (shop)', 'Tap (shop)']);
  assert.deepEqual(plain(await describe(mark(valve, 'abstract class Pipe', 'overridden'))), ['Is subclassed by', 'Drip (shop)', 'Tap (shop)']);
  assert.deepEqual(plain(await describe(mark(valve, 'public int flow(int rate) {', 'overridden'))), ['Is overridden in Tap (shop)']);
  assert.deepEqual(plain(await describe(mark(valve, 'public int flow(int rate) {', 'implementing'))), ['Implements method in Valve (shop)']);
  assert.equal(await describe(mark(valve, 'default String label', 'overridden')), undefined, 'no mark, no tooltip');
  assert.equal(await describe({ ...mark(valve, 'interface Valve', 'implemented'), version: 7 }), undefined, 'the marks of another text');
  marks.dispose();
});

test('the tooltips of the marks that point up, and of a call', async () => {
  const { marks, commands, tap, mark, settle } = world(); await settle();
  const describe = commands.get(DESCRIBE);
  assert.deepEqual(plain(await describe(mark(tap, '    void bend() {', 'implementing'))), ['Implements method in Pipe (shop)']);
  assert.deepEqual(plain(await describe(mark(tap, 'public int flow(int rate) {\n        return rate <= 0', 'overriding'))), ['Overrides method in Pipe (shop)']);
  // The method of the library takes other types than the one that implements it: its name is told.
  const library = await describe(mark(tap, 'public int compare', 'implementing'));
  assert.deepEqual(plain(library), ['Implements method compare in Comparator (java.util)']);
  assert.deepEqual(library.foot, { text: 'Ctrl+U', command: 'rocketbrain.java.goToSuperMethod' });
  assert.deepEqual(await describe(mark(tap, 'flow(rate - 1)', 'recursive')), { lines: [[{ text: 'Recursive call' }]] });
  assert.deepEqual(plain(await describe(mark(tap, 'class Tap', 'overridden'))), ['Is subclassed by Drip (shop)']);
  marks.dispose();
});

test('a method of a library without sources: the engine names its whole declaration, and the name in it tells what it is', async () => {
  const whole = 'package java.util;\n\npublic interface Comparator<T> {\n   int compare(T arg0, T arg1) throws RuntimeException;\n\n   default Comparator<T> compared() {\n      return null;\n   }\n}\n';
  // Its place as the engine tells it: the declaration, or nothing but the file.
  for (const range of [placeIn(whole, 'int compare(', 0, 'int compare(T arg0, T arg1) throws RuntimeException;'.length), { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }]) {
    const { java, marks, commands, lines, tap, mark, shown, settle } = world({ libraryText: whole }), answer = java.navigationLocations;
    java.navigationLocations = async (...question) => (await answer(...question)).map(place => place.uri === COMPARATOR ? { ...place, range } : place);
    await settle(); assert.equal(lines(tap).includes('implementing: public int compare(String first, String second) {'), true, 'the method above has no body');
    const request = mark(tap, 'public int compare', 'implementing'); assert.deepEqual(plain(await commands.get(DESCRIBE)(request)), ['Implements method compare in Comparator (java.util)']);
    // The click leads to the name.
    assert.deepEqual(await commands.get(NAVIGATE)(request), { status: 'opened' }); assert.deepEqual(shown.pop(), [COMPARATOR, 3, 7]);
    marks.dispose();
  }
});

test('a click opens the only target, or answers the list of several and opens the row that is chosen', async () => {
  const { marks, commands, shown, found, valve, tap, mark, settle } = world({ visible: 'valve' }); await settle();
  const navigate = commands.get(NAVIGATE), place = (document, words) => { const { start } = placeIn(document.getText(), words); return [document.uri.toString(), start.line, start.character]; };
  // One target: the caret goes to its name.
  assert.deepEqual(await navigate(mark(valve, 'public int flow(int rate) {', 'overridden')), { status: 'opened' });
  assert.deepEqual(shown.pop(), place(tap, 'flow(int rate) {\n        return rate <= 0'));
  assert.deepEqual(await navigate(mark(valve, 'public int flow(int rate) {', 'implementing')), { status: 'opened' });
  assert.deepEqual(shown.pop(), place(valve, 'flow(int rate);'));
  // Several: the rows as Implementation(s) shows them, by name, with the package and the module.
  const type = mark(valve, 'interface Valve', 'implemented'), list = await navigate(type);
  assert.equal(list.status, 'several'); assert.equal(list.title, 'Choose Implementation of Valve (4 found)');
  assert.deepEqual(list.rows, [{ label: 'Anonymous in backup in Tap', detail: '(shop)', icon: 'symbol-class', where: 'shop-app', isLibrary: false }, { label: 'Drip', detail: '(shop)', icon: 'symbol-class', where: 'shop-app', isLibrary: false },
    { label: 'Pipe', detail: '(shop)', icon: 'symbol-class', where: 'shop-app', isLibrary: false }, { label: 'Tap', detail: '(shop)', icon: 'symbol-class', where: 'shop-app', isLibrary: false }]);
  assert.equal(shown.length, 0, 'nothing opens before a row is chosen');
  assert.deepEqual(await navigate({ ...type, row: 1 }), { status: 'opened' }); assert.deepEqual(shown.pop(), place(tap, 'Drip extends'));
  assert.deepEqual(await navigate({ ...type, row: 9 }), { status: 'none' });
  assert.equal((await navigate(mark(valve, 'int flow(int rate);', 'implemented'))).title, 'Choose Implementation of Valve.flow(int) (3 found)');
  // The button of the list sends the targets to the Find tool window.
  assert.deepEqual(await navigate({ ...type, find: true }), { status: 'listed' });
  assert.deepEqual([found[0].title, found[0].heading, found[0].places.length, found[0].places[1].line], ['Implementations of Valve', 'Implementations (4)', 4, placeIn(tapText, 'Drip extends').start.line + 1]);
  assert.deepEqual(await navigate({ ...type, version: 4 }), { status: 'stale' });
  assert.deepEqual(await navigate(mark(valve, 'default String label', 'overridden')), { status: 'stale' }, 'a line without that mark');
  marks.dispose();
});

test('the engine is asked once for a version of a text, and only about the lines on screen and around them', async () => {
  const { marks, asked, editor, fire, lines, tap, settle } = world({ options: { reach: 2, most: 4 } });
  editor.visibleRanges = [new Range(new Position(4, 0), new Position(9, 0))]; await settle();
  // Lines 5 to 10 with two lines around them: Tap and the method of the class without a name. No more than four questions a round.
  assert.deepEqual(asked, ['implementation 5', 'super 8']);
  assert.deepEqual(lines(tap), ['overridden: class Tap extends Pipe implements Comparator<String> {', 'implementing: public int flow(int rate) {']);
  // The same lines again: nothing new to ask.
  fire('lines', { textEditor: editor }); await settle(); assert.equal(asked.length, 2);
  // Further down the methods of Tap come on screen: four questions, the nearest first; the next round takes more.
  editor.visibleRanges = [new Range(new Position(13, 0), new Position(20, 0))]; fire('lines', { textEditor: editor }); await settle();
  assert.deepEqual(asked.slice(2), ['super 15', 'implementation 15', 'super 19', 'implementation 19']);
  fire('lines', { textEditor: editor }); await settle();
  assert.deepEqual(asked.slice(6), ['declaration 20'], 'what the round had no room for; compare(…) is three lines below the screen');
  assert.equal(lines(tap).includes('recursive: return rate <= 0 ? 0 : flow(rate - 1);'), true);
  assert.equal(lines(tap).includes('overriding: void bend() {'), false, 'Drip is far from the lines on screen');
  marks.dispose();
});

test('typing calls the questions off, moves what is known with the text and asks anew', async () => {
  const { marks, asked, cancelled, state, fire, lines, last, tap, settle } = world(); await settle();
  const before = lines(tap), questions = asked.length;
  // An import and a line more above the class: the marks stand with their declarations at once, before the engine has answered anything.
  const imported = tapText.replace('import java.util.Comparator;', '// a note\nimport java.util.Comparator;\nimport java.util.List;');
  state.slow = []; tap.set(imported); fire('text', { document: tap, contentChanges: [{}] }); await settle();
  assert.deepEqual([last().version, lines(tap)], [2, before], 'what was known stays with its declaration');
  assert.equal(asked.length > questions, true, 'the lines on screen are asked about again'); assert.equal(state.slow.length, 4, 'four questions under way at a time');
  // The text changes again while the engine works: its questions are called off.
  const pending = asked.length; tap.set(`${imported}\nclass Last {}\n`); fire('text', { document: tap, contentChanges: [{}] });
  assert.equal(cancelled.length, 4, 'called off at once, not after the delay');
  state.slow = undefined; await settle();
  assert.equal(last().version, 3); assert.deepEqual(lines(tap), before);
  assert.equal(asked.length > pending, true);
  // A change that takes the inheritance away: the engine answers anew and the marks go.
  tap.set('package shop;\n\nclass Tap {\n    void bend() {\n    }\n}\n'); fire('text', { document: tap, contentChanges: [{}] }); await settle();
  assert.deepEqual(lines(tap), []);
  marks.dispose();
});

test('the settings of the gutter icons, the mode of the window and trust decide what is asked and shown', async () => {
  const settings = { 'rocketbrain.editor.gutterRecursiveCall': false, 'rocketbrain.editor.gutterOverridingMethod': false }, { marks, asked, fire, lines, last, tap, settle } = world({ settings }); await settle();
  assert.deepEqual(lines(tap).filter(line => /^(?:recursive|overriding)/u.test(line)), []); assert.equal(lines(tap).length, 5);
  // A row of the page is ticked again: the mark is back without a question to the engine.
  const before = asked.length; settings['rocketbrain.editor.gutterRecursiveCall'] = true; fire('settings', { affectsConfiguration: key => 'rocketbrain.editor.gutterRecursiveCall'.startsWith(key) }); await settle();
  assert.equal(lines(tap).includes('recursive: return rate <= 0 ? 0 : flow(rate - 1);'), true); assert.equal(asked.length, before);
  // "Show gutter icons" off: nothing is shown.
  settings['rocketbrain.editor.gutterIcons'] = false; fire('settings', { affectsConfiguration: () => true }); await settle();
  assert.deepEqual(last().marks, []);
  marks.dispose();
  for (const off of [{ mode: 'datagrip' }, { trusted: false }]) {
    const other = world(off.mode ? { mode: off.mode } : {}); if (off.trusted === false) other.state.trusted = false;
    await other.settle(); assert.deepEqual([other.asked, other.last()], [[], undefined], JSON.stringify(off)); other.marks.dispose();
  }
  // A window that is not Rocketbrain's own has nothing that draws the marks: the engine is left alone.
  const outside = world({ draws: false }); await outside.settle(); outside.fire('lines', { textEditor: outside.editor }); await outside.settle();
  assert.deepEqual([outside.asked, outside.sent], [[], []]); outside.marks.dispose();
  // The window of the database becomes that of Java and goes back. The workbench is there sooner than this side: a text that is read in
  // between is read for the old mode, and the marks come as soon as the new one counts here, without another tab or a scroll.
  const window = world({ mode: 'datagrip' }); await window.settle();
  window.fire('lines', { textEditor: window.editor }); await window.settle(); assert.deepEqual([window.asked, window.last()], [[], undefined]);
  window.state.mode = 'intellij'; window.marks.refresh(); await window.settle();
  assert.equal(window.lines(window.tap).length, 8); assert.equal(window.asked.length > 0, true);
  const questions = window.asked.length; window.state.mode = 'datagrip'; window.marks.refresh(); await window.settle();
  assert.deepEqual([window.last().marks, window.asked.length], [[], questions]);
  for (let turn = 0; turn < 3; turn++) { window.state.mode = 'intellij'; window.marks.refresh(); await window.settle(); assert.equal(window.lines(window.tap).length, 8, `switch ${turn}`); window.state.mode = 'datagrip'; window.marks.refresh(); await window.settle(); assert.deepEqual(window.last().marks, []); }
  window.marks.dispose();
});

test('before the engine has read the project only the text speaks; a closed text loses its marks', async () => {
  const text = 'class Count {\n    int down(int n) {\n        return n == 0 ? 0 : down(n - 1);\n    }\n}\n', { marks, asked, state, fire, lines, last, tap, settle } = world({ ready: false });
  tap.set(text); await settle();
  assert.deepEqual([asked, lines(tap)], [[], ['recursive: return n == 0 ? 0 : down(n - 1);']], 'a call of the method itself needs no engine in a class that extends nothing');
  state.ready = true; state.index(true); await settle();
  assert.deepEqual(asked, ['implementation 1'], 'whether a class extends Count');
  fire('close', tap); await settle();
  assert.deepEqual(last(), { uri: 'file:///p/src/shop/Tap.java', version: 2, marks: [] });
  marks.dispose();
});

test('a change in another text makes the answers of this one old: they stay until they are asked again', async () => {
  const { marks, asked, state, fire, lines, tap, valve, settle } = world(); await settle();
  const before = lines(tap), questions = asked.length;
  fire('text', { document: valve, contentChanges: [{}] }); await sleep(10);
  assert.equal(asked.length, questions, 'not at once'); await settle();
  assert.equal(asked.length > questions, true); assert.deepEqual(lines(tap), before);
  // A program that starts tells the same event as a project that was read anew: only the latter is a reason to ask.
  const again = asked.length; fire('import'); await settle(); assert.equal(asked.length, again);
  state.projects = [{ name: 'shop', classpath: ['lib/other.jar'] }]; fire('import'); await settle(); assert.equal(asked.length > again, true); assert.deepEqual(lines(tap), before);
  marks.dispose();
});

// ---- What an edit is a reason to ask for ----------------------------------------------------------------------------------------

/** The questions asked since a point, as "kind line" in the order of the lines. */
const since = (asked, count) => asked.slice(count).sort((a, b) => a.split(' ')[1] - b.split(' ')[1] || a.localeCompare(b));
const lineOf = (text, words) => placeIn(text, words).start.line + 1;

test('typing within a method, a comment and blanks ask the engine nothing, and the marks move with their lines', async () => {
  const { marks, asked, last, lines, tap, type } = world(); await sleep(REST);
  const before = lines(tap), count = asked.length; let text = tapText; assert.equal(count > 0, true);
  // Letter by letter with a rest behind each, as the editor closes brackets on its own. In between the statement cannot be read.
  for (const piece of ['i', 'int', 'int a', 'int a = ', 'int a = Math.max()', 'int a = Math.max(1, 2)', 'int a = Math.max(1, 2);\n', 'int a = Math.max(1, 2);\n        if () {}', 'int a = Math.max(1, 2);\n        if (a > 1) {\n            backup.label();\n        }']) {
    await type(tap, text.replace('void plain() {\n', `void plain() {\n        ${piece}\n`)); assert.equal(asked.length, count, piece);
    assert.deepEqual([last().version, lines(tap)], [tap.version, before], piece);
  }
  text = text.replace('class Tap extends', '/** Turns the water on. */\nclass Tap extends').replace('    void bend() {\n    }\n\n    @Override\n    public', '    void bend()\n    {\n    }\n\n\n    @Override\n    public');
  await type(tap, text); assert.equal(asked.length, count, 'a comment and another layout of the code');
  assert.deepEqual([last().version, last().marks.length], [tap.version, before.length]);
  marks.dispose();
});

test('a statement that is still being typed hides no class behind it: nothing is asked, and its marks come back', async () => {
  const text = `package shop;

class Tap extends Pipe {
    void open() {
        run(new Valve() { public int flow(int rate) { return rate; } });
        run(new Valve() { public int flow(int rate) { return 0; } });
    }

    @Override
    void bend() {
    }
}
`;
  const { marks, asked, state, tap, lines, type } = world(); tap.set(text);
  // Only the second class without a name has a method above it, so that the two cannot be taken for each other.
  state.more = (kind, uri, { line }) => kind === 'super' && tap.getText().split('\n')[line].includes('return 0;') ? [{ uri: 'file:///p/src/shop/Valve.java', range: placeIn(valveText, 'flow(int rate);', 0, 4) }] : [];
  await sleep(REST); const before = lines(tap), count = asked.length;
  assert.deepEqual(before, ['implementing: run(new Valve() { public int flow(int rate) { return 0; } });']);
  // "int a = 1" takes the statement behind it with it: that class cannot be read at the moment, the other one can.
  await type(tap, text.replace('void open() {\n', 'void open() {\n        int a = 1\n'));
  assert.deepEqual(lines(tap), before, 'the mark stays with its own class');
  await type(tap, text.replace('void open() {\n', 'void open() {\n        int a = 1;\n')); assert.deepEqual(lines(tap), before);
  await type(tap, text.replace('rate; } });\n', 'rate; } });\n        int b = 1\n')); assert.deepEqual(lines(tap), before, 'its mark stays on its line although nothing can be read there');
  await type(tap, text.replace('rate; } });\n', 'rate; } });\n        int b = 1;\n')); assert.deepEqual(lines(tap), before, 'what was known of it is still true');
  assert.equal(asked.length, count);
  marks.dispose();
});

test('an open brace or bracket takes no mark away and is no reason to ask, before it is closed nor after', async () => {
  const { java, marks, commands, asked, last, lines, tap, type, mark } = world(); await sleep(REST);
  const before = lines(tap), first = 'return rate + 1;'; let count = asked.length; assert.equal(before.length, 8);
  // The editor closes a brace only with Enter: until then all methods and classes behind it are read as part of the body around it.
  for (const piece of ['if (rate > 3) {', 'while (rate > 3) {', 'if (rate > 3) {\n                rate--;', 'run(() -> {', 'run(rate', 'int[] all = {1,']) for (const place of [first, 'return first.compareTo(second);']) {
    const text = tapText.replace(place, () => `${piece}\n            ${place}`); await type(tap, text);
    assert.deepEqual([last().version, lines(tap)], [tap.version, before], `${piece} before ${place}`); assert.equal(asked.length, count, piece);
    await type(tap, tapText); assert.deepEqual([lines(tap), asked.length], [before, count], `${piece} is closed again`);
  }
  // The statement behind words without a semicolon cannot be read: the round arrow of its call stays.
  const call = 'return rate <= 0 ? 0'; for (const piece of ['i', 'int', 'int a', 'int a = 1', 'backup.label()']) { await type(tap, tapText.replace(call, () => `${piece}\n        ${call}`)); assert.deepEqual([lines(tap), asked.length], [before, count], piece); }
  await type(tap, tapText.replace(call, () => `// ${call}`)); assert.equal(lines(tap).some(line => line.startsWith('recursive')), false, 'a comment'); await type(tap, tapText); assert.deepEqual(lines(tap), before); count = asked.length;
  // The marks answer as always. An engine that finds nothing in such a text says nothing against them.
  await type(tap, tapText.replace(first, () => `if (rate > 3) {\n            ${first}`)); const bend = mark(tap, 'void bend() {', 'implementing'), answer = java.navigationLocations;
  assert.deepEqual(plain(await commands.get(DESCRIBE)(bend)), ['Implements method in Pipe (shop)']);
  await type(tap, tap.getText().replace('rate > 3', 'rate > 4')); java.navigationLocations = async () => null; bend.version = tap.version;
  assert.deepEqual(plain(await commands.get(DESCRIBE)(bend)), ['Implements method']); assert.deepEqual(lines(tap), before); java.navigationLocations = answer;
  // What is changed while the brace is open counts once it is closed: only that is asked. The mark of a method that is deleted goes with it.
  const open = asked.length; let text = tap.getText().replace('compare(String first', 'compared(String first'); await type(tap, text); assert.equal(asked.length, open);
  text = text.replace('    @Override\n    void bend() {\n    }\n\n', ''); await type(tap, text); assert.equal(lines(tap).filter(line => line.includes('bend')).length, 1);
  assert.ok(text.includes('if (rate > 4) {')); text = text.replace('if (rate > 4) {', 'if (rate > 4) { }'); await type(tap, text);
  assert.deepEqual([...new Set(since(asked, open).map(item => Number(item.split(' ')[1])))].sort((a, b) => a - b), [lineOf(text, 'compared(String'), lineOf(text, 'bend() {')]);
  text = text.replace('if (rate > 4) { }\n            ', ''); await type(tap, text); const fresh = world(); fresh.tap.set(text); await sleep(REST); assert.deepEqual(lines(tap), fresh.lines(fresh.tap)); fresh.marks.dispose();
  marks.dispose();
});

test('an edit of a declaration asks about what it can change: a method, everything below a head, or a call', async () => {
  const { marks, asked, lines, tap, type } = world(); await sleep(REST);
  // A new method: only that one, whether something stands above and below it.
  let count = asked.length, text = tapText.replace('    void plain() {', '    void close(int code) {\n    }\n\n    void plain() {');
  await type(tap, text); assert.deepEqual(since(asked, count), [`implementation ${lineOf(text, 'close(int')}`, `super ${lineOf(text, 'close(int')}`]);
  // Another name in one class: the methods of the old name in the others may have lost what they override. Tap.bend is no longer overridden.
  count = asked.length; assert.equal(lines(tap).filter(line => line.endsWith('void bend() {')).length, 3);
  text = text.replace('void bend() {\n    }\n}', 'void bent() {\n    }\n}'); await type(tap, text);
  assert.deepEqual(since(asked, count), [`implementation ${lineOf(text, 'bend() {')}`, `super ${lineOf(text, 'bend() {')}`, `super ${lineOf(text, 'bent() {')}`]);
  assert.deepEqual(lines(tap).filter(line => /ben[dt]/u.test(line)), ['implementing: void bend() {']);
  // A field is none of that.
  count = asked.length; text = text.replace('    private final Valve quick', '    private long size;\n    private final Valve quick'); await type(tap, text); assert.equal(asked.length, count);
  // Which method a call goes to is told by the code before it in its method, and by the fields and methods that code names.
  const call = () => [`declaration ${lineOf(text, 'flow(rate - ')}`]; text = text.replace('flow(rate - 1);', 'flow(rate - size);'); await type(tap, text); assert.deepEqual(since(asked, count), call());
  count = asked.length; text = text.replace('private long size', 'private int size'); await type(tap, text); assert.deepEqual(since(asked, count), call());
  count = asked.length; text = text.replace('        return rate <= 0 ? 0', '        long more = 1;\n        return rate <= 0 ? 0'); await type(tap, text); assert.deepEqual(since(asked, count), call());
  // Without its "extends" Drip is no class below Tap any more: everything on screen is asked about, and the marks of Tap that point down go.
  count = asked.length; text = text.replace('class Drip extends Tap', 'class Drip'); await type(tap, text);
  assert.equal(since(asked, count).includes(`implementation ${lineOf(text, 'Tap extends')}`), true); assert.deepEqual(lines(tap).filter(line => line.startsWith('overridden')), []);
  marks.dispose();
});

test('a class that takes its types from the code before it is asked about when that code changes', async () => {
  const text = `package shop;

class Sorts {
    Order<Pipe> order;

    void all() {
        order = new Order<>() {
            public int rank(Pipe one) { return 1; }
        };
    }
}
`;
  const { marks, asked, state, tap, lines, type } = world(); tap.set(text);
  // The method implements the one above it as long as the field says so.
  state.more = (kind, uri, { line }) => kind === 'super' && tap.getText().includes('Order<Pipe> order') && tap.getText().split('\n')[line].includes('rank(Pipe') ? [{ uri: 'file:///p/src/shop/Valve.java', range: placeIn(valveText, 'flow(int rate);', 0, 4) }] : [];
  await sleep(REST); const before = lines(tap); let count = asked.length; assert.deepEqual(before, ['implementing: public int rank(Pipe one) { return 1; }']);
  await type(tap, text.replace('return 1;', 'return 12;')); assert.equal(asked.length, count, 'within its method');
  await type(tap, text.replace('Order<Pipe> order', 'Order<Tap> order')); assert.deepEqual(since(asked, count), [`super ${lineOf(text, 'rank(Pipe')}`]); assert.deepEqual(lines(tap), []);
  count = asked.length; await type(tap, text); assert.equal(asked.length, count + 1); assert.deepEqual(lines(tap), before);
  marks.dispose();
});

test('an engine that comes back is asked what the last one could not answer, also about the same projects', async () => {
  const { marks, asked, java, state, tap, lines, type, fire } = world(), answer = java.navigationLocations; let pid = 1;
  java.engineProcess = () => ({ pid }); java.navigationLocations = async (...question) => { if (pid === 1) throw Error('the engine has stopped'); return answer(...question); };
  await sleep(REST); assert.deepEqual(lines(tap), []);
  await type(tap, tapText.replace('void plain() {', 'void plain() {\n        int a = 1;')); assert.equal(asked.length, 0);
  pid = 2; fire('import'); await sleep(REST); assert.equal(lines(tap).length, 8);
  const count = asked.length; fire('import'); await sleep(REST); assert.equal(asked.length, count);
  state.ready = false; fire('import'); state.ready = true; fire('import'); await sleep(REST); assert.equal(asked.length > count, true, 'it has read the projects again');
  marks.dispose();
});

test('a row of the list opens the class it shows, also when a class has come or gone since', async () => {
  const { marks, commands, state, shown, fire, valve, tap, mark, settle } = world({ visible: 'valve' }); await settle();
  const navigate = commands.get(NAVIGATE), type = mark(valve, 'interface Valve', 'implemented'), uri = { scheme: 'file', path: '/p/src/shop/Bend.java', fsPath: '/p/src/shop/Bend.java', toString: () => 'file:///p/src/shop/Bend.java' };
  const list = await navigate(type), rows = list.rows.map(row => row.label), drip = placeIn(tapText, 'Drip extends').start; assert.deepEqual(rows, ['Anonymous in backup in Tap', 'Drip', 'Pipe', 'Tap']);
  // While the list is open another program adds Bend.java, which stands before Drip in the list of now.
  state.more = (kind, at, { line }) => kind === 'implementation' && at.endsWith('Valve.java') && line === 2 ? [{ uri: String(uri), range: { start: { line: 2, character: 6 }, end: { line: 2, character: 10 } } }] : [];
  fire('disk created', uri); assert.deepEqual(await navigate({ ...type, row: 1 }), { status: 'opened' }); assert.deepEqual(shown.pop(), [tap.uri.toString(), drip.line, drip.character]);
  assert.deepEqual((await navigate(type)).rows.map(row => row.label), ['Anonymous in backup in Tap', 'Bend', 'Drip', 'Pipe', 'Tap']);
  // It goes again: its row opens nothing, and no other class in its place.
  state.more = undefined; fire('disk deleted', uri); assert.deepEqual(await navigate({ ...type, row: 1 }), { status: 'none' }); assert.equal(shown.length, 0);
  marks.dispose();
});

test('an edit in another text on screen asks here only about what it can have changed', async () => {
  const { marks, asked, editor, vscode, valve, tap, sent, type } = world();
  vscode.window.visibleTextEditors.push({ document: valve, visibleRanges: editor.visibleRanges }); await sleep(REST);
  const marksOn = document => sent.findLast(item => item.uri === document.uri.toString()).marks.length, count = asked.length, first = [marksOn(valve), marksOn(tap)];
  assert.deepEqual(first, [6, 8]);
  await type(valve, valveText.replace('return "valve";', 'return "a valve".trim();')); assert.equal(asked.length, count, 'the body of a method');
  // Pipe.bend gets another name: Tap.bend implements nothing any more. Each text asks about its methods bend, nothing about flow.
  const renamed = valve.getText().replace('void bend();', 'void bent();'); await type(valve, renamed);
  const questions = since(asked, count), bends = [lineOf(tapText, 'bend() {'), lineOf(tapText, 'void bend() {\n    }\n}')];
  assert.deepEqual(questions.filter(item => !item.endsWith(` ${lineOf(renamed, 'bent();')}`)), [`implementation ${bends[0]}`, `super ${bends[0]}`, `super ${bends[1]}`]);
  assert.deepEqual([marksOn(valve), marksOn(tap)], [5, 7]);
  marks.dispose();
});

test('after every edit the marks are those of a window that has just been opened with the text', async () => {
  const { marks, lines, tap, type } = world(); await sleep(REST); let text = tapText, steps = 0;
  for (const [from, to] of [['class Drip extends Tap', 'class Drip'], ['    void plain() {\n', '    void plain() {\n        int a = 1\n'], ['class Drip', 'class Drip extends Tap'], ['int a = 1\n', 'int a = 1;\n'], ['new Valve() {', 'new Pipe() {'], ['new Pipe() {', 'new Valve() {'],
    ['compare(String first', 'compared(String first'], ['class Tap extends', '// a note\nclass Tap extends'], ['compared(String first', 'compare(String first'], ['flow(rate - 1)', 'flow(rate - 1L)'], ['flow(rate - 1L)', 'flow(rate - 1)'], ['void bend() {\n    }\n}', 'private void bend() {\n    }\n}'], ['private void bend() {', 'void bend() {']]) {
    assert.ok(text.includes(from), from); text = text.replace(from, () => to); await type(tap, text);
    const fresh = world(); fresh.tap.set(text); await sleep(REST); assert.deepEqual(lines(tap), fresh.lines(fresh.tap), to); assert.equal(lines(tap).length >= 5, true, to); fresh.marks.dispose(); steps++;
  }
  assert.deepEqual([steps, lines(tap).length], [13, 8]);
  marks.dispose();
});

test('a file that comes, goes or changes on the disk, new folders and a save make the answers old', async () => {
  const { marks, asked, watched, state, fire, lines, tap, valve, type } = world(); await sleep(REST);
  const all = asked.length, before = lines(tap), uri = name => ({ scheme: 'file', path: `/p/src/shop/${name}`, fsPath: `/p/src/shop/${name}`, toString: () => `file:///p/src/shop/${name}` });
  assert.deepEqual(watched, ['**/*.java'], 'one watcher');
  // Another program adds a class below Drip: its mark comes. Then it is deleted, and the mark goes.
  const below = `implementation ${lineOf(tapText, 'Drip extends')}`; state.more = (kind, at, { line }) => `${kind} ${line + 1}` === below ? [{ uri: 'file:///p/src/shop/Leak.java', range: { start: { line: 2, character: 6 }, end: { line: 2, character: 10 } } }] : [];
  fire('disk created', uri('Leak.java')); await sleep(REST); assert.deepEqual([lines(tap).length, lines(tap).filter(line => line.startsWith('overridden: class Drip')).length], [before.length + 1, 1]);
  state.more = undefined; fire('disk deleted', uri('Leak.java')); await sleep(REST); assert.deepEqual(lines(tap), before);
  for (const [event, value] of [['disk changed', uri('Leak.java')], ['files', { files: [uri('Leak.java')] }], ['deleted', { files: [uri('Leak.java')] }], ['renamed', { files: [{ oldUri: uri('Leak.java'), newUri: uri('Leaks.java') }] }], ['folders', {}]]) {
    const count = asked.length; fire(event, value); await sleep(REST); assert.equal(asked.length - count, all, event);
  }
  // Of a text that is open the disk says nothing new: that is the text being saved.
  let count = asked.length; await type(tap, tapText.replace('void plain() {', 'void plain() {\n        int a = 1;')); fire('save', tap); fire('disk changed', tap.uri); await sleep(REST); assert.equal(asked.length, count, 'typed in a method and saved');
  // What was asked while the declaration was not saved is asked once more after the save, and nothing else.
  const text = tap.getText().replace('    void plain() {', '    void close() {\n    }\n\n    void plain() {'); await type(tap, text); assert.equal(asked.length - count, 2);
  count = asked.length; fire('save', tap); await sleep(REST); assert.deepEqual(since(asked, count), [`implementation ${lineOf(text, 'close()')}`, `super ${lineOf(text, 'close()')}`]);
  count = asked.length; fire('save', tap); await sleep(REST); assert.equal(asked.length, count, 'nothing was changed since');
  // A text that is closed without being saved is again what the disk has.
  valve.set(`${valveText}// a note\n`); fire('text', { document: valve, contentChanges: [{}] }); await sleep(REST);
  count = asked.length; fire('close', valve); await sleep(REST); assert.equal(asked.length - count > 0, true);
  marks.dispose();
});

test('an answer that comes while another text changes, or while a bracket is open, is asked for again', async () => {
  const { marks, asked, editor, vscode, state, valve, tap, lines, type, fire } = world({ options: { reach: 0 } });
  vscode.window.visibleTextEditors.push({ document: valve, visibleRanges: [new Range(new Position(0, 0), new Position(0, 0))] });
  editor.visibleRanges = [new Range(new Position(0, 0), new Position(4, 0))]; await sleep(REST); assert.deepEqual(asked, [`implementation ${lineOf(tapText, 'Tap extends')}`]);
  // Tap.bend comes on screen. While the engine looks a line is put into a method of Valve.java: the place it names is no longer the right one.
  state.slow = []; editor.visibleRanges = [new Range(new Position(14, 0), new Position(14, 0))]; fire('lines', { textEditor: editor }); await sleep(20);
  let count = asked.length; assert.equal(count, 3, 'what bend implements and what overrides it');
  valve.set(valveText.replace('return "valve";', 'String name = "valve";\n        return name;')); fire('text', { document: valve, contentChanges: [{}] });
  for (const run of state.slow.splice(0)) run(); state.slow = undefined; await sleep(REST);
  assert.deepEqual(since(asked, count), since(asked.slice(1, 3), 0), 'both once more'); assert.deepEqual(lines(tap).filter(line => line.includes('bend')), ['implementing: void bend() {', 'overridden: void bend() {']);
  count = asked.length; await type(valve, valve.getText().replace('return name;', 'return name.trim();')); assert.equal(asked.length, count, 'now the answers are sure');
  // A bracket is open in the text when the last class comes on screen: the engine may have taken it for something else.
  const open = tapText.replace('void plain() {', 'void plain() {\n        run(1;'); await type(tap, open); assert.equal(asked.length, count);
  const line = lineOf(open, 'Drip extends') - 1; editor.visibleRanges = [new Range(new Position(line, 0), new Position(line, 0))]; fire('lines', { textEditor: editor }); await sleep(REST); assert.deepEqual(since(asked, count), [`implementation ${line + 1}`]);
  count = asked.length; await type(tap, open.replace('run(1;', 'run(12;')); assert.equal(asked.length, count);
  await type(tap, open.replace('run(1;', 'run(12);')); assert.deepEqual(since(asked, count), [`implementation ${line + 1}`], 'the bracket is closed');
  marks.dispose();
});

test('a tooltip and a click never use the places of before an edit', async () => {
  const { marks, commands, asked, shown, tap, valve, mark, fire } = world({ visible: 'valve', options: { delay: 300 } }); await sleep(REST);
  const describe = commands.get(DESCRIBE), navigate = commands.get(NAVIGATE), flow = mark(valve, 'public int flow(int rate) {', 'overridden');
  await describe(flow); let count = asked.length; await describe(flow); assert.equal(asked.length, count, 'the answer is as young as the text');
  // Three lines more above Tap in a text that is not on screen, and the pointer rests on the mark before that text is read again.
  const text = tapText.replace('class Tap extends', '// one\n// two\n// three\nclass Tap extends'); tap.set(text); fire('text', { document: tap, contentChanges: [{}] });
  assert.deepEqual(plain(await describe(flow)), ['Is overridden in Tap (shop)']); assert.equal(asked.length, count + 1);
  assert.deepEqual(await navigate(flow), { status: 'opened' }); assert.equal(asked.length, count + 1, 'asked once');
  const { start } = placeIn(text, 'flow(int rate) {\n        return rate <= 0'); assert.deepEqual(shown.pop(), [tap.uri.toString(), start.line, start.character]);
  marks.dispose();
});

test('a question the engine cannot answer is left alone for a while, also while the text is typed in', async () => {
  const { marks, asked, java, tap, type, lines } = world({ options: { retry: 300 } }), answer = java.navigationLocations, about = `super ${lineOf(tapText, 'compare(String')}`; let tries = 0;
  java.navigationLocations = async (kind, where, token) => { const found = await answer(kind, where, token); if (`${kind} ${where.position.line + 1}` === about && tries++ < 1) throw Error('no answer'); return found; };
  await sleep(REST); const count = asked.length; assert.equal(tries, 1);
  let text = `${tapText}// a`; await type(tap, text); await type(tap, text += 'b'); assert.equal(asked.length, count);
  await sleep(300); await type(tap, text += 'c'); assert.deepEqual(since(asked, count), [about]); assert.equal(lines(tap).some(line => line.includes('compare')), true);
  marks.dispose();
});

test('a method of an enum whose constants override it no longer has no mark', async () => {
  const text = 'enum Grade {\n    LOW,\n    FINE {\n        String label() { return "fine"; }\n    };\n\n    String label() { return "grade"; }\n}\n', { marks, tap, lines, type } = world(); tap.set(text); await sleep(REST);
  assert.deepEqual(lines(tap), ['overridden: enum Grade {', 'overridden: String label() { return "grade"; }']);
  await type(tap, text.replace('String label() { return "fine"; }', '')); assert.deepEqual(lines(tap), ['overridden: enum Grade {']);
  marks.dispose();
});

test('a class that was an enum has none of the marks its constants gave it', async () => {
  const body = ' Grade {\n    FINE {\n        String label() { return "fine"; }\n    };\n\n    String label() { return "grade"; }\n}\n', plainClass = 'class Grade {\n    String label() { return "grade"; }\n}\n', text = `enum${body}`;
  // The word is typed first and the constant deleted behind it, or the whole text is put in another one's place.
  for (const steps of [[`class${body}`, plainClass], [plainClass]]) {
    const { marks, tap, lines, type, fire } = world(); tap.set(text); await sleep(REST);
    assert.deepEqual(lines(tap), ['overridden: enum Grade {', 'overridden: String label() { return "grade"; }']);
    for (const step of steps) await type(tap, step);
    assert.deepEqual(lines(tap), []);
    fire('save', tap); await sleep(REST); assert.deepEqual(lines(tap), []);
    // As an enum again it has them again.
    await type(tap, text); assert.equal(lines(tap).length, 2);
    marks.dispose();
  }
});

test('what an undo brings back gets its marks, however long the engine still answers from the text before it', async () => {
  const text = 'enum Mood {\n    CALM,\n    LOUD {\n        @Override\n        String say() { return "!"; }\n    };\n\n    String say() { return ""; }\n}\n', own = ['overridden: enum Mood {', 'overriding: String say() { return "!"; }', 'overridden: String say() { return ""; }'];
  for (const how of ['nothing', 'an error', 'an error instead of the declaration']) {
    const { marks, asked, waited, state, tap, lines, type } = world(); let known = text, waiting = [];
    // Until the engine takes a text in, a place that is not in the one it knows is nothing to it, or an error.
    state.takes = () => new Promise((resolve, reject) => { if (known === tap.getText()) resolve(); else waiting.push(how === 'an error instead of the declaration' ? () => reject(Error('internal error')) : resolve); });
    const take = async () => { known = tap.getText(); for (const run of waiting.splice(0)) run(); await sleep(REST); }, isAt = (words, line) => known.includes(words) && lineOf(known, words) === line + 1;
    state.more = (kind, uri, { line }) => {
      if (kind === 'super' && isAt('String say() { return "!"', line) && known.startsWith('enum')) return [{ uri, range: placeIn(known, 'String say() { return ""', 7, 3) }];
      if (kind === 'implementation' && isAt('Mood {', line) && known.includes('LOUD {') && known.startsWith('enum')) return [{ uri, range: placeIn(known, 'LOUD {', 0, 4) }];
      if (how !== 'nothing' && tap.getText() !== known) throw Error('no such element'); return [];
    };
    await type(tap, text); await take(); assert.deepEqual(lines(tap), own);
    for (const step of [text.replace('enum', 'class'), text.replace(/,\n {4}LOUD[^]*?\n {4}\};/, ';')]) {
      // A class has no constants: what the engine tells of the enum it still knows is no mark.
      await type(tap, step); assert.deepEqual(lines(tap), [], step); await take(); assert.deepEqual(lines(tap), [], step);
      const count = asked.length, waits = waited.length; await type(tap, text); await sleep(3 * REST);
      assert.deepEqual([lines(tap), asked.length - count, waited.length - waits], [[own[0], own[2]], 0, 1], 'the text tells these two at once, and nothing is asked of an engine that has another text');
      await take(); assert.deepEqual([lines(tap), since(asked, count)], [own, ['super 5']], how);
    }
    // Once for all the questions about a text; an edit that asks nothing waits for nothing either.
    const count = [asked.length, waited.length]; await type(tap, text.replace('"!"', '"!!"')); assert.deepEqual([asked.length, waited.length], count);
    marks.dispose();
  }
});

test('one question waits for the engine to take an edit in, for all the others and for a click', async () => {
  const { marks, asked, waited, state, commands, tap, valve, lines, type, mark, settle } = world(); await settle(); const kinds = () => lines(tap).map(line => line.replace(/:.*/, '')), before = kinds(), opened = asked.length;
  assert.equal(waited.length, 0, 'a text that was never edited needs no wait');
  // Another head makes every answer old: several questions at a time, and one wait.
  let go; state.takes = () => new Promise(resolve => { go = resolve; });
  await type(tap, tap.getText().replace('class Tap extends Pipe', 'class Tap extends  Pipe').replace('class Drip', 'final class Drip')); assert.deepEqual([waited.length, asked.length], [1, opened]);
  // A click waits for the same answer. An edit meanwhile calls the questions off, and the next ones wait for that edit, in whichever text it was.
  const click = commands.get(DESCRIBE)(mark(tap, 'class Tap', 'overridden')); await settle(); assert.deepEqual([waited.length, asked.length], [1, opened]);
  go(); assert.ok(await click); await sleep(REST); assert.ok(asked.length > opened + 4); assert.deepEqual([waited.length, kinds()], [1, before]);
  const count = asked.length; await type(valve, valve.getText().replace('void bend();', 'void bend();\n    abstract void turn();')); assert.equal(asked.length, count); go(); await sleep(REST);
  assert.equal(waited.length, 2); assert.ok(asked.length > count); assert.deepEqual(kinds(), before);
  marks.dispose();
});

test('the files the engine names are read once, and again only when they have changed', async t => {
  const folder = await files.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-marks-')); t.after(() => files.rm(folder, { recursive: true, force: true }));
  // A class and a lambda below the interface in files that are not open.
  const texts = { 'Leak.java': 'package shop;\n\nclass Leak implements Valve {\n    public int flow(int rate) { return 0; }\n}\n', 'Quick.java': 'package shop;\n\nclass Quick {\n    Valve quick = rate -> rate;\n}\n' };
  for (const [name, text] of Object.entries(texts)) await files.writeFile(path.join(folder, name), text);
  const address = name => `file:///${path.join(folder, name).replaceAll('\\', '/').replace(/^\//u, '')}`, reads = [], read = files.readFile;
  t.mock.method(files, 'readFile', (file, ...all) => { reads.push(path.basename(String(file))); return read(file, ...all); });
  const { marks, asked, commands, vscode, state, fire, valve, tap, mark, type } = world({ visible: 'valve' }), parse = vscode.Uri.parse;
  vscode.Uri.parse = value => { const name = Object.keys(texts).find(item => value === address(item)); return name ? { scheme: 'file', authority: '', path: `/${name}`, fsPath: path.join(folder, name), query: '', fragment: '', toString: () => value } : parse(value); };
  let word = 'Leak implements'; tap.set('package shop;\n');
  state.more = (kind, uri, { line }) => kind === 'implementation' && uri.endsWith('Valve.java') && line === 2 ? [{ uri: address('Quick.java'), range: placeIn(texts['Quick.java'], 'rate -> rate') }, { uri: address('Leak.java'), range: placeIn(texts['Leak.java'], word, 0, 4) }] : [];
  await sleep(REST); const describe = commands.get(DESCRIBE), tip = async () => plain(await describe(mark(valve, 'interface Valve', 'implemented')));
  assert.deepEqual(await tip(), ['Is implemented by', 'Leak (shop)', 'Pipe (shop)']); assert.deepEqual([...reads].sort(), ['Leak.java', 'Quick.java']);
  // Typing, and a tooltip that asks the engine anew.
  let text = valveText; for (const letter of 'abc') { text += letter === 'a' ? '// a' : letter; await type(valve, text); }
  const count = asked.length; assert.deepEqual(await tip(), ['Is implemented by', 'Leak (shop)', 'Pipe (shop)']); assert.equal(asked.length, count + 1); assert.equal(reads.length, 2);
  // Another program changes one of them.
  texts['Leak.java'] = texts['Leak.java'].replace('class Leak', '// a note\nclass Leak').replace('package shop;', 'package shop.leaks;'); await files.writeFile(path.join(folder, 'Leak.java'), texts['Leak.java']);
  fire('disk changed', { scheme: 'file', fsPath: path.join(folder, 'Leak.java'), toString: () => address('Leak.java') }); await sleep(REST);
  assert.deepEqual(await tip(), ['Is implemented by', 'Leak (shop.leaks)', 'Pipe (shop)']); assert.deepEqual(reads.slice(2), ['Leak.java']);
  marks.dispose();
});

// ---- Where the engine names too much or nothing ------------------------------------------------------------------------------------

/**
 * Another text in Tap.java, and an engine that knows only what a test tells it. answers: by the question and the words at the place it is
 * asked at, the words at the places it names; above: by the name of an interface, those right above it.
 */
function scene(text, answers = {}, above = {}, options = {}) {
  const window = world({ options }), { tap, java, asked } = window, isAt = (words, { line, character }) => { if (!tap.getText().includes(words)) return false; const { start } = placeIn(tap.getText(), words); return start.line === line && start.character === character; };
  const placeOf = words => typeof words === 'string' ? { uri: tap.uri.toString(), range: placeIn(tap.getText(), words) } : words; tap.set(text);
  java.navigationLocations = async (kind, { textDocument, position }) => { if (window.isWait(kind, textDocument, position)) return []; asked.push(`${kind} ${position.line + 1}`); return (Object.entries(answers).find(([key]) => key.startsWith(`${kind} `) && isAt(key.slice(kind.length + 1), position))?.[1] ?? []).map(placeOf); };
  const item = name => ({ name, uri: tap.uri.toString(), detail: 'shop' });
  java.hierarchy = async (method, params) => { asked.push(method.endsWith('prepareTypeHierarchy') ? `types ${params.position.line + 1}` : `above ${params.item.name}`);
    return method.endsWith('prepareTypeHierarchy') ? Object.keys(above).filter(name => isAt(`${name} extends`, params.position)).map(item) : (above[params.item.name] ?? []).map(item); };
  const at = (words, kind) => window.mark(tap, words, kind), { commands } = window;
  return Object.assign(window, { tip: async (words, kind) => { const model = await commands.get(DESCRIBE)(at(words, kind)); return model && plain(model); }, click: (words, kind) => commands.get(NAVIGATE)(at(words, kind)) });
}

test('a method of an interface is implemented in the classes below it alone, whatever else the engine names', async () => {
  // The engine also looks in the interfaces above, in the class around the interface and in the classes within the classes below.
  const text = `interface Lamp {
    default String label() { return "lamp"; }
}
interface Shade extends Lamp {
    default String label() { return "shade"; }
}
class Download {
    interface Listener { void progress(int part); }
    void progress(int part) { }
}
class Bar implements Download.Listener {
    public void progress(int part) {
        Download.Listener more = new Download.Listener() {
            public void progress(int part) { }
        };
        class Task { void progress(int part) { } }
    }
}
class Desk implements Shade { }
`;
  const { marks, lines, tip, click, shown, asked, type, tap } = scene(text, { 'implementation Lamp {': ['Shade extends', 'Desk implements'], 'implementation Shade extends': ['Desk implements'], 'implementation label() { return "lamp"': ['label() { return "shade"'], 'implementation label() { return "shade"': ['label() { return "lamp"'],
    'implementation Listener {': ['Bar implements', 'Download.Listener() {'], 'implementation progress(int part); }': ['progress(int part) { }\n}', 'progress(int part) {\n        Download', 'progress(int part) { }\n        };', 'progress(int part) { } }'] }, { Shade: ['Lamp'] });
  await sleep(REST); assert.deepEqual(lines(tap).filter(line => line.includes('label')), ['overridden: default String label() { return "lamp"; }', 'overriding: default String label() { return "shade"; }']);
  // Two marks that point down stand on one line: that of the type is shown. On a line of its own the method has one, too.
  const apart = text.replace('interface Listener { void progress(int part); }', 'interface Listener {\n        void progress(int part); }\n'); await type(tap, apart);
  assert.deepEqual(await tip('void progress(int part);', 'implemented'), ['Is implemented in', 'Anonymous in progress(int) in Bar', 'Bar']);
  const several = await click('void progress(int part);', 'implemented'); assert.equal(several.title, 'Choose Implementation of Listener.progress(int) (2 found)');
  // The classes keep their places in mind while lines come and go above them: the engine is asked about the method only.
  const count = asked.length, moved = apart.replace('class Bar', '// one\n// two\nclass Bar'); await type(tap, moved); assert.equal(asked.length, count);
  assert.equal((await tip('void progress(int part);', 'implemented')).length, 3); assert.deepEqual(since(asked, count), ['implementation 9']);
  assert.deepEqual(shown, []); marks.dispose();
  // The engine names the method of an interface of a library, too, when the one below it is asked about.
  const low = 'interface Low extends java.util.Comparator<String> {\n    int compare(String a, String b);\n}\nclass Leaf implements Low { }\n', other = scene(low, { 'implementation Low extends': ['Leaf implements'], 'implementation compare(String': [{ uri: COMPARATOR, range: placeIn(comparatorText, 'compare(T') }] }); await sleep(REST);
  assert.deepEqual(other.lines(other.tap), ['implemented: interface Low extends java.util.Comparator<String> {']); other.marks.dispose();
});

test('a method of an interface that stands below one of an interface has a mark that points up', async () => {
  const text = `interface Top {
    void run();
    default String label() { return "top"; }
    int size();
}
interface Low extends Top {
    default void run() { }
    default String label() { return "low"; }
    int size();
    void own();
}
`;
  const { marks, lines, tip, click, shown, asked, type, tap, fire, valve } = scene(text, {}, { Low: ['Top'] }); await sleep(REST);
  assert.deepEqual(lines(tap), ['implementing: default void run() { }', 'overriding: default String label() { return "low"; }', 'overriding: int size();']);
  // The engine is asked once about the types above, for all four methods, and never what it does not answer.
  assert.deepEqual(asked.filter(item => !item.startsWith('implementation')).sort(), ['above Low', 'types 6']);
  assert.deepEqual([await tip('default void run', 'implementing'), await tip('default String label() { return "low"', 'overriding')], [['Implements method in Top'], ['Overrides method in Top']]);
  assert.deepEqual(await click('default void run', 'implementing'), { status: 'opened' }); assert.deepEqual(shown, [[tap.uri.toString(), 1, 9]]);
  // A method above gets another name, which no head of a class tells: the types above are the same.
  const count = asked.length; await type(tap, text.replace('int size();\n}', 'int sizes();\n}')); assert.equal(asked.slice(count).some(item => /^(?:above|types)/u.test(item)), false);
  assert.deepEqual(lines(tap), ['implementing: default void run() { }', 'overriding: default String label() { return "low"; }']);
  // Something else changed in the project.
  fire('disk created', valve.uri); await sleep(REST); assert.equal(asked.slice(count).includes('above Low'), true); marks.dispose();
});

test('a method that is overridden by methods without a body alone has a mark that points down', async () => {
  const text = `interface Shape {
    double area();
}
interface Round extends Shape {
    double area();
}
class Tap {
    double size() { return 1; }
    double rest() { return 1; }
}
abstract class Drip extends Tap {
    abstract double size();
}
`;
  const { marks, lines, tip, click, shown, tap, type } = scene(text, { 'implementation Shape {': ['Round extends'], 'implementation Tap {': ['Drip extends'] }, { Round: ['Shape'] }); await sleep(REST);
  assert.deepEqual(lines(tap), ['implemented: interface Shape {', 'implemented: double area();', 'overriding: double area();', 'overridden: class Tap {', 'overridden: double size() { return 1; }']);
  assert.deepEqual([await tip('double area();', 'implemented'), await tip('double size() {', 'overridden')], [['Is implemented in Round'], ['Is overridden in Drip']]);
  assert.deepEqual(await click('double size() {', 'overridden'), { status: 'opened' }); assert.deepEqual(shown, [[tap.uri.toString(), 11, 20]]);
  await type(tap, text.replace('abstract double size();', 'abstract double sizes();')); assert.equal(lines(tap).some(line => line.includes('double size()')), false); marks.dispose();
});

test('a method of a library that the engine names without its place is found in the text', async () => {
  const start = { line: 0, character: 0 }, item = { uri: COMPARATOR, displayName: 'java.util.Comparator.compare', range: { start, end: start } }, text = 'import java.util.Comparator;\nclass Tap implements Comparator<String> {\n    public int compare(String a, String b) { return 0; }\n}\n';
  const { marks, lines, tip, click, shown, tap } = scene(text, { 'super compare(String': [item] }); await sleep(REST);
  assert.deepEqual(lines(tap), ['implementing: public int compare(String a, String b) { return 0; }']);
  assert.deepEqual(await tip('public int compare', 'implementing'), ['Implements method compare in Comparator (java.util)']);
  assert.deepEqual(await click('public int compare', 'implementing'), { status: 'opened' }); const { start: name } = placeIn(comparatorText, 'compare(T'); assert.deepEqual(shown, [[COMPARATOR, name.line, name.character]]); marks.dispose();
  // Without a text the words of the engine tell the class and the package.
  const other = scene(text, { 'super compare(String': [{ ...item, uri: 'jdt://contents/java.base/java.util/Gone.class' }] }); await sleep(REST);
  assert.deepEqual(await other.tip('public int compare', 'overriding'), ['Overrides method in Comparator (java.util)']); other.marks.dispose();
});

test('lambdas are no classes, however many files hold one and however long their heads are', async t => {
  const folder = await files.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-marks-')); t.after(() => files.rm(folder, { recursive: true, force: true }));
  const names = Array.from({ length: 130 }, (_, index) => `Use${index}.java`), lambda = 'package shop;\nclass Use {\n    Step step = (@Own(1) int a, // first\n        int b,\n        int c) -> a;\n}\n', last = 'package shop;\nclass Real implements Step {\n    public int of(int a, int b, int c) { return 0; }\n}\n';
  for (const name of names) await files.writeFile(path.join(folder, name), lambda); await files.writeFile(path.join(folder, 'Real.java'), last);
  const text = 'interface Step {\n    int of(int a, int b, int c);\n}\n', address = name => `file:///${path.join(folder, name).replaceAll('\\', '/').replace(/^\//u, '')}`, use = names.map(name => ({ uri: address(name), range: placeIn(lambda, '(@Own') })), real = words => ({ uri: address('Real.java'), range: placeIn(last, words) });
  const open = answers => { const window = scene(text, answers), { parse } = window.vscode.Uri; window.vscode.Uri.parse = value => value.startsWith(address('')) ? { scheme: 'file', path: value.slice(7), fsPath: path.join(folder, value.split('/').at(-1)), toString: () => value } : parse(value);
    window.vscode.workspace.openTextDocument = async uri => ({ uri }); return window; };
  const only = open({ 'implementation Step {': use, 'implementation of(int': use }); await sleep(4 * REST); assert.deepEqual(only.lines(only.tap), []); only.marks.dispose();
  const { marks, lines, tap, tip, click, shown } = open({ 'implementation Step {': [...use, real('Real')], 'implementation of(int': [...use, real('of(int')] }); await sleep(4 * REST);
  assert.deepEqual(lines(tap), ['implemented: interface Step {', 'implemented: int of(int a, int b, int c);']);
  assert.deepEqual([await tip('interface Step', 'implemented'), await tip('int of(', 'implemented')], [['Is implemented by Real (shop)'], ['Is implemented in Real (shop)']]);
  assert.deepEqual(await click('interface Step', 'implemented'), { status: 'opened' }); assert.deepEqual(shown, [[address('Real.java'), 1, 6]]); marks.dispose();
});

test('a file that is left and shown again while the engine is asked gets all its marks', async () => {
  const { marks, vscode, fire, lines, tap } = world({ options: { together: 2 } }), shown = vscode.window.visibleTextEditors, open = vscode.workspace.openTextDocument; let reads = 0;
  // The text of the library takes a while: the round that was called off still waits for it when the file comes back.
  vscode.workspace.openTextDocument = async uri => { if (uri.scheme === 'jdt') { reads++; await sleep(250); } return open(uri); };
  const { start } = placeIn(tapText, 'public int compare'); shown[0].visibleRanges = [new Range(new Position(start.line, 0), new Position(start.line, 0))]; await sleep(REST); assert.equal(reads, 1);
  vscode.window.visibleTextEditors = []; fire('editors', []); await sleep(40); vscode.window.visibleTextEditors = shown; fire('editors', shown); await sleep(300 + REST);
  const fresh = world(); await sleep(REST); assert.deepEqual(lines(tap), fresh.lines(fresh.tap)); assert.equal(lines(tap).length, 8); fresh.marks.dispose(); marks.dispose();
});

test('an engine that has ended is not started by the marks, only by a click on one', async () => {
  const { marks, asked, java, state, editor, fire, lines, tap, tip, click } = scene(`class Tap extends Base {\n${Array.from({ length: 200 }, (_, index) => `    void go${index}() { }\n`).join('')}}\nclass Drip extends Tap { }\n`, { 'implementation Tap extends': ['Drip extends'] }, {}, { reach: 0 }); let starts = 0; java.start = async () => { starts++; };
  editor.visibleRanges = [new Range(new Position(0, 0), new Position(4, 0))]; await sleep(REST); const before = lines(tap), count = asked.length; assert.deepEqual([before, starts], [['overridden: class Tap extends Base {'], 0]);
  state.ready = false; state.engine = 'error'; fire('import'); await sleep(REST);
  for (let line = 20; line < 100; line += 20) { editor.visibleRanges = [new Range(new Position(line, 0), new Position(line + 4, 0))]; fire('lines', { textEditor: editor }); await sleep(20); }
  assert.deepEqual([asked.length, starts, lines(tap)], [count, 0, before], 'nothing is asked, for that would start it; what is known stays');
  // The answer is old by now. A tooltip has none, and the click asks.
  assert.equal(await tip('class Tap', 'overridden'), undefined); assert.equal(asked.length, count); await click('class Tap', 'overridden'); assert.equal(asked.length, count + 1);
  // It ends while a round is under way: the rest of the round is not asked.
  state.ready = true; state.engine = 'running'; const answer = java.navigationLocations; let left = 3; java.navigationLocations = async (...all) => { if (!--left) { state.ready = false; state.engine = 'error'; } await sleep(5); return answer(...all); };
  const second = asked.length; fire('import'); await sleep(REST); assert.equal(asked.length - second <= 4, true, String(asked.length - second)); assert.equal(asked.length > second, true); marks.dispose();
});

test('an engine that ends between two requests of one question is not started by the next one', async () => {
  const { marks, asked, java, state, fire, lines, tap, click } = scene('interface Top {\n    void run();\n}\ninterface Mid extends Top { }\ninterface Low extends Mid {\n    default void run() { }\n}\n', { 'implementation Top {': [] }, { Low: ['Mid'], Mid: ['Top'] });
  const answer = java.hierarchy; let ends = true, pid = 1; java.engineProcess = () => ({ pid }); java.hierarchy = async (...all) => { const found = await answer(...all); if (ends) { state.ready = false; state.engine = 'error'; } return found; };
  await sleep(REST); assert.deepEqual([asked.filter(item => /^(?:types|above)/u.test(item)), lines(tap)], [['types 5'], []]);
  // Another one runs: the question is asked anew, and the mark is there. A click on it starts the engine when it has ended once more.
  ends = false; pid = 2; state.ready = true; state.engine = 'running'; fire('import'); await sleep(REST); assert.deepEqual(lines(tap), ['implementing: default void run() { }']);
  state.ready = false; state.engine = 'error'; fire('import'); await sleep(REST); const count = asked.length; assert.deepEqual(await click('default void run', 'implementing'), { status: 'opened' }); assert.deepEqual(asked.slice(count), ['types 5', 'above Low', 'above Mid']); marks.dispose();
});

test('what the engine could not answer is asked again after a while, each time after a longer one, and only on screen', async () => {
  const window = world({ options: { retry: 100 } }), { marks, java, lines, tap, vscode, fire } = window, answer = java.navigationLocations, times = []; let works = false;
  java.navigationLocations = async (kind, where, token) => { if (!works) { if (kind === 'implementation' && where.position.line === placeIn(tapText, 'Tap extends').start.line) times.push(Date.now()); throw Error('no answer'); } return answer(kind, where, token); };
  await sleep(900); const waits = times.slice(1).map((time, index) => time - times[index]);
  assert.equal(times.length, 4, `at 0, 100, 300 and 700: ${waits}`); for (const [index, wait] of waits.entries()) assert.equal(wait >= 100 * 2 ** index - 20, true, String(waits));
  // Nothing is asked for a file that is not on screen.
  const shownNow = vscode.window.visibleTextEditors; vscode.window.visibleTextEditors = []; fire('editors', []); await sleep(900); assert.equal(times.length, 4);
  works = true; vscode.window.visibleTextEditors = shownNow; fire('editors', shownNow); await sleep(REST); assert.equal(lines(tap).length, 8); marks.dispose();
  // An engine that works again after a moment: the marks come without a scroll or an edit.
  const second = world({ options: { retry: 100 } }), find = second.java.navigationLocations; let left = 3; second.java.navigationLocations = async (...all) => { if (left-- > 0) throw Error('no answer'); return find(...all); };
  await sleep(REST + 150); assert.equal(second.lines(second.tap).length, 8); second.marks.dispose();
});
