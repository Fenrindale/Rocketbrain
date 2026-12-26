'use strict';

// The list of Alt+Enter (desktop/workbench/rocketbrainIntentionPopup.ts): what it shows for the actions that VS Code found, the lines it
// shows beside them, its keys, and what its submenus ask for.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { ConvertedCommands } = require('./helpers/converted-commands');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 }, workbench = path.join(__dirname, '..', 'desktop', 'workbench');
const services = { name: 'code-oss', setup(made) {
  made.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  made.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: `export const ILanguageService = 'languages', IModelService = 'models', IMarkerService = 'markers', ICommandService = 'commands'; export const URI = { parse: value => ({ toString: () => value }) };
export const tokenizeToString = async (_languages, text) => text.split('\\n').map(line => line.split(/(\\bint\\b|\\bif\\b)/).filter(Boolean).map(part => '<span class="' + (/^(?:int|if)$/.test(part) ? 'mtk5' : 'mtk1') + '">' + part.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</span>').join('')).join('<br/>');
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() {} }; } };`, loader: 'js' }));
} };
const build = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainIntentionPopup';", resolveDir: workbench, loader: 'ts' }, plugins: [services], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;
const load = async () => { const module = { exports: {} }; Function('module', 'exports', await build({ format: 'cjs', platform: 'node' }))(module, module.exports); return module.exports; };

test('Java actions have the words of the original', async () => {
  const { intentionTitle } = await load(), titles = { "Add cast to 'int'": "Cast expression to 'int'", 'Extract to local variable': 'Introduce local variable', "Create member class 'B'": "Create inner class 'B'", "Add final modifier for 'a'": "Make 'a' 'final'", 'Extract to local variable (replace all occurrences)': 'Extract to local variable (replace all occurrences)' };
  for (const [title, wanted] of Object.entries(titles)) assert.equal(intentionTitle('java', title), wanted); assert.equal(intentionTitle('sql', 'Invert equals'), 'Invert equals');
});

test('the window beside the list holds the changed lines as they will be', async () => {
  const { intentionPreview } = await load(), marks = { new: '+', changed: '*', gone: '-' };
  const look = (text, ...changes) => intentionPreview(text, changes.map(([old, next, after = '']) => { const start = text.indexOf(old + after); assert.ok(start >= 0, old); return { start, end: start + old.length, text: next }; })).map(part => part.map(line => `${line.number} ${line.pieces.map(piece => piece.mark ? `${marks[piece.mark]}[${piece.text}]` : piece.text).join('')}`));
  const code = 'class A {\n    boolean full(String text) {\n        if (text.equals("") == true) {\n            return false;\n        }\n        int unused = 3;\n        int made = step();\n        return true;\n    }\n}\n';
  // What is replaced, what is new, what only goes.
  assert.deepEqual(look(code, ['equals("")', 'isEmpty()']), [['3 if (text.*[isEmpty(]) == true) {']]); assert.deepEqual(look(code, ['(text.equals("") == true)', '(text.equals(""))']), [['3 if (text.equals("")-[ == true]) {']]); assert.deepEqual(look(code, ['', 'final ', 'String text']), [['2 boolean full(+[final ]String text) {']]);
  assert.deepEqual(look(code, ['int made = ', '']), [['7 -[int made = ]step();']]); assert.deepEqual(look(code, ['int unused = 3;\n        ', '']), [['6 -[int unused = 3;]']], 'a line that goes whole'); assert.deepEqual(look(code, ['        int unused = 3;\n', '']), [['6 -[int unused = 3;]']]);
  assert.deepEqual(look(code, ['', '@SuppressWarnings("unused")\n        ', 'int unused']), [['6 @SuppressWarnings("unused")']], 'a new line needs no mark');
  // Lines apart from each other are parts of their own, and lose only the space they share.
  assert.deepEqual(look(code, ['==', '!='], ['return true;', 'return false;']), [['3 if (text.equals("") != true) {'], ['8 return false;']]);
  assert.deepEqual(look('a {\n  try {\n    b();\n  } catch (E e) {\n  }\n}\n', ['try {\n    ', ''], ['\n  } catch (E e) {\n  }', '']), [['2 -[try {]', '3   b();', '4 -[} catch (E e) {]', '5 -[}]']]);
  assert.deepEqual(look('for (int i = 0; i < n; i++) {\n    a(b[i]);\n}\n', ['(int i = 0; i < n; i++)', '(String s : b)'], ['b[i]', 's']), [['1 for (String s : b) {', '2     a(s);']]);
  assert.deepEqual(look('a\r\nint b;\r\nc\r\n', ['int b;', 'long b;']), [['2 *[long] b;']]); assert.deepEqual(look(code), []);
});

