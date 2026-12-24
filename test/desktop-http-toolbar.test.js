'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 }, workbench = path.join(__dirname, '..', 'desktop', 'workbench');
const build = async (entry, more) => (await esbuild.build({ bundle: true, write: false, logLevel: 'silent', ...entry, ...more })).outputFiles[0].text;
const load = async () => { const module = { exports: {} }; Function('module', 'exports', await build({ entryPoints: [path.join(workbench, 'rocketbrainHttpToolbar.ts')] }, { format: 'cjs', platform: 'node' }))(module, module.exports); return module.exports; };
// Services of Code OSS that are named only; the page gives what they do.
const services = { name: 'code-oss', setup(made) {
  made.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, ({ path: name }) => ({ path: name, namespace: 'code-oss' }));
  made.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: `export const CommandsRegistry = { registerCommand(id, run) { (globalThis.commands ??= {})[id] = run; return { dispose() { delete globalThis.commands[id]; } }; } };` }));
} };
const rows = entries => entries.map(entry => entry === '-' ? '-' : entry.caption ? `[${entry.caption}]` : `${entry.checked ? '* ' : ''}${entry.title}${entry.run ? '' : ' (off)'}`);
const state = (more = {}) => ({ file: 'D:/p/a.http', environments: { own: ['dev', 'prod'], others: [{ name: 'far', folder: 'x' }] }, chosen: '', log: false, lines: [1, 6], ...more });

test('the lists of the bar hold the rows of the original with what they do', async () => {
  const { httpAddRows, httpEnvironmentRows, httpExampleRows, httpEnvironmentLabel } = await load(), calls = [], run = (...args) => () => calls.push(args);
  assert.deepEqual(rows(httpAddRows(run, 'u', state())), ['[New…]', 'GET Request', '-', 'POST Text Body', 'POST Parameters Body', 'POST Form with a Text Field', 'POST Form with a File Field', '-', 'GraphQL Query Request', 'WebSocket Request', '-', 'Variable in Public File (off)', 'Variable in Private File (off)', 'Auth Configuration (off)']);
  for (const row of httpAddRows(run, 'u', state({ chosen: 'dev' })).slice(-3)) row.run();
  assert.deepEqual(calls.splice(0), [['rocketbrain.http.addVariable', { uri: 'u', hidden: false }], ['rocketbrain.http.addVariable', { uri: 'u', hidden: true }], ['rocketbrain.http.addAuth', { uri: 'u' }]]);
  assert.deepEqual(rows(httpEnvironmentRows(run, 'u', state({ chosen: 'prod' }))), ['No Environment', '-', '[For File]', 'dev', '* prod', '-', '[From Whole Project]', 'far', '-', '<Select Environment Before Run>', '-', 'Add Environment to Public File…', 'Add Environment to Private File…']);
  assert.deepEqual(rows(httpEnvironmentRows(run, 'u', state({ environments: { own: [], others: [] } }))), ['* No Environment', '-', 'Add Environment to Public File…', 'Add Environment to Private File…']);
  httpEnvironmentRows(run, 'u', state())[3].run(); assert.deepEqual(calls.splice(0), [['rocketbrain.http.chooseEnvironment', { uri: 'u', name: 'dev' }]]);
  const examples = httpExampleRows(run); assert.deepEqual([rows(examples)[0], rows(examples).at(-1), examples.length], ['[Open HTTP Requests Collection]', 'Open HTTP Client Help (off)', 14]);
  // Every collection of the list is in the extension.
  for (const row of examples) if (row.run) row.run();
  for (const [command, name] of calls) { assert.equal(command, 'rocketbrain.http.examples'); assert.ok(fs.existsSync(path.join(__dirname, '..', 'media', 'http-examples', `${name}.http`)), name); }
  assert.deepEqual(['', '?', 'dev'].map(httpEnvironmentLabel), ['No Environment', '<Select Environment Before Run>', 'dev']);
});

