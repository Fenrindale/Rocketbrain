'use strict';

// The refactorings of the desktop app from the command to the changed text (src/java/refactoring-windows.js and what it uses), with
// answers as the Java engine gives them. What the windows look like is tested in desktop-refactoring-window.test.js.

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerRefactoringWindows } = require('../src/java/refactoring-windows');
const { inlineOnce, isType, signatureProblem, tidy } = require('../src/java/signature-window');
const { changed, smallChange } = require('../src/java/introduce');
const { declaredAt, offsetAt, pointAt, unknownTarget } = require('../src/java/usage-target');

const WINDOW = 'rocketbrain.desktop.refactoring.window', INPLACE = 'rocketbrain.desktop.refactoring.inplace', HINT = 'rocketbrain.desktop.refactoring.hint', POPUP = 'rocketbrain.desktop.chooseUnwrap', TAB = 'rocketbrain.desktop.findUsagesWindow';
class Uri { constructor(value) { this.value = value; } toString() { return this.value; } get fsPath() { return this.value; } get path() { return this.value.slice(7); } get scheme() { return this.value.slice(0, this.value.indexOf(":")); } static parse(value) { return new Uri(value); } }
class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class WorkspaceEdit { constructor() { this.items = []; this.renamed = []; } replace(uri, range, text) { this.items.push({ uri: uri.toString(), range, text }); } renameFile(from, to) { this.renamed.push([from.toString(), to.toString()]); } createFile() {} }

const TILL = 'file:///p/Till.java', SHOP = 'file:///p/Shop.java';
const till = `class Till {
    private int count = 3;

    int total(int first) {
        int sum = first * 2;
        return sum + first * 2 + sum;
    }

    void run() {
        total(4);
    }
}
`;
const shop = `class Shop {
    // total of the day
    int all(Till till) {
        return till.total(1);
    }
}
`;

/** A small editor with two files. engine: what the requests of the language server answer, a whole text standing for the edit. typing: what is typed as soon as a change is there. */
function app({ files = { [TILL]: till, [SHOP]: shop }, language = 'java', getState, engine = {}, answers = {}, places = {}, typing, settings = {} } = {}) {
  const log = [], seen = { [WINDOW]: [], [INPLACE]: [], [HINT]: [], [POPUP]: [], [TAB]: [] }, handlers = new Map(), texts = { ...files }, store = new Map();
  const documents = Object.keys(files).map(id => ({ uri: new Uri(id), languageId: language, isClosed: false, isDirty: false, getText: () => texts[id], offsetAt: point => offsetAt(texts[id], point), positionAt: offset => { const { line, character } = pointAt(texts[id], offset); return new Position(line, character); } }));
  const editor = { document: documents[0], options: { tabSize: 4, insertSpaces: true }, selection: undefined };
  const edit = changes => ({ documentChanges: Object.entries(changes).map(([uri, after]) => Array.isArray(after) ? { kind: 'rename', oldUri: uri, newUri: after[0] }
    : { textDocument: { uri }, edits: [{ range: { start: { line: 0, character: 0 }, end: pointAt(texts[uri], texts[uri].length) }, newText: after }] }) });
  const vscode = { Uri, Position, Range, WorkspaceEdit, Selection: Range, languages: { registerCodeActionsProvider: () => ({ dispose() {} }) }, CodeActionKind: {}, window: { activeTextEditor: editor, showErrorMessage: async message => { log.push(message); }, showInformationMessage: async message => { log.push(message); }, withProgress: async (options, work) => { const listeners = []; log.push(['progress', options.title, () => listeners.forEach(run => run())]); return work({}, { onCancellationRequested: run => listeners.push(run) }); } },
    ProgressLocation: { Notification: 15 }, CancellationTokenSource: class { token = { isCancellationRequested: false }; cancel() { this.token.isCancellationRequested = true; } dispose() {} },
    workspace: { isTrusted: true, getConfiguration: section => ({ get: key => settings[`${section}.${key}`] }), textDocuments: documents, getWorkspaceFolder: uri => /^file:/u.test(String(uri)) ? {} : undefined, asRelativePath: uri => uri.path.replace(/^\/p\//u, ''), openTextDocument: async uri => documents.find(item => String(item.uri) === String(uri)), findFiles: async () => documents.map(item => item.uri), applyEdit: async change => {
      const all = new Map();
      for (const item of change.items) all.set(item.uri, [...all.get(item.uri) ?? [], { start: offsetAt(texts[item.uri], item.range.start), end: offsetAt(texts[item.uri], item.range.end), text: item.text }]);
      for (const [uri, edits] of all) texts[uri] = changed(texts[uri], edits); if (typing) texts[TILL] = typing(texts[TILL]);
      state.renamed.push(...change.renamed); return true;
    } },
    commands: { registerCommand: (id, run) => { handlers.set(id, run); return { dispose: () => handlers.delete(id) }; },
      executeCommand: async (id, ...args) => { if (seen[id]) seen[id].push(args[0]); if (id === HINT) return true; if (handlers.has(id)) return handlers.get(id)(...args); const answer = answers[id]; return typeof answer === 'function' ? answer(...args, handlers) : answer; } } };
  const java = { getState, navigationLocations: async (kind, params) => (places[kind] ?? (() => []))(params) };
  const request = async (method, params, token) => {
    const name = method === 'java/getRefactorEdit' ? params.command : method, answer = engine[name];
    log.push([name, params]);
    const made = typeof answer === 'function' ? await answer(params, token) : answer;
    if (!made) return null;
    if (made.changes) { const result = edit(made.changes); return method === 'textDocument/rename' ? result : { edit: result, ...made.named !== undefined ? { command: { arguments: [{ offset: made.named, length: made.length }] } } : {} }; }
    return made;
  };
  const describe = async (document, point) => { const text = document.getText(), offset = offsetAt(text, point), word = offset - /[\w$]*$/u.exec(text.slice(0, offset))[0].length, own = places.declaration?.(text, offset) ?? { uri: document.uri, text, offset: word }, target = declaredAt(own.text, own.offset); return target && { target: target.kind === 'local' && own.offset !== offset ? unknownTarget(target.name) : target, uri: own.uri, text: own.text, point: pointAt(own.text, own.offset) }; };
  const usages = { describe, scopes: async () => [{ id: 'project', label: 'Project Files' }, { id: 'file', label: 'Current File' }], filesOf: async scope => uri => scope.id !== 'file' || uri.toString() === TILL,
    words: async (word, _uri, boxes) => boxes.comments ? [{ uri: new Uri(SHOP), range: { start: pointAt(shop, shop.indexOf('total of')), end: pointAt(shop, shop.indexOf(' of the')) } }] : [] };
  const state = { renamed: [] }, tools = registerRefactoringWindows(vscode, { java, request, usages, state: { get: key => store.get(key), update: (key, value) => store.set(key, value) } });
  const select = (needle, from = 0, length = needle.length - from) => { const start = documents[0].positionAt(texts[documents[0].uri].indexOf(needle) + from), end = documents[0].positionAt(texts[documents[0].uri].indexOf(needle) + from + length); editor.selection = { start, end, active: end }; };
  return { run: kind => tools.run(kind), select, caret: (needle, from = 0) => select(needle, from, 0), seen, log, texts, state, store, handlers, editor, tools, kinds: () => log.filter(Array.isArray).map(([name]) => name) };
}
/** Where a word stands in a text, as the server answers it. */
const uses = (uri, text, word, skip = []) => [...text.matchAll(new RegExp(`\\b${word}\\b`, 'gu'))].filter((_, index) => !skip.includes(index)).map(({ index }) => ({ uri, range: { start: pointAt(text, index), end: pointAt(text, index + word.length) } }));
/** The values a window starts with, as they come back when nothing was changed. */
const values = request => { const all = {}; const walk = items => { for (const item of items) { if (item.items) walk(item.items); if (item.tabs) item.tabs.forEach(tab => walk(tab.items)); if (item.id) all[item.id] = item.rows ?? item.value ?? item.on ?? false; } }; walk(request.items); return all; };
const pressing = (action, change = {}) => request => ({ action, values: { ...values(request), ...change } });

