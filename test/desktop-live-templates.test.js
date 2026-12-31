'use strict';

// Live templates while they are written in the editor (desktop/workbench/rocketbrainLiveTemplates.ts) together with the part that fills
// them (src/live-templates). The editor is a small stand-in with the parts of Monaco that are used.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { fakeDocument, fakeVscode } = require('./helpers/fake-document');
const { fakeEditor } = require('./helpers/fake-editor');
const { ConvertedCommands } = require('./helpers/converted-commands');
const { registerLiveTemplates } = require('../src/live-templates');
const { keyOf } = require('../src/live-templates/builtins');
const { createSqlFormatter } = require('../src/db/sql-code-style');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const ICodeEditorService = 'ICodeEditorService', IUndoRedoService = 'undoRedoService'; export const IContextKeyService = 'IContextKeyService'; export const MessageController = { get: () => undefined }, FoldingController = { get: () => undefined };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; }, getCommand: () => undefined };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const build = async () => (await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainLiveTemplates.ts')], plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'made' })).outputFiles[0].text;
const colors = { foreground: '#dfe1e5', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'editorWidget-background': '#2b2d30', 'widget-border': '#43454a', descriptionForeground: '#868a91', focusBorder: '#548af7' };
const HEAD = 'package demo;\n\nimport java.util.List;\nimport java.util.Map;\n\npublic class Live {\n\n    private String shown;\n\n    int work(String word, int[] sizes, List<String> names, Map<String, Integer> counts) {\n        ', TAIL = '\n        return sizes.length;\n    }\n}\n';

/** code: what stands in the method, with "|" for the caret. The answers of the extension can be kept back: hold(), release(). */
async function open(t, code, { settings = {}, head = HEAD, tail = TAIL, file = {}, run, release = 20, isDesktop = true } = {}) {
  const all = head + code + tail, caret = all.indexOf('|'), text = all.slice(0, caret) + all.slice(caret + 1), document = fakeDocument(text, file), made = fakeVscode(document, { settings, run }); let wait = Promise.resolve(), free;
  const templates = registerLiveTemplates(made.vscode, { isDesktop, releaseOf: () => release, dialectOf: () => 'mysql' }); t.after(() => templates.dispose());
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, locale: 'en-US' }), errors = [], ran = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.exposeFunction('extension', async (id, request, now) => { ran.push([id, request]); document.set(now); await wait; document.set(now); return await made.vscode.commands.executeCommand(id, request) ?? null; });
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI"}</style><div class="monaco-workbench rb-workbench vs-dark" style="position:absolute;inset:0"></div>`);
  await page.addScriptTag({ content: await build() });
  await page.evaluate(([source, text, uri, caret]) => {
    window.editor = new Function(`return ${source}`)()(text, uri); editor.setPosition(editor.model.getPositionAt(caret)); window.active = [];
    const editors = { getFocusedCodeEditor: () => editor, getActiveCodeEditor: () => editor, listCodeEditors: () => [editor], onCodeEditorAdd: () => ({ dispose() {} }) }, keys = { createKey: () => ({ set: value => active.push(value) }) };
    window.services = { get: id => id === 'IContextKeyService' ? keys : editors };
    window.connected = made.connectLiveTemplates({ root: document.querySelector('.monaco-workbench'), run: async (id, request) => (id.startsWith('rocketbrain.desktop.') ? rbCommands[id]?.(services, request) : await extension(id, request, editor.text())) ?? undefined, say: error => { throw error; } });
    window.call = (name, request) => rbCommands[`rocketbrain.desktop.liveTemplates.${name}`](services, request);
  }, [fakeEditor.toString(), text, document.uri.toString(), caret]);
  const names = async () => { const list = { tab: [] }; for (const item of templates.catalog().templates) list.tab.push(item.abbreviation); await page.evaluate(value => call('names', value), list); }; await names();
  const settle = async () => { await page.waitForTimeout(40); await page.evaluate(() => new Promise(done => { setTimeout(() => setTimeout(done, 5), 5); })); };
  /** The text of the method with «» around what is chosen. */
  const seen = async () => { const { now, from, to } = await page.evaluate(() => { const { start, end } = { start: editor.getSelection().getStartPosition(), end: editor.getSelection().getEndPosition() }; return { now: editor.text(), from: editor.model.getOffsetAt(start), to: editor.model.getOffsetAt(end) }; }); const marked = `${now.slice(0, from)}${from === to ? '|' : `«${now.slice(from, to)}»`}${now.slice(to)}`; return marked.startsWith(head) && marked.endsWith(tail) ? marked.slice(head.length, marked.length - tail.length) : marked; };
  const self = { page, ran, settle, seen, made, names, text: () => page.evaluate(() => editor.text()), type: async word => { await page.evaluate(value => editor.type(value), word); await settle(); }, key: async (key, more) => { const taken = await page.evaluate(([key, more]) => editor.key(key, more), [key, more]); await settle(); return taken; },
    rows: () => page.evaluate(() => [...document.querySelectorAll('.rb-template-row')].map(row => [row.querySelector('.rb-template-name').textContent, row.querySelector('.rb-template-detail')?.textContent ?? '', row.classList.contains('rb-selected') ? '*' : ''].filter(Boolean).join(' '))),
    marks: name => page.evaluate(value => editor.marks(value), name), told: () => page.evaluate(() => editor.told.splice(0)), undo: async () => { await page.evaluate(() => editor.model.undo()); await settle(); }, call: async (name, request) => { await page.evaluate(([name, request]) => { window.last = call(name, request); }, [name, request]); await settle(); },
    hold: () => { wait = new Promise(resolve => { free = resolve; }); }, release: async () => { free(); wait = Promise.resolve(); await settle(); }, shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
  return self;
}