async function withEditors(work) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage({ viewport: { width: 1100, height: 560 } }), errors = [], calls = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000); await page.exposeFunction('outside', (...args) => { calls.push(args); });
    const styles = ['helpers/webview-palette.css', '../desktop/workbench/rocketbrainWorkbench.css'].map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n');
    await page.setContent(`<!doctype html><style>${styles}\nbody{margin:0}.monaco-workbench{position:relative;width:100vw;height:100vh;font-family:"Segoe UI",sans-serif;font-size:13px;color:var(--vscode-foreground);background:var(--vscode-editor-background)}.codicon{display:inline-block;width:16px;height:16px}.breadcrumbs-below-tabs{height:34px}.breadcrumbs-below-tabs:not(.rb-http-host){height:0}</style>
<div class="monaco-workbench rb-workbench vs-dark"><div class="part editor"><div class="editor-group-container"><div class="breadcrumbs-below-tabs"><div class="breadcrumbs-control">crumbs</div></div><div class="monaco-editor" id="first"></div></div></div></div>`);
    await page.addScriptTag({ content: await build({ stdin: { contents: "export * from './rocketbrainHttpConnect'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbench, loader: 'ts' } }, { plugins: [services], format: 'iife', globalName: 'http', platform: 'browser' }) });
    await page.evaluate(() => {
      const event = () => { const all = new Set(), on = run => { all.add(run); return { dispose: () => all.delete(run) }; }; return [on, value => [...all].forEach(run => run(value))]; }, root = document.querySelector('.monaco-workbench');
      const [onDidVisibleEditorsChange, visible] = event(), [onDidActiveEditorChange, front] = event(), [onDidChangeConfiguration, configured] = event();
      window.makeEditor = (id, language, name) => {
        const [onDidChangeModel, model] = event(), [onDidChangeModelLanguage, languageChanged] = event(), [onDidChangeModelContent, content] = event(), [onDidDispose, gone] = event(), [onMouseDown, press] = event(); let held = { uri: { scheme: 'file', toString: () => `file:///d%3A/p/${name}` }, getLanguageId: () => language, getLineCount: () => 12 };
        const editor = { marks: [], getDomNode: () => document.getElementById(id), getModel: () => held, onDidChangeModel, onDidChangeModelLanguage, onDidChangeModelContent, onDidDispose, onMouseDown, type: content, dispose: gone, speak(next) { language = next; languageChanged(); }, open(next, spoken = language) { name = next; language = spoken; held = { ...held }; model(); },
          press: (line, className = 'rb-http-run-arrow') => { const element = document.createElement('div'); element.className = className; press({ target: { type: 2, position: { lineNumber: line }, element }, event: { leftButton: true, preventDefault() {} } }); },
          createDecorationsCollection: () => ({ set(next) { editor.marks = next; }, clear() { editor.marks = []; }, getRanges: () => editor.marks.map(mark => mark.range) }) }; return editor;
      };
      window.first = makeEditor('first', 'rocketbrain-http', 'a.http'); const editors = { visibleTextEditorControls: [first], activeTextEditorControl: first, onDidVisibleEditorsChange, onDidActiveEditorChange }, settings = {}; let mode = 'java';
      window.states = {}; window.fail = {};
      window.host = { root, closeDialog: undefined, mode: () => mode, editors: () => editors.visibleTextEditorControls, service: editors, configuration: { getValue: key => settings[key], onDidChangeConfiguration }, say: error => window.outside('say', String(error?.message ?? error)), menu(point, label, entries) { window.closeMenu?.(); window.closeMenu = http.showRecordedMenu(root, point, label, entries); },
        async run(command, ...args) { if (commands[command]) return commands[command](undefined, ...args); await window.outside(command, ...args); if (fail[command]) throw Error(fail[command]); return command === 'rocketbrain.http.editorState' ? states[args[0]] : command === 'rocketbrain.desktop.pickPath' ? window.picked : undefined; } };
      Object.assign(window, { editors, settings, show(next) { editors.visibleTextEditorControls = next; editors.activeTextEditorControl = next[0]; visible(); front(); }, setMode(next) { mode = next; made.refresh(); }, configure(key, value) { settings[key] = value; configured({ affectsConfiguration: name => name === key }); } });
    });
    const start = next => page.evaluate(next => { window.states['file:///d%3A/p/a.http'] = next; window.made = http.connectHttp(window.host); }, next), settle = () => page.evaluate(async () => { for (let turn = 0; turn < 4; turn++) await new Promise(done => setTimeout(done, 5)); });
    const menu = () => page.$$eval('.rb-tool-window-context-menu > *', items => items.map(item => item.textContent.trim() || '-')), pick = title => page.locator('.rb-tool-window-context-item', { hasText: title }).first().click(), shot = name => process.env.RB_PD_SHOTS ? page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `http-${name}.png`) }) : undefined;
    const bar = () => page.$$eval('.rb-http-bar button', items => items.map(item => `${item.disabled ? '(off) ' : ''}${item.getAttribute('aria-label') ?? item.textContent}`)), marks = () => page.evaluate(() => first.marks.map(mark => mark.range.startLineNumber)), take = () => calls.splice(0).filter(([command]) => command !== 'rocketbrain.http.editorState');
    await work({ page, start, settle, menu, pick, shot, bar, marks, take, calls }); assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}

test('the bar stands over files of requests in Java mode, and the arrows beside their requests', browser, () => withEditors(async ({ page, start, settle, menu, pick, shot, bar, marks, take, calls }) => {
  await start(state({ chosen: 'dev' })); await settle(); await settle();
  assert.deepEqual(await bar(), ['Add to HTTP Client…', 'Show HTTP Requests History', 'Convert to cURL and Copy', 'Import HTTP Request', 'Run All Requests in File', 'Run with: dev', "What's New", 'Examples']);
  assert.equal(await page.$eval('.breadcrumbs-below-tabs', row => row.className), 'breadcrumbs-below-tabs rb-sql-console-host rb-http-host'); assert.equal(await page.locator('.breadcrumbs-control').isVisible(), false);
  assert.deepEqual(await marks(), [2, 7]); await shot('bar');
  // An arrow sends the request of its line at once; a place without one does nothing.
  await page.evaluate(() => { first.press(7); first.press(3); first.press(7, 'other'); }); await settle(); assert.deepEqual(take(), [['rocketbrain.http.run', { uri: 'file:///d%3A/p/a.http', line: 6 }]]);
  await page.getByRole('button', { name: 'Run All Requests in File' }).click(); await page.getByRole('button', { name: 'Show HTTP Requests History' }).click(); await page.getByRole('button', { name: "What's New" }).click(); await settle();
  assert.deepEqual(take(), [['rocketbrain.http.runAll', { uri: 'file:///d%3A/p/a.http' }], ['rocketbrain.http.history'], ['rocketbrain.http.examples', 'whats-new']]);
  await page.locator('.rb-http-combo').click(); assert.equal((await menu())[3], 'dev'); await shot('environments'); await pick('prod'); await settle(); assert.deepEqual(take(), [['rocketbrain.http.chooseEnvironment', { uri: 'file:///d%3A/p/a.http', name: 'prod' }]]);
  await page.getByRole('button', { name: 'Add to HTTP Client…' }).click(); await shot('add'); await pick('WebSocket Request'); await settle(); assert.deepEqual(take(), [['rocketbrain.http.add', { uri: 'file:///d%3A/p/a.http', shape: 'websocket' }]]);
  await page.locator('.rb-http-examples').click(); await shot('examples'); await pick('Requests with Loop'); await settle(); assert.deepEqual(take(), [['rocketbrain.http.examples', 'requests-with-loop']]);
  // What the extension tells, and typing, read the state again; a file without requests cannot be run.
  await page.evaluate(() => { states['file:///d%3A/p/a.http'] = { ...states['file:///d%3A/p/a.http'], chosen: '?', lines: [] }; return host.run('rocketbrain.desktop.http.changed'); }); await settle(); await settle();
  assert.deepEqual([(await bar()).slice(4, 6), await marks()], [['(off) Run All Requests in File', 'Run with: <Select Environment Before Run>'], []]);
  calls.length = 0; await page.evaluate(() => { first.type(); first.type(); }); await page.waitForTimeout(400); assert.equal(calls.length, 1);
  // The log of requests has no history and no cURL button of its own.
  await page.evaluate(() => { states['file:///d%3A/p/log.http'] = { file: 'x', environments: { own: [], others: [] }, chosen: '', log: true, lines: [3] }; first.open('log.http'); }); await settle(); await settle();
  assert.deepEqual((await bar()).slice(1, 6), ['(off) Show HTTP Requests History', '(off) Convert to cURL and Copy', 'Import HTTP Request', 'Run All Requests in File', 'Run with: No Environment']); assert.deepEqual(await marks(), [4]);
  // The gutter switches take the arrows away; Database mode and other files take the bar away.
  await page.evaluate(() => configure('rocketbrain.editor.gutterRunLineMarker', false)); assert.deepEqual(await marks(), []); await page.evaluate(() => configure('rocketbrain.editor.gutterRunLineMarker', true)); assert.deepEqual(await marks(), [4]);
  await page.evaluate(() => setMode('database')); assert.deepEqual([await bar(), await marks(), await page.$eval('.breadcrumbs-below-tabs', row => row.className)], [[], [], 'breadcrumbs-below-tabs']);
  await page.evaluate(() => setMode('java')); await settle(); assert.equal((await bar()).length, 8); await page.evaluate(() => first.open('A.java', 'java')); assert.deepEqual(await bar(), []);
  await page.evaluate(() => { first.open('a.http', 'rocketbrain-http'); show([]); }); assert.deepEqual(await bar(), []); await page.evaluate(() => { show([first]); }); assert.equal((await bar()).length, 8);
  await page.evaluate(() => made.dispose()); assert.deepEqual([await bar(), await page.evaluate(() => Object.keys(commands))], [[], []]);
}));

test('the text keeps the focus while the bar is used, so that what is typed next goes into it', browser, () => withEditors(async ({ page, start, settle, pick, take }) => {
  await start(state()); await settle(); await settle(); await page.evaluate(() => { const text = document.createElement('textarea'); text.id = 'text'; first.getDomNode().append(text); }); await page.locator('#text').focus(); take();
  await page.locator('.rb-http-combo').click(); await pick('dev'); await page.keyboard.type('# a line'); await settle();
  assert.deepEqual([await page.locator('#text').inputValue(), take()], ['# a line', [['rocketbrain.http.chooseEnvironment', { uri: 'file:///d%3A/p/a.http', name: 'dev' }]]]);
  for (const [name, command] of [['Run All Requests in File', 'rocketbrain.http.runAll'], ['Show HTTP Requests History', 'rocketbrain.http.history'], ['Convert to cURL and Copy', 'rocketbrain.http.copyCurl'], ["What's New", 'rocketbrain.http.examples']]) {
    await page.getByRole('button', { name }).click(); await page.keyboard.type(' x'); await settle(); assert.deepEqual(take().map(([command]) => command), [command], name);
  }
  await page.locator('.rb-http-combo').click(); await page.keyboard.press('Escape'); await page.keyboard.type(' y'); await settle(); assert.deepEqual([await page.locator('#text').inputValue(), take()], ['# a line x x x x y', []]);
  // The keys still reach the buttons.
  await page.locator('.rb-http-combo').focus(); await page.keyboard.press('Enter'); await pick('prod'); await settle(); assert.deepEqual(take().map(([, choice]) => choice.name), ['prod']);
}));

test('cURL commands and Postman collections are brought in by a window that stays while something is wrong', browser, () => withEditors(async ({ page, start, settle, menu, pick, shot, take }) => {
  await start(state()); await settle(); await page.getByRole('button', { name: 'Import HTTP Request' }).click(); assert.deepEqual(await menu(), ['Convert cURL to HTTP Request', 'Postman Collection']); await pick('Convert cURL'); await settle();
  const ok = page.locator('.rb-gitd .rb-dialog-primary'), error = () => page.$eval('.rb-gitd-error', node => node.hidden ? '' : node.textContent); assert.equal(await ok.isDisabled(), true); take();
  await page.keyboard.type('curl -X'); await page.evaluate(() => { fail['rocketbrain.http.importCurl'] = 'This is no cURL command.'; }); await ok.click(); await settle(); assert.deepEqual([take(), await error()], [[['rocketbrain.http.importCurl', 'curl -X']], 'This is no cURL command.']); await shot('curl');
  await page.keyboard.press('End'); await page.keyboard.type(' GET http://x.example'); assert.equal(await error(), ''); await page.evaluate(() => { fail = {}; }); await page.keyboard.press('Control+Enter'); await settle();
  assert.deepEqual([take(), await page.locator('.rb-gitd').count()], [[['rocketbrain.http.importCurl', 'curl -X GET http://x.example']], 0]);
  await page.evaluate(() => { window.picked = 'D:/p/all.json'; void host.run('rocketbrain.desktop.http.importPostman'); }); await settle(); assert.deepEqual([await ok.isDisabled(), await page.getByLabel('Environment file', { exact: true }).isDisabled()], [true, true]);
  await page.locator('.rb-gitd-browse button').first().click(); await settle(); await page.getByLabel('Attach environment').check(); assert.equal(await ok.isDisabled(), true); await page.getByLabel('Environment file', { exact: true }).fill('D:/p/env.json'); await shot('postman'); take(); await ok.click(); await settle();
  assert.deepEqual([take(), await page.locator('.rb-gitd').count()], [[['rocketbrain.http.importPostman', { collection: 'D:/p/all.json', environment: 'D:/p/env.json' }]], 0]);
}));

test('requests are moved to a file that is chosen or named', browser, () => withEditors(async ({ page, start, settle, menu, pick, shot, take }) => {
  await start(state()); await settle(); take();
  await page.evaluate(() => { void host.run('rocketbrain.desktop.http.move', { uri: 'u', file: 'D:/p/a.http', files: ['D:/p/b.http', 'D:/p/c.http'], folder: 'D:/p', requests: [{ index: 0, name: 'list', method: 'GET', url: 'http://x.example', chosen: false }, { index: 1, name: '#2', method: 'POST', url: 'http://x.example/a', chosen: true }] }); }); await settle();
  const ok = page.locator('.rb-gitd .rb-dialog-primary'); assert.deepEqual([await ok.textContent(), await ok.isDisabled(), await page.$$eval('.rb-http-moved .rb-dialog-choice', items => items.map(item => `${item.querySelector('input').checked} ${item.innerText.replace(/\s+/gu, ' ')}`)), await page.getByLabel('Path', { exact: true }).inputValue()], ['Refactor', true, ['false list GET http://x.example', 'true #2 POST http://x.example/a'], 'D:/p/']);
  await page.getByRole('button', { name: 'Request Files' }).click(); assert.deepEqual(await menu(), ['D:/p/b.http', 'D:/p/c.http']); await pick('D:/p/c.http'); assert.equal(await ok.isDisabled(), false); await shot('move');
  await page.locator('.rb-http-moved input').first().check(); await ok.click(); await settle(); assert.deepEqual([take(), await page.locator('.rb-gitd').count()], [[['rocketbrain.http.moveRequests', { uri: 'u', target: 'D:/p/c.http', indexes: [0, 1] }]], 0]);
}));