const variable = till.replace('int sum = first * 2;', 'int i = first * 2;\n        int sum = i;');
const bothVariables = variable.replace('sum + first * 2 +', 'sum + i +');
const introducing = { extractVariable: { changes: { [TILL]: variable }, named: variable.indexOf('i = first'), length: 1 }, extractVariableAllOccurrence: { changes: { [TILL]: bothVariables }, named: bothVariables.indexOf('i = first'), length: 1 } };

test('Introduce Variable asks for the places, writes the name in the editor and remembers the options', async () => {
  const one = app({ engine: introducing, answers: { [POPUP]: 1, [INPLACE]: { action: 'done', name: 'double2', options: ['final'] } } });
  one.select('first * 2');
  await one.run('variable');
  assert.deepEqual(one.seen[POPUP].map(request => [request.name, request.choices.map(choice => [choice.label, choice.keep.length])]), [['Multiple occurrences found', [['Replace this occurrence only', 1], ['Replace all 2 occurrences', 2]]]]);
  const [request] = one.seen[INPLACE], after = changed(till, request.edits);
  assert.equal(after, bothVariables);
  assert.deepEqual(request.names.map(([start, end]) => after.slice(start, end)), ['i', 'i', 'i']);
  assert.equal(request.sign, 'gear');
  assert.deepEqual(request.options.map(option => [option.label, option.on ?? false]), [['Declare final', false], ['Declare var type', false]]);
  assert.equal(one.texts[TILL], till, 'the editor writes it');
  assert.deepEqual(one.store.get('rocketbrain.java.refactoring').variable, { final: true, isVar: false });
  one.select('first * 2');
  await one.run('variable');
  assert.equal(one.seen[INPLACE][1].options[0].on, true, 'final the next time as well');
});

test('without a selection the expressions around the caret are offered', async () => {
  const one = app({ engine: introducing, answers: { [POPUP]: request => request.name === 'Expressions' ? undefined : 0 } });
  one.caret('sum + first * 2 + sum', 0);
  await one.run('variable');
  assert.deepEqual(one.seen[POPUP][0].choices.map(choice => choice.label), ['sum', 'sum + first * 2 + sum']);
  assert.equal(one.seen[INPLACE].length, 0);
  one.caret('class Till');
  await one.run('variable');
  assert.match(one.seen[HINT][0].message, /no expression/u);
});

test('a constant needs nothing of the object, and its window has the recorded choices', async () => {
  const constant = till.replace('    private int count = 3;', '    public static final int INT = 4;\n    private int count = 3;').replace('total(4)', 'total(INT)');
  const one = app({ engine: { extractConstant: { changes: { [TILL]: constant }, named: constant.indexOf('INT = 4'), length: 3 } }, answers: { [INPLACE]: { action: 'more', name: 'FOUR', options: [] }, [WINDOW]: pressing('refactor', { visibility: 'private' }) } });
  one.select('first * 2');
  await one.run('constant');
  assert.match(one.seen[HINT][0].message, /'first'/u);
  one.select('total(4)', 6, 1);
  await one.run('constant');
  const [window] = one.seen[WINDOW], list = window.items.find(item => item.id === 'visibility');
  assert.deepEqual([window.title, window.ok, window.preview ?? false], ['Introduce Constant', 'OK', false]);
  assert.deepEqual([list.value, list.options.map(option => option.label)], ['public', ['Escalate', 'Private', 'Package local', 'Protected', 'Public']]);
  assert.ok(one.texts[TILL].includes('private static final int FOUR = 4;') && one.texts[TILL].includes('total(FOUR)'), one.texts[TILL]);
  // The caret goes to the new name, unless somebody has typed on by then.
  const caret = offsetAt(one.texts[TILL], one.editor.selection.start); assert.equal(one.texts[TILL].slice(caret, caret + 5), 'FOUR)');
  const typed = app({ engine: { extractConstant: { changes: { [TILL]: constant }, named: constant.indexOf('INT = 4'), length: 3 } }, answers: { [INPLACE]: { action: 'more', name: 'FOUR', options: [] }, [WINDOW]: pressing('refactor') }, typing: text => text.replace('total(FOUR);', 'total(FOUR);x') }); typed.select('total(4)', 6, 1); const { selection } = typed.editor; await typed.run('constant'); assert.ok(typed.texts[TILL].includes('total(FOUR);x')); assert.equal(typed.editor.selection, selection);
});

test('a parameter is written with its callers, or with the old method above it', async () => {
  const start = till.replace('return sum + first * 2 + sum;', 'return sum + 7;'), made = start.replace('total(int first)', 'total(int first, int i)').replace('sum + 7', 'sum + i').replace('total(4)', 'total(4, 7)'), other = shop.replace('total(1)', 'total(1, 7)');
  const engine = { introduceParameter: { changes: { [TILL]: made, [SHOP]: other }, named: made.indexOf('i)'), length: 1 } }, files = { [TILL]: start, [SHOP]: shop };
  const one = app({ files, engine, answers: { [INPLACE]: { action: 'done', name: 'extra', options: [] } } });
  one.select('sum + 7', 6, 1);
  await one.run('parameter');
  assert.equal(one.seen[INPLACE][0].sign, 'delegate');
  assert.ok(one.texts[TILL].includes('total(int first, int extra)') && one.texts[TILL].includes('return sum + extra;') && one.texts[TILL].includes('total(4, 7)') && one.texts[SHOP].includes('till.total(1, 7)'), one.texts[TILL]);

  let turns = 0;
  const two = app({ files, engine, answers: { [INPLACE]: () => turns++ ? { action: 'done', name: 'i', options: ['delegate'] } : { action: 'option', changed: 'delegate', name: 'i', options: [] } } });
  two.select('sum + 7', 6, 1);
  await two.run('parameter');
  assert.ok(two.texts[TILL].includes('    int total(int first) {\n        return total(first, 7);\n    }\n\n    int total(int first, int i) {'), two.texts[TILL]);
  assert.ok(two.texts[TILL].includes('total(4);') && two.texts[SHOP] === shop, 'the callers keep what they call');

  const three = app({ engine, files });
  three.select('return sum', 7, 3);
  await three.run('parameter');
  assert.match(three.seen[HINT][0].message, /'sum'/u);
});

const info = { methodIdentifier: '=p/total', modifier: 'package', returnType: 'int', methodName: 'total', parameters: [{ type: 'int', name: 'first' }], exceptions: [] };
const calls = params => [...uses(TILL, till, 'total', [0]), ...uses(SHOP, shop, 'total', [0])].filter(() => params);

test('a parameter of an overridden method goes through the head of the method', async () => {
  // The engine refuses such a method, but it changes the heads and the calls when it is asked for another signature.
  const start = till.replace('return sum + first * 2 + sum;', 'return sum + 7;'), guess = start.replace('return sum + 7;', 'int first = 7;\n        return sum + first;'), heads = start.replace('total(int first)', 'total(int first, int first2)').replace('total(4)', 'total(4, 7)'), other = shop.replace('total(1)', 'total(1, 7)');
  const asked = [], engine = { introduceParameter: () => ({ errorMessage: 'overridden' }), extractVariable: { changes: { [TILL]: guess }, named: guess.indexOf('first = 7'), length: 5 }, 'java/getChangeSignatureInfo': info, changeSignature: ({ commandArguments }) => { asked.push(commandArguments[5]); return { changes: { [TILL]: heads, [SHOP]: other } }; } };
  const one = app({ files: { [TILL]: start, [SHOP]: shop }, engine, answers: { [INPLACE]: { action: 'done', name: 'extra', options: [] } } }); one.select('sum + 7', 6, 1); await one.run('parameter');
  assert.deepEqual(asked[0], [{ type: 'int', name: 'first', defaultValue: '', originalIndex: 0 }, { type: 'int', name: 'first2', defaultValue: '7', originalIndex: -1 }]);
  assert.ok(one.texts[TILL].includes('total(int first, int extra)') && one.texts[TILL].includes('return sum + extra;') && one.texts[TILL].includes('total(4, 7)') && one.texts[SHOP].includes('till.total(1, 7)'), one.texts[TILL]);
});

