'use strict';

// The completion popup in an editor (desktop/workbench/rocketbrainCompletionKeys.ts, docs/desktop-04880-java-completion.md), on a small
// stand-in for the editor of Code OSS and its suggestions.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');

const contents = `export class Range { constructor(a, b, c, d) { Object.assign(this, { startLineNumber: a, startColumn: b, endLineNumber: c, endColumn: d }); } }
export class Selection extends Range { constructor(a, b, c, d) { super(a, b, c, d); this.positionLineNumber = c; this.positionColumn = d; } }`;
const codeOss = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' })); } };
const loaded = (async () => { const module = { exports: {} }; Function('module', 'exports', (await esbuild.build({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainCompletionKeys.ts')], bundle: true, write: false, format: 'cjs', logLevel: 'silent', plugins: [codeOss] })).outputFiles[0].text)(module, module.exports); return module.exports; })();
const event = () => { const runs = []; return [run => { runs.push(run); return { dispose() {} }; }, value => { for (const run of runs) run(value); }]; };
const METHOD = 0, FIELD = 3, CLASS = 5, PACKAGE = 8, KEYWORD = 17, SNIPPET = 28;

/** One line of an editor with the caret at |; an item writes its text with the caret at $ in place of the word before the caret. */
async function open(marked, { items = [], language = 'java', settings = {} } = {}) {
  const { connectCompletionKeys } = await loaded; let line = marked.replace('|', ''), at = marked.indexOf('|'), version = 1, state = 0, rows = items; const [onDidTrigger, trigger] = event(), [onDidSuggest, suggest] = event(), [onDidCancel, cancel] = event(), [onWillType, willType] = event(), [onDidType, didType] = event();
  const model = { getLanguageId: () => language, getVersionId: () => version, getLineContent: () => line, getValueInRange: () => line.slice(0, at) };
  const controller = { model: { get state() { return state; }, onDidTrigger, onDidSuggest, onDidCancel }, widget: { value: { getFocusedItem: () => state ? { item: { completion: rows[0] } } : undefined, isFrozen: () => false } },
    acceptSelectedSuggestion() { const start = /[\w$]*$/u.exec(line.slice(0, at)).index, [before, after = ''] = rows[0].text.split('$'); line = line.slice(0, start) + before + after + line.slice(at); at = start + before.length; version++; state = 0; cancel({ retrigger: false }); } };
  let closed = 0, command, page; const ran = [], commands = new Map(); controller.cancelSuggestWidget = () => { closed++; state = 0; };
  const editor = { trigger: (_, id, { text } = {}) => { if (id === 'type') { page.type(text); return; } ran.push('take'); controller.acceptSelectedSuggestion(); }, getContribution: () => controller, getModel: () => model, getPosition: () => ({ lineNumber: 1, column: at + 1 }), setSelection: range => { at = range.positionColumn - 1; }, getSelections: () => [{ isEmpty: () => true, positionLineNumber: 1, positionColumn: at + 1 }], executeEdits(_, [{ range, text }], carets) { line = line.slice(0, range.startColumn - 1) + text + line.slice(range.endColumn - 1); at = carets ? carets[0].positionColumn - 1 : at + text.length - (range.endColumn - range.startColumn); }, onWillType, onDidType, onDidDispose: () => ({ dispose() {} }) };
  connectCompletionKeys({ editors: { listCodeEditors: () => [editor], onCodeEditorAdd: () => ({ dispose() {} }) }, setting: key => settings[key], keep() {}, active: () => editor, on: (id, _, run) => { commands.set(id, run); if (id !== 'rocketbrain.desktop.chooseWithDot') command = [id, run]; }, run: id => { ran.push(id); } });
  const shown = () => `${line.slice(0, at)}|${line.slice(at)}`, wait = () => new Promise(done => setTimeout(done, 5));
  return page = { shown, dot() { commands.get('rocketbrain.desktop.chooseWithDot')(); return shown(); }, async freeze() { suggest({ completionModel: { items: rows }, isFrozen: true }); await wait(); return closed; }, async ask(auto = false, found = items, isAgain = false) { if (state) cancel({ retrigger: isAgain }); state = 1; trigger({ auto }); state = 3; rows = found; suggest({ completionModel: { items: found.map(item => ({ textLabel: item.text.replace(/\W.*$/u, ''), completion: item })) }, isFrozen: false }); await wait(); return shown(); }, async complete() { assert.equal(command[0], 'rocketbrain.desktop.completeWithSuggestion'); await command[1](); return ran; }, async narrow(found) { rows = found; suggest({ completionModel: { items: found }, isFrozen: false }); await wait(); return shown(); },
    type(sign) { willType(sign); const closing = { '(': ')', '[': ']' }[sign]; if (sign === ')' && line[at] === ')') at++; else { line = line.slice(0, at) + sign + (closing && !/\w/u.test(line[at] ?? '') ? closing : '') + line.slice(at); at++; } version++; didType(sign); return shown(); } };
}
const of = (kind, text) => ({ kind, text }), two = item => [item, of(METHOD, 'other()')];

test('Ctrl+Space writes the only item at once', async () => {
  const only = [of(METHOD, 'trim()')]; assert.equal(await (await open('name.tr|', { items: only })).ask(), 'name.trim()|'); assert.equal(await (await open('select la|', { items: [of(FIELD, 'label')], language: 'sql' })).ask(), 'select label|');
  assert.equal(await (await open('name.tr|', { items: only })).ask(true), 'name.tr|', 'a list that came by itself waits'); assert.equal(await (await open('name.tr|', { items: only, settings: { 'rocketbrain.editor.completion.insertSingle': false } })).ask(), 'name.tr|'); assert.equal(await (await open('tr|', { items: only, language: 'plaintext' })).ask(), 'tr|');
  // The only item waits inside a name, at the start of a statement and behind new; overloads are one item.
  const stays = async (marked, found) => (await open(marked, { items: found })).ask(); assert.equal(await stays('name.tr|im()', only), 'name.tr|im()'); assert.equal(await (await open('select la|bel', { items: [of(FIELD, 'label')], language: 'sql' })).ask(), 'select la|bel'); assert.equal(await stays('a(); st|', [of(METHOD, 'stop();')]), 'a(); st|'); assert.equal(await stays('new Spa|', [of(CLASS, 'Spare($)')]), 'new Spa|'); assert.equal(await stays('int a = anew|', [of(FIELD, 'anewer')]), 'int a = anewer|'); assert.equal(await stays('name.subs|', [of(METHOD, 'substring($)'), of(METHOD, 'substring($)')]), 'name.substring(|)');
  const several = await open('name.t|', { items: two(only[0]) }); assert.equal(await several.ask(), 'name.t|'); assert.equal(await several.narrow(only), 'name.t|', 'a list that was narrowed by typing waits too');
});

test('Choose Lookup Item and Insert Dot takes the chosen row, also of a list that came by itself', async () => {
  for (const auto of [true, false]) { const list = await open('select bo|', { items: [of(FIELD, 'book'), of(FIELD, 'box')], language: 'sql' }); await list.ask(auto); assert.equal(list.dot(), 'select book.|'); assert.equal(list.dot(), 'select book.|', 'without a list nothing is typed'); }
  const call = await open('name.t|', { items: two(of(METHOD, 'trim();')) }); await call.ask(true); assert.equal(call.dot(), 'name.trim().|');
  // A dot that is typed by hand in a list that came by itself is only a dot, and a command is not taken.
  const byHand = await open('select bo|', { items: [of(FIELD, 'book'), of(FIELD, 'box')], language: 'sql' }); await byHand.ask(true); assert.equal(byHand.type('.'), 'select bo.|');
  const command = await open('a..ren|', { items: [{ ...of(4, 'Rename'), sortText: '~~command:0001' }] }); await command.ask(true); assert.equal(command.dot(), 'a..ren|');
});

test('a list that is asked for again while somebody types writes nothing by itself', async () => {
  // Code OSS asks again with the word that the list was asked for by hand, and takes the question before it back first.
  const items = [of(FIELD, 'label'), of(FIELD, 'width')], sql = async () => { const editor = await open('select |', { items, language: 'sql' }); assert.equal(await editor.ask(), 'select |'); return editor; };
  const typed = await sql(); typed.type('l'); assert.equal(await typed.ask(false, [items[0]], true), 'select l|'); typed.type('a'); assert.equal(await typed.ask(false, [items[0]], true), 'select la|'); assert.equal(typed.type(','), 'select label,|', 'the list is still one that was asked for');
  // The question of Ctrl+Space that goes on with the same text is still that of Ctrl+Space, and so is a new Ctrl+Space.
  const early = await sql(); assert.equal(await early.ask(false, [of(KEYWORD, 'distinct')], true), 'select |'); const same = await open('select la|', { items, language: 'sql' }); assert.equal(await same.ask(false, items), 'select la|'); same.type('b'); assert.equal(await same.ask(false, [items[0]]), 'select label|');
});

test('commands wait for a key of their own', async () => {
  const rename = { ...of(4, 'Rename'), sortText: '~~command:0001' }, fix = { ...of(4, 'Delete'), sortText: '~~command:0002!' }, trim = of(METHOD, 'trim()'), open2 = async (marked, items) => { const editor = await open(marked, { items }); return [editor, await editor.ask()]; };
  // The only member is written at once whatever commands stand behind it, and a command never.
  assert.equal((await open2('name.tr|', [trim, rename, fix]))[1], 'name.trim()|'); assert.equal((await open2('name..ren|', [rename]))[1], 'name..ren|'); assert.equal((await open2('name.t|', [trim, of(METHOD, 'toString()'), rename]))[1], 'name.t|');
  assert.equal((await open2('void a(String..|)', [of(KEYWORD, '.'), rename]))[1], 'void a(String..|)', 'behind two dots the list stays'); assert.equal((await open2('a(b[1]..ren|)', [of(KEYWORD, 'renew'), rename]))[1], 'a(b[1]..ren|)');
  // No sign takes a command: a blank and a bracket belong to what is looked for.
  for (const sign of [' ', '(', '.', ';', ',']) { const [editor] = await open2('a..surround|', [rename, fix]); assert.equal(editor.type(sign), `a..surround${sign}|${sign === '(' ? ')' : ''}`); }
  // The second of two dots leaves the member alone; behind letters a dot takes it, and without commands it does as before.
  const [dots] = await open2('name.|', [trim, of(METHOD, 'length()'), rename]); assert.equal(dots.type('.'), 'name..|'); const [letters] = await open2('name.t|', [trim, of(METHOD, 'toString()'), rename]); assert.equal(letters.type('.'), 'name.trim().|'); const [plain] = await open2('name.|', [trim, of(METHOD, 'length()')]); assert.equal(plain.type('.'), 'name.trim().|');
});

test('Complete Statement runs a chosen command and leaves the statement to it', async () => {
  const run = async items => { const editor = await open('name.t|', { items }); await editor.ask(); return editor.complete(); }, rename = { ...of(4, 'Rename'), sortText: '~~command:0001' }; assert.deepEqual(await run([rename, of(METHOD, 'trim()')]), ['take']); assert.deepEqual(await run([of(METHOD, 'trim()'), of(METHOD, 'toString()'), rename]), ['take', 'rocketbrain.java.completeStatement']);
});

test('a list that fits no longer closes', async () => {
  const list = await open('select nul|', { items: two(of(KEYWORD, 'null')), language: 'sql' }); await list.ask(); assert.equal(await list.freeze(), 1); const other = await open('nul|', { items: two(of(KEYWORD, 'null')), language: 'plaintext' }); await other.ask(); assert.equal(await other.freeze(), 0);
});

test('signs take the chosen item of a list that was asked for', async () => {
  // Observed in IntelliJ IDEA 2026.3 with a method that wants an argument, one that wants none, a value, and void ones.
  const run = async (item, sign, before = 'int a = pla|') => { const editor = await open(before, { items: two(item) }); await editor.ask(); return editor.type(sign); }, args = of(METHOD, 'plainTwo($)'), none = of(METHOD, 'plainOne()'), value = of(FIELD, 'size');
  assert.deepEqual([await run(args, '('), await run(none, '('), await run(value, '(')], ['int a = plainTwo(|)', 'int a = plainOne(|)', 'int a = size(|)']);
  assert.deepEqual([await run(args, '.'), await run(none, '.'), await run(value, '.')], ['int a = plainTwo().|', 'int a = plainOne().|', 'int a = size.|']); assert.deepEqual([await run(args, ';'), await run(value, ';')], ['int a = plainTwo();|', 'int a = size;|']);
  assert.deepEqual([await run(args, ','), await run(value, ','), await run(value, '='), await run(none, '='), await run(value, '['), await run(none, ' ')], ['int a = plainTwo(), |', 'int a = size, |', 'int a = size = |', 'int a = plainOne()=|', 'int a = size[|]', 'int a = plainOne() |']);
  const stop = of(METHOD, 'stop();'), stopAll = of(METHOD, 'stopAll($);'); assert.deepEqual([await run(stop, ';', 'st|'), await run(stop, '(', 'st|'), await run(stop, '.', 'st|'), await run(stopAll, ';', 'st|'), await run(stopAll, '(', 'st|')], ['stop();|', 'stop(|);', 'stop().|', 'stopAll();|', 'stopAll(|);']);
  assert.deepEqual([await run(of(CLASS, 'String'), '.', 'Str|'), await run(of(CLASS, 'String'), '(', 'Str|'), await run(of(KEYWORD, 'int'), ' ', 'i|'), await run(of(KEYWORD, 'int'), '(', 'i|')], ['String.|', 'Str(|)', 'int |', 'i(|)']); assert.deepEqual([await run(value, '+'), await run(value, '1'), await run(of(SNIPPET, 'sout'), '.')], ['int a = pla+|', 'int a = pla1|', 'int a = pla.|']);
  // A package is written with its dot, which gives way to any sign.
  for (const sign of [';', ')', ' ']) assert.equal(await run(of(PACKAGE, 'logging.'), sign, 'java.util.lo|'), `java.util.logging${sign}|`);
  assert.deepEqual([await run(of(PACKAGE, 'logging.'), '.', 'import java.util.lo|;'), await run(of(PACKAGE, 'logging'), '.', 'java.util.lo|'), await run(of(PACKAGE, 'logging.'), '.', 'import java.util.|')], ['import java.util.logging.|;', 'java.util.logging.|', 'import java.util.logging.|']);
});

test('a list that came while typing takes nothing for a sign', async () => {
  const editor = await open('name.t|', { items: two(of(METHOD, 'trim()')) }); await editor.ask(true); assert.equal(editor.type('.'), 'name.t.|'); const sql = await open('select la|', { items: two(of(FIELD, 'label')), language: 'sql' }); await sql.ask(); assert.equal(sql.type(','), 'select label,|', 'SQL puts no blank behind a comma');
});

// The suggest controller of Code OSS itself, out of a checkout, with what the extension calls before a completion of its own.
const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: !checkout && 'no checkout in ROCKETBRAIN_CODEOSS_SOURCE' };
test('a list that was asked for and is not there yet does not open over another completion', real, async t => {
  const { heldClock, loadList, openEditor, smallPage } = require('./helpers/suggest-list-page'), { closeSuggestions } = require('../src/close-suggestions'), frame = smallPage(), list = await loadList(checkout, true), clock = heldClock(), none = { dispose() {} }; t.after(() => clock.release());
  /** Behind `new ` the engine names the classes, 300 ms later. */
  const engine = asked => ({ _debugDisplayName: 'engine', triggerCharacters: [' '], async provideCompletionItems(model, { lineNumber, column }, _how, token) { asked.push(token); await new Promise(done => { setTimeout(done, 300); }); const range = new list.Selection(lineNumber, column, lineNumber, column); return { suggestions: ['ChildState', 'Runnable'].map(label => ({ label, kind: 5, insertText: label, range })) }; } });
  const typed = async () => {
    const asked = [], commands = new Map(), page = openEditor(list, frame, 'Runnable r =|', [engine(asked)], clock.tick); list.connectCompletionKeys({ editors: { listCodeEditors: () => [page.editor], onCodeEditorAdd: () => none }, setting: () => undefined, keep() {}, active: () => page.editor, on: (id, _title, run) => { commands.set(id, run); } });
    page.type(' new '); assert.equal(asked.length > 0, true); return { page, asked, vscode: { env: { appName: 'Rocketbrain' }, commands: { executeCommand: async id => commands.get(id)() } } };
  };
  for (const wait of [0, 100, 290]) { const { page, asked, vscode } = await typed(); await page.pass(wait); assert.notEqual(page.state(), 'open'); await closeSuggestions(vscode); await page.pass(1000); assert.equal(page.state(), 'hidden', `${wait} ms after the blank`); assert.equal(asked.at(-1).isCancellationRequested, true, 'the engine hears of it'); page.ask(); await page.pass(1000); assert.deepEqual(page.rows(), ['ChildState', 'Runnable'], 'Ctrl+Space opens it all the same'); }
  // One that stands is closed as before, and left alone it stays.
  const { page, vscode } = await typed(); await page.pass(1000); assert.equal(page.state(), 'open'); await closeSuggestions(vscode); await page.pass(1000); assert.equal(page.state(), 'hidden');
});
