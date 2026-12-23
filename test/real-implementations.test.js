'use strict';

// The implementations of a method and the method above one, as everything that asks the Java engine gets them. For a method of an interface
// the engine also names methods of an interface above, of a class around and of a class within, and it says nothing about the one above it.
// The real src/java/index.js asks a peer that answers so; the real commands ask that module.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { COMMANDS, registerCodeVision } = require('../src/code-vision-vscode');
const { COMMAND, registerGoToImplementation } = require('../src/java/go-to-implementation');
const { createHierarchy } = require('../src/java/hierarchy-vscode');
const { javaSource, memberNamed } = require('../src/java/hierarchy');
const { createSymbolNavigation } = require('../src/java/navigation-symbols');
const { createMethodRelations } = require('../src/java/real-implementations');
const { offsetAt, pointAt } = require('../src/java/usage-target');
const { classProject } = require('./helpers/class-project');
const { failure, startEngine } = require('./helpers/engine-wire');

const LIBRARY = 'jdt://contents/java.base/java.util/Comparator.class?shop', COMPARATOR = 'package java.util;\npublic interface Comparator<T> {\n    int compare(T one, T other);\n}\n';
const DOWNLOAD = `package shop;

class Download {
    interface Listener {
        void progress(int part);
    }
    void progress(int part) { }
    void all(Listener told) { told.progress(1); progress(2); }
}
`;
const BAR = `package shop;

class Bar implements Download.Listener {
    public void progress(int part) {
        class Task { void progress(int share) { } }
    }
}
`;
const LAMPS = `package shop;

interface Lamp {
    default String label() { return "lamp"; }
    void on();
}
interface Shade extends Lamp {
    default String label() { return "shade"; }
    void on();
    void own();
}
interface Dim extends Shade {
    void on();
}
interface Low extends java.util.Comparator<String> {
    int compare(String one, String other);
}
class Desk implements Dim {
    public void on() { }
    public void own() { }
    double size() { return 1; }
}
abstract class Wide extends Desk {
    abstract double size();
}
`;
/** By the words behind a place, those behind the places that the engine names. */
const IMPLEMENTATIONS = {
  'Listener {': ['Bar implements'], 'progress(int part);': ['progress(int part) { }', 'progress(int part) {\n', 'progress(int share)', '(value) ->'], 'progress(1)': ['progress(int part) { }', 'progress(int part) {\n', 'progress(int share)', '(value) ->'], 'progress; }': ['progress(int part) { }', 'progress(int part) {\n', 'progress(int share)', '(value) ->'],
  'progress(int part) { }': ['progress(int part) { }'], 'Lamp {': ['Shade extends', 'Dim extends', 'Desk implements', 'Wide extends'], 'Shade extends': ['Dim extends', 'Desk implements', 'Wide extends'],
  'label() { return "lamp"': ['label() { return "lamp"', 'label() { return "shade"'], 'label() { return "shade"': ['label() { return "lamp"', 'label() { return "shade"'], 'Desk implements': ['Wide extends'], 'size() { return 1': ['size() { return 1'],
};
const CALLS = { 'progress(int part);': 'progress(1)', 'progress(int part) { }': 'progress(2)' };
const ABOVE = { Dim: ['Shade extends'], Shade: ['Lamp {'], Low: ['Comparator<T>'] }, INTERFACES = ['Listener {', 'Lamp {', 'Shade extends', 'Dim extends', 'Low extends', 'Comparator<T>'];