test('a new parameter counts on only from a name that a variable has', async () => {
  // The engine calls the value as the method or a variable is called. Only the variables of this method and the fields have taken their names.
  for (const [named, own, asked] of [['total', '', 'total'], ['run', '', 'run'], ['till', 'void other(Till till) { till.run(); }\n\n    ', 'till'], ['sum', '', 'sum2'], ['first', '', 'first2'], ['count', '', 'count2']]) {
    const start = till.replace('return sum + first * 2 + sum;', 'return sum + 7;').replace('void run', `${own}void run`), guess = start.replace('return sum + 7;', `int ${named} = 7;\n        return sum + ${named};`), names = [], stop = Error('the head is asked for');
    const engine = { introduceParameter: () => ({ errorMessage: 'overridden' }), extractVariable: { changes: { [TILL]: guess }, named: guess.indexOf(`${named} = 7`), length: named.length }, 'java/getChangeSignatureInfo': info, changeSignature: ({ commandArguments }) => { names.push(commandArguments[5].at(-1).name); throw stop; } };
    const one = app({ files: { [TILL]: start }, engine }); one.select('sum + 7', 6, 1); await one.run('parameter'); assert.deepEqual(names, [asked], named);
  }
});

test('Change Signature shows the new head, refuses what is wrong and leaves blanks for a missing value', async () => {
  const more = till.replace('total(int first)', 'total(int first, long times)').replace('total(4)', 'total(4, rocketbrainBlankValue1)'), states = [];
  const engine = { 'java/getChangeSignatureInfo': info, changeSignature: params => { assert.deepEqual(params.commandArguments, ['=p/total', false, 'total', '', 'int', [{ type: 'int', name: 'first', defaultValue: '', originalIndex: 0 }, { type: 'long', name: 'times', defaultValue: 'rocketbrainBlankValue1', originalIndex: -1 }], [], false]); return { changes: { [TILL]: more } }; } };
  const added = { parameters: [{ from: 0, type: 'int', name: 'first' }, { from: -1, type: 'long', name: 'times', value: '' }] };
  const one = app({ engine, places: { references: calls }, answers: { [WINDOW]: (request, handlers) => { const start = values(request), say = change => handlers.get(request.check)(request.token, { ...start, ...change });
    states.push(say({}), say(added), say({ name: '1x' }), say({ parameters: [{ from: 0, type: 'Map<String', name: 'first' }] }), say({ parameters: [{ from: 0, type: 'int', name: 'a' }, { from: -1, type: 'int', name: 'a', value: '1' }] })); return pressing('refactor', added)(request); } } });
  one.caret('total(int', 2);
  await one.run('signature');
  assert.equal(states[0].code, 'int total(int first)'); assert.equal(states[0].block, false); assert.equal(states[0].error, undefined);
  assert.equal(states[1].block, false); assert.match(states[1].error, /no value/u);
  assert.deepEqual(states.slice(2).map(state => state.block), [true, true, true]);
  assert.ok(one.texts[TILL].includes('total(4, );') && one.texts[TILL].includes('total(int first, long times)'), one.texts[TILL]);
  assert.deepEqual(one.seen[WINDOW][0].items[1].tabs.map(tab => tab.label), ['Parameters', 'Exceptions']);
});

test('the preview of a changed signature leaves out what was excluded', async () => {
  const more = till.replace('total(int first)', 'total(int first, int times)').replace('total(4)', 'total(4, 1)'), other = shop.replace('total(1)', 'total(1, 1)'), added = { parameters: [{ from: 0, type: 'int', name: 'first' }, { from: -1, type: 'int', name: 'times', value: '1' }] };
  const one = app({ engine: { 'java/getChangeSignatureInfo': info, changeSignature: { changes: { [TILL]: more, [SHOP]: other } } }, places: { references: calls }, answers: { [WINDOW]: pressing('preview', added) } });
  one.caret('total(int', 2);
  await one.run('signature');
  const [tab] = one.seen[TAB];
  assert.deepEqual([tab.title, tab.caption, tab.name, tab.detail, tab.heading, tab.places.length, tab.actions.map(action => action.label)], ['Refactoring Preview', 'Method to change signature', 'total(int)', 'of Till', 'References to be changed (2 references in 2 files)', 2, ['Refactor', 'Cancel']]);
  assert.equal(one.texts[TILL], till);
  const [action] = tab.actions, call = tab.places.find(place => place.uri === SHOP);
  assert.equal(shop.split('\n')[call.line - 1].slice(call.column - 1, call.endColumn - 1), 'total', 'the place is the name; its brackets go with it');
  await one.handlers.get(action.command)(...action.args, [call]);
  assert.ok(one.texts[TILL].includes('total(4, 1)') && one.texts[SHOP] === shop, one.texts[SHOP]);
  await one.handlers.get(action.command)(...action.args);
  assert.match(one.seen[HINT][0].message, /out of date/u);
});

test('a delegate keeps the calls, without the note and the tabs of the engine', () => {
  const uri = new Uri(TILL), raw = till.replace('    int total(int first) {', '    /**\n\t * @deprecated Use {@link #total(int,int)} instead\n\t */\n    int total(int first) {\n\t\treturn total(first, 1);\n\t}\n\n    int total(int first, int times) {').replace('total(4)', 'total(4, 1)');
  const plan = { files: [{ uri, before: till, after: raw, edits: smallChange(till, raw).edits }], resources: [] }, call = uses(TILL, till, 'total', [0]).map(item => ({ ...item, uri }));
  const [file] = tidy(plan, TILL, call, { insertSpaces: true, tabSize: 4 }).files;
  assert.ok(file.after.includes('    int total(int first) {\n        return total(first, 1);\n    }\n\n    int total(int first, int times) {') && file.after.includes('total(4);') && !file.after.includes('@deprecated'), file.after);
  assert.equal(changed(till, file.edits), file.after);
});

test('types of the window', () => {
  for (const good of ['int', 'String...', 'Map<String, List<? extends A>>', 'int[]', 'java.util.List<T>', 'A & B']) assert.equal(isType(good), true, good);
  for (const bad of ['', 'Map<String', 'a b', 'int,', 'List<>>', '1a']) assert.equal(isType(bad), false, bad);
  const all = { name: 'a', type: 'int', exceptions: [], parameters: [{ type: 'int...', name: 'a' }, { type: 'int', name: 'b' }] };
  assert.match(signatureProblem(all, false), /last parameter/u);
  assert.equal(signatureProblem({ ...all, name: '', type: '', parameters: [] }, true), undefined, 'a constructor has no type and no name of its own');
});

test('Inline Variable takes one place or all of them', async () => {
  const whole = till.replace('        int sum = first * 2;\n', '').replace('return sum + first * 2 + sum;', 'return first * 2 + first * 2 + first * 2;');
  const engine = { 'textDocument/codeAction': [{ kind: 'refactor.inline', title: 'Make Static' }, { kind: 'refactor.inline', title: 'Inline local variable', data: 1 }], 'codeAction/resolve': () => ({ edit: { documentChanges: [{ textDocument: { uri: TILL }, edits: [{ range: { start: { line: 0, character: 0 }, end: pointAt(till, till.length) }, newText: whole }] }] } }) };
  const places = { references: () => uses(TILL, till, 'sum'), declaration: text => ({ uri: new Uri(TILL), text, offset: text.indexOf('sum =') }) };
  for (const [index, want] of [[0, till.replace('return sum + first', 'return first * 2 + first')], [1, whole], [undefined, till]]) {
    const one = app({ engine, places, answers: { [POPUP]: index } });
    one.caret('return sum', 8);
    await one.run('inline');
    assert.deepEqual(one.seen[POPUP][0].choices.map(choice => choice.label), ['This reference only', 'All 2 references and remove the variable']);
    if (index === 0) assert.ok(one.texts[TILL].includes('return (first * 2) + first * 2 + sum;') || one.texts[TILL] === want, one.texts[TILL]); else assert.equal(one.texts[TILL], want);
  }
  const once = body => { const text = `class A { void a() { ${body} } }`, start = text.lastIndexOf('a', text.indexOf('; } }')); return inlineOnce(text, text.indexOf('int a') + 4, [start, start + 1])?.[0].text; };
  assert.equal(once('int a = 1 + 2; int b = 3 * a;'), '(1 + 2)'); assert.equal(once('int a = 1 + 2; int b = a;'), '1 + 2'); assert.equal(once('int a; a = 3; int b = a;'), undefined);
});

