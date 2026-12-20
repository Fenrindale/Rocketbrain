'use strict';

// Messages, Evaluate JSONPath, Find by XPath, the windows of Tools > XML Actions, the custom folding list and the encoding of special
// characters (desktop/workbench/rocketbrainMessagesWindow.ts, rocketbrainMarkupWindows.ts and rocketbrainMarkupConnect.ts).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 }, workbench = path.join(__dirname, '..', 'desktop', 'workbench');
const build = async (entry, more) => (await esbuild.build({ bundle: true, write: false, logLevel: 'silent', ...entry, ...more })).outputFiles[0].text;
const load = async name => { const module = { exports: {} }; Function('module', 'exports', await build({ entryPoints: [path.join(workbench, name)] }, { format: 'cjs', platform: 'node' }))(module, module.exports); return module.exports; };
// Code OSS and its editor are stood in for by the page.
const services = { name: 'code-oss', setup(made) {
  made.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\/|rocketbrainHttpViewer/ }, ({ path: name }) => ({ path: name, namespace: 'code-oss' }));
  made.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: `export const CommandsRegistry = { registerCommand(id, run) { window.commands[id] = run; return { dispose() { delete window.commands[id]; } }; } }; export const URI = { parse: text => ({ text, toString: () => text }) }; export const ITextModelService = 'texts', IInstantiationService = 'make'; export const createHttpViewer = (accessor, make, options) => window.makeViewer(options); export const MessageController = { get: editor => ({ showMessage: (text, at) => (window.hints ??= []).push([text, at]) }) };` }));
} };
const wait = async (read, want, label) => { let seen; for (let turn = 0; turn < 150; turn++) { seen = await read(); try { assert.deepEqual(seen, want); return; } catch { await new Promise(done => setTimeout(done, 20)); } } assert.deepEqual(seen, want, label); };

test('special characters are written by their names in the texts and values of the chosen stretch only', async () => {
  const { encodeMarkup } = await load('rocketbrainMarkupWindows.ts');
  const text = '<?xml version="1.0"?>\n<!-- a > b -->\n<shelf name="a > b \'c\'" note=\'"x" é\'>1 > 2 "two" \'three\' é © &amp; &#169; a & b</shelf>';
  assert.equal(encodeMarkup(text), '<?xml version="1.0"?>\n<!-- a > b -->\n<shelf name="a &gt; b &apos;c&apos;" note=\'&quot;x&quot; &eacute;\'>1 &gt; 2 &quot;two&quot; &apos;three&apos; &eacute; &copy; &amp; &#169; a &amp; b</shelf>');
  const at = text.indexOf('1 > 2'); assert.equal(encodeMarkup(text, at, at + 11), '1 &gt; 2 &quot;two&quot;'); assert.equal(encodeMarkup(text, 2, 30), text.slice(2, 30));
  // A loose sign is text, and so are letters without a name.
  assert.equal(encodeMarkup('<a>1 < 2, 한글 – ½</a>'), '<a>1 &lt; 2, 한글 &ndash; &frac12;</a>'); assert.equal(encodeMarkup('<!DOCTYPE a [<!ENTITY b "c > d">]><a/>'), '<!DOCTYPE a [<!ENTITY b "c > d">]><a/>'); assert.equal(encodeMarkup('<![CDATA[a > b]]>'), '<![CDATA[a > b]]>');
  assert.equal(encodeMarkup('<script>a > b</script><p>a > b', 0, undefined, true), '<script>a > b</script><p>a &gt; b'); assert.equal(encodeMarkup('<p title="a>b">x</p>'), '<p title="a&gt;b">x</p>');
});