const base = { 'editor-background': '#1e1f22', 'editor-foreground': '#bcbec4', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5', 'menu-selectionBackground': '#2e436e', 'menu-selectionForeground': '#dfe1e5', 'menu-separatorBackground': '#43454a', 'menu-border': '#43454a', 'editorLineNumber-foreground': '#4b5059', disabledForeground: '#6f737a', errorForeground: '#e37774', descriptionForeground: '#868a91', focusBorder: '#3574f0' };
const CODE = 'class A {\n    void a(String text) {\n        int unused = 3;\n        if (text.length() == 0) {\n        }\n    }\n}\n';
async function withPopup(work) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage({ viewport: { width: 1000, height: 520 } }), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000);
    const styles = fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8');
    await page.setContent(`<!doctype html><style>:root{${Object.entries(base).map(([name, value]) => `--vscode-${name}:${value}`).join(';')};--vscode-editor-font-family:Consolas}${styles}\nbody{margin:0}.monaco-workbench{position:relative;width:100vw;height:100vh;font-family:"Segoe UI",sans-serif;font-size:13px;color:#dfe1e5;background:#1e1f22}.codicon{width:16px;height:16px}.mtk5{color:#cf8e6d}</style><div class="monaco-workbench rb-workbench vs-dark"><textarea class="editor" style="position:absolute;left:0;top:0;width:300px;height:60px"></textarea></div>`);
    await page.addScriptTag({ content: await build({ format: 'iife', globalName: 'popup', platform: 'browser' }) });
    await page.evaluate(text => {
      Object.assign(window, { calls: [], settings: {}, answers: {}, found: {}, language: 'java', text });
      const model = { uri: { toString: () => 'file:///d%3A/p/A.java' }, getLanguageId: () => window.language, getValue: () => window.text, getOffsetAt: ({ lineNumber, column }) => window.text.split('\n').slice(0, lineNumber - 1).reduce((sum, line) => sum + line.length + 1, 0) + column - 1 };
      // Like the proxy that Code OSS puts before a service it makes late: functions once read from it are kept there.
      window.service = { isVisible: false, show: (...args) => calls.push(['own list', args[0]]) };
      window.widgets = new Proxy(Object.create(null), { get(target, key) { if (key in target) return target[key]; const value = service[key]; return typeof value === 'function' ? target[key] = value.bind(service) : value; }, set(_target, key, value) { service[key] = value; return true; } }); window.root = document.querySelector('.monaco-workbench');
      window.made = popup.connectIntentions({ root, widgets, mode: () => 'java', say: error => calls.push(['error', String(error)]), model: () => window.language && model, caret: () => window.caret, isOpen: () => window.isOwnOpen === true, hasProject: () => window.hasProject !== false, value: key => settings[key], update: (key, value) => { settings[key] = value; },
        run: async (id, ...args) => { if (id === 'rocketbrain.desktop.intentions.color') return rbCommands[id]({ get() {} }, ...args); if (id === 'rocketbrain.desktop.inspections.of') return args[1].map(marker => marker && found[marker.code]); calls.push([id, ...args]); if (answers[args[0]?.do] === 'none') throw Error('no such command'); return answers[args[0]?.do]; } });
      const place = (from, to = from, next = '') => { const at = offset => { const before = window.text.slice(0, offset).split('\n'); return [before.length, before.at(-1).length + 1]; }, start = window.text.indexOf(from), [startLineNumber, startColumn] = at(start), [endLineNumber, endColumn] = at(start + to.length); return { resource: model.uri, textEdit: { range: { startLineNumber, startColumn, endLineNumber, endColumn }, text: next } }; };
      window.edit = place; window.marker = (code, word, severity = 4) => ({ code, message: code, severity, source: 'Rocketbrain', ...place(word).textEdit.range });
      window.open = (actions, anchor = { x: 120, y: 80, height: 20 }) => widgets.show('codeActionWidget', true, actions.map(({ disabled, resolve, ...action }) => ({ disabled, item: { action, ...resolve ? { provider: { resolveCodeAction() {} }, async resolve() { action.edit = resolve; } } : {} } })), { onSelect: item => calls.push(['select', item.action.title]), onHide: cancelled => { calls.push(['hide', cancelled]); document.querySelector('.editor').focus(); }, onFocus: item => calls.push(['focus', item.action.title]) }, anchor, root);
    }, CODE);
    const rows = (place = '.rb-intents:not(.rb-intents-sub):not(.rb-intents-preview)') => page.$$eval(`${place} :is(.rb-intents-row, .rb-intents-line)`, items => items.map(item => item.className === 'rb-intents-line' ? '-' : `${item.classList.contains('rb-intents-chosen') ? '> ' : ''}${item.querySelector('.rb-intents-error') ? '! ' : item.querySelector('.rb-intents-fix') ? '* ' : ''}${item.textContent}${item.classList.contains('rb-intents-off') ? ' (off)' : ''}`));
    const lines = () => page.$$eval('.rb-intents-preview > *', parts => parts.map(part => [...part.children].map(line => line.textContent).join('|') || part.textContent));
    // A busy computer draws them later: none are none only after a while.
    const preview = async () => { await page.waitForTimeout(90); const now = await lines(); if (now.length) return now; await page.waitForTimeout(400); return lines(); }, take = async () => (await page.evaluate(() => calls.splice(0))).filter(([name]) => name !== 'focus');
    const shot = name => process.env.RB_PD_SHOTS ? page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `intent-${name}.png`) }) : undefined, count = selector => page.locator(selector).count(), sub = () => rows('.rb-intents-sub');
    await work({ page, rows, preview, take, shot, count, sub }); assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}