test('Inline Method: all and remove, all and keep, only this one; a part of the calls is not enough', async () => {
  const whole = till.replace('    void run() {\n        total(4);', '    void run() {\n        int sum = 4 * 2;').replace(/ {4}int total[^}]*\}\n\n/u, ''), kept = till.replace('total(4);', 'int sum = 4 * 2;'), other = shop.replace('till.total(1)', '2');
  const resolve = item => ({ edit: { documentChanges: Object.entries(item.changes).map(([uri, newText]) => { const text = uri === TILL ? till : shop; return { textDocument: { uri }, edits: [{ range: { start: { line: 0, character: 0 }, end: pointAt(text, text.length) }, newText }] }; }) } });
  const engine = changes => ({ 'textDocument/codeAction': [{ kind: 'refactor.inline', title: 'Inline Method', changes }], 'codeAction/resolve': resolve }), places = { references: calls, declaration: text => ({ uri: new Uri(TILL), text, offset: till.indexOf('total(int') }) };
  const one = app({ engine: engine({ [TILL]: whole, [SHOP]: other }), places, answers: { [WINDOW]: pressing('refactor', { scope: 'keep' }) } });
  one.caret('total(int', 2);
  await one.run('inline');
  const [window] = one.seen[WINDOW];
  assert.deepEqual([window.title, window.items[0].text, window.items[1].options.map(option => option.off)], ['Inline Method', 'Inline method \'total(int)\' with 2 usages:', [false, false, true]]);
  assert.equal(one.texts[TILL], kept); assert.equal(one.texts[SHOP], other);
  const part = app({ engine: engine({ [TILL]: whole }), places });
  part.caret('total(int', 2);
  await part.run('inline');
  assert.match(part.seen[HINT][0].message, /at least one/u);
  assert.equal(part.texts[TILL], till);
});

test('Inline with a call left out asks for the others one by one, and the method stays', async () => {
  const text = 'class Calc {\n    static int twice(int a) {\n        return a * 2;\n    }\n\n    int use(int count) {\n        return twice(3) + twice(count) + twice(5);\n    }\n}\n', gone = text.replace(/ {4}static[^}]*\}\n\n/u, '');
  const places = { references: () => uses(TILL, text, 'twice', [0]), declaration: value => ({ uri: new Uri(TILL), text: value, offset: value.indexOf('twice(int') }) }, single = (value, word) => value.replace(`twice(${word})`, `${word} * 2`);
  const engine = { 'textDocument/codeAction': params => { const at = offsetAt(text, params.range.start), word = /^twice\((\w+)\)/u.exec(text.slice(at))?.[1], after = word === 'int' || !word ? ['3', 'count', '5'].reduce(single, gone) : single(text, word);
    return [{ kind: 'refactor.inline', title: 'Inline Method', edit: { documentChanges: [{ textDocument: { uri: TILL }, edits: [{ range: { start: { line: 0, character: 0 }, end: pointAt(text, text.length) }, newText: after }] }] } }]; } };
  const one = app({ files: { [TILL]: text }, engine, places, answers: { [WINDOW]: pressing('preview') } });
  one.caret('twice(int', 2);
  await one.run('inline');
  const [tab] = one.seen[TAB], [action] = tab.actions;
  assert.deepEqual([tab.caption, tab.heading, tab.places.length], ['Method to inline', 'Invocations to be inlined (3 references in 1 file)', 3]);
  await one.handlers.get(action.command)(...action.args, [tab.places[1]]);
  assert.equal(one.texts[TILL], text.replace('twice(3)', '3 * 2').replace('twice(5)', '5 * 2'));
  const all = app({ files: { [TILL]: text }, engine, places, answers: { [WINDOW]: pressing('preview') } });
  all.caret('twice(int', 2);
  await all.run('inline');
  await all.handlers.get(all.seen[TAB][0].actions[0].command)(...all.seen[TAB][0].actions[0].args);
  assert.equal(all.texts[TILL], ['3', 'count', '5'].reduce(single, gone));
});

test('Rename says that names which Lombok makes are left', async () => {
  const boat = 'import lombok.Builder;\n\n@Builder\nclass Till {\n    int seats;\n}\n', use = 'class Shop {\n    int all(Till till) {\n        return Till.builder().seats(1).build().seats;\n    }\n}\n';
  const run = async (files, answer = { action: 'done', name: 'places', options: [] }) => {
    const changes = next => ({ changes: { [TILL]: files[TILL].replace('int seats', `int ${next}`), [SHOP]: files[SHOP].replace('build().seats', `build().${next}`) } });
    const one = app({ files, engine: { 'textDocument/rename': params => changes(params.newName) }, answers: { 'vscode.prepareRename': { placeholder: 'seats' }, [INPLACE]: answer } });
    one.caret('int seats', 5); await one.run('rename'); return one;
  };
  const told = await run({ [TILL]: boat, [SHOP]: use }); assert.match(told.texts[SHOP], /seats\(1\)\.build\(\)\.places/u);
  await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(told.seen[HINT].map(item => item.message), ['Names that Lombok makes are not changed everywhere. Build the project to find the rest.']);
  // Most often the file with the builder is one that the engine does not change at all.
  const far = await run({ [TILL]: boat, [SHOP]: use.replace('.build().seats', '.build().hashCode()') }); await new Promise(resolve => setImmediate(resolve)); assert.match(far.texts[SHOP], /seats\(1\)\.build\(\)\.hashCode/u); assert.equal(far.seen[HINT].length, 1);
  for (const files of [{ [TILL]: boat.replace('@Builder\n', ''), [SHOP]: use }, { [TILL]: boat, [SHOP]: use.replace('.seats(1)', '') }, { [TILL]: boat, [SHOP]: use.replace('.seats(1)', '.wait(list.seats())') }]) {
    const quiet = await run(files); await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(quiet.seen[HINT], []);
  }
  assert.deepEqual((await run({ [TILL]: boat, [SHOP]: use }, { action: 'cancel' })).seen[HINT], []);
});

test('names left in a package named out are told, those in the output of a build are not', async () => {
  const boat = 'import lombok.Builder;\n\n@Builder\nclass Till {\n    int seats;\n}\n', use = 'package port.out;\nclass Rows { Object a = Till.builder().seats(1); }\n';
  for (const [folder, count] of [['src/port/out', 1], ['build/made/port/out', 0], ['out', 0]]) {
    const one = app({ files: { [TILL]: boat, [`file:///p/${folder}/Rows.java`]: use }, engine: { 'textDocument/rename': ({ newName }) => ({ changes: { [TILL]: boat.replace('int seats', `int ${newName}`) } }) }, answers: { 'vscode.prepareRename': { placeholder: 'seats' }, [INPLACE]: { action: 'done', name: 'places', options: [] } } });
    one.caret('int seats', 5); await one.run('rename'); await new Promise(resolve => setTimeout(resolve, 5)); assert.equal(one.seen[HINT].length, count, folder);
  }
});

test('Rename does not wait for an engine that is still starting', async () => {
  // As the engine answers then: once it is there.
  const asked = state => { const one = app({ files: { [SHOP]: boats, [TILL]: boat }, getState: () => ({ state }), engine: { 'textDocument/definition': () => { throw Error(state); } }, answers: { 'vscode.prepareRename': undefined } }); one.caret('seats(1)', 2); return one.run('rename').then(() => one.log.some(([name]) => name === 'textDocument/definition')); };
  assert.deepEqual([await asked('starting'), await asked('running')], [false, true]);
});