test('the regions of one kind of mark, with the ones inside another further in', async () => {
  const { customRegions } = await load('rocketbrainMarkupWindows.ts'), lines = ['class A {', '  //region Doors', '  int a;', '    // region Inner doors', '    //endregion', '  // endregion', '  // <editor-fold desc="Windows">', '  // </editor-fold>', '  //region Open', '}'];
  assert.deepEqual(customRegions(lines), [{ name: 'Doors', line: 2, column: 3, level: 0 }, { name: 'Inner doors', line: 4, column: 5, level: 1 }]);
  assert.deepEqual(customRegions(lines.slice(6, 8)).map(region => region.name), ['Windows']); assert.deepEqual(customRegions(['<!-- region Head -->', '<a/>', '<!-- endregion -->', '# region One', '# endregion', '--region', '--endregion']).map(region => region.name), ['Head', 'One', 'region']); assert.deepEqual(customRegions(['int region = 1;', 'String s = "//region";']), []);
});

test('messages stand below their files, each kind shown or not', async () => {
  const { messageRows } = await load('rocketbrainMessagesWindow.ts'), item = (weight, line, file = 'a.xml') => ({ weight, line, column: 7, message: `${weight} here`, uri: `file:///${file}`, path: `D:\\p\\${file}` });
  const list = [item('error', 8), item('warning', 9), item('info', 2, 'b.xsd'), item('error', 1)], rows = (info, warnings) => messageRows(list, { info, warnings }).map(row => [row.text, row.file, ...row.rows.map(inner => inner.text)]);
  assert.deepEqual(rows(true, true), [['D:\\p\\a.xml', 'a.xml', 'Error:(8, 7)  error here', 'Warning:(9, 7)  warning here', 'Error:(1, 7)  error here'], ['D:\\p\\b.xsd', 'b.xsd', 'Information:(2, 7)  info here']]);
  assert.deepEqual(rows(false, false), [['D:\\p\\a.xml', 'a.xml', 'Error:(8, 7)  error here', 'Error:(1, 7)  error here']]);
});

