'use strict';

// Typing on right behind a key that writes code: Complete Statement, Surround With, Unwrap, brackets behind a completed row, Extract Routine.
// Each of them changes the text and moves the caret, and a key that is pressed meanwhile has to come before all of it or behind all of it.
// The writers and the window they write in are the real ones (helpers/two-sided-editor.js); the Java compiler and the popups are played.

const assert = require('node:assert/strict');
const test = require('node:test');

// The compiler answers after a while, as the real one does in its process.
const compiler = require.resolve('../src/java/signature-compiler'), later = time => new Promise(done => { setTimeout(done, time); }); let compiled;
require.cache[compiler] = { id: compiler, filename: compiler, loaded: true, exports: { analyzeJavaSources: async ({ sources, inspection }) => { await later(20); return { editorStatement: compiled(sources[0].text, inspection), validateClasspath() {} }; } } };
const { createJavaStatementCommands } = require('../src/java/editor-statements-vscode');
delete require.cache[compiler];
const { registerSqlEditing } = require('../src/db/sql-editing-vscode');
const { registerSqlRefactorings } = require('../src/db/sql-refactoring-vscode');
const { registerDesktopEditorShortcuts } = require('../src/desktop-editor-shortcuts');
const { registerDesktopSurround } = require('../src/desktop-surround-selection');
const { bracketsAfter } = require('../src/java/completion-list');
const { bracketsLater } = require('../src/java/jdt-completion-acceptance');
const { engineProvider, vscode: shapes } = require('./helpers/java-engine-list');
const { heldClock, loadList, smallPage } = require('./helpers/suggest-list-page');
const { twoSides } = require('./helpers/two-sided-editor');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let made; const sources = () => made ??= (async () => { const frame = smallPage(); return { frame, list: await loadList(checkout, true) }; })();
// A writer may say that the letter left no code it can work with.
const none = { dispose() {} }, heard = () => none, java = code => `class Lamp {\n    void glow(int level) {\n        ${code}\n        level++;\n    }\n}\n`;
const more = { ThemeColor: class {}, OverviewRulerLane: {}, DocumentHighlightKind: {}, CodeActionKind: {}, TextEditorRevealType: {}, SnippetString: class {}, languages: new Proxy({}, { get: () => () => none }), window: { showErrorMessage() {}, onDidChangeActiveTextEditor: heard, onDidChangeTextEditorSelection: heard, createTextEditorDecorationType: () => none } };

/** Starts a writer in an editor and presses a key after a while. Answers what the window shows in the end. */
async function shownAfter({ marked, languageId = 'java', start }, when, key) {
  const { frame, list } = await sources(), clock = heldClock();
  try {
    const page = twoSides({ list, frame, clock }, marked, { languageId, more }); await page.pass(20); page.on('setContext', () => {}); const run = start(page), end = () => page.pass(260).then(() => run);
    if (key === undefined) await end(); else { await page.pass(when); if (key.length === 1) page.type(key); else page.press(key); await end(); }
    return page.shown();
  } finally { clock.release(); }
}
/**
 * Tries a letter and an arrow at each moment. The letter comes first, and the writer gives up or does its work with it, or it comes behind all.
 * follows: the writer takes the letter along, so it stands at the new place in any case.
 */
async function typedOn(name, writer) {
  const done = await shownAfter(writer), typed = text => text.replace(/«[^»]*»|\|/u, 'x|'), seen = new Set(), first = typed(writer.marked), last = typed(done); assert.equal(done, writer.done, name); const known = writer.follows ? [last] : [first, last, await shownAfter({ ...writer, marked: first }).catch(() => first)];
  for (let when = 0; when <= 160; when += 4) { const shown = await shownAfter(writer, when, 'x'); assert.ok(known.includes(shown), `${name}, a letter after ${when} ms:\n${shown}`); seen.add(shown); }
  assert.ok((writer.follows || seen.has(first)) && seen.has(last), `${name}: the letter was tried before and behind the change`);
  for (let when = 0; when <= 160; when += 8) assert.notEqual(await shownAfter(writer, when, writer.arrow ?? 'ArrowDown'), done, `${name}, the caret came back after ${when} ms`);
}
/** Plays the popup that lists the rows at the caret. */
const chooses = (page, wanted) => page.on('rocketbrain.desktop.chooseUnwrap', async ({ choices }) => { await later(10); const index = choices.findIndex(row => row.label === wanted); assert.ok(index >= 0, JSON.stringify(choices)); return index; });

