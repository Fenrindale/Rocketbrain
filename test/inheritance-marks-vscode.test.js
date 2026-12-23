'use strict';

// The marks of inheritance and recursion as the Java engine tells them: what is asked and how little, what the workbench is handed,
// and what a tooltip and a click answer (src/java/inheritance-marks-vscode.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { setTimeout: sleep } = require('node:timers/promises');
const { Position, Range, fakeDocument } = require('./helpers/fake-document');
const { DESCRIBE, NAVIGATE, REFRESH, SET, START, registerInheritanceMarks } = require('../src/java/inheritance-marks-vscode');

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

/** The place of some words in a text; add: how far behind their start. */
const placeIn = (text, words, add = 0, length = 1) => { const at = text.indexOf(words); assert.ok(at >= 0, words); const before = text.slice(0, at + add).split('\n'), start = { line: before.length - 1, character: before.at(-1).length }; return { start, end: { line: start.line, character: start.character + length } }; };

/** A window with Valve.java and Tap.java open, and an engine that knows how the classes of both belong together. */
function world({ visible = 'tap', settings = {}, mode = 'intellij', ready = true, draws = true, options = {} } = {}) {
  const valve = fakeDocument(valveText, { path: '/p/src/shop/Valve.java' }), tap = fakeDocument(tapText, { path: '/p/src/shop/Tap.java' }), documents = { valve, tap };
  const library = { uri: { scheme: 'jdt', authority: 'contents', path: '/java.base/java.util/Comparator.class', fsPath: '/java.base/java.util/Comparator.class', toString: () => COMPARATOR }, languageId: 'java', isClosed: false, version: 1, getText: () => comparatorText };
  const listeners = {}, event = name => run => { (listeners[name] ??= []).push(run); return { dispose() { listeners[name] = listeners[name].filter(other => other !== run); } }; };
  const fire = (name, value) => { for (const run of listeners[name] ?? []) run(value); };
  const commands = new Map(), sent = [], shown = [], found = [], asked = [], cancelled = [];
  const editor = { document: documents[visible], visibleRanges: [new Range(new Position(0, 0), new Position(60, 0))] };
  const state = { ready, trusted: true, mode, slow: undefined, projects: [] };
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
      onDidChangeTextDocument: event('text'), onDidCloseTextDocument: event('close'), onDidChangeConfiguration: event('settings'), onDidGrantWorkspaceTrust: event('trust'), onDidCreateFiles: event('files') },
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
  const java = { start: async () => {}, getState: () => ({ ready: state.ready }), whenIndexed: () => new Promise(resolve => { state.index = resolve; }), workbench: { onDidChange: event('import'), getSnapshot: () => ({ projects: state.projects }) },
    async navigationLocations(kind, { textDocument, position }, token) {
      const key = `${kind} ${textDocument.uri} ${position.line}:${position.character}`; asked.push(`${kind} ${position.line + 1}`);
      if (state.slow) await new Promise((resolve, reject) => { token.onCancellationRequested(() => { cancelled.push(key); reject(Error('cancelled')); }); state.slow.push(resolve); });
      return (answers()[key] ?? []).filter(Boolean);
    } };
  const marks = registerInheritanceMarks(vscode, { java, mode: () => state.mode, delay: 5, ...options });
  const last = () => sent.findLast(item => item !== 'start'), lines = document => { const all = document.getText().split('\n'); return (last()?.marks ?? []).map(mark => `${mark.kind}: ${all[mark.line].trim()}`); };
  return { vscode, java, marks, commands, sent, shown, found, asked, cancelled, state, editor, valve, tap, fire, last, lines, settle: () => sleep(40),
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
  // Two lines more above the class: the marks stand with their declarations at once, before the engine has answered anything.
  state.slow = []; tap.set(`// a note\n\n${tapText}`); fire('text', { document: tap, contentChanges: [{}] }); await settle();
  assert.deepEqual([last().version, lines(tap)], [2, before], 'what was known stays with its declaration');
  assert.equal(asked.length > questions, true, 'the lines on screen are asked about again'); assert.equal(state.slow.length, 4, 'four questions under way at a time');
  // The text changes again while the engine works: its questions are called off.
  const pending = asked.length; tap.set(`// a note\n\n${tapText}\nclass Last {}\n`); fire('text', { document: tap, contentChanges: [{}] });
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
  // The window of the database becomes that of Java, as the workbench tells it, and goes back.
  const window = world({ mode: 'datagrip' }); await window.settle();
  window.state.mode = 'intellij'; window.commands.get(REFRESH)(); await window.settle();
  assert.equal(window.lines(window.tap).length, 8); assert.equal(window.asked.length > 0, true);
  const questions = window.asked.length; window.state.mode = 'datagrip'; window.commands.get(REFRESH)(); await window.settle();
  assert.deepEqual([window.last().marks, window.asked.length], [[], questions]);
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
