'use strict';

// While the Documentation window follows the caret, the Java engine is asked about a name once, and again as soon as its page can be another one.

const assert = require('node:assert/strict');
const path = require('node:path');
const { setImmediate: turn } = require('node:timers/promises');
const test = require('node:test');
const { registerCodeInformation, COMMANDS, DOCUMENTATION_VIEW, OPEN_DOCUMENTATION_WINDOW, DOCUMENTATION_COMMANDS, UNDER_MOUSE } = require('../src/java/code-information-vscode');

const root = path.join(path.parse(process.cwd()).root, 'work', 'shop'), at = name => path.join(root, ...name.split('/'));
const uriOf = value => { const file = value.replace(/^file:\/\/\//u, ''); return { scheme: 'file', authority: '', path: '/' + file.replaceAll('\\', '/').replace(/^\//u, ''), fsPath: file, toString: () => `file:///${file.replaceAll('\\', '/')}` }; };
const ITEM = 'package shop;\nclass Item extends Base {\n    /** Counts a {@link Box}. */\n    @Marked int counted(Box box) { return box.size(); }\n}\n';
const BOX = 'package shop;\n/** Holds things. */\nclass Box {\n    /** How many fit. */\n    int size() { return 1; }\n}\n', MARKED = 'package shop;\nimport java.lang.annotation.Documented;\n@interface Marked {}\n';

/** The window over a project of three open files, with an engine that answers from their text of the moment and counts what it is asked. */
function project(t, { isWatched = true } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const event = () => { const all = new Set(); return { on: run => { all.add(run); return { dispose: () => all.delete(run) }; }, fire: value => { for (const run of [...all]) run(value); }, get count() { return all.size; } }; };
  const events = Object.fromEntries(['onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles', 'onDidChangeWorkspaceFolders', 'onDidChangeConfiguration', 'onDidChangeTextDocument', 'onDidCloseTextDocument', 'onDidCreate', 'onDidDelete', 'onDidChange', 'onSelection', 'onModel'].map(name => [name, event()]));
  class Position { constructor(line, character) { Object.assign(this, { line, character }); } isEqual(other) { return this.line === other?.line && this.character === other?.character; } }
  const documentOf = (name, text) => ({ name, uri: uriOf(at(name)), languageId: 'java', version: 1, isClosed: false, text, getText() { return this.text; }, validatePosition: value => value,
    offsetAt(point) { return this.text.split('\n').slice(0, point.line).reduce((sum, line) => sum + line.length + 1, 0) + point.character; }, positionAt(offset) { const lines = this.text.slice(0, offset).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); } });
  const [item, box, marked] = [documentOf('src/shop/Item.java', ITEM), documentOf('src/shop/Box.java', BOX), documentOf('src/shop/Marked.java', MARKED)], open = [item, box, marked], folder = { name: 'shop', uri: uriOf(root) };
  const asked = [], cancelled = [], commands = new Map(), state = { ready: true, state: 'running', runtimeIdentity: 'one', indexGeneration: 1, projectAnalysis: { active: false } }, engine = { pid: 7, wait: undefined, fails: false }, projects = [{ root, libraries: [] }];
  const answer = async (relation, { textDocument, position }, cancellation) => {
    const document = open.find(value => value.uri.toString() === textDocument.uri), offset = document.offsetAt(position), word = /^\w+/u.exec(document.text.slice(offset))[0]; asked.push(`${relation} ${word}`); cancellation.onCancellationRequested(() => cancelled.push(word));
    if (engine.wait) await engine.wait; if (engine.fails) throw Error('not now'); if (relation !== 'declaration') return [];
    for (const target of open) { const found = new RegExp(`(?:class|@interface|int) ${word}\\b`, 'u').exec(target.text); if (found) { const start = target.positionAt(found.index + found[0].length - word.length); return [{ uri: target.uri.toString(), range: { start, end: start } }]; } }
    return [];
  };
  const java = { getState: () => state, engineProcess: () => ({ pid: engine.pid }), navigationLocations: answer, workbench: { getSnapshot: () => ({ projects }), onDidChange: events.onModel.on } };
  const editor = { document: item, selection: { active: new Position(0, 0) } }, posted = []; let provider;
  const view = { visible: true, webview: { html: '', postMessage: async message => posted.push(message), onDidReceiveMessage: () => ({ dispose() {} }) }, onDidDispose: () => ({ dispose() {} }) };
  const vscode = { Position, Uri: { parse: uriOf }, ProgressLocation: { Window: 10 }, ConfigurationTarget: { Global: 1 },
    CancellationTokenSource: class { runs = []; token = { isCancellationRequested: false, onCancellationRequested: run => { this.runs.push(run); return { dispose: () => { this.runs = this.runs.filter(value => value !== run); } }; } }; cancel() { if (this.token.isCancellationRequested) return; this.token.isCancellationRequested = true; for (const run of [...this.runs]) run(); } dispose() {} },
    workspace: { isTrusted: true, textDocuments: open, workspaceFolders: [folder], getWorkspaceFolder: () => folder, getConfiguration: () => ({ get: (_name, usual) => usual }), findFiles: async () => [uriOf(at('pom.xml'))], openTextDocument: async uri => open.find(value => value.uri.toString() === uri.toString()) ?? Promise.reject(Error('no such file')),
      ...Object.fromEntries(['onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles', 'onDidChangeWorkspaceFolders', 'onDidChangeConfiguration', 'onDidChangeTextDocument', 'onDidCloseTextDocument'].map(name => [name, events[name].on])),
      ...isWatched && { createFileSystemWatcher: () => ({ onDidCreate: events.onDidCreate.on, onDidDelete: events.onDidDelete.on, onDidChange: events.onDidChange.on, dispose() {} }) } },
    window: { activeTextEditor: editor, tabGroups: { all: [] }, onDidChangeTextEditorSelection: events.onSelection.on, registerWebviewViewProvider: (_id, value) => { provider = value; return { dispose() {} }; }, withProgress: (_options, run) => run({}, new vscode.CancellationTokenSource().token), showInformationMessage: async () => {} },
    commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose: () => commands.delete(id) }; }, executeCommand: async (id, ...args) => { if (id === DOCUMENTATION_VIEW + '.focus') { provider.resolveWebviewView(view); return undefined; } if (id === 'rocketbrain.project.findModules' && !commands.has(id)) throw Error('not there'); return commands.get(id)?.(...args); } } };
  const service = registerCodeInformation(vscode, { java, desktop: true, request: async () => { asked.push('symbols'); return []; }, readJava: async () => { asked.push('hover'); return undefined; } });
  t.after(() => service.dispose());
  /** Everything under way comes to its end. */
  const settle = async () => { for (let step = 0; step < 40; step++) await turn(); };
  const place = (word, by = 0, document = item) => { const offset = document.text.indexOf(word); assert.ok(offset >= 0, word); return document.positionAt(offset + by); };
  const move = (word, by) => { editor.selection.active = place(word, by); events.onSelection.fire({ textEditor: editor }); };
  /** The caret stops at a place and rests there; what the engine was asked meanwhile. */
  const stop = async (word, by) => { asked.length = 0; move(word, by); t.mock.timers.tick(400); await settle(); return [...asked]; };
  const label = () => commands.get('rocketbrain.java.documentationTabList')().find(tab => tab.shown)?.title, text = () => /<main[^>]*>(.*)<\/main>/su.exec(view.webview.html)[1];
  const edit = (document, from, to) => { assert.ok(document.text.includes(from), from); document.text = document.text.replace(from, () => to); document.version++; events.onDidChangeTextDocument.fire({ document, contentChanges: [{ text: to }] }); };
  return { t, vscode, service, commands, events, state, engine, projects, folder, item, box, marked, asked, cancelled, view, settle, move, stop, label, text, edit, open, place,
    /** The window is open and shows the method. */
    async start() { editor.selection.active = place('counted'); await commands.get(OPEN_DOCUMENTATION_WINDOW)(); await settle(); assert.equal(label(), '* counted(Box)'); return this; },
    press: async () => { asked.length = 0; await commands.get(COMMANDS.documentation)(); await settle(); return [...asked]; }, tick: ms => t.mock.timers.tick(ms) };
}

