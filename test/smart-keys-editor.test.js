'use strict';

// The smart keys in an editor (desktop/workbench/rocketbrainSmartKeys.ts, docs/desktop-04860-smart-keys.md), on a small stand-in for the
// editor of Code OSS: its text, its selections and what it does with a key by itself. The second half types into the editor of Code OSS
// itself (test/helpers/typing-editor.js): ROCKETBRAIN_CODEOSS_SOURCE names a checkout of the pinned sources.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { loadTyping, openTyping } = require('./helpers/typing-editor');

const contents = `export class Range { constructor(a, b, c, d) { const isTurned = a > c || a === c && b > d; Object.assign(this, isTurned ? { startLineNumber: c, startColumn: d, endLineNumber: a, endColumn: b } : { startLineNumber: a, startColumn: b, endLineNumber: c, endColumn: d }); } }
export class Selection extends Range { constructor(a, b, c, d) { super(a, b, c, d); this.positionLineNumber = c; this.positionColumn = d; } isEmpty() { return this.startLineNumber === this.endLineNumber && this.startColumn === this.endColumn; } getPosition() { return { lineNumber: this.positionLineNumber, column: this.positionColumn }; } getStartPosition() { return { lineNumber: this.startLineNumber, column: this.startColumn }; } }
export const EndOfLinePreference = { TextDefined: 0, LF: 1 };`;
const codeOss = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' })); } };
const loaded = (async () => { const module = { exports: {} }, entry = "export * from './rocketbrainSmartKeys'; export { Range, Selection } from '../../editor/common/core/range.js';"; Function('module', 'exports', (await esbuild.build({ stdin: { contents: entry, resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, format: 'cjs', logLevel: 'silent' })).outputFiles[0].text)(module, module.exports); return module.exports; })();

/** An editor whose text holds the caret at |, or a selection between two of them. moved: what the editor itself puts in front of a typed } that begins its line. */
async function open(marked, { language = 'java', settings = {}, dialect = 'sqlite', eol = '\n', tabs = false, moved, run } = {}) {
  const { connectSmartKeys, Range, Selection } = await loaded, commands = new Map(), native = [], marks = [marked.indexOf('|'), marked.lastIndexOf('|') - (marked.split('|').length > 2 ? 1 : 0)];
  let text = marked.replaceAll('|', ''), typed, willType, closed = []; const forced = [];
  const placeOf = at => { const before = text.slice(0, at); return { lineNumber: before.split('\n').length, column: at - before.lastIndexOf('\n') }; }, offsetOf = ({ lineNumber, column }) => text.split('\n').slice(0, lineNumber - 1).reduce((sum, line) => sum + line.length + 1, 0) + column - 1;
  const from = range => offsetOf({ lineNumber: range.startLineNumber, column: range.startColumn }), to = range => offsetOf({ lineNumber: range.endLineNumber, column: range.endColumn }), selectionOf = (a, b = a) => { const [x, y] = [placeOf(a), placeOf(b)]; return new Selection(x.lineNumber, x.column, y.lineNumber, y.column); };
  let selections = [selectionOf(...marks)];
  const written = (value, preference) => preference === 1 ? value : value.replaceAll('\n', eol);
  const model = { getLanguageId: () => language, getValueLength: () => text.length, getValue: preference => written(text, preference), getValueInRange: (range, preference) => written(text.slice(from(range), to(range)), preference), getOptions: () => ({ indentSize: 4, tabSize: 4, insertSpaces: !tabs }), getLineContent: line => text.split('\n')[line - 1], getLineMaxColumn: line => text.split('\n')[line - 1].length + 1, popStackElement() { forced.push('one step'); } };
  const editor = { getModel: () => model, getSelections: () => selections, getSelection: () => selections[0], getPosition: () => selections[0].getPosition(), setPosition: at => { selections = [new Selection(at.lineNumber, at.column, at.lineNumber, at.column)]; }, setSelections: list => { selections = list; }, pushUndoStop() {}, revealPosition() {}, hasTextFocus: () => true,
    executeCommand(_, command) { let made; command.getEditOperations(model, { addEditOperation: (range, next, isForced) => { made = { range, text: next, forceMoveMarkers: isForced }; } }); forced.push('command'); this.executeEdits(_, [made], [command.computeCursorState(model, {})]); },
    executeEdits(_, [{ range, text: next }], after) { const at = from(range); text = text.slice(0, at) + next + text.slice(to(range)); selections = after ?? [selectionOf(at + next.length)]; },
    trigger(_, id, payload) { native.push(id); if (id === 'type') { const at = from(selections[0]); text = text.slice(0, at) + payload.text + text.slice(to(selections[0])); selections = [selectionOf(at + payload.text.length)]; } },
    _getViewModel: () => ({ getCursorAutoClosedCharacters: () => closed }), onWillType: run => { willType = run; return { dispose() {} }; }, onDidType: run => { typed = run; return { dispose() {} }; }, onDidDispose: () => ({ dispose() {} }) };
  connectSmartKeys({ editors: { listCodeEditors: () => [editor], onCodeEditorAdd: () => ({ dispose() {} }) }, active: () => editor, run, setting: key => settings[key.replace('rocketbrain.editor.smartKeys.', '')], context: () => dialect, on: (id, _, run) => commands.set(id.split('.').at(-1), run), keep() {} });
  const shown = () => { const [a, b] = [from(selections[0]), to(selections[0])]; return a === b ? `${text.slice(0, a)}|${text.slice(a)}` : `${text.slice(0, a)}«${text.slice(a, b)}»${text.slice(b)}`; };
  return { native, forced, shown, close: (...ranges) => { closed = ranges.map(range => new Range(...range)); }, press(id) { commands.get(id)(); return shown(); }, type(sign) { const [a, b] = [from(selections[0]), to(selections[0])], start = moved !== undefined && !text.slice(text.lastIndexOf('\n', a - 1) + 1, a).trim() ? text.lastIndexOf('\n', a - 1) + 1 : a, front = start < a ? moved : ''; willType(sign); if (a === b) { text = text.slice(0, start) + front + sign + text.slice(a); selections = [selectionOf(start + front.length + 1)]; } else { text = `${text.slice(0, a)}{${text.slice(a, b)}}${text.slice(b)}`; selections = [selectionOf(a + 1, b + 1)]; } typed(sign); return shown(); } };
}

test('Enter follows the rules, or is the editor’s own', async () => {
  const java = await open('class A {|'); assert.equal(java.press('enter'), 'class A {\n    |\n}'); assert.deepEqual(java.native, []);
  const plain = await open('int a = 1;\n|'); plain.press('enter'); assert.deepEqual(plain.native, ['type'], 'an empty line');
  const other = await open('a {|', { language: 'plaintext' }); assert.equal(other.press('enter'), 'a {\n|');
  assert.equal(await (await open("select 'one| two'", { language: 'sql' })).press('enter'), "select 'one' ||\n       '| two'"); assert.equal(await (await open("select 'one| two'", { language: 'sql', dialect: 'mysql' })).press('enter'), "select 'one\n|two'");
  assert.equal((await open('class A {\n    int |abc| b;\n}')).press('enter'), 'class A {\n    int \n            |b;\n}', 'the selection goes first');
  assert.equal((await open('class A {|', { settings: { enterPairBrace: false } })).press('enter'), 'class A {\n    |'); const off = await open('class A {|', { settings: { enterSmartIndent: false } }); off.press('enter'); assert.deepEqual(off.native, ['type']);
});

test('the lines of a file with tabs begin with tabs, and those of Windows keep their ends', async () => {
  assert.equal((await open('class A {\n\tvoid go() {|\n}', { tabs: true })).press('enter'), 'class A {\n\tvoid go() {\n\t\t|\n\t}\n}'); assert.equal((await open('class A {\n\tString s = "one| two";\n}', { tabs: true })).press('enter'), 'class A {\n\tString s = "one" +\n\t\t\t"| two";\n}');
  assert.equal((await open('class A {\n    int a = 1;\n    void go() {|\n}', { eol: '\r\n' })).press('enter'), 'class A {\n    int a = 1;\n    void go() {\n        |\n    }\n}');
});

test('Split Line does the same and returns the caret', async () => {
  assert.equal((await open('class A {\n    String s = "one| two";\n}')).press('splitLine'), 'class A {\n    String s = "one|" +\n            " two";\n}'); assert.equal((await open('one| two', { language: 'plaintext' })).press('splitLine'), 'one|\n two');
});

test('Backspace, Tab and End', async () => {
  assert.equal((await open('class A {\n            |int a;\n}')).press('backspace'), 'class A {\n    |int a;\n}'); assert.equal((await open('class A {\n    |int a;\n}')).press('backspace'), 'class A {|int a;\n}');
  assert.equal((await open('class A {\n            |int a;\n}', { settings: { unindentOnBackspace: 'disabled' } })).press('backspace'), 'class A {\n           |int a;\n}'); const near = await open('class A {\n            |int a;\n}', { settings: { unindentOnBackspace: 'nearest' } }); near.press('backspace'); assert.deepEqual(near.native, ['deleteLeft']);
  const tab = await open('run(|);'); tab.close([1, 5, 1, 6]); assert.equal(tab.press('tab'), 'run()|;'); tab.press('tab'); assert.deepEqual(tab.native, ['tab']); const off = await open('run(|);', { settings: { tabOutOfBrackets: false } }); off.close([1, 5, 1, 6]); off.press('tab'); assert.deepEqual(off.native, ['tab']);
  assert.equal((await open('class A {\n|\n}')).press('end'), 'class A {\n    |\n}'); assert.equal((await open('select id,\n|\nfrom a', { language: 'sql' })).press('end'), 'select id,\n    |\nfrom a'); const line = await open('int| a;'); line.press('end'); assert.deepEqual(line.native, ['cursorEnd']);
});

test('Tab uses only complete SQL postfix keys, with ordinary Tab on a declined edit', async () => {
  for (const [text, language, accepted, command] of [
    ['select crate.from|', 'sql', true, 'sql'], ["select 'text'.cast|", 'sql', true, 'sql'],
    ['select "two words".afrom|', 'sql', true, 'sql'], ['select count(*).cast|', 'sql', true, 'sql'],
    ['select crate.join|', 'sql', false, 'sql'], ['select crate.cfrom|', 'sql', true, 'sql'],
    ['crate.from|', 'sql', false, 'sql'], ['select c.id|', 'sql'], ['select crate.fr|', 'sql'],
    ['select crate.|from|', 'sql'], ['value.sout|', 'java', true, 'java'], ['a.from|', 'plaintext']
  ]) {
    const calls = [], page = await open(text, { language, run: async id => { calls.push(id); return accepted; } });
    page.press('tab'); await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, command ? [`rocketbrain.${command}.postfix.expand`] : [], text);
    assert.deepEqual(page.native, accepted ? [] : ['tab'], text);
  }
});

