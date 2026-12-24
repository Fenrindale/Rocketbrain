'use strict';

// The semicolon that the Java engine needs behind an anonymous class, and that nobody typed, is in no step of undo: whatever keys come while the
// class gets its methods, no Ctrl+Z shows it. The list, the text with its steps of undo, the command of the window and the extension are the
// real ones; the engine, and what lies between the window and the extension, are played here.

const assert = require('node:assert/strict');
const test = require('node:test');
const { registerAnonymousClass } = require('../src/java/anonymous-class');
const { jdtCommand, runOriginalCompletionCommand } = require('../src/java/jdt-completion-acceptance');
const helper = require('./helpers/java-engine-list');
const { heldClock, loadList, smallPage } = require('./helpers/suggest-list-page');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let made; const sources = () => made ??= (async () => { const frame = smallPage(); return { frame, list: await loadList(checkout, true) }; })();
const later = time => new Promise(done => { setTimeout(done, time); }), { Position, Range, SnippetString, CompletionItem, CompletionItemKind, TextEdit } = helper.vscode;
class Selection extends Range { constructor(anchor, active) { super(anchor, active); Object.assign(this, { anchor, active, isEmpty: anchor.line === active.line && anchor.character === active.character }); } }

const START = 'package demo;\n\nclass Lamp {\n    void glow() {\n        |\n        int below = 1;\n        int last = 2;\n    }\n}\n', IMPORT = 'import java.util.Comparator;\n\n';
/** The row of the engine for the interface that is expected, with the import that it tells of later. */
const rows = (text, position) => {
  const line = text.split('\n')[position.line].slice(0, position.character), typed = /\bnew (\w+)$/u.exec(line)?.[1]; if (!typed || !'Comparator'.startsWith(typed)) return []; const range = { inserting: new Range(new Position(position.line, position.character - typed.length), position), replacing: new Range(new Position(position.line, position.character - typed.length), position) };
  return [Object.assign(new CompletionItem({ label: 'Comparator', description: 'java.util' }, CompletionItemKind.Interface), { detail: 'java.util.Comparator', sortText: '999998684', filterText: 'Comparator', insertText: new SnippetString('Comparator<String>() {\n\t${0}\n};'), range, command: { title: '', command: 'java.completion.onDidSelect', arguments: ['1', '0'] } })];
};

/**
 * `new Compar` and Enter in a method that goes on below it. keys: what is pressed afterwards, as [time behind Enter, key, options]. asking: how
 * long the engine takes for each of its answers, telling: for the import of the row. isKnown: the import stands there from the beginning.
 */