async function withWindows(work, { width = 1000, height = 640, saved = {} } = {}) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage({ viewport: { width, height } }), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000);
    const styles = ['helpers/webview-palette.css', '../desktop/workbench/rocketbrainWorkbench.css'].map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n');
    await page.setContent(`<!doctype html><style>${styles}\nbody{margin:0}.monaco-workbench{position:relative;width:100vw;height:100vh;font-family:"Segoe UI",sans-serif;font-size:13px;color:var(--vscode-foreground);background:var(--vscode-editor-background)}.codicon{display:inline-block;width:16px;height:16px}.tool{position:absolute;display:flex;flex-direction:column}.tool>.title{display:flex;height:40px}.tool>.title>div{display:flex;align-items:center}.pane{position:relative;flex:1}.pane-body{height:100%}#messages{left:0;right:0;bottom:0;height:260px}#jsonPath{top:0;right:0;width:420px;height:370px}</style>
<div class="monaco-workbench rb-workbench vs-dark">${['messages', 'jsonPath'].map(id => `<div class="part tool" id="${id}" hidden><div class="title"><div><span class="title-label">${id}</span><span><button class="options"></button></span></div></div><div class="pane"><div class="pane-body"></div></div></div>`).join('')}<textarea id="editor"></textarea></div>`);
    await page.addScriptTag({ content: await build({ stdin: { contents: "export * from './rocketbrainMarkupConnect'; export * from './rocketbrainMarkupWindows'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbench, loader: 'ts' } }, { plugins: [services], format: 'iife', globalName: 'markup', platform: 'browser' }) });
    await page.evaluate(saved => {
      const store = new Map(Object.entries(saved)), root = document.querySelector('.monaco-workbench'); window.commands = {}; window.calls = []; window.answers = {}; window.mode = 'java'; let closeDialog, close;
      window.makeViewer = ({ box, label, write }) => { const area = document.createElement('textarea'); area.setAttribute('aria-label', label); area.readOnly = !write; area.style.cssText = 'width:100%;height:100%;box-sizing:border-box'; box.append(area); return { show(shown) { area.value = shown.text; area.dataset.language = shown.language; }, text: () => area.value, layout() { window.laid = (window.laid ?? 0) + 1; }, focus: () => area.focus(), dispose: () => area.remove(), wrap() {}, scroll() {} }; };
      const model = { text: '', language: 'json', getLanguageId: () => model.language, getLinesContent: () => model.text.split('\n') }, editorArea = document.querySelector('#editor');
      window.editor = { model, uri: 'file:///d%3A/p/data.json', caret: undefined, getModel: () => model, getPosition: () => editor.caret, setPosition: next => { editor.caret = next; }, revealLineInCenterIfOutsideViewport() {}, focus: () => editorArea.focus() };
      const resource = () => editor.uri && { scheme: 'file', path: editor.uri.slice(7), toString: () => editor.uri }, accessor = { get: name => name === 'texts' ? { createModelReference: async uri => ({ object: { textEditorModel: { getValue: () => `text of ${uri.text}` } }, dispose() {} }) } : { invokeFunction: run => run(accessor) } };
      const tool = id => { const part = document.getElementById(id); return { show: async () => { calls.push([`show ${id}`]); part.hidden = false; refresh(); }, hide: () => { calls.push([`hide ${id}`]); part.hidden = true; refresh(); }, pane: () => part.querySelector('.pane') }; };
      const refresh = window.refresh = () => { for (const id of ['messages', 'jsonPath']) made.update(document.querySelector(`#${id} .options`), document.getElementById(id).hidden ? undefined : id); };
      const call = async (command, ...args) => { if (commands[command]) return commands[command](accessor, ...args); calls.push([command, ...args]); const answer = answers[command]; const value = typeof answer === 'function' ? await answer(...args) : answer; if (value instanceof Error) throw value; return value; };
      const made = window.made = markup.connectMarkup({ root, mode: () => mode, run: call, say: error => calls.push(['say', String(error?.message ?? error)]), copy: text => calls.push(['copy', text]), read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value), menu(point, label, entries) { close?.(); close = markup.showRecordedMenu(root, point, label, entries); },
        command: (id, run) => { commands[id] = (_, ...args) => run(...args); return { dispose() { delete commands[id]; } }; }, folder: () => 'D:\\p\\', searched: () => window.searched === true, changed: refresh, dialogs: { root, get closeDialog() { return closeDialog; }, set closeDialog(value) { closeDialog = value; }, focusBack: previous => previous?.focus() },
        service: { get activeEditor() { return resource() && { resource: resource() }; }, activeTextEditorControl: editor, activeEditorPane: { focus: () => editorArea.focus() }, openEditor: async input => { calls.push(['open', input.resource.text, input.options.selection.startLineNumber, input.options.selection.startColumn, input.options.preserveFocus]); } }, messages: tool('messages'), jsonPath: tool('jsonPath') });
      window.act = (command, ...args) => call(`rocketbrain.desktop.${command}`, ...args); window.store = store;
    }, saved);
    const menu = () => page.$$eval('.rb-tool-window-context-menu > *', items => items.map(item => `${item.getAttribute('aria-checked') === 'true' ? '* ' : ''}${item.textContent.trim() || '-'}${item.getAttribute('aria-keyshortcuts') ? ` ${item.getAttribute('aria-keyshortcuts')}` : ''}`)), pick = title => page.locator('.rb-tool-window-context-item', { hasText: title }).first().click(), shot = name => process.env.RB_PD_SHOTS ? page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `mk-${name}.png`) }) : undefined;
    await work({ page, menu, pick, shot, calls: () => page.evaluate(() => window.calls.splice(0)), act: (...args) => page.evaluate(args => window.act(...args), args), start: (...args) => page.evaluate(args => { void window.act(...args); }, args), button: name => page.getByRole('button', { name, exact: true }), tabs: id => page.$$eval(`#${id} [role=tab]`, items => items.map(item => `${item.getAttribute('aria-selected') === 'true' ? '* ' : ''}${item.getAttribute('aria-label')}`)), focused: () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.id ?? '') });
    assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}