const CONFLICTS = 'rocketbrain.desktop.projectItemDialog', boat = 'import lombok.Builder;\n\n@Builder\nclass Till {\n    int seats;\n}\n', boats = 'class Shop {\n    Object all() {\n        return Till.builder().seats(1).build();\n    }\n}\n';
/** Renames seats, with an answer as the engine gives it through rename-guard.js: with the part of Lombok. */
const seating = lombok => ({ files: { [TILL]: boat, [SHOP]: boats }, engine: { 'textDocument/rename': params => ({ documentChanges: [[TILL, boat], [SHOP, boats]].map(([uri, text]) => ({ textDocument: { uri }, edits: uses(uri, text, 'seats').map(({ range }) => ({ range, newText: params.newName })) })), ...!params.engineOnly && { lombok } }) } });
test('what Lombok leaves open stands in Conflicts Detected before a rename changes anything', async () => {
  const unsure = [{ uri: SHOP, range: uses(SHOP, boats, 'builder')[0].range, text: 'Lombok makes no \'seats\' any more' }], run = async (answer, lombok = { unsure, isComplete: true }) => {
    const seen = [], one = app({ ...seating(lombok), answers: { 'vscode.prepareRename': { placeholder: 'seats' }, [INPLACE]: { action: 'done', name: 'places', options: [] }, [CONFLICTS]: request => { seen.push(request); return answer; } } });
    one.caret('int seats', 5); await one.run('rename'); await new Promise(resolve => setImmediate(resolve)); return { one, seen };
  };
  const { one, seen: [request] } = await run({ action: 'ok' }); assert.deepEqual([request.kind, request.title, request.ok, request.find, request.conflicts.length], ['conflicts', 'Conflicts Detected', 'Refactor Anyway', undefined, 1]);
  const [row] = request.conflicts; assert.deepEqual([row.at[0].text, row.at.at(-1).text, row.text, row.line, row.source[row.line].slice(row.from, row.to)], [unsure[0].text, 'all()', 'return Till.builder().seats(1).build();', 2, 'builder']);
  assert.match(one.texts[SHOP], /places\(1\)/u); assert.deepEqual(one.seen[HINT], []); assert.deepEqual(one.log.filter(([name]) => name === 'textDocument/rename').map(([, params]) => params.engineOnly), [true, undefined], 'only what is written is searched for');
  for (const answer of [undefined, { action: 'cancel' }]) { const { one: none } = await run(answer); assert.deepEqual([none.texts[TILL], none.texts[SHOP], none.seen[HINT]], [boat, boats, []]); }
  // Nothing open: no window. A search that did not come to its end is followed by the look at all files.
  const quiet = await run({ action: 'ok' }, { unsure: [], isComplete: true }); assert.deepEqual([quiet.seen, quiet.one.seen[HINT]], [[], []]); assert.match(quiet.one.texts[SHOP], /places/u);
  const many = await run({ action: 'ok' }, { unsure: Array.from({ length: 501 }, () => unsure[0]), isComplete: true }); assert.equal(many.seen[0].conflicts.length, 500); assert.ok(many.one.log.includes('Conflicts Detected shows the first 500 of 501 places.'));
});

test('a rename that takes long shows that it is at work and can be stopped', async () => {
  for (const isStopped of [true, false]) {
    let stop; const tokens = [], { files, engine } = seating({ unsure: [], isComplete: true }), slow = async (params, token) => { if (params.engineOnly) return engine['textDocument/rename'](params); tokens.push(token); await new Promise(resolve => { stop = resolve; setTimeout(resolve, 1300); }); return engine['textDocument/rename'](params); };
    const one = app({ files, engine: { 'textDocument/rename': slow }, answers: { 'vscode.prepareRename': { placeholder: 'seats' }, [INPLACE]: { action: 'done', name: 'places', options: [] } } }); one.caret('int seats', 5); const done = one.run('rename');
    let bar; for (; !bar; bar = one.log.find(([name]) => name === 'progress')) await new Promise(resolve => setTimeout(resolve, 20)); assert.equal(bar[1], 'Renaming \'seats\'');
    if (isStopped) { bar[2](); await done; assert.equal(tokens[0].isCancellationRequested, true); stop(); await new Promise(resolve => setTimeout(resolve, 20)); }
    await done; assert.equal(one.texts[SHOP], isStopped ? boats : boats.replace('seats', 'places')); assert.deepEqual(one.seen[HINT], []);
  }
});

test('a rename at a name that Lombok makes is one of the field', async () => {
  const declared = [{ uri: TILL, range: uses(TILL, boat, 'Builder')[1].range }]; declared[0].range.start.character--;
  const run = async (prepared, answer, places = declared) => {
    const { files, engine } = seating({ unsure: [], isComplete: true }), one = app({ files: { [SHOP]: files[SHOP], [TILL]: files[TILL] }, engine: { ...engine, 'textDocument/definition': () => places }, answers: { 'vscode.prepareRename': prepared, [WINDOW]: answer } });
    one.caret('.seats(1)', 3); await one.run('rename'); return one;
  };
  const refused = () => Promise.reject(Error('Renaming this element is not supported.')), one = await run(refused, pressing('refactor', { name: 'places' })), [request] = one.seen[WINDOW];
  assert.deepEqual([request.title, request.items[0].text, request.items[1].value, one.seen[INPLACE]], ['Rename', 'Rename field \'seats of class Till\' and its usages to:', 'seats', []]); assert.match(one.texts[TILL], /int places;/u); assert.match(one.texts[SHOP], /places\(1\)/u);
  const position = one.log.findLast(([name]) => name === 'textDocument/rename')[1]; assert.deepEqual([position.textDocument.uri, position.position], [TILL, { line: 4, character: 8 }]);
  for (const answer of [undefined, pressing('refactor')]) assert.equal((await run(refused, answer)).texts[TILL], boat);
  // The engine would begin with the class of a builder and with a constant of the names, but not with a use of the field.
  const ready = { placeholder: 'seats' }; assert.equal((await run(ready, undefined)).seen[WINDOW].length, 1); assert.deepEqual((await run(ready, undefined, [{ uri: TILL, range: uses(TILL, boat, 'seats')[0].range }])).seen[WINDOW], []);
  // Without Lombok behind the name the engine's own words stay.
  const other = await run(refused, undefined, []); assert.deepEqual([other.seen[WINDOW], other.seen[HINT].map(item => item.message)], [[], ['Renaming this element is not supported.']]);
});

const renamed = next => ({ [TILL]: till.replaceAll('total', next), [SHOP]: shop.replace('till.total', `till.${next}`) });
const naming = { 'textDocument/rename': params => ({ changes: renamed(params.newName) }) }, prepared = { 'vscode.prepareRename': { placeholder: 'total' } };

test('Rename is written in the editor and changes every file', async () => {
  const one = app({ engine: naming, answers: { ...prepared, [INPLACE]: { action: 'done', name: 'sumOf', options: [] } } });
  one.caret('total(4)', 2);
  await one.run('rename');
  const [request] = one.seen[INPLACE];
  assert.deepEqual([request.kind, request.sign, request.back, request.primary, request.names.map(([start, end]) => till.slice(start, end))], ['rename', 'rename', true, 1, ['total', 'total']]);
  assert.equal(one.texts[TILL], renamed('sumOf')[TILL]); assert.equal(one.texts[SHOP], renamed('sumOf')[SHOP]);
  for (const answer of [{ action: 'cancel', name: 'x' }, { action: 'done', name: 'total' }]) { const none = app({ engine: naming, answers: { ...prepared, [INPLACE]: answer } }); none.caret('total(4)', 2); await none.run('rename'); assert.equal(none.texts[TILL], till); }
  const taken = app({ engine: { 'textDocument/rename': params => ({ changes: { [TILL]: till.replace(/\bsum\b/gu, params.newName) } }) }, answers: { 'vscode.prepareRename': { placeholder: 'sum' }, [INPLACE]: { action: 'done', name: 'first', options: [] } } });
  taken.caret('sum =', 1);
  await taken.run('rename');
  assert.match(taken.seen[HINT][0].message, /already a variable 'first'/u); assert.equal(taken.texts[TILL], till);
});