const actions = () => {
  found.unused = { id: 'unused', name: 'Unused declaration' }; found.Raw = { id: 'Raw', name: 'Raw use of parameterized class' };
  open([{ title: 'Split variable declaration', kind: 'refactor.rewrite', command: { id: 'x' } }, { title: "Inspection 'Raw use of parameterized class' options", kind: 'quickfix', diagnostics: [marker('Raw', 'String')], command: { $ident: 'rocketbrain.java.inspections.live /7', id: '__vsc0', arguments: ['rocketbrain.java.inspections.live /7'] } },
    { title: 'Split into declaration and assignment', kind: 'refactor' }, { title: 'Surround with if / else', kind: 'refactor' }, { title: 'Extract to field', kind: 'refactor.extract.field' }, { title: "Remove local variable 'unused'", kind: 'quickfix', diagnostics: [marker('unused', 'unused')], edit: { edits: [edit('        int unused = 3;\n', '        int unused = 3;\n')] } }, { title: 'Not now', disabled: true, kind: 'refactor' }, { title: "Cast expression to 'int'", kind: 'quickfix', diagnostics: [marker('16777233', 'text', 8)], resolve: { edits: [edit('text.length()', 'text.length()', 'text.isEmpty()'), { resource: { toString: () => 'file:///d%3A/p/B.java', path: '/d:/p/B.java' }, textEdit: { range: {}, text: '' } }] } }]);
};