test('a check opens its tab in Messages, with its files, toggles, menu and export', browser, () => withWindows(async ({ page, menu, pick, shot, calls, act, button, tabs, focused }) => {
  const item = (weight, line, file = 'wrong.xml') => ({ weight, line, column: 7, message: `${weight} of the line`, uri: `file:///d%3A/p/${file}`, path: `D:\\p\\${file}` }), told = (id, state, messages = [], quiet) => act('messages.told', { id, title: `Validate ${id}`, state, messages, quiet, again: { command: 'again', args: [id] }, halt: { command: 'halt', args: [id] } });
  const rows = () => page.$$eval('#messages .rb-gitw-row', list => list.map(row => `${row.getAttribute('aria-selected') === 'true' ? '* ' : ''}${row.querySelector('.rb-gitw-text').textContent}`)), blank = () => page.$eval('#messages .rb-gitw-blank', node => node.textContent);
  // A check that nobody saw begin is over already.
  await told('gone.xml', 'done'); assert.deepEqual(await calls(), []);
  await told('wrong.xml', 'running'); assert.deepEqual(await calls(), [['show messages']]); assert.deepEqual(await tabs('messages'), ['* Validate wrong.xml']); assert.equal(await blank(), 'Checking…');
  assert.deepEqual([await button('Rerun').isDisabled(), await button('Stop').isDisabled()], [true, false]); await button('Stop').click(); assert.deepEqual(await calls(), [['halt', 'wrong.xml']]);
  await told('wrong.xml', 'done', [item('error', 8), item('warning', 9), item('info', 10, 'far.xsd')]); assert.deepEqual(await rows(), ['* D:\\p\\wrong.xml', 'Error:(8, 7)  error of the line', 'Warning:(9, 7)  warning of the line', 'D:\\p\\far.xsd', 'Information:(10, 7)  info of the line']);
  await shot('messages'); await button('Rerun').click(); assert.deepEqual(await calls(), [['again', 'wrong.xml']]);
  await button('Show Warnings').click(); assert.equal((await rows()).length, 4); await button('Show Information').click(); assert.equal((await rows()).length, 2); assert.equal(await button('Show Information').getAttribute('aria-pressed'), 'false'); await button('Show Information').click(); await button('Show Warnings').click();
  // Enter goes to the line; a single click only when that is wanted.
  const error = page.locator('#messages .rb-gitw-row', { hasText: 'Error:(8' }); await error.click(); assert.deepEqual(await calls(), []); await page.keyboard.press('Enter'); assert.deepEqual(await calls(), [['open', 'file:///d%3A/p/wrong.xml', 8, 7, false]]);
  await error.click({ button: 'right' }); assert.deepEqual(await menu(), ['Copy Ctrl+C', 'Navigate with Single Click', '-', 'Expand All Ctrl+NumPad +', 'Collapse All Ctrl+NumPad -', '-', 'Export to Text File Alt+O']); await shot('messages-menu'); await pick('Navigate with Single Click');
  await page.locator('#messages .rb-gitw-row', { hasText: 'Warning:(9' }).click(); assert.deepEqual(await calls(), [['open', 'file:///d%3A/p/wrong.xml', 9, 7, true]]);
  await page.keyboard.press('Control+c'); assert.deepEqual(await calls(), [['copy', 'Warning:(9, 7)  warning of the line']]);
  await error.click({ button: 'right' }); await pick('Collapse All'); assert.equal((await rows()).length, 2); await calls();
  await page.keyboard.press('Control+='); assert.equal((await rows()).length, 5); await page.keyboard.press('Alt+o'); const text = page.getByRole('textbox', { name: 'Text to export' }); await text.waitFor();
  assert.equal(await text.inputValue(), ['D:\\p\\wrong.xml', '    Error:(8, 7)  error of the line', '    Warning:(9, 7)  warning of the line', 'D:\\p\\far.xsd', '    Information:(10, 7)  info of the line'].join('\n')); await button('Save').click();
  await wait(async () => (await calls()).map(([name, value]) => [name, value.path]), [['rocketbrain.java.hierarchy.save', 'D:\\p\\messages.txt']]);
  // Another file has a tab of its own. The closed files of each tab stay closed.
  await told('b.xsd', 'running'); await told('b.xsd', 'done', [], 'All is well'); assert.deepEqual(await tabs('messages'), ['Validate wrong.xml', '* Validate b.xsd']); assert.equal(await blank(), 'All is well'); await shot('messages-quiet'); await calls();
  await page.getByRole('tab', { name: 'Validate wrong.xml' }).click(); assert.equal((await rows()).length, 5); assert.equal(await focused(), 'Messages'); await page.keyboard.press('Escape'); assert.equal(await focused(), 'editor');
  await page.getByRole('tab', { name: 'Validate wrong.xml' }).click({ button: 'middle' }); assert.deepEqual(await tabs('messages'), ['* Validate b.xsd']); assert.deepEqual(await calls(), []); await act('messages.closeAll'); assert.deepEqual(await calls(), [['hide messages']]);
  assert.deepEqual(JSON.parse(await page.evaluate(() => store.get('rocketbrain.workbench.messagesWindow.v1'))), { info: true, warnings: true, single: true });
}));