/** The files on the disk, each open in the editor, and the engine. asked: what reached the engine. */
async function project(t, { answer, more = {} } = {}) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rb-relations-'))), texts = new Map([[LIBRARY, COMPARATOR]]), asked = [], shown = [], executed = [], told = []; let editor;
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }));
  const files = { 'Download.java': DOWNLOAD, 'Bar.java': BAR, 'Lamps.java': LAMPS, 'Fold.java': 'package shop;\n\nclass Fold {\n    Download.Listener told = (value) -> { };\n}\n', ...more };
  for (const [name, text] of Object.entries(files)) await fs.writeFile(path.join(root, name), text);
  const placeOf = words => { for (const [uri, text] of texts) { const at = text.indexOf(words); if (at >= 0) return { uri, range: { start: pointAt(text, at), end: pointAt(text, at + /^\w*/u.exec(words)[0].length) } }; } throw Error(words); };
  const wordsAt = ({ textDocument, position }) => { const text = texts.get(textDocument.uri), offset = offsetAt(text, position); return text.slice(offset - /\w*$/u.exec(text.slice(0, offset))[0].length); };
  const typeAt = words => { const place = placeOf(words); return { name: /^\w+/u.exec(words)[0], kind: INTERFACES.includes(words) ? 11 : 5, detail: 'shop', uri: place.uri, range: place.range, selectionRange: place.range }; };
  const own = (method, params) => {
    asked.push(method); const given = answer?.(method, params); if (given !== undefined) return given;
    if (method === 'textDocument/implementation') return Object.entries(IMPLEMENTATIONS).find(([words]) => wordsAt(params).startsWith(words))?.[1].map(placeOf) ?? [];
    if (method === 'textDocument/definition') return [placeOf(wordsAt(params).startsWith('progress(2)') ? 'progress(int part) { }' : 'progress(int part);')];
    if (method === 'textDocument/prepareTypeHierarchy') return [typeAt(wordsAt(params))];
    if (method === 'typeHierarchy/supertypes') return (ABOVE[params.item.name] ?? []).map(typeAt);
    if (method === 'typeHierarchy/subtypes') return [];
    if (method === 'textDocument/prepareCallHierarchy') return [{ ...placeOf(wordsAt(params).split('\n')[0]), name: wordsAt(params).split('\n')[0], kind: 6, selectionRange: params.position }];
    if (method === 'callHierarchy/incomingCalls') return [];
    if (method === 'textDocument/references') return Object.entries(CALLS).filter(([words]) => wordsAt(params).startsWith(words)).map(([, words]) => placeOf(words));
    return []; // java/findLinks: nothing stands above a method of an interface, and none of the classes here is asked about.
  };
  const engine = await startEngine({ parts: ['real-implementations'], answer: own, prepare(made) {
    editor = made; const { vscode } = editor, document = (uri, text) => ({ uri, languageId: 'java', version: 1, isClosed: false, isDirty: false, getText: () => text });
    const full = item => Object.assign(item, { offsetAt: point => offsetAt(item.getText(), point), validatePosition: point => point, lineAt: line => ({ text: item.getText().split('\n')[line] }) });
    vscode.workspace.getWorkspaceFolder = uri => uri.scheme === 'file' ? { uri: vscode.Uri.file(root), name: 'shop' } : undefined;
    vscode.workspace.openTextDocument = async uri => vscode.workspace.textDocuments.find(item => item.uri.toString() === uri.toString()) ?? full(document(uri, texts.get(uri.toString())));
    vscode.window.showTextDocument = async (item, { selection }) => { shown.push(item.getText().slice(offsetAt(item.getText(), selection.start)).split('\n')[0]); };
    vscode.window.showInformationMessage = async text => { told.push(text); };
    vscode.commands.executeCommand = async (id, value) => { executed.push([id, value]); return id === 'vscode.executeDocumentSymbolProvider' ? symbolsIn(vscode, texts.get(value.toString())) : undefined; };
    for (const [name, text] of Object.entries(files)) { const item = full(editor.open(path.join(root, name), text)); texts.set(item.uri.toString(), text); }
  } });
  t.after(() => engine.stop()); await engine.engine.sendNotification('language/status', { type: 'ServiceReady', message: 'ready' }); await engine.settle();
  const { vscode } = editor, { java } = engine, documentOf = words => vscode.workspace.textDocuments.find(item => item.uri.toString() === placeOf(words).uri);
  const at = words => { const { uri, range } = placeOf(words); return { textDocument: { uri }, position: range.start }; }, wordsOf = found => [found ?? []].flat().map(item => texts.get(item.uri).slice(offsetAt(texts.get(item.uri), item.range.start)).split('\n')[0]);
  return { ...engine, vscode, java, asked, shown, executed, told, at, documentOf,
    put(words) { vscode.window.activeTextEditor = { document: documentOf(words), selection: { active: Object.assign(new vscode.Position(at(words).position.line, at(words).position.character), { isEqual: () => true }) } }; },
    find: async (kind, words, token) => wordsOf(await java.navigationLocations(kind, at(words), token)), raw: async (kind, words) => wordsOf(await (java.engineLocations ?? java.navigationLocations)(kind, at(words))) };
}
/** The outline that the editor gives of a file: the classes with their methods. */
function symbolsIn(vscode, text) {
  const { parts } = javaSource(text), range = (from, to) => { const start = pointAt(text, from), end = pointAt(text, to); return Object.assign(new vscode.Range(start.line, start.character, end.line, end.character), { contains: point => { const at = offsetAt(text, point); return from <= at && at <= to; } }); };
  const under = body => parts.filter(part => part.name && ['type', 'method'].includes(part.type) && part.parent === body).map(part => ({ name: text.slice(...part.name), detail: '', kind: part.type === 'method' ? 5 : part.word === 'interface' ? 10 : 4, range: range(part.start, part.end), selectionRange: range(...part.name), children: part.type === 'type' ? under(part.body) : [] }));
  return under(parts.find(part => part.type === 'type' && !part.parent?.parent)?.parent);
}