test('the typed signs of Java', async () => {
  assert.equal((await open('class A {\n    int[] a = |;\n}')).type('{'), 'class A {\n    int[] a = {|};\n}'); assert.equal((await open('if (a) |')).type('{'), 'if (a) {|'); assert.equal((await open('List|')).type('<'), 'List<|>'); assert.equal((await open('run(a|)')).type(';'), 'run(a);|');
  assert.equal((await open('class A {\n    |go();|\n}')).type('{'), 'class A {\n    {\n        «go();»\n    }\n}'); assert.equal((await open('int a = |1 + 2|;')).type('{'), 'int a = {«1 + 2»};');
  assert.equal((await open('List|', { settings: { 'editor.autoClosingBrackets': 'never' } })).type('<'), 'List<|'); assert.equal((await open('List|', { language: 'sql' })).type('<'), 'List<|');
  assert.equal((await open('name|;')).type('"'), 'name"|";'); assert.equal((await open('select id|;', { language: 'sql' })).type("'"), "select id'|';"); assert.equal((await open('name|;', { settings: { 'editor.autoClosingQuotes': 'never' } })).type('"'), 'name"|;');
});

test('closing a JavaDoc tag is independent of generic angle brackets', async () => {
  const marked = '/** <b| */';
  assert.equal((await open(marked, { settings: { javadocClosingTag: false } })).type('>'), '/** <b>| */');
  assert.equal((await open(marked, { settings: { 'editor.autoClosingBrackets': 'never' } })).type('>'), '/** <b>|</b> */');
  assert.equal((await open(marked, { language: 'sql' })).type('>'), '/** <b>| */');
  assert.equal((await open('List<T|>', { settings: { javadocClosingTag: false } })).type('>'), 'List<T>|');
  assert.equal((await open('List<T|>', { settings: { 'editor.autoClosingBrackets': 'never' } })).type('>'), 'List<T>|>');
});