test('Evaluate JSONPath has a tab for the file in front and for texts of one\'s own', browser, () => withWindows(async ({ page, menu, pick, shot, calls, act, button, tabs, focused }) => {
  await page.evaluate(() => { answers['rocketbrain.markup.jsonPath'] = ({ path, text, places }) => path === '$.no' ? { problem: "Nothing stands at $['no']" } : { text: `${places ? 'places' : 'values'} of ${path} in ${text}` }; }); const field = page.getByRole('textbox', { name: 'JSONPath expression' }), result = page.getByRole('textbox', { name: 'Result' });
  await act('markup.jsonPath'); assert.deepEqual(await tabs('jsonPath'), ['* File data.json']); assert.equal(await focused(), 'JSONPath expression'); assert.equal(await field.inputValue(), '$..*'); assert.deepEqual(await calls(), [['show jsonPath']]); await shot('json-first');
  await page.keyboard.type('$.a'); await page.keyboard.press('Enter'); await result.waitFor(); assert.equal(await result.inputValue(), 'values of $.a in text of file:///d%3A/p/data.json'); assert.deepEqual(await calls(), [['rocketbrain.markup.jsonPath', { text: 'text of file:///d%3A/p/data.json', path: '$.a', places: false, quiet: false, list: false, leaf: false, strict: false }]]); assert.equal(await focused(), 'JSONPath expression');
  await shot('json-result'); await button('Output: Matching Values').click(); assert.deepEqual(await menu(), ['* Matching Values', 'Path Expressions']); await pick('Path Expressions'); await wait(() => result.inputValue(), 'places of $.a in text of file:///d%3A/p/data.json'); await calls();
  await button('Options').click(); assert.deepEqual(await menu(), ['Suppress Exceptions During Evaluate', 'Always Return Result List', 'Return Null for Missing Leaf', 'Require All Properties']); await pick('Always Return'); await wait(async () => (await calls()).map(([, request]) => request.list), [true]);
  await field.fill('$.no'); await field.press('Enter'); await wait(() => page.locator('.rb-jp-problem').textContent(), "Nothing stands at $['no']"); await shot('json-nothing');
  await button('Expressions History').click(); assert.deepEqual(await menu(), ['$.no', '$.a']); await pick('$.a'); await wait(() => result.inputValue(), 'places of $.a in text of file:///d%3A/p/data.json');
  // The same file keeps its tab; with another kind of file in front a text of one's own is asked about.
  await act('markup.jsonPath'); assert.equal((await tabs('jsonPath')).length, 1); await page.evaluate(() => { editor.model.language = 'xml'; }); await act('markup.jsonPath'); assert.deepEqual(await tabs('jsonPath'), ['File data.json', '* Snippet']);
  const input = page.getByRole('textbox', { name: 'JSON input' }); assert.equal(await input.inputValue(), '{\n\n}'); await input.fill('[1]'); await field.fill('$[0]'); await field.press('Enter'); await wait(() => result.inputValue(), 'places of $[0] in [1]'); await shot('json-snippet');
  await button('New Snippet').click(); assert.deepEqual(await tabs('jsonPath'), ['File data.json', 'Snippet', '* Snippet']); await button('Close File data.json').click(); assert.deepEqual(await tabs('jsonPath'), ['Snippet', '* Snippet']); await field.press('Escape'); assert.equal(await focused(), 'editor'); await calls();
  await act('jsonPath.closeAll'); assert.deepEqual(await calls(), [['hide jsonPath']]);
}));