test('the Rename window finds words in comments, and they are shown before anything is changed', async () => {
  const one = app({ engine: naming, answers: { ...prepared, [INPLACE]: { action: 'more', name: 'total', options: [] }, [WINDOW]: (request, handlers) => { const say = name => handlers.get(request.check)(request.token, { ...values(request), name }); assert.equal(say('').block, true); assert.equal(say('for').block, true); assert.equal(say('sumOf').block, false); return pressing('refactor', { name: 'sumOf', comments: true })(request); } } });
  one.caret('total(int', 2);
  await one.run('rename');
  const [window] = one.seen[WINDOW], [tab] = one.seen[TAB];
  assert.deepEqual([window.title, window.width, window.items[0].text], ['Rename', 430, 'Rename method \'total(int) of class Till\' and its usages to:']);
  assert.deepEqual([tab.caption, tab.heading, tab.places.map(place => place.nonCode ?? false)], ['Method to be renamed to sumOf', 'References in code to method total(int) (3 references in 2 files)', [false, false, true]]);
  assert.equal(one.texts[TILL], till);
  await one.handlers.get(tab.actions[0].command)(...tab.actions[0].args, [tab.places[0]]);
  assert.ok(one.texts[SHOP].includes('// sumOf of the day') && one.texts[SHOP].includes('till.sumOf(1)'), one.texts[SHOP]);
  assert.ok(one.texts[TILL].includes('int sumOf(int first)') && one.texts[TILL].includes('        total(4);'), one.texts[TILL]);
  assert.deepEqual(one.store.get('rocketbrain.java.refactoring').rename, { comments: true, texts: false });
});

test('a class takes its file along, and another language asks its own provider', async () => {
  const next = till.replace('class Till', 'class Box'), one = app({ engine: { 'textDocument/rename': params => ({ changes: { [TILL]: till.replace('class Till', `class ${params.newName}`), 'file:///p/Old.java': ['file:///p/New.java'] } }) }, answers: { 'vscode.prepareRename': { placeholder: 'Till' }, [INPLACE]: { action: 'done', name: 'Box', options: [] } } });
  one.caret('class Till', 7);
  await one.run('rename');
  assert.equal(one.texts[TILL], next); assert.deepEqual(one.state.renamed, [['file:///p/Old.java', 'file:///p/New.java']]);

  const sql = 'select first.a from t first', id = 'file:///p/q.sql', asked = [];
  const two = app({ files: { [id]: sql }, language: 'sql', answers: { 'vscode.prepareRename': { placeholder: 'first' }, [INPLACE]: { action: 'done', name: 'x', options: [] },
    'vscode.executeDocumentRenameProvider': (uri, _point, name) => { asked.push(name); return { items: uses(id, sql, 'first').map(item => ({ ...item, text: name })), renamed: [], entries: () => [[uri, uses(id, sql, 'first').map(item => ({ range: item.range, newText: name }))]] }; } } });
  two.caret('first.a', 2);
  await two.run('rename');
  assert.equal(two.texts[id], 'select x.a from t x'); assert.deepEqual(asked, ['firstRocketbrain', 'x']); assert.deepEqual(two.kinds(), []);
});

const BOX = 'file:///p/Box.java', TALL = 'file:///p/TallBox.java', ROOM = 'file:///p/Room.java', boxes = {
  [BOX]: 'package p;\nclass Box {\n}\n', [TALL]: 'package p;\nclass TallBox extends Box {\n}\n', [ROOM]: 'package p;\nclass Room {\n    Box box = new Box(); // a box\n    TallBox tall;\n}\n'
};
/** An engine that gives a word another name wherever it stands, with the file that is called after it. */
const words = files => params => { const text = files[params.textDocument.uri], at = offsetAt(text, params.position), old = /\w*$/u.exec(text.slice(0, at))[0] + /^\w*/u.exec(text.slice(at))[0], next = params.newName, moved = Object.keys(files).find(uri => uri.endsWith(`/${old}.java`));
  return { documentChanges: [...Object.keys(files).filter(uri => new RegExp(`\\b${old}\\b`, 'u').test(files[uri])).map(uri => ({ textDocument: { uri }, edits: uses(uri, files[uri], old, uri === ROOM && old === 'box' ? [1] : []).map(({ range }) => ({ range, newText: next })) })), ...moved ? [{ kind: 'rename', oldUri: moved, newUri: moved.replace(old, next) }] : []] }; };
const itemAt = (uri, name) => ({ name, uri, selectionRange: uses(uri, boxes[uri], name)[0].range });
const wholeBox = { 'textDocument/rename': words(boxes), 'textDocument/prepareTypeHierarchy': [itemAt(BOX, 'Box')], 'typeHierarchy/subtypes': ({ item }) => item.name === 'Box' ? [itemAt(TALL, 'TallBox')] : [] };
/** Every row of the windows for the names that follow, or those that are wanted. */
const taking = (wanted = () => true) => request => ({ action: 'refactor', values: { names: request.items.at(-1).rows.filter(wanted).map(({ id, next }) => ({ id, next })) } });

test('the names that follow a class are asked about when it gets its name in the editor', async () => {
  const engine = wholeBox, one = app({ files: boxes, engine, answers: { 'vscode.prepareRename': { placeholder: 'Box' }, [INPLACE]: { action: 'done', name: 'Crate', options: [] }, [WINDOW]: taking() } });
  one.caret('class Box', 7); await one.run('rename');
  assert.deepEqual(one.seen[WINDOW].map(item => [item.title, item.items.at(-1).rows.map(row => [row.name, row.next])]), [['Rename Inheritors', [['p.TallBox', 'TallCrate']]], ['Rename Variables', [['Room.box', 'crate']]]]);
  assert.deepEqual([one.texts[BOX], one.texts[TALL], one.texts[ROOM]], ['package p;\nclass Crate {\n}\n', 'package p;\nclass TallCrate extends Crate {\n}\n', 'package p;\nclass Room {\n    Crate crate = new Crate(); // a box\n    TallCrate tall;\n}\n']);
  assert.deepEqual(one.state.renamed, [[BOX, 'file:///p/Crate.java'], [TALL, 'file:///p/TallCrate.java']]);

  // Nothing chosen: the class alone. A method has no such windows.
  const none = app({ files: boxes, engine, answers: { 'vscode.prepareRename': { placeholder: 'Box' }, [INPLACE]: { action: 'done', name: 'Crate', options: [] } } }); none.caret('class Box', 7); await none.run('rename');
  assert.deepEqual([none.seen[WINDOW].length, none.texts[TALL], none.state.renamed], [2, 'package p;\nclass TallBox extends Crate {\n}\n', [[BOX, 'file:///p/Crate.java']]]);
  const method = app({ engine: naming, answers: { ...prepared, [INPLACE]: { action: 'done', name: 'sumOf', options: [] } } }); method.caret('total(4)', 2); await method.run('rename'); assert.equal(method.seen[WINDOW].length, 0);
});

test('a name that is there already stays, and the others follow once the question is answered with yes', async () => {
  const full = { ...boxes, [ROOM]: boxes[ROOM].replace('TallBox tall;', 'TallBox tall; int crate;') };
  // The window of the workbench answers with true or false, without a box for the next time (desktop/workbench/rocketbrainDatabaseDialogs.ts).
  for (const isWanted of [true, false]) {
    const asked = [], one = app({ files: full, engine: { ...wholeBox, 'textDocument/rename': words(full) }, answers: { 'vscode.prepareRename': { placeholder: 'Box' }, [INPLACE]: { action: 'done', name: 'Crate', options: [] }, [WINDOW]: taking(), 'rocketbrain.desktop.question': request => { asked.push(request); return isWanted; } } });
    one.caret('class Box', 7); await one.run('rename'); assert.deepEqual(asked.map(item => [item.title, item.ok, item.cancel, item.again]), [['Names That Stay', 'Continue', 'Cancel', undefined]]); assert.match(asked[0].message, /^This name cannot be changed:\n\nfield Room\.box: /u);
    assert.deepEqual([one.texts[BOX], one.texts[TALL], one.texts[ROOM], one.state.renamed.length], isWanted ? ['package p;\nclass Crate {\n}\n', 'package p;\nclass TallCrate extends Crate {\n}\n', 'package p;\nclass Room {\n    Crate box = new Crate(); // a box\n    TallCrate tall; int crate;\n}\n', 2] : [full[BOX], full[TALL], full[ROOM], 0]);
  }
});

