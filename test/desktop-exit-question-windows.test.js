'use strict';

// Confirm Exit while something else is open (desktop/workbench/rocketbrainExitQuestion.ts, docs/desktop-04970-exit-question.md): a window of its own
// and the page of the first start take the input from the whole main window, popups stand over other dialogs, and a message of Code OSS keeps the
// keys for itself. The question has to be seen and to have the keys, or somebody ends the IDE, or deletes something, without knowing it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle } = require('./helpers/code-oss-bundle');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip }, CLOSE = 1;
const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, pinned = { skip: runtime.skip || (checkout && fs.existsSync(path.join(checkout, 'src/vs/base/browser/ui/dialog/dialog.ts')) ? false : 'no checkout of the pinned Code OSS') };
// What the styles of Code OSS say about the places of these.
const styles = `.monaco-workbench{position:relative;z-index:1;overflow:hidden}.monaco-dialog-modal-block{position:fixed;height:100%;width:100%;left:0;top:0;z-index:2575;display:flex;justify-content:center;align-items:center}.monaco-dialog-box{display:flex;flex-direction:column-reverse;min-width:480px;padding:8px;background:#444}
:root{--vscode-editor-background:#1e1f22;--vscode-foreground:#dfe1e5;--vscode-button-background:#3574f0;--vscode-button-foreground:#fff}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI"}`;
const modules = `export * from './rocketbrainExitQuestion.ts'; export { mountFirstRun } from './rocketbrainFirstRunFocus.ts'; export { keepDialogFocus, showGitConfirm } from './rocketbrainGitDialogs.ts'; export { endWithFocus } from './rocketbrainToolWindowLayouts.ts'; export { createSqlConsoleToolbar } from './rocketbrainSqlConsoleToolbar.ts';`;
const editor = { name: 'editor', setup(build) { build.onResolve({ filter: /^\.\.\// }, args => ({ path: args.path, namespace: 'editor' })); build.onLoad({ filter: /.*/, namespace: 'editor' }, () => ({ contents: 'module.exports = { CommandsRegistry: { registerCommand: () => ({ dispose() {} }) } };', loader: 'js' })); } };

async function open(t, { hasMessages } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${styles}${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}</style><div id="root" class="monaco-workbench rb-workbench" style="height:800px"><textarea id="editor"></textarea></div><div id="second"></div>`);
  if (hasMessages) await page.addScriptTag({ content: await codeOssBundle(`export { Dialog } from './base/browser/ui/dialog/dialog.js';`) });
  await page.addScriptTag({ content: (await esbuild.build({ stdin: { contents: modules, resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made', logLevel: 'silent', plugins: [editor] })).outputFiles[0].text });
  await page.evaluate(() => {
    const root = window.root = document.getElementById('root'); window.log = []; made.keepDialogFocus(root);
    made.connectExitQuestion({ root, id: 1, asks: () => true, dontAsk: async () => {}, hasProject: () => true, isBusy: () => false, programs: () => [], read: () => null, write() {}, opensBeside: () => false, windowCount: async () => 1, bringToFront: async () => {}, quit: async () => {}, command() {} });
    window.end = reason => made.askBeforeShutdown(reason).then(stays => log.push(stays ? 'stays' : 'ends')); document.getElementById('editor').focus();
    // A message of Code OSS, as the extension asks before it removes something.
    window.message = () => { const none = new Proxy({}, { get: () => undefined }), dialog = new code.Dialog(root, 'Remove Shop?', ['Remove', 'Cancel'], { cancelId: 1, type: 'warning', buttonStyles: none, checkboxStyles: none, inputBoxStyles: none, dialogStyles: none }); void dialog.show().then(({ button }) => { log.push(['Remove', 'Cancel'][button]); dialog.dispose(); }); };
  });
  const settle = () => page.waitForTimeout(60), press = async key => { await page.keyboard.press(key); await settle(); };
  /** What stands in the middle of its main button, and who has the keys. */
  const look = () => page.evaluate(() => { const button = [...document.querySelectorAll('.rb-dialog')].find(item => item.textContent.includes('Confirm Exit'))?.querySelector('.rb-dialog-primary'); if (!button) return 'no question'; const at = button.getBoundingClientRect(); return [document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2) === button ? 'seen' : 'covered', document.activeElement === button ? 'has the keys' : 'has no keys']; });
  return { page, settle, press, look, end: async () => { await page.evaluate(reason => { void end(reason); }, CLOSE); await settle(); }, log: () => page.evaluate(() => log.splice(0)), click: async name => { await page.locator('.rb-dialog-actions button', { hasText: name }).last().click({ timeout: 2000 }); await settle(); } };
}
const ANSWERABLE = ['seen', 'has the keys'];

test('the question can be answered while the Parameters window blocks the main window', options, async t => {
  const exit = await open(t), { page } = exit; await page.evaluate(async () => {
    const own = { scheme: 'rocketbrain-console', path: '/c/console.sql', toString: () => 'rocketbrain-console:///c/console.sql' }, context = { isWorkspaceTrusted: true, 'rocketbrain.dbFiles.managedConsoleActive': true }, none = () => ({ dispose() {} });
    const bar = made.createSqlConsoleToolbar({ root, window, styles: '', editorPart: undefined, mode: () => 'database', context: key => context[key], activeResource: () => own, globalExecute: () => undefined, onEditorChange: none, error: error => log.push(String(error)),
      openParametersWindow: async () => { const container = document.createElement('div'); container.style.display = 'none'; document.getElementById('second').append(container); return { container, window: Object.assign(new EventTarget(), { document, focus() {} }), whenStylesHaveLoaded: Promise.resolve(), onBeforeUnload: none, onUnload: none, dispose: () => container.remove() }; },
      execute: async command => command === 'rocketbrain.sql.inspectParameters' ? { reviewId: 'r', rows: [{ key: 'a', name: 'a', context: 'x = _', displayValue: '7' }] } : true });
    void bar.showParameters({ resource: own, purpose: 'execute' }); await new Promise(done => setTimeout(done, 50));
  });
  const isInert = () => page.evaluate(() => root.inert); assert.equal(await isInert(), true); await exit.end(); assert.deepEqual(await exit.look(), ANSWERABLE); await exit.press('Escape'); assert.deepEqual([await exit.log(), await isInert()], [['stays'], true]);
  // The other window is closed while the question stands there.
  await exit.end(); await page.evaluate(() => [...document.querySelectorAll('#second button')].find(item => item.textContent === 'Close').click()); await exit.settle(); await exit.click('Cancel'); assert.deepEqual([await exit.log(), await isInert()], [['stays'], false]);
  await exit.end(); await exit.click('Exit'); assert.deepEqual(await exit.log(), ['ends']);
});

test('the question does not stand in the main window that Data Sources and Drivers blocks', async () => {
  let session; const configurationService = { keys: () => ({ default: [] }), inspect: () => ({}), getValue: key => key === 'window.confirmBeforeClose' ? 'keyboardOnly' : undefined, async updateValue() {} }, nativeHostService = { windowId: 1, async getWindows() { return []; }, async getWindowCount() { return 1; }, async focusWindow() {}, async quit() {} };
  const made = createWorkbench('datagrip', false, 0, [], { configurationService, nativeHostService, externalCommands: { 'rocketbrain.connections.dialogAction': request => session.dispatch(request),
    'rocketbrain.connections.dialogOpen'(asked) { session = createDataSourceDialogSession({ list: () => [], async test() {}, async save() {}, async remove() {} }, { engine: asked?.engine }); return { sessionId: 's', ...session.snapshot() }; } } });
  made.root.ownerDocument.hasFocus = () => true; made.root.ownerDocument.defaultView.HTMLInputElement = class {}; const body = made.root.parentElement = made.root.ownerDocument.createElement('div');
  await made.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' }); assert.equal(made.root.inert, true); void made.commands.executeCommand('rocketbrain.desktop.exit'); for (let left = 5; left--;) await new Promise(resolve => setImmediate(resolve));
  const has = element => element.children.some(child => child.attributes?.get('aria-label') === 'Confirm Exit' || has(child)); assert.deepEqual([has(body), has(made.root)], [true, false]);
});

test('what Code OSS asks stands in the window of Data Sources and Drivers while the main window takes no input', async () => {
  let session; const configurationService = { keys: () => ({ default: [] }), inspect: () => ({}), getValue: () => undefined, async updateValue() {} };
  const made = createWorkbench('datagrip', false, 0, [], { configurationService, externalCommands: { 'rocketbrain.connections.dialogAction': request => session.dispatch(request),
    'rocketbrain.connections.dialogOpen'(asked) { session = createDataSourceDialogSession({ list: () => [], async test() {}, async save() {}, async remove() {} }, { engine: asked?.engine }); return { sessionId: 's', ...session.snapshot() }; } } });
  const { layout } = made.instance; class Layout { get activeContainer() { return made.root; } } Object.setPrototypeOf(layout, Layout.prototype); made.root.ownerDocument.defaultView.HTMLInputElement = class {};
  // The window of the question is the one with the focus, and the main window while another program has it.
  await made.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog', { engine: 'MySQL' }); assert.equal(made.root.inert, true); assert.ok(layout.activeContainer === made.auxiliaryWindows.at(-1).container);
  made.instance.closeDialog(); for (let left = 5; left--;) await new Promise(resolve => setImmediate(resolve)); assert.ok(!made.root.inert); assert.ok(layout.activeContainer === made.root);
});

test('the question can be answered on the first start, over Import Settings', options, async t => {
  const exit = await open(t), { page } = exit; await page.evaluate(() => { const element = (tag, classes) => { const own = document.createElement(tag); own.className = classes; return own; }, skip = element('button', ''); skip.textContent = 'Skip Import'; made.mountFirstRun(root, element, () => [skip], () => log.push('the page')).panel.append(skip); skip.focus(); });
  await exit.end(); assert.deepEqual(await exit.look(), ANSWERABLE); await exit.press('Escape'); assert.deepEqual([await exit.log(), await page.evaluate(() => document.activeElement.textContent)], [['stays'], 'Skip Import']);
  await exit.end(); await exit.click('Exit'); assert.deepEqual(await exit.log(), ['ends']);
});

test('the question stands over the popups that have a place above other dialogs', options, async t => {
  const exit = await open(t), { page } = exit;
  for (const [backdrop, inner] of [['rb-remote-backdrop', 'rb-remote-dialog'], ['rb-vcs-operations-backdrop', 'rb-vcs-operations-popup'], ['rb-run-anything-backdrop', 'rb-run-anything-dialog'], ['rb-datasources-menu-backdrop', 'rb-datasources-provider-menu'], ['rb-clone-backdrop', 'rb-clone-dialog']]) {
    await page.evaluate(([backdrop, inner]) => { const layer = document.createElement('div'), box = document.createElement('div'), field = document.createElement('input'); layer.className = backdrop; box.className = inner; box.append(field); layer.append(box); root.append(layer); field.focus(); window.layer = layer; }, [backdrop, inner]);
    await exit.end(); assert.deepEqual(await exit.look(), ANSWERABLE, backdrop); await exit.press('Escape'); assert.deepEqual([await exit.log(), await page.evaluate(() => { const has = layer.contains(document.activeElement); layer.remove(); return has; })], [['stays'], true]);
  }
});

test('the window behind the question has no keys', options, async t => {
  const exit = await open(t), { page } = exit; await page.evaluate(() => { window.heard = []; window.addEventListener('keydown', event => heard.push(event.key)); }); await exit.end();
  for (const key of ['Control+a', 'Control+z', 'Alt+1', 'F6', 'x']) await exit.press(key);
  assert.deepEqual(await page.evaluate(() => heard), [], 'Alt+1 would open a tool window there'); assert.deepEqual(await exit.look(), ANSWERABLE);
});

test('a dialog that opens below the question does not get its Enter, and has the keys afterwards', options, async t => {
  const exit = await open(t), { page } = exit; await exit.end(); await page.evaluate(() => { void made.showGitConfirm({ root, closeDialog: undefined }, { title: 'Conflicts', text: 'Delete all the same?', ok: 'Delete' }).then(answer => log.push(answer ? 'deleted' : 'kept')); }); await exit.settle();
  assert.deepEqual(await exit.look(), ANSWERABLE); await exit.press('Tab'); await page.evaluate(() => document.getElementById('editor').focus()); assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel', 'the keys go back to where they were in the question'); await exit.press('Enter'); assert.deepEqual(await exit.log(), ['stays']);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Delete'); await exit.press('Escape'); assert.deepEqual(await exit.log(), ['kept']);
});

test('a message of Code OSS is answered first, whichever of the two came first', pinned, async t => {
  const exit = await open(t, { hasMessages: true }), { page } = exit;
  for (const [key, answer] of [['Enter', 'Remove'], ['Escape', 'Cancel']]) {
    await page.evaluate(() => message()); await exit.settle(); await exit.end(); assert.notEqual((await exit.look())[0], 'seen'); await exit.press(key); assert.deepEqual(await exit.log(), [answer]);
    assert.deepEqual(await exit.look(), ANSWERABLE, 'the question comes after it'); await exit.press('Escape'); assert.deepEqual(await exit.log(), ['stays']);
    await exit.end(); await page.evaluate(() => message()); await exit.settle(); assert.notEqual((await exit.look())[0], 'seen'); await exit.press(key); assert.deepEqual(await exit.log(), [answer]); assert.deepEqual(await exit.look(), ANSWERABLE); await exit.press('Enter'); assert.deepEqual(await exit.log(), ['ends']);
  }
  // Nobody can answer one that stands in a blocked main window, so the question does not wait for it there.
  await page.evaluate(() => { root.inert = true; message(); }); await exit.settle(); await exit.end(); assert.equal((await exit.look())[0], 'seen'); await exit.click('Cancel'); assert.deepEqual(await exit.log(), ['stays']);
});