test('the window opened from its button begins with the file in front', browser, () => withWindows(async ({ page, tabs }) => {
  await page.evaluate(() => { document.querySelector('#jsonPath').hidden = false; refresh(); }); await wait(() => tabs('jsonPath'), ['* File data.json']); await page.evaluate(() => { document.querySelector('#jsonPath').hidden = true; refresh(); document.querySelector('#jsonPath').hidden = false; refresh(); }); assert.deepEqual(await tabs('jsonPath'), ['* File data.json']);
}));

test('Find by XPath asks for the expression, its place and its way', browser, () => withWindows(async ({ page, shot, calls, start, button, focused }) => {
  await page.evaluate(() => { Object.assign(answers, { 'rocketbrain.project.findModules': [{ name: 'app' }, { name: 'lib' }], 'rocketbrain.project.findScopes': [{ id: 'all', label: 'All Places' }, { id: 'previous', label: 'Files in previous search result' }, { id: 'open', label: 'Open Files', off: true }], 'rocketbrain.markup.checkXPath': text => text.includes('!!') ? 'A name is missing' : undefined, 'rocketbrain.desktop.pickPath': 'D:\\far' }); });
  await start('markup.findByXPath'); const dialog = page.getByRole('dialog', { name: 'Find by XPath Expression' }), field = page.getByRole('textbox', { name: 'XPath expression' }); await dialog.waitFor(); assert.equal(await focused(), 'XPath expression'); assert.equal(await button('Find').isDisabled(), true); assert.equal(await page.getByLabel('Open in new tab').isDisabled(), true); await shot('xpath');
  const box = await dialog.boundingBox(); assert.equal(box.width, 499); assert.ok(Math.abs(box.height - 420) <= 14, String(box.height));
  await page.keyboard.type('//!!'); await button('Find').click(); await page.getByRole('alert').filter({ hasText: 'A name is missing' }).waitFor(); await field.fill('//box'); await page.getByLabel('Directory:', { exact: true }).check(); await button('Find').click(); await page.getByRole('alert').filter({ hasText: 'Enter a folder' }).waitFor();
  await dialog.getByRole('button', { name: 'Browse' }).click(); await page.getByLabel('Recursively').uncheck(); await calls(); await page.keyboard.press('Control+Enter'); await wait(async () => (await calls()).slice(-1), [['rocketbrain.markup.xpath', { expression: '//box', kind: 'directory', directory: 'D:\\far', recursive: false }]]); assert.equal(await dialog.count(), 0);
  // Edit Expression comes back with what was asked; Advanced has a field of several lines and the way to match.
  await page.evaluate(() => { window.searched = true; }); await start('markup.findByXPath', { expression: '//box', kind: 'module', module: 'lib' }); await dialog.waitFor(); await page.waitForFunction(() => document.querySelector('select[aria-label="Module"]').options.length === 2); assert.equal(await page.getByRole('combobox', { name: 'Module' }).inputValue(), 'lib');
  await button('Advanced').click(); assert.equal(await field.evaluate(node => node.tagName), 'TEXTAREA'); assert.equal(await field.inputValue(), '//box'); await shot('xpath-advanced'); const large = await dialog.boundingBox(); assert.ok(Math.abs(large.height - 582) <= 16, String(large.height)); await page.getByLabel('Match pattern on each node').check(); await page.getByLabel('Open in new tab').check();
  await field.fill('box\n  [@id]'); await calls(); await button('Find').click(); await wait(async () => (await calls()).slice(-1), [['rocketbrain.markup.xpath', { expression: 'box\n  [@id]', kind: 'module', each: true, module: 'lib', newTab: true }]]);
  // The window stays as it was; the arrows go through the expressions of before.
  await start('markup.findByXPath'); await dialog.waitFor(); assert.equal(await button('Simple').count(), 1); await button('Previous Expression').click(); assert.equal(await field.inputValue(), 'box\n  [@id]'); await button('Previous Expression').click(); assert.equal(await field.inputValue(), '//box'); assert.equal(await button('Previous Expression').isDisabled(), true); await button('Next Expression').click(); await button('Next Expression').click(); assert.equal(await field.inputValue(), '');
  await page.getByLabel('Custom:', { exact: true }).check(); assert.deepEqual(await page.getByRole('combobox', { name: 'Custom scope' }).locator('option').allTextContents(), ['All Places', 'Open Files']); await calls(); await button('Edit Scopes').click(); await wait(calls, [['rocketbrain.desktop.settingsDialog', { page: 'Appearance & Behavior > Scopes' }]]); assert.equal(await dialog.count(), 0);
}));