test('Tab writes the template of the word before the caret, and one Undo takes it back', options, async t => {
  const editor = await open(t, 'sout|');
  assert.equal(await editor.key('Tab'), true); assert.equal(await editor.seen(), 'System.out.println(|);'); assert.deepEqual(await editor.page.evaluate(() => active.at(-1)), false);
  await editor.undo(); assert.equal(await editor.text(), `${HEAD}sout${TAIL}`);
});

test('a word that is no template there leaves Tab to the editor', options, async t => {
  const editor = await open(t, 'int sout|'); await editor.key('Tab'); assert.equal(await editor.seen(), 'int sout|'); assert.ok((await editor.told()).includes('tab'));
  // Letters before it, and other keys.
  const member = await open(t, 'name.sout|'); assert.equal(await member.key('Tab'), false, 'behind a dot it is a postfix template');
  const other = await open(t, 'xsout|'); assert.equal(await other.key('Tab'), false); assert.equal(await other.key('Tab', { ctrlKey: true }), false); assert.deepEqual(other.ran.filter(([id]) => id.endsWith('.expand')), []);
});

test('the lists of the editor open by themselves again after a list of values', options, async t => {
  const raw = editor => editor.page.evaluate(() => { const { quickSuggestions, suggestOnTriggerCharacters, wordBasedSuggestions } = structuredClone(window.editor.getRawOptions()); return { quickSuggestions, suggestOnTriggerCharacters, wordBasedSuggestions }; });
  const editor = await open(t, 'iter|'), before = await raw(editor); assert.equal(before.quickSuggestions.other, 'on');
  await editor.key('Tab'); assert.ok((await editor.rows()).length > 0); const quiet = await raw(editor); assert.deepEqual([quiet.quickSuggestions.other, quiet.suggestOnTriggerCharacters], ['off', false]);
  await editor.key('Escape'); assert.deepEqual(await editor.rows(), []); assert.deepEqual(await raw(editor), before, 'when the list of values goes'); await editor.key('Escape'); assert.deepEqual(await raw(editor), before);
  // One list after the other, and the end of the template.
  const next = await open(t, 'iter|'); await next.key('Tab'); await next.key('Tab'); await next.key('Tab'); await next.key('Tab'); assert.deepEqual(await raw(next), before);
});