test('fixes stand first with a bulb, the other actions below a line, and the changed lines beside them', browser, () => withPopup(async ({ page, rows, preview, take, shot, count }) => {
  await page.evaluate(actions); assert.deepEqual(await rows(), ["> ! Cast expression to 'int'", "* Remove local variable 'unused'", "Inspection 'Raw use of parameterized class' options", '-', 'Split into declaration and assignment']);
  assert.deepEqual(await preview(), ['4if (text.isEmpty() == 0) {', 'B.java']); assert.equal(await page.evaluate(() => widgets.isVisible), true); assert.equal(await page.locator('.rb-intents-preview .mtk5').first().textContent(), 'if'); await shot('1');
  const box = await page.locator('.rb-intents').first().boundingBox(), beside = await page.locator('.rb-intents-preview').boundingBox(); assert.deepEqual([box.x, box.y], [120, 80]); assert.ok(Math.abs(beside.x - box.x - box.width - 5) < 1 && Math.abs(beside.y - box.y) < 1);
  await page.keyboard.press('ArrowDown'); assert.deepEqual(await preview(), ['3int unused = 3;']); assert.equal(await count('.rb-intents-preview .rb-intents-gone'), 1); await shot('2');
  await page.keyboard.press('ArrowDown'); assert.match((await preview())[0], /Nothing can fix this problem/u); await page.keyboard.press('ArrowDown'); assert.deepEqual(await preview(), []); await page.keyboard.press('ArrowDown'); assert.match((await rows())[0], /^> /u);
  // Ctrl+Q puts the window away, also for the next time.
  await preview(); await page.keyboard.press('Control+q'); assert.equal(await count('.rb-intents-preview'), 0); await page.keyboard.press('ArrowDown'); assert.deepEqual(await preview(), []); await page.keyboard.press('Control+q'); assert.equal((await preview()).length, 1);
  await page.keyboard.press('Enter'); assert.equal(await count('.rb-intents'), 0); assert.deepEqual(await take(), [['hide', false], ['select', "Remove local variable 'unused'"]]); assert.equal(await page.evaluate(() => widgets.isVisible), false);
  // A click does the same, a click elsewhere and Escape close it.
  await page.evaluate(actions); await page.locator('.rb-intents-row', { hasText: 'Split' }).click(); assert.deepEqual(await take(), [['hide', false], ['select', 'Split into declaration and assignment']]); await page.evaluate(actions); await page.mouse.click(900, 500); assert.deepEqual(await take(), [['hide', true]]);
  await page.evaluate(actions); await page.keyboard.press('Escape'); assert.deepEqual(await take(), [['hide', true]]); assert.equal(await page.evaluate(() => document.activeElement.className), 'editor');
}));

test('the lines of an action that is no edit yet come from the extension, which keeps the arguments of its command', browser, () => withPopup(async ({ page, rows, preview, take }) => {
  const host = new ConvertedCommands(), action = (title, request) => ({ title, kind: 'refactor.rewrite', command: host.command({ command: 'rocketbrain.java.inspections.live', title, arguments: [request] }) });
  await page.evaluate(list => { answers.preview = [{ range: { startLineNumber: 4, startColumn: 13, endLineNumber: 4, endColumn: 13 }, text: 'int length = ' }]; open(list); }, [action('Introduce local variable', { do: 'introduce', start: 4, end: 6 })]);
  assert.deepEqual(await rows(), ['> Introduce local variable']); assert.deepEqual(await preview(), ['4if (int length = text.length() == 0) {']); assert.deepEqual((await take()).filter(([name]) => name === 'rocketbrain.java.inspections.live'), [['rocketbrain.java.inspections.live', { do: 'preview', uri: 'file:///d%3A/p/A.java', title: 'Introduce local variable' }]]);
  // One that has no lines to show, and one of another extension that is not asked.
  await page.keyboard.press('Escape'); await take(); await page.evaluate(list => { delete answers.preview; open(list); }, [action('Copy the text', { do: 'copy' }), { title: 'Something else', kind: 'refactor.rewrite', command: host.command({ command: 'other.run', title: '', arguments: [{ preview: [] }] }) }]);
  assert.deepEqual(await preview(), []); await page.keyboard.press('ArrowDown'); assert.deepEqual(await preview(), []); assert.deepEqual((await take()).filter(([, value]) => value?.do === 'preview').map(([, { title }]) => title), ['Copy the text']);
}));

test('typing looks for a row, and Escape first clears it', browser, () => withPopup(async ({ page, rows, take, shot, count }) => {
  await page.evaluate(actions); const size = await page.locator('.rb-intents').first().boundingBox(); await page.keyboard.type('var'); assert.deepEqual(await rows(), ["> * Remove local variable 'unused'"]); assert.equal(await page.locator('.rb-intents-typed').textContent(), 'var'); await shot('3');
  const now = await page.locator('.rb-intents').first().boundingBox(); assert.deepEqual([now.width, now.height], [size.width, size.height]); await page.keyboard.type('zz'); assert.deepEqual(await rows(), []); assert.equal(await page.locator('.rb-intents-blank').textContent(), 'Nothing to show'); await shot('4'); await page.keyboard.press('Enter'); assert.deepEqual(await take(), []);
  await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); assert.equal((await rows()).length, 1); await page.keyboard.press('Escape'); assert.equal((await rows()).length, 5); assert.equal(await count('.rb-intents-search:visible'), 0); await page.keyboard.press('Escape'); assert.deepEqual(await take(), [['hide', true]]);
}));