test('an extension is told of the caret between the signs', async () => {
  // executeEdits told the extension host of a caret behind both signs and never of the right one (seen in the installed 0.486.0 and 0.487.0).
  const pair = await open('int[] a = |;'); pair.type('{'); assert.deepEqual(pair.forced, ['command']);
});

test('a typed } that goes over another one leaves its line where it was', async () => {
  const method = (...lines) => ['class A {', '    void a() {', ...lines, '    }', '}'].join('\n');
  for (const [text, options] of [[method('        go(() -> {', '            b();', '        |});'), { moved: '    ' }], [method('        int[] b = {', '                1', '        |};'), { moved: '    ', eol: '\r\n' }], ['class A {\n\tvoid a() {\n\t\tgo(() -> {\n\t\t\tb();\n\t\t|});\n\t}\n}', { moved: '\t', tabs: true }], [method('        if (b) {', '        |}'), { moved: '        ' }], ['class A {\n    int[] a = {1|};\n}', {}]]) {
    const page = await open(text, options); assert.equal(page.type('}'), text.replace('|}', '}|')); assert.deepEqual(page.forced, ['one step', 'command']);
  }
});

// ---- the editor itself

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let typing; const typingIn = async (marked, options) => openTyping(await (typing ??= loadTyping(checkout)), marked, options);