test('the Rename window of a class has a box for each kind of name, and they stay as they were left', async () => {
  const first = request => request.title === 'Rename' ? pressing('preview', { name: 'Crate', inheritors: false })(request) : taking()(request);
  const one = app({ files: boxes, engine: wholeBox, answers: { 'vscode.prepareRename': { placeholder: 'Box' }, [INPLACE]: { action: 'more', name: 'Box', options: [] }, [WINDOW]: first } }); one.caret('class Box', 7); await one.run('rename');
  const [window] = one.seen[WINDOW], checks = window.items.flatMap(item => item.items ?? [item]).filter(item => item.kind === 'check').map(({ label, on, off }) => [label, off ? 'off' : on]);
  assert.deepEqual(checks, [['Search in comments and strings', false], ['Search for text occurrences', false], ['Rename tests', true], ['Rename inheritors', true], ['Rename variables', true]]);
  assert.deepEqual(one.seen[WINDOW].map(item => item.title), ['Rename', 'Rename Variables']); assert.deepEqual(one.store.get('rocketbrain.java.refactoring').rename, { comments: false, texts: false, tests: true, inheritors: false, variables: true });
  // The preview has the names that follow above the references, and nothing is changed yet.
  const [tab] = one.seen[TAB]; assert.deepEqual([tab.caption, tab.also, tab.places.length, one.texts[ROOM]], ['Class to be renamed to Crate', [{ name: 'Room.box', detail: '(field) to be renamed to crate' }], 3, boxes[ROOM]]);
  await one.handlers.get(tab.actions[0].command)(...tab.actions[0].args, []); assert.equal(one.texts[ROOM], 'package p;\nclass Room {\n    Crate crate = new Crate(); // a box\n    TallBox tall;\n}\n');
  // The next rename asks as the boxes were left.
  const again = app({ files: boxes, engine: wholeBox, answers: { 'vscode.prepareRename': { placeholder: 'Box' }, [INPLACE]: { action: 'done', name: 'Crate', options: [] } } }); again.store.set('rocketbrain.java.refactoring', { rename: { inheritors: false, variables: false, tests: false } }); again.caret('class Box', 7); await again.run('rename'); assert.equal(again.seen[WINDOW].length, 0);
  assert.equal(again.texts[BOX], 'package p;\nclass Crate {\n}\n');
});

test('a slow engine doesn\'t keep Rename waiting', async () => {
  const marks = text => uses(TILL, text, 'total').map(({ range }) => ({ range })), slow = { 'textDocument/rename': params => new Promise(resolve => { setTimeout(resolve, 900, { changes: renamed(params.newName) }); }) }; let began;
  const start = Date.now(), answers = { ...prepared, 'vscode.executeDocumentHighlights': () => [...marks(till), { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 5 } } }], [INPLACE]: () => { began = Date.now() - start; return { action: 'done', name: 'sumOf' }; } };
  const one = app({ engine: slow, answers }); one.caret('total(4)', 2); await one.run('rename');
  assert.ok(began >= 290 && began < 850, `began after ${began} ms`); const [request] = one.seen[INPLACE];
  assert.deepEqual(request.names.map(([from, to]) => till.slice(from, to)), ['total', 'total']); assert.equal(request.primary, 1);
  assert.ok(one.texts[TILL].includes('sumOf(4)') && one.texts[SHOP].includes('till.sumOf(1)'));
  // Without marks at the caret the engine's own places are waited for.
  // A getter that Lombok makes is marked where it is used, and the engine has nothing to change there. That comes after the name was typed.
  const none = app({ engine: { 'textDocument/rename': () => new Promise(resolve => { setTimeout(resolve, 900, { changes: {} }); }) }, answers }); none.caret('total(4)', 2); await none.run('rename'); assert.deepEqual(none.seen[HINT].map(item => item.message), ['This name can\'t be changed here.']);
  const two = app({ engine: slow, answers: { ...answers, 'vscode.executeDocumentHighlights': () => { throw Error('none'); } } }); two.caret('total(4)', 2); await two.run('rename');
  assert.equal(two.seen[INPLACE][0].names.length, 2); assert.ok(two.texts[SHOP].includes('till.sumOf(1)'));
});

test('the same key once more asks for the window; another refactoring waits for the first', async () => {
  let settle; const order = [], waiting = new Promise(resolve => { settle = resolve; });
  const one = app({ engine: { ...naming, ...introducing }, answers: { ...prepared, [POPUP]: 0, [INPLACE]: request => { order.push(request.kind); return request.kind === 'rename' ? waiting : { action: 'cancel' }; }, 'rocketbrain.desktop.refactoring.again': request => { order.push(`again ${request.kind}`); if (request.kind !== 'rename') settle({ action: 'done', name: 'sumOf' }); return true; } } });
  one.caret('total(4)', 2);
  const first = one.run('rename');
  while (!order.length) await new Promise(setImmediate);
  await one.run('rename');
  assert.deepEqual(order, ['rename', 'again rename']);
  one.select('first * 2');
  await Promise.all([first, one.run('variable')]);
  assert.deepEqual(order.slice(2, 3), ['again variable']);
  assert.ok(one.texts[TILL].includes('sumOf(4)'));
});

test('changed code is not written over', async () => {
  const one = app({ engine: { 'java/getChangeSignatureInfo': info, changeSignature: { changes: { [TILL]: till.replace('int total', 'long total') } } }, answers: { [WINDOW]: pressing('preview', { type: 'long' }) } });
  one.caret('total(int', 2);
  await one.run('signature');
  one.texts[TILL] = `// new\n${till}`;
  const [action] = one.seen[TAB][0].actions;
  await one.handlers.get(action.command)(...action.args);
  assert.match(one.seen[HINT][0].message, /changed in the meantime/u);
  assert.equal(one.texts[TILL], `// new\n${till}`);
});

test('a method that overrides another one is changed through the topmost one', async () => {
  const BOX = 'file:///p/Box.java', box = 'package p;\n\ninterface Box {\n    int total(int first);\n}\n', start = till.replace('class Till {', 'class Till extends Desk {').replace('return sum + first * 2 + sum;', 'return sum + 7;');
  const DESK = 'file:///p/Desk.java', desk = 'package p;\n\nclass Desk implements Box {\n    public int total(int first) {\n        return 0;\n    }\n}\n', files = { [TILL]: start, [DESK]: desk, [BOX]: box };
  // Till.total overrides Desk.total, and that one Box.total.
  const above = params => { const { uri } = params.textDocument, next = { [TILL]: DESK, [DESK]: BOX }[uri]; return next ? uses(next, files[next], 'total').slice(0, 1) : []; };
  const changes = { [TILL]: start.replace('int total(int first)', 'int total(int first, int first2)'), [DESK]: desk.replace('(int first)', '(int first, int first2)'), [BOX]: box.replace('(int first)', '(int first, int first2)') }, asked = [];
  const guess = start.replace('return sum + 7;', 'int first = 7;\n        return sum + first;');
  const engine = { introduceParameter: () => ({ errorMessage: 'overrides' }), extractVariable: { changes: { [TILL]: guess }, named: guess.indexOf('first = 7'), length: 5 }, 'java/getChangeSignatureInfo': params => { asked.push(params.textDocument.uri); return info; }, changeSignature: () => ({ changes }) };
  const added = { parameters: [{ from: 0, type: 'int', name: 'first' }, { from: -1, type: 'int', name: 'first2', value: '7' }] };

  const one = app({ files, engine, places: { super: above }, answers: { [WINDOW]: request => request.title === 'Super Method Found' ? { action: 'refactor', values: {} } : pressing('refactor', added)(request) } });
  one.caret('total(int', 2); await one.run('signature');
  const [question, window] = one.seen[WINDOW];
  assert.deepEqual([question.title, question.ok, question.preview, question.previewOff, question.items[0].text], ['Super Method Found', 'Base Method', 'Current Method', true, 'Till.total(int) overrides a method of interface p.Box.']);
  assert.equal(window.title, 'Change Signature'); assert.deepEqual(asked, [BOX]); assert.deepEqual(one.texts, changes);
  // Cancel in the question ends it.
  const two = app({ files, engine, places: { super: above } }); two.caret('total(int', 2); await two.run('signature'); assert.equal(two.seen[WINDOW].length, 1); assert.deepEqual(two.texts, files);

  const three = app({ files, engine, places: { super: above }, answers: { [POPUP]: 0, [INPLACE]: { action: 'done', name: 'extra', options: [] } } }); three.select('sum + 7', 6, 1); await three.run('parameter');
  assert.deepEqual([three.seen[POPUP][0].name, three.seen[POPUP][0].choices.map(item => item.label), three.seen[POPUP][0].foot], ['Choose Method to Add Parameter', ['Till.total(int)'], { label: 'Refactor super method', on: true, off: true }]);
  assert.ok(three.texts[TILL].includes('int total(int first, int extra)') && three.texts[TILL].includes('return sum + extra;'), three.texts[TILL]); assert.equal(three.texts[BOX], changes[BOX].replace('first2', 'extra'));
  assert.equal(three.seen[INPLACE][0].options[0].off, true);
  // Escape in the popup, and a value that the other callers don't know.
  const four = app({ files, engine, places: { super: above } }); four.select('sum + 7', 6, 1); await four.run('parameter'); assert.equal(four.seen[INPLACE].length, 0); assert.deepEqual(four.texts, files);
  four.select('first * 2'); await four.run('parameter'); assert.match(four.seen[HINT][0].message, /uses parameters/u);

  // Nobody changes a library.
  const five = app({ files, engine, places: { super: () => [{ uri: 'jdt://contents/rt.jar/java.lang/Comparable.class', range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } }] } });
  five.caret('total(int', 2); await five.run('signature'); five.select('sum + 7', 6, 1); await five.run('parameter');
  assert.deepEqual(five.seen[HINT].map(item => /one of a library/u.test(item.message)), [true, true]); assert.deepEqual(five.texts, files);
});