test('an action of the Java engine counts as a fix only when it is one, and what can be created keeps the order of the original', browser, () => withPopup(async ({ page, rows, take }) => {
  const look = list => page.evaluate(list => { found.unused = { id: 'unused', name: 'Unused declaration' }; open(list.map(([title, kind, code, severity]) => ({ title, kind, diagnostics: [marker(code, 'unused', severity)] }))); }, list).then(rows);
  assert.deepEqual(await look([['Wrap it', 'refactor', 'unused', 4], ['Extract to field', 'refactor.extract.field', 'unused', 4], ['Remove it', 'quickfix', 'unused', 4]]), ['> * Remove it', '-', 'Wrap it']);
  await page.keyboard.press('Escape'); assert.deepEqual(await look(["Change to 'String' (java.lang)", "Create record 'S'", "Create interface 'S'", "Change to 'Strings' (jdk.internal.x)", 'Add Java Type Import…', "Create class 'S'"].map(title => [title, 'quickfix', '9', 8])), ["> ! Create class 'S'", "! Create interface 'S'", "! Create record 'S'", "! Change to 'String' (java.lang)"]);
  // The accessors of a field are fixes while nothing uses it, and are not there otherwise.
  const accessors = [["Generate Getter for 'b'", 'source.generate.accessors', '0', 4], ["Generate Getter and Setter for 'a'", 'source.generate.accessors', '0', 4], ["Generate Setter for 'a'", 'source.generate.accessors', '0', 4]];
  await page.keyboard.press('Escape'); assert.deepEqual(await look([["Make 'a' 'final'", 'quickfix', 'Raw', 4], ["Remove field 'a'", 'quickfix', 'unused', 4], ...accessors, ["Create field for parameter 'by'", 'refactor.rewrite', '0', 4]]), ["> * Create getter and setter for 'a'", "* Create setter for 'a'", "* Make 'a' 'final'", "* Remove field 'a'", '-', "Create field for parameter 'by'"]);
  // With nothing to offer there is no list.
  await page.keyboard.press('Escape'); await take(); assert.deepEqual(await look([['Extract to field', 'refactor.extract.field', 'unused', 4]]), []); assert.deepEqual(await take(), [['hide', true]]); assert.equal(await page.evaluate(() => widgets.isVisible), false);
  // With the caret in another part of the line only its errors count.
  const word = await page.evaluate(() => marker('x', 'unused')), far = [['Remove it', 'quickfix', 'unused', 4], ['Create it', 'quickfix', '9', 8], ['Wrap it', 'refactor', 'unused', 4]];
  for (const [column, rest] of [[word.startColumn - 1, ['> ! Create it', '-', 'Wrap it']], [word.startColumn, ['> ! Create it', '* Remove it', '-', 'Wrap it']], [word.endColumn, ['> ! Create it', '* Remove it', '-', 'Wrap it']], [word.endColumn + 1, ['> ! Create it', '-', 'Wrap it']]]) { await page.evaluate(caret => { window.caret = caret; }, { lineNumber: word.startLineNumber, column }); assert.deepEqual(await look(far), rest, String(column)); await page.keyboard.press('Escape'); }
}));

