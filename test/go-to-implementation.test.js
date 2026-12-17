'use strict';

// Implementation(s) (Ctrl+Alt+B): the only one opens, more are listed, and none is said at the caret.

const assert = require('node:assert/strict');
const test = require('node:test');
const { COMMAND, registerGoToImplementation } = require('../src/java/go-to-implementation');
const { offsetAt, pointAt } = require('../src/java/usage-target');

const CHOOSE = 'rocketbrain.desktop.targets.choose', HINT = 'rocketbrain.desktop.refactoring.hint', FIND = 'rocketbrain.desktop.findUsagesWindow';
const FILE = 'file:///d%3A/shop/src/Form.java', LIBRARY = 'jdt://contents/java.base/java.util/Stack.class?x';
const FORMS = `package shop;

public interface Form {
    double area(double scale, boolean isRound);
}

class Disc implements Form {
    public double area(double scale, boolean isRound) { return scale; }
}

enum Box implements Form {
    ONE;
    public double area(double scale, boolean isRound) { return new Disc().area(scale, isRound); }
}
`;
class Position { constructor(line, character) { this.line = line; this.character = character; } isEqual(other) { return other.line === this.line && other.character === this.character; } }
class Range { constructor(start, end) { assert.ok(start instanceof Position && end instanceof Position, 'the editor takes only its own positions'); Object.assign(this, { start, end }); } }

/** answers: the places the engine finds. choose: what is chosen in the list. */
function harness(answers, { at = FORMS.indexOf('area('), choose, missing = [], declared = 'area(' } = {}) {
  const calls = [], shown = [], messages = [], texts = { [FILE]: FORMS, [LIBRARY]: 'package java.util;\npublic class Stack { }\n' }; let command;
  const uriOf = value => { const url = new URL(value); return { scheme: url.protocol.slice(0, -1), authority: url.host, path: decodeURIComponent(url.pathname), query: url.search.slice(1), fragment: '', fsPath: decodeURIComponent(url.pathname).slice(1).replaceAll('/', '\\'), toString: () => value }; };
  const documentOf = value => ({ uri: uriOf(value), languageId: 'java', version: 1, isClosed: false, getText: () => texts[value], offsetAt: point => { assert.ok(point instanceof Position, 'the editor takes only its own positions'); return offsetAt(texts[value], point); } });
  const place = (value, word, from = 0) => { const start = texts[value].indexOf(word, from); return { uri: value, range: { start: pointAt(texts[value], start), end: pointAt(texts[value], start + word.length) } }; };
  const { line, character } = pointAt(FORMS, at), editor = { document: documentOf(FILE), selection: { active: new Position(line, character) } };
  const vscode = {
    Uri: { parse: uriOf }, Position, Range, CancellationTokenSource: class { token = {}; cancel() {} dispose() {} },
    workspace: { isTrusted: true, getWorkspaceFolder: uri => uri.scheme === 'file' ? { uri: uriOf('file:///d%3A/shop'), name: 'shop' } : undefined, openTextDocument: async uri => documentOf(String(uri)) },
    window: { activeTextEditor: editor, showErrorMessage: message => { messages.push(message); }, showTextDocument: async (document, { selection }) => { shown.push([document.uri.toString(), selection.start.line + 1, selection.start.character + 1]); } },
    commands: { registerCommand: (id, run) => { assert.equal(id, COMMAND); command = run; return { dispose: () => { command = undefined; } }; },
      executeCommand: async (id, value) => { if (id === 'rocketbrain.project.findModules') return [{ name: 'shop-app', folder: 'd:\\shop' }]; if (missing.includes(id)) throw Error(`command '${id}' not found`); calls.push([id, value]); return id === CHOOSE ? choose : undefined; } },
  };
  const java = { navigationLocations: async (kind, params) => { assert.deepEqual(params, { textDocument: { uri: FILE }, position: { line, character } }); if (kind === 'declaration') return place(FILE, declared); assert.equal(kind, 'implementation'); return answers(place); } };
  const registration = registerGoToImplementation(vscode, { java }); return { vscode, editor, calls, shown, messages, registration, run: () => command?.() };
}
const both = place => [place(FILE, 'area(', FORMS.indexOf('class Disc')), place(FILE, 'area(', FORMS.indexOf('enum Box'))], asked = rows => rows.map(row => row.label);