test('the engine is asked about a name once, however often the caret stops in it, and the page is not drawn again', async t => {
  const { stop, label, text, view, commands, item, settle, asked } = await project(t).start(), first = view.webview.html;
  for (const by of [1, 3, 7, 0]) assert.deepEqual(await stop('counted', by), [], `letter ${by}`); assert.equal(view.webview.html, first, 'the window keeps the line it shows');
  assert.notDeepEqual(await stop('Box box', 1), []); assert.equal(label(), '* Box'); assert.match(text(), /Holds things/u); const box = view.webview.html;
  assert.deepEqual(await stop('Box box', 3), []); assert.equal(view.webview.html, box); assert.deepEqual(await stop('return'), [], 'a keyword has no page'); assert.equal(view.webview.html, box); assert.deepEqual(await stop('Box box'), []);
  // The mouse goes by the same page, for the window and for its own popup.
  asked.length = 0; await commands.get(DOCUMENTATION_COMMANDS.hover)(item.uri.toString(), 3, item.text.split('\n')[3].indexOf('Box') + 2); assert.equal((await commands.get(UNDER_MOUSE)(item.uri.toString(), 3, item.text.split('\n')[3].indexOf('Box') + 1)).page.label, 'Box'); await settle(); assert.deepEqual(asked, []);
  // Another name of the same declaration is another name.
  assert.notDeepEqual(await stop('Box}', 1), []); assert.equal(label(), '* Box');
});