test('the other actions of a Java file stand by their names, and of two equal ones the own one stays', browser, () => withPopup(async ({ page, rows, take }) => {
  const look = list => page.evaluate(list => open(list.map(([title, kind]) => ({ title, kind }))), list).then(rows), own = 'refactor.rewrite', engine = 'refactor';
  assert.deepEqual(await look([['Split variable declaration', engine], ["Invert 'if' statement", engine], ["Invert 'if' condition", own], ['Introduce local variable', own], ['Assign statement to new local variable', engine], ['Convert to static import', engine], ['Put arguments on separate lines', own], ["Replace '+' with 'formatted()'", own], ['Convert to atomic', own], ['Add Javadoc', engine], ['Add Javadoc', own], ["Add Javadoc for 'a'", engine], ['Inline Java Method Call', engine], ['Change body expression to block', engine], ["Use 'String.format' for string concatenation", engine], ['Generate Getters and Setters', engine], ['Generate toString()...', engine], ["Replace '+' with 'StringBuilder.append()'", own], ["Flip '+'", own], ['Split into declaration and assignment', own], ["Add static import for 'java.lang.Math.max'", own]]),
    ['> Introduce local variable', "Add static import for 'java.lang.Math.max'", "Flip '+'", "Invert 'if' condition", "Replace '+' with 'StringBuilder.append()'", "Replace '+' with 'formatted()'", 'Split into declaration and assignment', 'Add Javadoc', 'Convert to atomic', 'Put arguments on separate lines']);
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.deepEqual((await take()).find(([what]) => what === 'select')?.[1], 'Split into declaration and assignment');
  assert.deepEqual(await look([['Assign all parameters to new fields', engine], ['Bind constructor parameters to fields', own], ['Assign parameter to new field', engine], ["Change modifier for 'x'", engine], ["Assign parameter to field 'x'", 'refactor.rewrite'], ["Create field for parameter 'x'", own]]), ["> Assign parameter to field 'x'", 'Bind constructor parameters to fields', "Create field for parameter 'x'"]); await page.keyboard.press('Escape');
  // Where only the engine has one, it has the name of the original.
  assert.deepEqual(await look([["Convert to enhanced 'for' loop", engine], ['Replace catch clause with throws', engine], ['Create Test', engine]]), ['> Create test', "Replace with enhanced 'for'"]);
  // The engine takes a value out only when it is selected.
  const value = [['Extract to local variable', engine], ["Add final modifier for 'x'", engine], ["Change type of 'x' to 'var'", engine], ['Add Javadoc', own]]; await page.keyboard.press('Escape'); assert.deepEqual(await look(value), ['> Introduce local variable', 'Add Javadoc']);
  await page.keyboard.press('Escape'); await page.evaluate(() => { window.caret = { lineNumber: 3, column: 5 }; }); assert.deepEqual(await look(value), ['> Add Javadoc']);
  assert.deepEqual(await look([["Replace 'var' with explicit type", own], ['Convert to lambda expression', engine], ['Replace method reference with lambda', own]]), ['> Replace \'var\' with explicit type', 'Replace method reference with lambda']); await page.keyboard.press('Escape');
  // An anonymous class gets a name where it begins, not in its body.
  const kept = await page.evaluate(() => window.text), nested = async (text, caret) => { await page.evaluate(([text, caret]) => { window.text = text; window.caret = caret; }, [text, caret]); const list = await look([['Convert anonymous to nested class', engine], ['Wrap it', own]]); await page.keyboard.press('Escape'); await page.evaluate(text => { window.text = text; }, kept); return list; };
  assert.deepEqual(await nested('Runnable a = new Runnable() { int b; };', { lineNumber: 1, column: 16 }), ['> Convert to named inner class', 'Wrap it']); assert.deepEqual(await nested('Runnable a = new Runnable() { int b; };', { lineNumber: 1, column: 32 }), ['> Wrap it']); assert.deepEqual(await nested('void run() { a(); }', { lineNumber: 1, column: 15 }), ['> Convert to named inner class', 'Wrap it']);
  // Other languages keep the order of their actions.
  await page.keyboard.press('Escape'); await page.evaluate(() => { window.language = 'sql'; }); assert.deepEqual(await look([['Unqualify identifier', engine], ['Expand column list', engine]]), ['> Unqualify identifier', 'Expand column list']);
}));