test('the only implementation opens at once, also in a library', async () => {
  let fixture = harness(place => place(FILE, 'Disc')); assert.deepEqual(await fixture.run(), { status: 'opened', count: 1 }); assert.deepEqual([fixture.shown, fixture.calls], [[[FILE, 7, 7]], []]);
  fixture = harness(place => [place(LIBRARY, 'Stack')]); await fixture.run(); assert.deepEqual(fixture.shown, [[LIBRARY, 2, 14]]);
});

test('several are listed under the method or the type, and the chosen one opens', async () => {
  let fixture = harness(both, { choose: { row: 0 } }); assert.deepEqual(await fixture.run(), { status: 'opened', count: 2 });
  assert.deepEqual(fixture.calls, [[CHOOSE, { title: 'Choose Implementation of Form.area(double, boolean) (2 found)', rows: [{ label: 'Box', detail: '(shop)', where: 'shop-app', icon: 'symbol-enum' }, { label: 'Disc', detail: '(shop)', where: 'shop-app', icon: 'symbol-class' }] }]], 'in the order of their names'); assert.deepEqual(fixture.shown, [[FILE, 13, 19]]);
  fixture = harness(place => [place(FILE, 'Disc'), place(LIBRARY, 'Stack')], { at: FORMS.indexOf('Form {') }); assert.deepEqual(await fixture.run(), { status: 'dismissed' });
  assert.equal(fixture.calls[0][1].title, 'Choose Implementation of Form (2 found)'); assert.deepEqual(fixture.calls[0][1].rows[1], { label: 'Stack', detail: '(java.util)', where: '< JDK >', icon: 'symbol-class', isLibrary: true }); assert.deepEqual(fixture.shown, []);
  // Where the method is called its declaration says the same.
  fixture = harness(both, { at: FORMS.indexOf('area(scale') }); await fixture.run(); assert.equal(fixture.calls[0][1].title, 'Choose Implementation of Form.area(double, boolean) (2 found)');
});

test('a declaration with a body is one of them, but not where the caret is on it', async () => {
  const all = place => [...both(place), place(FILE, 'area(')];
  let fixture = harness(all); await fixture.run(); assert.deepEqual(asked(fixture.calls[0][1].rows), ['Box', 'Disc']);
  fixture = harness(all, { at: FORMS.indexOf('area(scale') }); await fixture.run(); assert.deepEqual(asked(fixture.calls[0][1].rows), ['Box', 'Disc', 'Form']);
  fixture = harness(place => [place(FILE, 'area('), place(FILE, 'area(', FORMS.indexOf('class Disc'))]); assert.deepEqual(await fixture.run(), { status: 'opened', count: 1 }); assert.deepEqual(fixture.shown, [[FILE, 8, 19]]);
});

test('the button of the list puts them into the Find tool window', async () => {
  const fixture = harness(both, { choose: { find: true } }); assert.deepEqual(await fixture.run(), { status: 'listed', count: 2 }); const [id, tab] = fixture.calls.at(-1);
  assert.equal(id, FIND); assert.equal(tab.title, 'Implementations of Form.area(double, boolean)'); assert.equal(tab.heading, 'Implementations (2)'); assert.deepEqual(tab.places.map(({ line, column, endColumn }) => [line, column, endColumn]), [[13, 19, 24], [8, 19, 24]]);
});

test('none is said at the caret, a failure in a message', async () => {
  let fixture = harness(() => null); assert.deepEqual(await fixture.run(), { status: 'none' }); assert.deepEqual(fixture.calls, [[HINT, { message: 'No implementations found' }]]);
  fixture = harness(() => { throw Error('no engine'); }); assert.deepEqual(await fixture.run(), { status: 'error' }); assert.deepEqual(fixture.messages, ['Implementation(s): no engine']);
  fixture = harness(both, { missing: [CHOOSE] }); assert.deepEqual(await fixture.run(), { status: 'native' }); assert.deepEqual(fixture.calls, [['editor.action.goToImplementation', undefined]]);
});

test('nothing happens elsewhere or after a move', async () => {
  let fixture = harness(both); fixture.vscode.workspace.isTrusted = false; assert.deepEqual(await fixture.run(), { status: 'unavailable' });
  fixture = harness(both); const pending = fixture.run(); fixture.editor.selection.active = new Position(0, 0); assert.deepEqual(await pending, { status: 'stale' }); assert.deepEqual(fixture.calls, []);
  fixture.registration.dispose(); assert.equal(fixture.run(), undefined);
});