test('whatever the page was made from makes it old', async t => {
  const { stop, edit, text, item, box, events, state, engine, projects, folder, open, tick } = await project(t).start(), inBox = () => stop('Box box', 1);
  /** What happened is seen at the next stop, and from the one after the wait on the page is kept again. */
  const isOld = async (what, run) => { run(); assert.notDeepEqual(await inBox(), [], what); tick(5000); await inBox(); assert.deepEqual(await inBox(), [], `${what}, and then kept`); };
  await inBox(); assert.deepEqual(await inBox(), []);
  await isOld('an edit where it is declared', () => edit(box, 'Holds things', 'Holds boxes')); assert.match(text(), /Holds boxes/u);
  await isOld('an edit in the same file', () => edit(item, 'Counts a', 'Counts every')); await isOld('an edit in a third file', () => edit(open[2], 'package shop;', 'package shop; '));
  const file = name => uriOf(at(name));
  for (const [event, value] of [['onDidChange', file('src/shop/Other.java')], ['onDidChange', file('pom.xml')], ['onDidChange', file('lib/tools.jar')], ['onDidCreate', file('src/shop/more')], ['onDidDelete', file('src/shop/more')], ['onDidCreateFiles', { files: [file('src/New.java')] }],
    ['onDidRenameFiles', { files: [{ oldUri: file('src/New.java'), newUri: file('src/Newer.java') }] }], ['onDidDeleteFiles', { files: [file('src/Newer.java')] }], ['onDidChangeWorkspaceFolders', {}], ['onDidCloseTextDocument', open[2]]]) await isOld(event, () => events[event].fire(value));
  await isOld('another library', () => { projects[0].libraries.push({ path: at('lib/new.jar') }); events.onModel.fire(); }); await isOld('another engine', () => { engine.pid = 8; }); await isOld('the word of it', () => events.onModel.fire()); await isOld('another index', () => { state.indexGeneration = 2; }); await isOld('another runtime', () => { state.runtimeIdentity = 'two'; });
  // Nothing of the project: a commit, a note, and a run that starts.
  events.onDidCreate.fire(file('.git/index.lock')); events.onDidChange.fire(file('notes.md')); events.onModel.fire(); events.onDidChangeTextDocument.fire({ document: box, contentChanges: [] }); assert.deepEqual(await inBox(), []);
  // The name of the module below the page is the one of now, and is no question to the engine.
  assert.match(text(), /<footer>.*shop<\/footer>/su); folder.name = 'store'; events.onDidChangeConfiguration.fire({ affectsConfiguration: () => true }); assert.deepEqual(await inBox(), []); assert.match(text(), /<footer>.*store<\/footer>/su);
});