test('the engine names methods that implement nothing, and those who ask do not get them', async t => {
  const defined = [], { find, raw } = await project(t, { more: { 'Link.java': 'package shop;\n\nclass Link { void to(Download.Listener told) { java.util.function.IntConsumer link = told::progress; } }\n' }, answer(method, params) { if (method === 'textDocument/definition') defined.push(params.position.character); } });
  assert.equal((await raw('implementation', 'progress(int part);')).length, 4, 'the class around, the right one, the class within it and a lambda');
  assert.deepEqual(await find('implementation', 'progress(int part);'), ['progress(int part) {', '(value) -> { };'], 'whoever asks knows whether a lambda counts');
  // Where the method is called, the same ones are found.
  assert.deepEqual(await find('implementation', 'progress(1)'), ['progress(int part) {', '(value) -> { };']);
  // Behind "::" the engine knows the method only one letter further.
  assert.deepEqual(await find('implementation', 'progress; }'), ['progress(int part) {', '(value) -> { };']); assert.deepEqual(defined, [35, 91 + 1]);
  // A method with a body names itself; the one of the interface above is none of those below.
  assert.deepEqual(await find('implementation', 'label() { return "shade"'), ['label() { return "shade"; }']); assert.deepEqual(await find('implementation', 'label() { return "lamp"'), ['label() { return "lamp"; }', 'label() { return "shade"; }']);
  // Declared anew without a body; and a type is asked about as it is.
  assert.deepEqual(await find('implementation', 'size() { return 1'), ['size() { return 1; }', 'size();']); assert.deepEqual(await find('implementation', 'Lamp {'), ['Shade extends Lamp {', 'Dim extends Shade {', 'Desk implements Dim {', 'Wide extends Desk {']);
});

test('Implementation(s) opens the only one that is real, and says when there is none', async t => {
  const { vscode, java, put, shown, executed, editor } = await project(t), command = registerGoToImplementation(vscode, { java }), run = async words => { put(words); return editor.commands[COMMAND](); }; t.after(() => command.dispose());
  assert.deepEqual(await run('label() { return "shade"'), { status: 'none' }); assert.deepEqual(executed.at(-1), ['rocketbrain.desktop.refactoring.hint', { message: 'No implementations found' }]);
  assert.deepEqual([await run('label() { return "lamp"'), shown], [{ status: 'opened', count: 1 }, ['label() { return "shade"; }']]);
  // The lambda is one of them, as before.
  assert.equal((await run('progress(int part);')).status, 'dismissed'); assert.match(executed.at(-1)[1].title, /^Choose Implementation of Listener in Download\.progress\(int\) \(2 found\)$/u);
});

test('code vision counts what the mark beside the text counts, and only the usages of those', async t => {
  const { vscode, java, documentOf, editor, asked } = await project(t), vision = registerCodeVision(vscode, { java }); t.after(() => vision.dispose());
  const count = words => { const item = documentOf(words), text = item.getText(); return editor.commands[COMMANDS.count]({ uri: item.uri.toString(), version: 1, line: pointAt(text, text.indexOf(words)).line }); };
  assert.deepEqual(await count('progress(int part);'), { usages: '1 usage', inheritors: '1 implementation' }, 'a call of the class around is none of this method');
  assert.deepEqual(await count('label() { return "shade"'), { usages: 'no usages', inheritors: '' }); assert.deepEqual(await count('label() { return "lamp"'), { usages: 'no usages', inheritors: '1 override' }); assert.deepEqual(await count('size() { return 1'), { usages: 'no usages', inheritors: '1 override' });
  const list = await editor.commands[COMMANDS.inheritors]({ uri: documentOf('progress(int part);').uri.toString(), version: 1, line: 4 }); assert.deepEqual(list.items.map(item => item.name), ['Bar']);
  // The classes below an interface are asked for once, however many of its methods are counted.
  await new Promise(resolve => setTimeout(resolve, 1050)); asked.length = 0; await Promise.all(['label() { return "lamp"', 'on();'].map(words => java.navigationLocations('implementation', { textDocument: { uri: documentOf(words).uri.toString() }, position: pointAt(LAMPS, LAMPS.indexOf(words)) })));
  assert.equal(asked.filter(method => method === 'textDocument/implementation').length, 3);
});