test('typing on behind Complete Statement and a moved statement in Java', real, async () => {
  const commands = page => { createJavaStatementCommands(page.vscode, { java: { start: async () => ({ state: 'running', javaHome: 'jdk', runtimeIdentity: 1 }), getState: () => ({ runtimeIdentity: 1 }) }, assertReady() {}, operation: (_, run) => run({}) }).register(); };
  compiled = (text, { action, active }) => { if (action === 'complete') { const end = text.indexOf('\n', active), words = ');\n        '; return { start: end, end, text: words, anchor: end + words.length, active: end + words.length }; }
    const start = text.indexOf('        lamp'), middle = text.indexOf('        level++'), end = text.indexOf('    }', middle), below = text.slice(middle, end); if (active > middle) return {}; return { start, end, text: below + text.slice(start, middle), anchor: active + below.length, active: active + below.length }; };
  await typedOn('Complete Statement', { marked: java('lamp.dim(level|'), done: java('lamp.dim(level);\n        |'), start: page => { commands(page); return page.run('rocketbrain.java.completeStatement'); } });
  await typedOn('Move Statement Down', { marked: java('lamp.d|im();'), done: java('level++;').replace('        level++;\n    }', '        lamp.d|im();\n    }'), start: page => { commands(page); return page.run('rocketbrain.java.moveStatementDown'); } });
});

test('typing on behind Complete Statement and a moved statement in SQL', real, async () => {
  const sql = id => page => { registerSqlEditing({}, page.vscode, { database: { catalogSnapshot: () => undefined, liveCatalogSnapshot: () => undefined }, sqlAnalysis: { virtualActive: () => false } }); return page.run(id); };
  await typedOn('Complete Statement', { languageId: 'sql', arrow: 'ArrowUp', marked: 'select two;\nselect (one|', done: 'select two;\nselect (one);\n|', start: sql('rocketbrain.sql.completeStatement') });
  await typedOn('Move Statement Down', { languageId: 'sql', arrow: 'ArrowUp', marked: 'select one;\nselect t|wo;\nselect three;\n', done: 'select one;\nselect three;\nselect t|wo;\n', start: sql('rocketbrain.sql.moveStatementDown') });
});

test('typing on behind Surround With and Unwrap', real, async () => {
  await typedOn('Surround With', { marked: java('l|amp.dim();'), done: java('try {\n            lamp.dim();\n        } catch (Exception e) {\n            «throw new RuntimeException(e);»\n        }'), start: page => { chooses(page, 'try / catch'); page.on('rocketbrain.liveTemplates.list', () => undefined); return registerDesktopSurround(page.vscode)(); } });
  await typedOn('Unwrap', { marked: java('if (level > 1) {\n            lamp.d|im();\n        }'), done: java('lamp.d|im();'), start: page => { page.vscode.window.activeTextEditor.setDecorations = () => {}; registerDesktopEditorShortcuts(page.vscode, { subscriptions: [], globalStorageUri: page.document.uri }); chooses(page, "Unwrap 'if...'"); return page.run('rocketbrain.editor.unwrap'); } });
});

test('typing on behind the brackets that a completed row gets later', real, async () => {
  await typedOn('a call', { marked: java('dim|;'), done: java('dim(|);'), start: page => bracketsLater(page.vscode, { call: 'one' }, () => ({ insert: '()', move: 1 })) });
  await typedOn('a new object', { follows: true, marked: java('new Lamp()|;'), done: java('new Lamp(|);'), start: page => { page.on('vscode.executeSignatureHelpProvider', async () => { await later(20); return { signatures: [{ parameters: [{}] }] }; }); return bracketsLater(page.vscode, { isNew: true }, bracketsAfter); } });
});

/**
 * Types an argument behind the brackets of a new object, a key every gap ms, while the engine doesn't know the constructors yet: it has no answer
 * for so many questions. \n takes the chosen row where a list stands open, and "new" is the row of another object. Answers the code and what follows it up to the next statement.
 */