test('an answer that may be an old one, or none, is not kept', async t => {
  const { stop, events, state, engine, tick, press, settle, edit, box, view, text, label } = await project(t).start(), inBox = () => stop('Box box', 1);
  // The engine needs a moment to hear of a file, and a library can come without a word.
  await inBox(); assert.deepEqual(await inBox(), []); events.onDidChange.fire(uriOf(at('src/shop/Other.java'))); for (let step = 0; step < 6; step++) assert.notDeepEqual(await inBox(), [], `${step}`); tick(1000); await inBox(); assert.deepEqual(await inBox(), []); tick(30_000); assert.notDeepEqual(await inBox(), []); assert.deepEqual(await inBox(), []);
  for (const [name, value, usual] of [['ready', false, true], ['projectAnalysis', { active: true }, { active: false }]]) { state[name] = value; assert.notDeepEqual(await inBox(), []); assert.notDeepEqual(await inBox(), [], name); state[name] = usual; await inBox(); assert.deepEqual(await inBox(), []); }
  // A page that lacks what a failed question would have told.
  engine.fails = true; await stop('counted'); assert.equal(label(), '* counted(Box)'); engine.fails = false; assert.notDeepEqual(await stop('counted'), []); assert.deepEqual(await stop('counted'), []);
  // A name the engine does not find, or not yet.
  for (let step = 0; step < 2; step++) assert.deepEqual(await stop('Base', step), ['declaration Base']);
  // An edit while the engine still answers.
  let answered; engine.wait = new Promise(resolve => { answered = resolve; }); await stop('Box box'); edit(box, 'Holds things', 'Holds cups'); engine.wait = undefined; answered(); await settle(); assert.notDeepEqual(await inBox(), []); assert.match(text(), /Holds cups/u); assert.deepEqual(await inBox(), []);
  // Ctrl+Q asks for the page of now, and what it got is good for the caret that stays there.
  view.visible = false; for (let step = 0; step < 2; step++) assert.notDeepEqual(await press(), []); view.visible = true; assert.deepEqual(await inBox(), []);
});

test('without a watched disk nothing is kept', async t => {
  const { stop } = await project(t, { isWatched: false }).start(); await stop('Box box'); assert.notDeepEqual(await stop('Box box', 1), []);
});

test('a question goes on while the caret stays in the name it is about', async t => {
  const { move, tick, settle, asked, cancelled, engine, label, edit, box, text } = await project(t).start(); let answered;
  const wait = () => { engine.wait = new Promise(resolve => { answered = resolve; }); }, answer = async () => { engine.wait = undefined; answered(); await settle(); };
  wait(); asked.length = 0; move('Box box'); tick(400); await settle(); assert.deepEqual(asked, ['declaration Box']); move('Box box', 2); await settle(); tick(400); await settle(); assert.deepEqual([asked, cancelled], [['declaration Box'], []]); await answer(); assert.equal(label(), '* Box');
  // The caret leaves the name and comes back before the engine noticed.
  wait(); asked.length = 0; move('counted'); tick(400); await settle(); const count = asked.length; assert.ok(count); move('Box box'); move('counted', 2); assert.ok(cancelled.length); await settle(); tick(400); await settle(); assert.equal(asked.length, 2 * count); await answer(); assert.equal(label(), '* counted(Box)');
  // It is asked again when its answer would be about a text of before.
  wait(); asked.length = 0; move('Box box'); tick(400); await settle(); assert.deepEqual(asked, ['declaration Box'], 'under way'); asked.length = 0; edit(box, 'Holds things', 'Holds cups'); move('Box box', 1); tick(400); await settle(); assert.deepEqual(asked, ['declaration Box']); await answer(); assert.match(text(), /Holds cups/u);
});

test('an annotation shows on a page from the moment it is @Documented', async t => {
  const { stop, edit, marked, text, events, service } = await project(t).start(); assert.doesNotMatch(text(), /@Marked/u);
  edit(marked, '@interface', '@Documented @interface'); await stop('counted'); assert.match(text(), /Marked/u); edit(marked, '@Documented @interface', '@interface'); await stop('counted'); assert.doesNotMatch(text(), /@Marked/u);
  service.dispose(); for (const name of ['onDidChangeTextDocument', 'onDidCloseTextDocument', 'onDidChange', 'onModel', 'onSelection']) assert.equal(events[name].count, 0, name);
});