test('Undo of a template around code brings back the caret that stood in the code', options, async t => {
  const editor = await open(t, 'shown = wo|rd;'), from = HEAD.length, { rows } = await editor.made.vscode.commands.executeCommand('rocketbrain.liveTemplates.list', { uri: editor.made.vscode.workspace.textDocuments[0].uri.toString(), offset: from, selection: [from, from + 13], surround: true });
  await editor.call('expand', { key: rows.find(row => row.abbreviation === 'I').key, selection: [from, from + 13] }); assert.match(await editor.text(), /for \(/u);
  for (let round = 0; round < 3 && await editor.text() !== `${HEAD}shown = word;${TAIL}`; round++) await editor.undo();
  assert.equal(await editor.seen(), 'shown = wo|rd;');
});

test('variables: the list of values, what follows from them, Tab, Shift+Tab, Enter and the end', options, async t => {
  const editor = await open(t, 'iter|'); await editor.key('Tab');
  assert.equal(await editor.seen(), 'for (int size : «sizes») {\n            \n        }'); // No local array here: the parameters come first.
  assert.deepEqual(await editor.rows(), ['sizes int[] *', 'names List<String>', 'counts.keySet()', 'counts.values()', 'counts.entrySet()']); assert.deepEqual(await editor.marks('rb-template-active'), ['sizes']); assert.deepEqual(await editor.marks('rb-template-other'), ['size']); await editor.shot('lt-values');
  await editor.key('ArrowDown'); await editor.key('Enter'); assert.equal(await editor.seen(), 'for (String «name» : names) {\n            \n        }'); assert.deepEqual(await editor.rows(), ['name *', 's', 'string']);
  await editor.key('Tab', { shiftKey: true }); assert.equal(await editor.seen(), 'for (String name : «names») {\n            \n        }');
  await editor.key('Tab'); await editor.key('Tab'); assert.equal(await editor.seen(), 'for (String name : names) {\n            |\n        }'); assert.deepEqual(await editor.marks('rb-template-other'), []); assert.equal(await editor.page.evaluate(() => active.at(-1)), false); assert.deepEqual(await editor.rows(), []);
});

test('what is typed narrows the list and moves the other values with it', options, async t => {
  const editor = await open(t, 'iter|'); await editor.key('Tab');
  await editor.type('cou'); assert.deepEqual(await editor.rows(), ['counts.keySet() *', 'counts.values()', 'counts.entrySet()']); assert.equal(await editor.seen(), 'for (Object o : cou|) {\n            \n        }');
  await editor.key('ArrowDown'); await editor.key('ArrowDown'); await editor.key('Tab'); assert.equal(await editor.seen(), 'for (Map.Entry<String, Integer> «stringIntegerEntry» : counts.entrySet()) {\n            \n        }');
  const other = await open(t, 'iter|'); await other.key('Tab'); await other.type('things'); assert.deepEqual(await other.rows(), []); assert.ok((await other.told()).includes('editor.action.triggerSuggest')); assert.equal(await other.seen(), 'for (Object thing : things|) {\n            \n        }');
  // Its type isn't known, so it is asked for.
  await other.key('Tab'); assert.equal(await other.seen(), 'for («Object» thing : things) {\n            \n        }');
});

test('every place of a variable is written, an import is added, and Undo goes back step by step', options, async t => {
  const editor = await open(t, 'fori|'); await editor.key('Tab'); assert.equal(await editor.seen(), 'for (int «i» = 0; i < ; i++) {\n            \n        }');
  await editor.type('row'); assert.equal(await editor.seen(), 'for (int row| = 0; row < ; row++) {\n            \n        }'); await editor.undo(); assert.equal(await editor.text(), `${HEAD}for (int i = 0; i < ; i++) {\n            \n        }${TAIL}`);
  await editor.type('k'); await editor.key('Tab'); await editor.type('9'); await editor.key('Enter'); assert.equal(await editor.seen(), 'for (int k = 0; k < 9; k++) {\n            |\n        }');
  const imports = await open(t, 'ittok|'); await imports.key('Tab'); assert.match(await imports.text(), /import java\.util\.Map;\nimport java\.util\.StringTokenizer;\n/u); assert.match(await imports.seen(), /for \(StringTokenizer «stringTokenizer» = new StringTokenizer\(word\); stringTokenizer\.hasMoreTokens\(\); \)/u);
  await imports.undo(); assert.equal(await imports.text(), `${HEAD}ittok${TAIL}`); assert.equal(await imports.page.evaluate(() => active.at(-1)), false);
});

test('a template inside a variable of another one', options, async t => {
  const editor = await open(t, 'fori|'); await editor.key('Tab'); await editor.key('Tab'); await editor.type('lst'); await editor.key('Tab'); assert.equal(await editor.seen(), 'for (int i = 0; i < «sizes»[sizes.length - 1]; i++) {\n            \n        }');
  await editor.key('Tab'); assert.equal(await editor.seen(), 'for (int i = 0; i < sizes[sizes.length - 1]|; i++) {\n            \n        }'); await editor.key('Tab'); assert.equal(await editor.seen(), 'for (int i = 0; i < sizes[sizes.length - 1]; i++) {\n            |\n        }'); assert.equal(await editor.key('Tab'), false);
});

test('a template that is taken from the suggestions goes into the variable of another one', options, async t => {
  for (const [typed, key] of [['lst', 'Enter'], ['ls', 'Tab']]) {
    const editor = await open(t, 'fori|'); await editor.key('Tab'); await editor.key('Tab'); await editor.type(typed);
    // The command of the suggestion goes to the extension host and comes back from there as the command of the desktop.
    const { document } = editor.made.vscode.window.activeTextEditor, host = new ConvertedCommands((id, ...args) => editor.page.evaluate(([id, args]) => rbCommands[id](services, ...args), [id, args])); document.set(await editor.text());
    const offered = (await Promise.all(editor.made.providers.map(([, provider]) => provider.provideCompletionItems(document, document.positionAt(document.getText().indexOf(`< ${typed};`) + 2 + typed.length))))).find(Boolean).find(item => item.label === 'lst');
    await editor.page.exposeFunction('runOnHost', (id, args) => host.execute(id, ...args));
    await editor.page.evaluate(item => { const { trigger } = editor; editor.suggestion = item; editor.trigger = (...args) => { const chosen = ['acceptSelectedSuggestion', 'rocketbrain.java.acceptSuggestionByTab'].includes(args[1]) && editor.suggestion; trigger(...args); if (chosen) void runOnHost(chosen.command.id, chosen.command.arguments); }; }, host.completion(offered));
    assert.equal(await editor.key(key), true); await editor.settle(); assert.equal(await editor.seen(), 'for (int i = 0; i < «sizes»[sizes.length - 1]; i++) {\n            \n        }');
    await editor.key('Tab'); await editor.key('Tab'); assert.equal(await editor.seen(), 'for (int i = 0; i < sizes[sizes.length - 1]; i++) {\n            |\n        }');
  }
});

test('Escape first closes the list, then ends the template; so does writing elsewhere', options, async t => {
  const editor = await open(t, 'iter|'); await editor.key('Tab'); await editor.key('Escape'); assert.deepEqual(await editor.rows(), []); assert.equal((await editor.marks('rb-template-active')).length, 1);
  await editor.key('Escape'); assert.deepEqual(await editor.marks('rb-template-active'), []); assert.equal(await editor.key('Tab'), false); assert.equal(await editor.seen(), 'for (int size : «sizes») {\n            \n        }');
  const other = await open(t, 'fori|'); await other.key('Tab'); await other.page.evaluate(() => editor.setPosition({ lineNumber: 8, column: 5 })); assert.equal(await other.key('Tab'), false); await other.type('x'); assert.deepEqual(await other.marks('rb-template-active'), []); assert.match(await other.text(), /xprivate String shown/u);
});

test('keys that come before the template stands wait for it', options, async t => {
  const editor = await open(t, 'sout|'); editor.hold(); assert.equal(await editor.key('Tab'), true); for (const key of ['4', '2']) assert.equal(await editor.key(key), true); assert.equal(await editor.seen(), 'sout|');
  await editor.release(); assert.equal(await editor.seen(), 'System.out.println(42|);');
  // Tab right after a letter waits for what follows from it.
  const other = await open(t, 'iter|'); await other.key('Tab'); other.hold(); await other.type('names'); await other.key('Tab'); await other.key('x'); await other.release(); assert.equal(await other.seen(), 'for (String x| : names) {\n            \n        }');
});

test('a suggestion of the editor is taken with Tab or Enter, and the template goes on', options, async t => {
  const editor = await open(t, 'fori|'); await editor.key('Tab'); await editor.key('Tab'); await editor.type('si'); await editor.page.evaluate(() => { editor.suggestion = { insertText: 'sizes' }; }); await editor.key('Enter'); assert.equal(await editor.seen(), 'for (int i = 0; i < sizes; i++) {\n            |\n        }');
});

test('Tab replaces the name behind the caret with the suggestion, Enter leaves it', options, async t => {
  for (const [key, limit] of [['Tab', 'sizes'], ['Enter', 'sizeses']]) {
    const editor = await open(t, 'fori|'); await editor.key('Tab'); await editor.key('Tab'); await editor.type('sizes');
    await editor.page.evaluate(() => { const { lineNumber, column } = editor.getPosition(); editor.setPosition({ lineNumber, column: column - 2 }); editor.suggestion = { insertText: 'sizes' }; });
    assert.equal(await editor.key(key), true); await editor.settle(); assert.equal(await editor.seen(), `for (int i = 0; i < ${limit}; i++) {\n            |\n        }`);
  }
  // The word before the caret is the name of a template that has no place there.
  const other = await open(t, 'int sout|Max'); await other.page.evaluate(() => { editor.suggestion = { insertText: 'soutLimit' }; }); assert.equal(await other.key('Tab'), true); assert.equal(await other.seen(), 'int soutLimit|');
});

test('Space and Enter expand where they were chosen for it, Enter not over a suggestion', options, async t => {
  const fori = require('../src/live-templates/builtins').BUILTINS.find(item => item.abbreviation === 'fori'), templates = [{ ...fori, of: 'Java/fori', expandWith: 'enter' }], names = { tab: [], space: ['sout', 'iter'], enter: ['fori'] }, settings = { 'rocketbrain.liveTemplates': { expandWith: 'space', templates } };
  const editor = await open(t, 'sout|', { settings }); await editor.call('names', names); assert.equal(await editor.key('Tab'), false); await editor.page.evaluate(() => { editor.suggestion = { insertText: 'sout' }; });
  await editor.key(' '); assert.equal(await editor.seen(), 'System.out.println(|);');
  const other = await open(t, 'int sout|', { settings }); await other.call('names', names); assert.equal(await other.key(' '), true); assert.equal(await other.seen(), 'int sout |');
  const third = await open(t, 'fori|', { settings }); await third.call('names', names); await third.key('Enter'); assert.match(await third.seen(), /^for \(int «i» = 0/u);
});

test('Insert Live Template lists what fits, what is typed narrows it', options, async t => {
  const editor = await open(t, '|'); await editor.call('insert'); const all = await editor.rows(); assert.equal(all[0], 'C Surround with Callable *'); assert.ok(all.some(row => row.startsWith('sout Print a line')) && !all.some(row => row.startsWith('psvm ')), all.join('\n')); await editor.shot('lt-insert');
  await editor.type('sout'); assert.deepEqual((await editor.rows()).map(row => row.split(' ')[0]), ['sout', 'soutm', 'soutp', 'soutv']); await editor.key('ArrowDown'); await editor.key('Enter'); assert.equal(await editor.seen(), 'System.out.println("Live.work");|');
  const typed = await open(t, 'itm|'); await typed.call('insert'); assert.deepEqual(await typed.rows(), ['itm Loop over the keys and values of a map *']); await typed.key('Escape'); assert.deepEqual(await typed.rows(), []); assert.equal(await typed.seen(), 'itm|');
});

test('Surround with Live Template takes the code of the line', options, async t => {
  const editor = await open(t, 'work(wo|rd);'); await editor.call('surround'); assert.equal(await editor.seen(), '«work(word);»'); const rows = await editor.page.locator('.rb-numbered-label').allTextContents(); assert.deepEqual(rows.map(row => row.slice(0, 3)), ['C. ', 'RL.', 'WL.', 'I. ']); await editor.shot('lt-surround');
  // The labels of the rows as IntelliJ IDEA 2026.3 lists them under Live Templates.
  assert.deepEqual(rows.map(row => row.slice(3).trim()), ['Surround with Callable', 'Surround with ReadWriteLock.readLock', 'Surround with ReadWriteLock.writeLock', 'Iterate Iterable or array']);
  await editor.page.keyboard.press('c'); await editor.settle(); assert.match(await editor.text(), /import java\.util\.concurrent\.Callable;/u); assert.match(await editor.text(), /Callable<Object> callable = new Callable<Object>\(\) \{\n {12}public Object call\(\) throws Exception \{\n {16}work\(word\);\n {16}\n {12}\}\n {8}\};/u);
  // Surround With of the extension names the template and the code itself; the caret may stand anywhere in it.
  const { key } = editor.ran.findLast(([id, request]) => id === 'rocketbrain.liveTemplates.expand' && request.key)[1], named = await open(t, 'work(wo|rd);');
  await named.call('expand', { key, selection: [HEAD.length, HEAD.length + 'work(word);'.length] }); assert.match(await named.text(), /public Object call\(\) throws Exception \{\n {16}work\(word\);\n {16}\n {12}\}\n {8}\};/u);
});

test('SQL: names of tables come from the suggestions, the code is laid out when a template ends', options, async t => {
  const editor = await open(t, 'selc|', { head: '', tail: '', file: { languageId: 'sql', path: '/p/a.sql' } }); await editor.key('Tab'); assert.equal(await editor.seen(), 'select count(*)\nfrom | alias\nwhere alias.;'); assert.ok((await editor.told()).includes('editor.action.triggerSuggest'));
  await editor.type('crate'); await editor.key('Tab'); assert.equal(await editor.seen(), 'select count(*)\nfrom crate «alias»\nwhere alias.;'); assert.deepEqual(await editor.rows(), ['c *']); await editor.key('Tab'); assert.equal(await editor.seen(), 'select count(*)\nfrom crate c\nwhere c.|;');
  const laid = await open(t, 'fori|', { run: async (id, _uri, range) => id === 'vscode.executeFormatRangeProvider' ? [{ range: { start: range.start, end: { ...range.start, character: range.start.character + 5, line: range.start.line, isBeforeOrEqual: () => true, isAfterOrEqual: () => true } }, newText: 'for  (' }] : undefined });
  await laid.key('Tab'); await laid.key('Tab'); await laid.type('3'); await laid.key('Tab'); assert.equal(await laid.seen(), 'for  (int i = 0; i < 3; i++) {\n            |\n        }');
});

test('SQL: a template that has ended has the layout of Reformat Code, and Reformat of the template turns it off', options, async t => {
  const run = made => async (id, _uri, { start, end }, { tabSize, insertSpaces }) => {
    if (id !== 'vscode.executeFormatRangeProvider') return undefined; const { document } = made.vscode.window.activeTextEditor, place = offset => document.positionAt(offset);
    return createSqlFormatter(made.vscode, { dialectOf: () => 'mysql' }).lay(document, document.getText(), { tabSize, insertSpaces }, { from: document.offsetAt(start), to: document.offsetAt(end) }).edits.map(({ start, end, text }) => ({ range: { start: place(start), end: place(end) }, newText: text }));
  };
  const write = async (settings, name = 'joinab', words = ['tray', 'lamp', 'a.id=b.id']) => {
    const held = {}, editor = await open(t, `select  1;\n${name}|`, { settings, head: '', tail: '', file: { languageId: 'sql', path: '/p/a.sql' }, run: (...given) => run(held.made)(...given) }); held.made = editor.made;
    await editor.key('Tab'); for (const word of words) { await editor.type(word); await editor.key('Tab'); } return editor.seen();
  };
  assert.equal(await write({}), 'select  1;\nselect *\nfrom tray a\n         join lamp b on a.id = b.id|;');
  // The blank before the caret waits for the condition.
  assert.equal(await write({}, 'del', ['tray']), 'select  1;\ndelete\nfrom tray\nwhere |;'); assert.equal(await write({}, 'upd', ['tray', 'label', '1']), 'select  1;\nupdate tray\nset label = 1\nwhere |;');
  const own = require('../src/live-templates/builtins').BUILTINS.find(item => item.abbreviation === 'joinab');
  assert.equal(await write({ 'rocketbrain.liveTemplates': { templates: [{ ...own, of: keyOf(own), reformat: false }] } }), 'select  1;\nselect * from tray a join lamp b on a.id=b.id|;');
});

test('without the desktop a template is a snippet among the suggestions', async () => {
  const text = `${HEAD}ite${TAIL}`, document = fakeDocument(text), made = fakeVscode(document), templates = registerLiveTemplates(made.vscode, { releaseOf: () => 20 }), items = await templates.items(document, document.positionAt(HEAD.length + 3));
  assert.deepEqual(items.map(item => item.label), ['iten', 'iter']); assert.equal(items[1].insertText.value, 'for (int ${2|size,i|} : ${1|sizes,names,counts.keySet(),counts.values(),counts.entrySet()|}) {\n\t$0\n\\}'); templates.dispose();
  const desktop = registerLiveTemplates(fakeVscode(document).vscode, { isDesktop: true, releaseOf: () => 20 }), [first] = await desktop.items(document, document.positionAt(HEAD.length + 3)); assert.deepEqual([first.insertText, first.command.arguments], ['iten', [{ key: 'Java/iten', typed: 4 }]]); desktop.dispose();
});