test('the windows of XML Actions make a schema, a document and another kind of schema', browser, () => withWindows(async ({ page, shot, calls, start, button, menu, pick }) => {
  await page.evaluate(() => { answers['rocketbrain.markup.about'] = value => ({ path: String(value).replace('file:///d%3A/p/', 'D:\\p\\'), folder: 'D:\\p', name: 'data.xml', base: 'data', elements: ['shelf', 'box'] }); });
  await start('markup.generateXsd'); let dialog = page.getByRole('dialog', { name: 'Generate Schema From Instance Document' }); await dialog.waitFor(); await shot('xsd'); let box = await dialog.boundingBox(); assert.equal(box.width, 362); assert.ok(Math.abs(box.height - 320) <= 14, String(box.height));
  assert.equal(await page.getByLabel('Result schema file name').last().inputValue(), 'data.xsd'); await page.getByRole('textbox', { name: 'Instance document path' }).fill('D:\\q\\other.xml'); assert.equal(await page.getByRole('textbox', { name: 'Result schema file name' }).inputValue(), 'other.xsd');
  await page.getByRole('combobox', { name: 'Design type' }).selectOption('elements'); await page.getByRole('textbox', { name: 'Detect enumerations limit' }).fill('x'); assert.equal(await button('OK').isDisabled(), true); await page.getByRole('textbox', { name: 'Detect enumerations limit' }).fill('3'); await calls();
  await page.evaluate(() => { answers['rocketbrain.markup.generateXsd'] = request => request.replace ? { file: 'x' } : { exists: 'other.xsd' }; }); await button('OK').click(); const ask = page.getByRole('alertdialog'); await ask.waitFor(); assert.match(await ask.textContent(), /other\.xsd exists already\. Replace it\?/u); await ask.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('.rb-mk-status', { hasText: 'Status: other.xsd exists already.' }).waitFor(); await button('OK').click(); await ask.getByRole('button', { name: 'Replace' }).click(); await page.waitForFunction(() => !document.querySelector('.rb-gitd')); const want = { path: 'D:\\q\\other.xml', name: 'other.xsd', design: 'elements', smart: false, limit: 3 }; assert.deepEqual(await calls(), [want, want, { ...want, replace: true }].map(request => ['rocketbrain.markup.generateXsd', request]));

  await start('markup.generateXml'); dialog = page.getByRole('dialog', { name: 'Generate Instance Document From Schema' }); await dialog.waitFor(); await shot('xml'); box = await dialog.boundingBox(); assert.equal(box.width, 342); assert.ok(Math.abs(box.height - 302) <= 14, String(box.height)); assert.equal(await page.getByRole('textbox', { name: 'Element name' }).inputValue(), 'shelf');
  await button('Elements').click(); assert.deepEqual(await menu(), ['shelf', 'box']); await pick('box'); await page.getByLabel('Enable unique check').uncheck(); await page.evaluate(() => { answers['rocketbrain.markup.generateXml'] = Error('data.xml:3:4 wrong'); }); await calls(); await button('OK').click(); await page.locator('.rb-mk-status.rb-mk-wrong', { hasText: 'Status: data.xml:3:4 wrong' }).waitFor(); await shot('xml-wrong');
  assert.deepEqual(await calls(), [['rocketbrain.markup.generateXml', { path: 'D:\\p\\data.json', name: 'data.xml.xml', element: 'box', restriction: true, unique: false }]]); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.rb-gitd'));

  await start('markup.convert'); dialog = page.getByRole('dialog', { name: 'Convert Schema File' }); await dialog.waitFor(); await shot('convert'); box = await dialog.boundingBox(); assert.equal(box.width, 516); assert.ok(Math.abs(box.height - 346) <= 14, String(box.height)); assert.deepEqual([await button('Advanced…').isDisabled(), await page.getByRole('textbox', { name: 'Line Length' }).isDisabled()], [true, true]);
  await page.getByLabel('RELAX NG - Compact Syntax').check(); await page.getByRole('textbox', { name: 'Line Length' }).fill('80'); await calls(); await button('OK').click(); await wait(calls, [['rocketbrain.markup.convert', { path: 'D:\\p\\data.json', kind: 'rnc', encoding: 'UTF-8', indent: 4, width: 80, folder: 'D:\\p' }]]); assert.equal(await dialog.count(), 0);
  // The rows that need no window, and what cannot be done.
  await start('markup.validate'); await wait(calls, [['rocketbrain.markup.validate', 'file:///d%3A/p/data.json']]); await page.evaluate(() => { answers['rocketbrain.markup.generateDtd'] = Error('The document has a DOCTYPE already.'); }); await start('markup.generateDtd'); await wait(async () => (await calls()).slice(-1), [['say', 'The document has a DOCTYPE already.']]);
  await page.evaluate(() => { mode = 'database'; }); await start('markup.convert'); await start('markup.validate'); assert.deepEqual(await calls(), []);
}));