test('behind a fix stands what can be done with its inspection', browser, () => withPopup(async ({ page, take, shot, sub, count }) => {
  const menu = async down => { await page.evaluate(actions); for (let i = 0; i < down; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.waitForSelector('.rb-intents-sub'); }, ask = ['rocketbrain.java.inspections.live', { uri: 'file:///d%3A/p/A.java', id: 'unused' }];
  await page.evaluate(() => { answers.about = { start: 50, all: true, places: [['statement', 'Suppress for statement'], ['member', 'Suppress for method']] }; }); await menu(1);
  assert.equal(await page.locator('.rb-intents-head').textContent(), 'Unused declaration'); assert.deepEqual(await sub(), ['> Edit inspection profile setting', "Fix all 'Unused declaration' problems in file", 'Run inspection on…', 'Disable highlighting, keep fix', 'Disable inspection', 'Suppress for statement', 'Suppress for method']); assert.equal(await count('.rb-intents-preview'), 0); await shot('5');
  assert.deepEqual(await take(), [['rocketbrain.java.inspections.live', { do: 'about', uri: 'file:///d%3A/p/A.java', id: 'unused', line: 2, column: 12 }]]); await page.keyboard.press('ArrowLeft'); assert.equal(await count('.rb-intents-sub'), 0);
  const chosen = { 0: ['rocketbrain.desktop.settingsDialog', { page: 'Editor > Inspections', inspection: 'unused' }], 1: [ask[0], { ...ask[1], do: 'fixAll' }], 2: ['rocketbrain.java.runInspection', { inspection: 'unused' }], 3: [ask[0], { ...ask[1], do: 'quiet' }], 4: [ask[0], { ...ask[1], do: 'disable' }], 6: [ask[0], { ...ask[1], do: 'suppress', start: 50, where: 'member' }] };
  await page.keyboard.press('Escape'); await take();
  for (const [at, wanted] of Object.entries(chosen)) { await menu(1); for (let i = 0; i < at; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.deepEqual((await take()).slice(1), [['hide', false], wanted]); }
  // A problem without a fix opens it at once and has no fix to keep.
  await page.evaluate(actions); await page.locator('.rb-intents-row', { hasText: 'options' }).click(); await page.waitForSelector('.rb-intents-sub'); assert.ok(!(await sub()).some(row => /keep fix/u.test(row))); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await take();
  // ⋮ opens it as well; an error has none.
  await page.evaluate(actions); assert.equal(await count('.rb-intents-chosen .rb-intents-more'), 0); await page.locator('.rb-intents-row', { hasText: 'Remove' }).hover(); await page.locator('.rb-intents-chosen .rb-intents-more').click(); await page.waitForSelector('.rb-intents-sub');
}));

test('an SQL problem has the same rows as a Java one', browser, () => withPopup(async ({ page, take, sub }) => {
  const live = 'rocketbrain.java.inspections.live', uri = 'file:///d%3A/p/A.java', id = 'SqlUnusedCteInspection';
  await page.evaluate(() => { window.language = 'sql'; window.text = 'with unused as (select 1) select 2;'; found['SqlUnusedCteInspection:unused'] = { id: 'SqlUnusedCteInspection', name: 'Unused common table expression' }; answers.about = { start: 5, all: true, places: [['file', 'Suppress for file'], ['statement', 'Suppress for statement']] }; });
  const menu = async down => { await page.evaluate(() => open([{ title: 'Remove the subquery', kind: 'quickfix', diagnostics: [marker('SqlUnusedCteInspection:unused', 'unused')] }])); await page.keyboard.press('ArrowRight'); await page.waitForSelector('.rb-intents-sub'); const rows = await sub(); for (let i = 0; i < down; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); return rows; }, wanted = { 1: [live, { uri, id, do: 'fixAll' }], 2: ['rocketbrain.java.runInspection', { inspection: id }], 5: [live, { uri, id, do: 'suppress', start: 5, where: 'file' }], 6: [live, { uri, id, do: 'suppress', start: 5, where: 'statement' }] };
  for (const [at, last] of Object.entries(wanted)) { assert.deepEqual(await menu(at), ['> Edit inspection profile setting', "Fix all 'Unused common table expression' problems in file", 'Run inspection on…', 'Disable highlighting, keep fix', 'Disable inspection', 'Suppress for file', 'Suppress for statement']); assert.deepEqual(await take(), [[live, { do: 'about', uri, id, line: 0, column: 5 }], ['hide', false], last]); }
}));

test('the submenu keeps the keys after a press beside its rows, and offers no run without a project', browser, () => withPopup(async ({ page, take, sub, count }) => {
  await page.evaluate(() => { window.language = 'sql'; window.text = 'with unused as (select 1) select 2;'; found['SqlUnusedCteInspection:unused'] = { id: 'SqlUnusedCteInspection', name: 'Unused common table expression' }; answers.about = { start: 5, all: true, places: [['file', 'Suppress for file']] }; });
  const menu = async (down = 0) => { await page.evaluate(() => open([{ title: 'Remove the subquery', kind: 'quickfix', diagnostics: [marker('SqlUnusedCteInspection:unused', 'unused')] }, { title: 'Unqualify identifier', kind: 'refactor' }])); if (down) await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.waitForSelector('.rb-intents-sub'); }, chosen = async () => (await sub()).find(row => row.startsWith('> '));
  await menu(); await page.locator('.rb-intents-head').click(); await page.keyboard.press('ArrowDown'); assert.equal(await chosen(), "> Fix all 'Unused common table expression' problems in file"); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); assert.equal(await count('.rb-intents'), 0);
  await menu(1); await page.locator('.rb-intents-off').click(); assert.equal(await count('.rb-intents-sub'), 1, 'a row that is off does nothing'); await page.keyboard.press('ArrowUp'); assert.equal(await chosen(), "> Disable 'Unqualify identifier'"); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await take();
  // The keys and a click pass over the row in a window without a folder.
  await page.evaluate(() => { window.hasProject = false; }); await menu(); assert.equal((await sub())[2], 'Run inspection on… (off)'); await page.locator('.rb-intents-off').click(); assert.deepEqual((await take()).map(([id]) => id), ['rocketbrain.java.inspections.live']); await page.keyboard.press('ArrowDown'); assert.equal(await chosen(), '> Disable highlighting, keep fix'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // The problem is gone, or nobody answers: what needs no place stays.
  for (const answer of [undefined, 'none']) { await page.evaluate(answer => { window.hasProject = true; answers.about = answer; }, answer); await menu(); assert.deepEqual(await sub(), ['> Edit inspection profile setting', 'Run inspection on…', 'Disable highlighting, keep fix', 'Disable inspection']); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); }
}));

test('an intention can be switched off, and other lists and languages keep what they had', browser, () => withPopup(async ({ page, take, sub, rows, count }) => {
  const list = language => page.evaluate(language => { window.language = language; found.bad = { id: 'SqlName', name: 'Unresolved reference' }; open([{ title: 'Qualify identifier', kind: 'refactor' }, { title: 'Unqualify identifier', kind: 'refactor' }, { title: 'Use the name', kind: 'quickfix', diagnostics: [marker('bad', 'unused')] }]); }, language);
  await list('properties'); await page.keyboard.press('ArrowRight'); await page.waitForSelector('.rb-intents-sub'); assert.deepEqual(await sub(), ['> Edit inspection profile setting', 'Disable highlighting, keep fix', 'Disable inspection'], 'Rocketbrain does not look at these files itself'); assert.deepEqual(await take(), []); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await list('sql');
  await page.locator('.rb-intents-row', { hasText: 'Unqualify' }).hover(); await page.keyboard.press('ArrowRight'); await page.waitForSelector('.rb-intents-sub'); assert.deepEqual(await sub(), ['> Edit intention settings', "Disable 'Unqualify identifier'", 'Assign shortcut… (off)']); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => settings), { 'rocketbrain.editor.disabledIntentions': ['SQL > Unqualify identifier'] }); await take();
  await page.evaluate(() => widgets.show('other', true, [], {}, { x: 1, y: 1 })); await page.evaluate(() => { window.language = ''; open([{ title: 'A' }]); }); assert.deepEqual(await take(), [['own list', 'other'], ['own list', 'codeActionWidget']]);
  // Near the lower edge it stands above the line.
  await page.evaluate(() => { window.language = 'java'; open([{ title: 'A' }, { title: 'B' }], { x: 980, y: 510, height: 20 }); }); await page.waitForSelector('.rb-intents'); const box = await page.locator('.rb-intents').boundingBox(); assert.ok(box.y + box.height <= 490 && box.x + box.width <= 1000, JSON.stringify(box)); assert.deepEqual(await rows(), ['> A', 'B']);
  await page.evaluate(() => made.dispose()); assert.equal(await count('.rb-intents'), 0); assert.equal(await page.evaluate(() => widgets.isVisible), false); await take(); await page.evaluate(() => widgets.show('codeActionWidget')); assert.deepEqual(await take(), [['own list', 'codeActionWidget']]);
}));