async function argued(code, keys, { gap, late }) {
  const { frame, list } = await sources(), clock = heldClock(), { Position, Range, CompletionItem, CompletionItemKind, SnippetString } = shapes;
  const rows = (text, position) => { const typed = /\w*$/u.exec(text.split('\n')[position.line].slice(0, position.character))[0], range = () => new Range(new Position(position.line, position.character - typed.length), position); return typed && 'cause'.startsWith(typed) ? [Object.assign(new CompletionItem({ label: 'cause', description: 'Throwable' }, CompletionItemKind.Variable), { sortText: '999999163', filterText: 'cause', insertText: new SnippetString('cause'), range: { inserting: range(), replacing: range() } })] : []; };
  try {
    const page = twoSides({ list, frame, clock }, java(code), { more, providers: [engineProvider({ rows, listing: 20 })], editorOptions: { tabSize: 4, autoClosingOvertype: 'always' } }); let asked = 0; await page.pass(20);
    page.on('vscode.executeSignatureHelpProvider', async () => { await later(40); return asked++ < late ? undefined : { signatures: [{ parameters: [{}] }] }; }); const begin = () => bracketsLater(page.vscode, { isNew: true }, bracketsAfter), runs = [begin()];
    for (const key of keys) { await page.pass(gap); if (key === 'new') { page.type('new Lamp()'); runs.push(later(8).then(begin)); } else if (key === '\n' && page.state() === 'open') page.accept(); else if (key.length === 1) page.type(key); else page.press(key); }
    await page.pass(1500); if (page.state() === 'open') page.escape(); await page.pass(200); await Promise.all(runs); return page.shown().split('\n        ').slice(1, -1).join(' / ');
  } finally { clock.release(); }
}
test('what is typed before the constructors are known stands in the brackets', real, async () => {
  // Together with the closing bracket, and with what follows it. A bracket in quotes closes nothing.
  for (const [code, keys, done] of [['throw new Lamp()|', '"a");', 'throw new Lamp("a");|'], ['throw new Lamp()|', 'cause);', 'throw new Lamp(cause);|'], ['throw new Lamp()|', ');', 'throw new Lamp();|'], ['throw new Lamp()|', '")");', 'throw new Lamp(")");|'], ['throw new Lamp()|', 'a.b(1));', 'throw new Lamp(a.b(1));|'],
    ['use(new Lamp()|);', 'x)', 'use(new Lamp(x)|);'], ['use(new Lamp()|);', 'x))', 'use(new Lamp(x))|;'], ['use(new Lamp()|)', 'x));', 'use(new Lamp(x));|'], ['use(new Lamp()|, 1);', 'x)', 'use(new Lamp(x)|, 1);']])
    for (const late of [0, 1, 3, 5]) for (const gap of [20, 60, 110]) assert.equal(await argued(code, keys, { gap, late }), done, `${keys} every ${gap} ms, ${late} questions without an answer`);
  // Who has gone on to the next line or to the end of this one by then finds it there as well.
  for (const gap of [20, 60, 90]) { assert.equal(await argued('throw new Lamp()|', 'cause);\n', { gap, late: 6 }), 'throw new Lamp(cause); / |', `${gap}`); assert.equal(await argued('throw new Lamp()|;', [...'cause', 'End'], { gap, late: 6 }), 'throw new Lamp(cause);|', `${gap}`); }
  // An object can be the argument of another one, whose brackets wait as well.
  for (const [code, keys, done] of [['use(new Lamp()|);', ['new'], 'use(new Lamp(new Lamp(|)));'], ['throw new Lamp()|', ['new', ...'x'], 'throw new Lamp(new Lamp(x|))'], ['throw new Lamp()|', ['new', ...'x)'], 'throw new Lamp(new Lamp(x)|)'], ['throw new Lamp()|', ['new', ...'x));'], 'throw new Lamp(new Lamp(x));|'], ['throw new Lamp()|', ['new', ...'));'], 'throw new Lamp(new Lamp());|'], ['use(new Lamp()|)', ['new', ...'x)));'], 'use(new Lamp(new Lamp(x)));|']])
    for (const late of [0, 1, 3, 5, 8]) for (const gap of [4, 12, 20, 60, 110]) assert.equal(await argued(code, keys, { gap, late }), done, `${keys} every ${gap} ms, ${late} questions without an answer`);
});
test('a comparison behind a new object is no argument of it, and a ! before a name is one', real, async () => {
  for (const gap of [20, 60]) { assert.equal(await argued('if (new Lamp()|)', '!=null', { gap, late: 3 }), 'if (new Lamp()!=null|)'); assert.equal(await argued('use(new Lamp()|);', '!x', { gap, late: 3 }), 'use(new Lamp(!x|));'); }
});
test('Enter takes the row of a list that was open when the constructors became known', real, async () => {
  for (const late of [1, 2, 3, 4, 5]) for (const gap of [60, 90, 120, 150, 180, 220]) assert.equal(await argued('throw new Lamp()|', 'cau\n', { gap, late }), 'throw new Lamp(cause|)', `a key every ${gap} ms, ${late} questions without an answer`);
});

test('typing on behind Extract Routine', real, async () => {
  await typedOn('Extract Routine', { languageId: 'sql', marked: 'select 6 |* 7 as total;\n', done: 'create function made() returns int\nbegin\n    return 6 * 7;\nend;\n\nselect «made()» as total;\n', start: page => {
    registerSqlRefactorings(page.vscode, { database: { liveCatalogIdentity: () => ({}) }, sqlAnalysis: { virtualActive: () => false, snapshot: () => ({ dialect: 'mysql' }), prepareRename: () => undefined, catalogTargetAt: () => undefined, consoleCatalog: () => undefined }, dialectOf: () => 'mysql' });
    chooses(page, '6 * 7'); page.on('rocketbrain.desktop.refactoring.hint', ({ message }) => { throw Error(message); }); page.on('rocketbrain.desktop.refactoring.window', async () => { await later(10); return { action: 'refactor', values: { name: 'made', parameters: [] } }; }); return page.run('rocketbrain.sql.extractRoutine'); } });
});