test('JavaDoc in the pinned editor places typed text between the tags', real, async () => {
  const page = await typingIn('/**\n * |\n */\nclass A {}');
  assert.equal(page.type('<b>bold'), '/**\n * <b>bold|</b>\n */\nclass A {}');
  assert.equal((await typingIn('/// |')).type('<pre>'), '/// <pre>|</pre>');
});

test('typed as a whole, a literal that ends in another kind of quote gets no quote too many', real, async () => {
  for (const code of ['char c = \'"\';', 'String s = "say \'x\'";', 'String s = "it\'s";', 'String s = "a\\"";', 'String s = "name = \'" + name + "\'";', 'String s = "\'";', 'String s = "`t`";', 'int at = name.indexOf(\'"\');', 'String s = "";', 'char c = \'x\';', 'char c = \'\\\\\';', 'use("C:\\\\", \'\\\\\', "\\\\\\"");']) assert.equal((await typingIn('class A {\n    |\n}')).type(code), `class A {\n    ${code}|\n}`, code);
  for (const code of ["select '\"'", "select 'say \"x\"'", 'select "it\'s \'"', "select 1 from a where b = '\"'", "select '\"';", "select 'it''s'", "select 'a\\\\', \"b\\\\\""]) assert.equal((await typingIn('|', { language: 'sql' })).type(code), `${code}|`, code);
  // Behind a literal that is finished another one begins, and gets its partner.
  assert.equal((await typingIn('String s = "a"|;')).type("'"), 'String s = "a"\'|\';'); assert.equal((await typingIn("select 'a'|", { language: 'sql' })).type('"'), "select 'a'\"|\"");
});

test('a typed } goes over the one that is there, and what stands behind it moves nothing', real, async () => {
  const method = (...lines) => ['class A {', '    void a() {', ...lines, '    }', '}'].join('\n'), body = '            b();';
  const scenes = [['        go(() -> {', body, '        |});'], ['        Runnable r = () -> {', body, '        |};'], ['        Runnable r = new Runnable() {', '            public void run() {}', '        |};'], ['        int[] b = {', '                1', '        |};'], ['        do {', body, '        |} while (c);'], ['        if (c) {', body, '        |} // end'],
    ['        new Thread(() -> {', body, '        |}).start();'], ['        all.stream()', '                .map(x -> {', '                    return x;', '                |});'], ['        int[][] b = {', '                {', '                        1', '                |},', '        };'], ['        if (c', '                && d) {', body, '        |}'], ['        if (c', '                && d) {', body, '        |} // end'],
    ['        if (c) {', body, '        |}'], ['        if (c) {', body, '        |} else {', body, '        }'], ['        try {', body, '        |} catch (E e) {', body, '        }'], ['        int[] b = {', '                1', '        |}'], ['        go(1, () -> {|});']].map(lines => method(...lines));
  scenes.push('class A {\n    void a(int b,\n             int c) {\n        b();\n    |}\n}', 'class A {\n    void a(int b,\n             int c) {\n        b();\n    |} // end\n}', 'class A\n        extends B {\n    int c;\n|}');
  for (const text of scenes) {
    const page = await typingIn(text); assert.equal(page.type('}'), text.replace('|}', '}|')); assert.deepEqual(page.ran, [], 'nothing was closed');
    // One step back never shows the second brace, which nobody saw.
    assert.equal(page.undo().replace('|', ''), text.replace('|', ''));
  }
  const tabs = method('        go(() -> {', body, '        |});').replaceAll('    ', '\t'); assert.equal((await typingIn(tabs, { tabs: true })).type('}'), tabs.replace('|}', '}|')); assert.equal((await typingIn(tabs, { tabs: true })).type('});'), tabs.replace('|});', '});|'));
  // A line that stands elsewhere stays there as well: the brace was there, and only the caret goes on.
  const odd = method('        go(() -> {', body, '      |});'); assert.equal((await typingIn(odd)).type('}'), odd.replace('|}', '}|'));
});

test('a typed } that closes a block goes under its head in one step with the sign', real, async () => {
  const open = 'class A {\n    void a(int b,\n             int c) {\n        b();\n        |\n}', page = await typingIn(open); assert.equal(page.type('}'), open.replace('        |', '    }|')); assert.deepEqual(page.ran, ['rocketbrain.java.reformatClosedBlock']);
  assert.equal(page.undo(), open);
});