async function completed(keys = [], { asking = 40, telling = 120, isKnown = false, start = START, hasWindow = true } = {}) {
  const { frame, list } = await sources(), clock = heldClock(), seen = [];
  try {
    const provider = helper.engineProvider({ rows, telling, edits: (_, text) => text.includes(IMPORT) ? undefined : [TextEdit.insert(new Position(2, 0), IMPORT)] }), commands = new Map();
    const page = helper.javaEditor(list, frame, isKnown ? start.replace('class Lamp', `${IMPORT}class Lamp`) : start, [provider], clock.tick, { editorOptions: { tabSize: 4 } }), { model, editor: window } = page, uri = model.uri.toString();
    list.connectCompletionKeys({ editors: { listCodeEditors: () => [window], onCodeEditorAdd: () => ({ dispose() {} }) }, setting: () => undefined, keep() {}, active: () => window, on: (id, _title, run) => { if (hasWindow || id !== 'rocketbrain.desktop.unseenText') commands.set(id, run); } });
    // The text as the extension has it. Everything between the two sides takes its time.
    const at = position => ({ lineNumber: position.line + 1, column: position.character + 1 }), from = ({ lineNumber, column }) => new Position(lineNumber - 1, column - 1), placed = range => new list.Selection(at(range.start).lineNumber, at(range.start).column, at(range.end).lineNumber, at(range.end).column);
    const document = { languageId: 'java', uri: { fsPath: '', toString: () => uri }, isClosed: false, eol: 1, get version() { return model.getVersionId(); }, getText: () => model.getValue(), positionAt: offset => from(model.getPositionAt(offset)), offsetAt: position => model.getOffsetAt(at(position)) };
    const editor = { document, options: { tabSize: 4, insertSpaces: true }, get selection() { const own = window.getSelection(); return new Selection(from(own.getSelectionStart()), from(own.getPosition())); }, set selection(value) { window.setSelection(placed(value)); }, get selections() { return [this.selection]; },
      async edit(change, { undoStopBefore = true, undoStopAfter = true } = {}) { const { version } = document, edits = []; change({ replace: (range, text) => { edits.push({ range: placed(range), text, forceMoveMarkers: true }); } }); await later(4); if (version !== document.version) return false; if (undoStopBefore) window.pushUndoStop(); window.executeEdits('MainThreadTextEditor', edits); if (undoStopAfter) window.pushUndoStop(); return true; } };
    const vscode = { ...helper.vscode, env: { appName: hasWindow ? 'Rocketbrain' : 'another editor' }, Selection, EndOfLine: { LF: 1, CRLF: 2 }, Uri: { parse: value => ({ toString: () => String(value) }) }, window: { activeTextEditor: editor }, commands: { registerCommand: (id, run) => { commands.set(id, run); return { dispose() {} }; }, async executeCommand(id, ...given) { await later(4); if (!commands.has(id)) throw Error(`command '${id}' not found`); return commands.get(id)(...given); } } };
    const engine = { async request(method, params) {
      // It answers for the text that it had when it was asked. Without the semicolon it sees no class there.
      const text = model.getValue(), { line, character } = (params.context?.range ?? params.range).start, offset = model.getOffsetAt({ lineNumber: line + 1, column: character + 1 }), isSeen = /^\s*\};/u.test(text.slice(offset)); seen.push([method, isSeen]); await later(asking);
      const methods = ['clone', 'equals', 'toString'].map(name => ({ name, parameters: [], unimplemented: false, declaringClass: 'java.lang.Object' })); if (text.includes(IMPORT)) methods.push({ name: 'compare', parameters: ['T', 'T'], unimplemented: true, declaringClass: 'java.util.Comparator<java.lang.String>' });
      if (method === 'java/listOverridableMethods') return isSeen ? { type: 'demo.Lamp$1', methods } : { type: 'demo.Lamp', methods: [] }; assert.equal(method, 'java/addOverridableMethods'); assert.ok(isSeen);
      const brace = from(model.getPositionAt(text.lastIndexOf('{', offset) + 1)); return { changes: { [uri]: [{ range: { start: brace, end: brace }, newText: '\n\t@Override\n\tpublic int compare(String o1, String o2) {\n\t\treturn 0;\n\t}\n' }] } };
    } };
    registerAnonymousClass(vscode, { java: { projectFiles: engine } }); commands.set('java.completion.onDidSelect', () => {}); commands.set(jdtCommand, original => runOriginalCompletionCommand(vscode, original));
    for (const sign of 'Comparator<String> c = new Compar') { page.type(sign); await page.pass(60); } await page.pass(400); assert.deepEqual([page.state(), page.rows().length], ['open', 1]); const typed = model.getValue();
    page.accept(); const run = page.ran.map(([, name]) => provider.commands.get(name)).map(command => vscode.commands.executeCommand(command.command, ...command.arguments)); assert.equal(run.length, 1); let time = 0, isStray = false; const watch = async span => { for (; span > 0; span -= 5) { await page.pass(5); isStray ||= /\};/u.test(model.getValue()); } };
    for (const [when, key, how] of keys) { await watch(when - time); time = when; page.press(key, how && { ...how, does: how.does && (() => how.does(page)) }); } await watch(7000); await Promise.all(run);
    const text = model.getValue(), caret = document.offsetAt(editor.selection.active), undone = []; while (page.steps.length) { page.undo(); await page.pass(20); undone.push(model.getValue()); } return { text, caret, undone, typed, seen, isStray, page };
  } finally { clock.release(); }
}

const FILLED = ['            @Override', '            public int compare(String o1, String o2) {', '                return 0;', '            }', '        }'].join('\n');
/** The methods came, and neither the text nor a step of undo has a semicolon that was not typed. The last step gives the text of before. */
function isClean({ text, undone }, what) {
  assert.ok(text.includes(`Comparator<String> c = new Comparator<String>() {\n${FILLED}\n        int below = 1;`), `${what}: ${text}`); for (const [index, one] of undone.entries()) assert.doesNotMatch(one, /\};|Compar\w*;(?<!java\.util\.Comparator;)/u, `${what}, step ${index + 1}`);
  assert.equal(undone.at(-1), START.replace('|', ''), what);
}

test('no undo shows the semicolon for the engine, whenever the arrow keys are pressed', real, async () => {
  let stray = 0; for (const asking of [40, 120]) for (const telling of [20, 200]) for (const first of [undefined, 15, 30, 60, 100, 150, 200, 400]) {
    const done = await completed(first === undefined ? [] : [[first, 'ArrowDown'], [first + 30, 'ArrowDown']], { asking, telling }), what = `asking ${asking}, telling ${telling}, first key ${first}`; isClean(done, what); stray += Number(done.isStray);
    // One Ctrl+Z takes the methods back and leaves the class as the completion wrote it.
    assert.match(done.undone[0], /new Comparator<String>\(\) \{\n {12}\n {8}\}\n/u, what);
  }
  assert.ok(stray > 0, 'the engine did get its semicolon in between');
});