test('Custom Folding lists the regions in the middle of the window and goes to the chosen one', browser, () => withWindows(async ({ page, shot, start, focused }) => {
  // Without regions a hint above the caret says so, as in IntelliJ IDEA and DataGrip 2026.3 (docs/desktop-04340-custom-folding-datagrip.md).
  await page.evaluate(() => { editor.caret = { lineNumber: 1, column: 1 }; }); await start('markup.customFolding'); assert.equal(await page.getByRole('listbox', { name: 'Go to Custom Folding' }).count(), 0);
  assert.deepEqual(await page.evaluate(() => window.hints), [['This file has no custom folding regions.', { lineNumber: 1, column: 1 }]]);
  // DataGrip mode says it too: in the installed 0.434.0 the key reached the command, which left DataGrip mode out.
  await page.evaluate(() => { mode = 'database'; }); await start('markup.customFolding'); assert.equal(await page.evaluate(() => window.hints.length), 2);
  await page.evaluate(() => { mode = 'java'; window.hints.length = 1; editor.caret = undefined; });
  await start('markup.customFolding'); assert.equal(await page.evaluate(() => window.hints.length), 1, 'no caret, no hint'); await page.evaluate(() => { editor.model.text = '  //region Doors\n    //region Inner doors\n    //endregion\n  //endregion'; }); const list = page.getByRole('listbox', { name: 'Go to Custom Folding' }), caret = () => page.evaluate(() => editor.caret ?? null);
  await start('markup.customFolding'); await list.waitFor(); await shot('folding'); const box = await page.locator('.rb-mk-regions').boundingBox(); assert.ok(Math.abs(box.x + box.width / 2 - 500) <= 1 && Math.abs(box.y + box.height / 2 - 320) <= 1); assert.ok(Math.abs(box.height - 95) <= 4, String(box.height));
  await page.keyboard.press('Escape'); assert.equal(await list.count(), 0); assert.equal(await caret(), null); await start('markup.customFolding'); await list.waitFor(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await wait(caret, { lineNumber: 2, column: 5 }); assert.equal(await focused(), 'editor');
  await start('markup.customFolding'); await list.getByRole('option', { name: 'Doors', exact: true }).click(); await wait(caret, { lineNumber: 1, column: 3 }); await start('markup.customFolding'); await list.waitFor(); await page.mouse.click(5, 5); await wait(() => list.count(), 0);
}));