test('Change Signature on the row of a class changes the class, as with the caret on its name', async () => {
  const references = () => [...uses(TILL, till, 'Till', [0]), ...uses(SHOP, shop, 'Till')], add = pressing('refactor', { parameters: [{ from: -1, name: 'T', bound: 'Shop', value: 'Shop' }] }), engine = { 'workspace/symbol': [{ name: 'Shop', containerName: '', location: { uri: SHOP } }] }, row = app({ engine, places: { references }, answers: { [WINDOW]: add } });
  // The caret of the editor stands in a method: the row counts.
  row.caret('total(int', 2); await row.tools.runAt('signature', new Uri(TILL));
  const [window] = row.seen[WINDOW]; assert.deepEqual([window.title, window.items[0].code, window.items[1].rows], ['Change Class Signature', 'Till', []]);
  const after = { [TILL]: till.replace('class Till {', 'class Till<T extends Shop> {'), [SHOP]: shop.replace('Till till', 'Till<Shop> till') }; assert.deepEqual(row.texts, after);
  const caret = app({ engine, places: { references }, answers: { [WINDOW]: add } }); caret.caret('class Till', 8); await caret.run('signature'); assert.deepEqual(caret.texts, after); assert.deepEqual(caret.seen[HINT], []);
  // A row of a class that can't have type parameters, and one without a class.
  const COLOR = 'file:///p/Color.java', NOTE = 'file:///p/Note.java', none = app({ files: { [COLOR]: 'enum Color {\n    RED\n}\n', [NOTE]: '// later\n' } }); await none.tools.runAt('signature', new Uri(COLOR)); await none.tools.runAt('signature', new Uri(NOTE));
  assert.deepEqual(none.seen[WINDOW], []); assert.match(none.seen[HINT][0].message, /enum can't have/u); assert.match(none.seen[HINT][1].message, /no class in this file/u);
  const library = app({ places: { declaration: () => ({ uri: new Uri('jdt://contents/rt.jar/java.util/List.class'), text: 'package java.util;\npublic interface List<E> {}\n', offset: 37 }) } }); library.caret('Till {', 1); await library.run('signature'); assert.match(library.seen[HINT][0].message, /class belongs to a library/u); assert.deepEqual(library.seen[WINDOW], []);
});

const IN_WINDOWS = { 'rocketbrain.editor.refactoringOptions': 'dialog' };
test('In modal dialogs asks in windows at once, and writes the same', async () => {
  // The name of a variable, with the two options that stand beside it in the editor.
  for (const [change, want] of [[{ name: 'twice' }, 'int twice = first * 2;'], [{ name: 'twice', final: true }, 'final int twice = first * 2;'], [{ name: 'twice', final: true, isVar: true }, 'final var twice = first * 2;']]) {
    const one = app({ engine: introducing, settings: IN_WINDOWS, answers: { [POPUP]: 1, [WINDOW]: pressing('refactor', change) } }); one.select('first * 2'); await one.run('variable');
    assert.equal(one.seen[INPLACE].length, 0); assert.equal(one.seen[WINDOW][0].title, 'Introduce Variable'); assert.ok(one.texts[TILL].includes(want), one.texts[TILL]); assert.ok(one.texts[TILL].includes('int sum = twice;'));
    assert.deepEqual(one.store.get('rocketbrain.java.refactoring').variable, { final: change.final === true, isVar: change.isVar === true });
  }
  const away = app({ engine: introducing, settings: IN_WINDOWS, answers: { [POPUP]: 1, [WINDOW]: undefined } }); away.select('first * 2'); await away.run('variable'); assert.equal(away.texts[TILL], till);
  const files = { [TILL]: 'class Till {\n    int seats;\n    int two() { return seats; }\n}\n' }, rename = app({ files, settings: IN_WINDOWS, engine: { 'textDocument/rename': params => ({ changes: { [TILL]: files[TILL].replaceAll('seats', params.newName) } }) }, answers: { 'vscode.prepareRename': { placeholder: 'seats' }, [WINDOW]: pressing('refactor', { name: 'places' }) } });
  rename.caret('int seats', 6); await rename.run('rename'); assert.equal(rename.seen[INPLACE].length, 0); assert.equal(rename.seen[WINDOW][0].title, 'Rename'); assert.equal(rename.texts[TILL], files[TILL].replaceAll('seats', 'places'));
});

test('Rename in the editor leaves the caret where it is when the name is not to be selected', async () => {
  const files = { [TILL]: 'class Till {\n    int seats;\n    int two() { return seats; }\n}\n' };
  for (const [settings, wanted] of [[{}, undefined], [{ 'rocketbrain.editor.preselectRename': false }, true]]) {
    const one = app({ files, settings, engine: { 'textDocument/rename': params => ({ changes: { [TILL]: files[TILL].replaceAll('seats', params.newName) } }) }, answers: { 'vscode.prepareRename': { placeholder: 'seats' }, [INPLACE]: { action: 'cancel' } } });
    one.caret('int seats', 6); await one.run('rename'); assert.equal(one.seen[INPLACE][0].keepsCaret, wanted);
  }
});

test('without its dialog Inline Variable takes every usage', async () => {
  const whole = till.replace('        int sum = first * 2;\n', '').replace('return sum + first * 2 + sum;', 'return first * 2 + first * 2 + first * 2;');
  const engine = { 'textDocument/codeAction': [{ kind: 'refactor.inline', title: 'Inline local variable', data: 1 }], 'codeAction/resolve': () => ({ edit: { documentChanges: [{ textDocument: { uri: TILL }, edits: [{ range: { start: { line: 0, character: 0 }, end: pointAt(till, till.length) }, newText: whole }] }] } }) };
  const one = app({ engine, settings: { 'rocketbrain.editor.inlineDialogForLocals': false }, places: { references: () => uses(TILL, till, 'sum'), declaration: text => ({ uri: new Uri(TILL), text, offset: text.indexOf('sum =') }) } });
  one.caret('return sum', 8); await one.run('inline'); assert.equal(one.seen[POPUP].length, 0); assert.equal(one.texts[TILL], whole);
});