test('the semicolon goes also when the caret stands right behind it', real, async () => {
  for (const asking of [40, 120]) { const { text } = await completed([[30, 'ArrowDown'], [40, 'End'], [70, 'ArrowLeft'], [90, 'ArrowRight']], { asking }); assert.doesNotMatch(text, /\};/u, `${asking}`); }
});

test('an import that comes late does not bring it into the history either', real, async () => {
  // The import ends the step of undo by itself, also without a key. The class without its import is asked for again and again until then.
  for (const telling of [900, 1500]) for (const first of [undefined, 60, 300]) { const done = await completed(first === undefined ? [] : [[first, 'ArrowDown'], [first + 40, 'ArrowDown']], { telling }); isClean(done, `telling ${telling}, first key ${first}`); assert.ok(done.isStray); }
});

test('a Ctrl+Z, a typed letter and the way to another window take it away first', real, async () => {
  let there = 0; const seen = [], undo = page => { there += Number(/\};/u.test(page.text())); page.undo(); seen.push(page.text()); };
  for (const asking of [40, 120]) for (const when of [45, 60, 80, 100, 130, 200]) for (const keys of [[], [[20, 'ArrowDown']], [[20, 'ArrowDown'], [30, 'ArrowDown']]]) {
    const { text, undone } = await completed([...keys, [when, 'z', { ctrlKey: true, does: undo }]], { asking }); for (const one of [text, ...undone, ...seen.splice(0)]) assert.doesNotMatch(one, /\};|\w;\n {8}int below/u, `${asking} ${when} ${keys.length}: ${one}`);
    assert.equal(undone.at(-1) ?? text, START.replace('|', ''));
  }
  assert.equal(there, 0, 'the key takes it away before the editor hears of it');
  // What is typed below the class keeps its place in the history, and the class still gets its methods.
  for (const asking of [40, 120]) for (const when of [60, 100, 160]) {
    const typed = await completed([[20, 'ArrowDown'], [30, 'ArrowDown'], [when, '1', { does: page => page.type('1') }]], { asking }), isIn = text => /^ {8}(?:1int|i1nt|in1t|int1) below = 1;$/mu.test(text) || /1/u.test(text.replace('below = 1', '')); assert.ok(isIn(typed.text)); assert.match(typed.text, /public int compare/u);
    for (const one of [typed.text, ...typed.undone]) assert.doesNotMatch(one, /\};/u); assert.equal(typed.undone.at(-1), START.replace('|', ''), `${asking} ${when}`);
  }
  let before = 0; for (const when of [60, 100, 140, 180, 220]) {
    let left; const { text } = await completed([[20, 'ArrowDown'], [when, 'Shift', { does: page => { before += Number(/\};/u.test(page.text())); page.blur(); left = page.text(); } }]], { asking: 120 });
    assert.doesNotMatch(left, /\};/u, `${when}`); assert.match(text, /public int compare/u); assert.doesNotMatch(text, /\};/u);
  }
  assert.ok(before > 0, 'it stood there when the focus went');
});

test('a caret that has left the braces before the first answer stays where it is, and so do the letters', real, async () => {
  // The statement has its semicolon, so nothing is waited for: the engine sees the class at once.
  const start = START.replace('|', '|;'), down = [[10, 'ArrowDown'], [15, 'ArrowDown'], [18, 'End']], letters = 'int total = 0;', typing = from => [...letters].map((sign, index) => [from + index * 90, sign, { does: page => page.type(sign) }]);
  for (const hasWindow of [true, false]) for (const isKnown of [true, false]) for (const [asking, from] of [[20, 25], [20, 600], [70, 600], [120, 600]]) {
    const { text, caret } = await completed([...down, ...typing(from)], { asking, telling: 60, hasWindow, isKnown, start }), what = `asking ${asking}, letters from ${from}, ${isKnown}, ${hasWindow}`;
    assert.ok(text.includes(`new Comparator<String>() {\n${FILLED};\n        int below = 1;${letters}\n        int last = 2;`), `${what}: ${text}`); assert.ok(text.slice(0, caret).endsWith(letters), what);
  }
});

test('an engine that takes its time still gets to the methods between the letters that are typed below the class', real, async () => {
  const letters = 'int total = 0; go();';
  for (const gap of [220, 250]) {
    const { text, undone } = await completed([[60, 'ArrowDown'], [100, 'ArrowDown'], [130, 'End'], ...[...letters].map((sign, index) => [160 + index * gap, sign, { does: page => page.type(sign) }])], { asking: 70 });
    assert.ok(text.includes(`{\n${FILLED}\n        int below = 1;${letters}\n`), `${gap}: ${text}`); for (const one of [text, ...undone]) assert.doesNotMatch(one, /\};/u, `${gap}`);
  }
});

test('in another editor than the app it stays a change like any other, and is gone with the methods', real, async () => {
  const { text, undone, isStray } = await completed([], { hasWindow: false }); assert.ok(isStray); isClean({ text, undone }, 'without the command of the window');
});