test('the hierarchy of calls follows only the methods that are real', async t => {
  const { vscode, java, documentOf, at } = await project(t), hierarchy = createHierarchy(vscode, java, { openSource: async () => {}, async describe(document, point) { const member = memberNamed(javaSource(document.getText()), offsetAt(document.getText(), point)); return member && { uri: document.uri, point, target: { kind: member.kind } }; } }); t.after(() => hierarchy.dispose());
  const started = []; vscode.commands.executeCommand = async (_id, value) => { started.push(value); return value; };
  await hierarchy.start('call', documentOf('progress(int part);').uri, at('progress(int part);').position); const { rows } = await hierarchy.tree({ id: started.at(-1).id, view: 'callees', scope: 'all' });
  assert.deepEqual(rows.map(row => `${row.name} ${row.container}`), ['progress(int) shop.Bar']);
  // The type at the top of the methods is the one that declares it first, also above an interface.
  await hierarchy.start('method', documentOf('on();\n}\ninterface Low').uri, at('on();\n}\ninterface Low').position); assert.equal((await hierarchy.tree({ id: started.at(-1).id, view: 'method', scope: 'all' })).name, 'Lamp');
});

test('Super Method finds the method above one of an interface', async t => {
  const { vscode, java, put, shown, told, find, raw, asked } = await project(t), symbols = createSymbolNavigation(vscode, java, async (_title, run) => run()), run = async words => { put(words); await symbols.choose('super'); return shown.splice(0); }; t.after(() => symbols.dispose());
  assert.deepEqual(await raw('super', 'on();\n    void own'), [], 'the engine itself answers nothing');
  assert.deepEqual(await run('on();\n    void own'), ['on();']); assert.deepEqual(await find('super', 'label() { return "shade"'), ['label() { return "lamp"; }']); assert.deepEqual(await run('compare(String one'), ['compare(T one, T other);']); assert.deepEqual(told, []);
  // Nothing stands above these: an interface that extends none is not even asked about.
  assert.deepEqual(await run('own();'), []); asked.length = 0; assert.deepEqual(await run('label() { return "lamp"'), []); assert.equal(told.length, 2); assert.equal(asked.some(method => /Hierarchy/u.test(method)), false);
});

test('a question that the engine fails at is a failure, not an answer without places', async t => {
  let fails = true; const { find } = await project(t, { answer: (method, params) => fails && (method === 'typeHierarchy/supertypes' || method === 'textDocument/implementation' && /interface Lamp/u.test(LAMPS.split('\n')[params.position.line])) ? failure(-32603, 'Internal error.') : undefined });
  await assert.rejects(find('super', 'on();\n    void own')); await assert.rejects(find('implementation', 'label() { return "lamp"'));
  // It is asked again the next time.
  fails = false; assert.deepEqual(await find('super', 'on();\n    void own'), ['on();']); assert.equal((await find('implementation', 'label() { return "lamp"')).length, 2);
  await assert.rejects(find('implementation', 'progress(int part);', { isCancellationRequested: true, onCancellationRequested: () => ({ dispose() {} }) }));
});

test('Invert Boolean leaves the method of the class around as it is', async t => {
  const text = `package demo;

public class Gate {
    interface Check {
        boolean open(int part);
    }
    boolean open(int part) { return part > 0; }
    boolean both(Check check) { return check.open(1) && open(2); }
}
class Door implements Gate.Check {
    public boolean open(int part) { return part > 1; }
}
`, now = classProject(t, { file: 'demo/Gate.java', caret: 'open(int part);', own: { 'demo/Gate.java': text }, withTypes: true }), engine = now.java.navigationLocations, relations = createMethodRelations(now.vscode); t.after(() => relations.dispose());
  const place = (uri, words) => { const at = text.indexOf(words); return { uri, range: { start: pointAt(text, at), end: pointAt(text, at + 4) } }; };
  now.java.navigationLocations = async (kind, params) => {
    if (kind !== 'implementation') return engine(kind, params);
    const { uri } = params.textDocument, isMethod = pointAt(text, text.indexOf('open(int part);')).line === params.position.line; if (!isMethod) return [];
    return relations.implementations(params, [place(uri, 'open(int part) { return part > 0'), place(uri, 'open(int part) { return part > 1')], async method => { assert.equal(method, 'textDocument/implementation'); return [place(uri, 'Door implements')]; });
  };
  const after = (await now.run('invertBoolean', () => ({ name: 'shut' })))['demo/Gate.java'];
  assert.match(after, /boolean open\(int part\) \{ return part > 0; \}/u); assert.match(after, /public boolean shut\(int part\) \{ return !\(part > 1\); \}/u); assert.match(after, /return !check\.shut\(1\) && open\(2\);/u);
});
