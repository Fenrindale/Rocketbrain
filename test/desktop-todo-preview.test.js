'use strict';

// The preview of the TODO window is an editor beside the page of the extension (docs/desktop-06020-tool-windows-apart.md).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { countedDisk } = require('./helpers/counted-disk');
const { registerDataGripTodo } = require('../src/db/todo-vscode');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime();

test('the editor takes a part of the window, follows the chosen item and gives its place back', { skip: runtime.skip }, async t => {
  const script = esbuild.buildSync({ stdin: { contents: "export * from './rocketbrainTodoPattern';", resolveDir: workbench, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'rb', write: false }).outputFiles[0].text;
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 300 } });
  await page.setContent('<!DOCTYPE html><style>' + fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8') + 'body{margin:0}</style><div id="window" class="monaco-workbench rb-workbench"><div id="body" style="height:300px"></div></div><input id="other">'); await page.addScriptTag({ content: script });
  await page.evaluate(() => {
    const log = window.log = [], stored = window.stored = new Map(); window.commands = {};
    window.pane = { _container: document.querySelector('#body'), layoutWebview() { log.push('layout ' + Math.round(this._container.getBoundingClientRect().width)); } };
    window.connect = () => window.rb.connectTodoPreview({ view: () => window.pane, read: key => stored.get(key) ?? null, write: (key, value) => stored.set(key, value), command: (id, run) => { window.commands[id] = run; return { dispose: () => delete window.commands[id] }; },
      preview: box => { const text = document.createElement('textarea'); box.append(text); return { show: (place, all) => { text.value = place ? [place.uri, place.line, place.column, place.endColumn, all.length].join(' ') : ''; log.push('show'); }, dispose: () => { text.remove(); log.push('gone'); } }; } });
    window.made = window.connect(); window.ask = request => window.commands['rocketbrain.desktop.todoPreview'](request); window.taken = () => log.splice(0);
  });
  const ask = request => page.evaluate(request => [window.ask(request), window.taken(), document.querySelector('.rb-todo-preview textarea')?.value, document.querySelector('.rb-todo-none')?.hidden], request), item = { uri: 'file:///a.sql', line: 4, column: 8, length: 5 };
  // Nothing chosen, an item, the same one again, another one.
  assert.deepEqual(await ask(null), [true, ['layout 499', 'show'], '', false]); assert.deepEqual(await ask(item), [true, ['show'], 'file:///a.sql 4 8 13 1', true]); assert.deepEqual((await ask(item))[1], []); assert.deepEqual((await ask({ ...item, line: 9 }))[2], 'file:///a.sql 9 8 13 1');
  // Typing in the editor leaves it where it is.
  await page.focus('.rb-todo-preview textarea'); assert.deepEqual(await ask(item), [true, [], 'file:///a.sql 9 8 13 1', true]); await page.focus('#other'); assert.equal((await ask(item))[2], 'file:///a.sql 4 8 13 1');
  // The line between the two.
  await page.mouse.move(500, 100); await page.mouse.down(); await page.mouse.move(700, 100); await page.mouse.up(); assert.deepEqual(await page.evaluate(() => [window.taken().at(-1), [...window.stored]]), ['layout 699', [['rocketbrain.todo.previewShare.v1', '0.7']]]);
  // The window was made anew elsewhere: the old one has its page back.
  await page.evaluate(() => { const body = document.createElement('div'); body.id = 'next'; body.style.height = '100px'; document.querySelector('#window').append(body); window.old = window.pane; window.pane = { _container: body, layoutWebview: window.old.layoutWebview }; });
  assert.deepEqual(await ask(item), [true, ['gone', 'layout 1000', 'layout 699', 'show'], 'file:///a.sql 4 8 13 1', true]); assert.deepEqual(await page.evaluate(() => [window.old._container.id, window.old._container.className, document.querySelectorAll('.rb-todo-preview').length]), ['body', '', 1]);
  // Off, and without the window.
  assert.deepEqual(await ask(false), [true, ['gone', 'layout 1000'], undefined, undefined]); assert.deepEqual((await ask(false))[1], []); await page.evaluate(() => { window.pane = undefined; }); assert.equal((await ask(item))[0], false);
  await page.evaluate(() => window.made.dispose()); assert.deepEqual(await page.evaluate(() => Object.keys(window.commands)), []);
});

test('the extension leaves the preview to the app, and draws it itself where there is none', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-todo-preview-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true })); fs.writeFileSync(path.join(root, 'a.sql'), 'SELECT 1;\n  -- TODO count\n');
  const view = countedDisk(root), none = () => ({ dispose() {} }), asked = [], messages = []; let answer = true, provider, receive;
  Object.assign(view.workspace, { textDocuments: [], onDidSaveTextDocument: none, onDidChangeTextDocument: none, getConfiguration: () => ({ get: (_key, other) => other }), fs: {
    readDirectory: async folder => fs.readdirSync(folder.fsPath, { withFileTypes: true }).map(item => [item.name, item.isDirectory() ? 2 : 1]), stat: async file => { const { size, mtimeMs, ctimeMs } = fs.statSync(file.fsPath); return { size, mtime: mtimeMs, ctime: ctimeMs }; }, readFile: async file => fs.readFileSync(file.fsPath) } });
  const vscode = { Uri: { file: file => view.uri(file), joinPath: (folder, name) => view.uri(path.join(folder.fsPath, name)) }, FileType: { File: 1, Directory: 2, SymbolicLink: 64 }, workspace: view.workspace, window: { activeTextEditor: undefined, registerWebviewViewProvider(_id, value) { provider = value; return none(); }, onDidChangeActiveTextEditor: none },
    commands: { registerCommand: none, executeCommand: async (id, request) => id === 'rocketbrain.desktop.todoPreview' ? (asked.push(request), answer) : undefined } };
  const todo = registerDataGripTodo({ subscriptions: [] }, vscode, { getMode: () => 'datagrip', desktop: true }); t.after(() => todo.dispose());
  provider.resolveWebviewView({ visible: true, show() {}, onDidDispose: none, onDidChangeVisibility: none, webview: { cspSource: 'x', options: {}, html: '', onDidReceiveMessage(run) { receive = run; return none(); }, async postMessage(message) { messages.push(message); return true; } } });
  const last = type => messages.findLast(message => message.type === type), until = async done => { for (let turn = 0; turn < 400 && !done(); turn++) await new Promise(resolve => setTimeout(resolve, 5)); assert.ok(done(), JSON.stringify([asked, messages.at(-1)])); };
  receive({ type: 'ready' }); receive({ type: 'expandAll' }); await until(() => last('results')?.rows.some(row => row.kind === 'item')); const item = last('results').rows.find(row => row.kind === 'item');
  receive({ type: 'select', value: item.id }); await until(() => last('preview')?.id === item.id); assert.deepEqual(last('preview'), { type: 'preview', id: item.id, beside: true });
  const { uri, ...place } = asked.at(-1); assert.match(uri, /a\.sql$/u); assert.deepEqual(place, { line: 2, column: 6, length: 10 });
  receive({ type: 'preview', value: false }); await until(() => asked.at(-1) === false); receive({ type: 'preview', value: true }); await until(() => asked.at(-1)?.line === 2);
  answer = undefined; receive({ type: 'select', value: 'summary' }); await until(() => last('preview')?.id === 'summary'); assert.equal(last('preview').lines[1], '  -- TODO count');
});