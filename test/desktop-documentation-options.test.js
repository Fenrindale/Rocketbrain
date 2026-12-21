'use strict';

// Show Documentation Popup First, Show on Mouse Move and Adjust Font Size… (docs/desktop-04530-documentation-options.md):
// desktop/workbench/rocketbrainDocumentation.ts on a page with small stand-ins for the services of Code OSS.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const IConfigurationService = 'configuration', IContextKeyService = 'contexts', IViewsService = 'views', ConfigurationTarget = { USER: 2 };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };
export const AsyncIterableProducer = { EMPTY: [] };
export class MarkdownHoverParticipant { constructor(editor) { this._editor = editor; } computeAsync(anchor, decorations, source) { return ['popup']; } }`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services|common)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const entry = "export * from './rocketbrainDocumentation'; export { showRecordedMenu, keepMenuInWindow } from './rocketbrainToolWindowLayouts'; export { MarkdownHoverParticipant } from '../../editor/contrib/hover/browser/markdownHoverParticipant.js';";
let bundle;

async function open(t, { mode = 'java', settings = {} } = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 800 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{--vscode-editorHoverWidget-background:#2b2d30;--vscode-button-background:#3574f0}body{margin:0}
    .monaco-workbench{position:relative;width:100vw;height:100vh;background:#191a1c;color:#dfe1e5;font:13px "Segoe UI",sans-serif}</style><div class="monaco-workbench rb-workbench vs-dark" tabindex="0">
    <div class="monaco-list" tabindex="0" style="width:300px;outline:none"><div class="monaco-list-row focused" style="height:24px">second.sqlite</div></div><textarea id="code" style="position:absolute;left:400px;top:100px;width:600px;height:400px"></textarea></div>`);
  bundle ??= (await esbuild.build({ stdin: { contents: entry, resolveDir: workbench, loader: 'ts' }, plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'doc', platform: 'browser' })).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  await page.evaluate(({ mode, settings }) => {
    const root = document.querySelector('.monaco-workbench'), none = { dispose() {} };
    Object.assign(window, { calls: [], keys: {}, settings, mode, visible: true, answers: {} });
    const services = {
      configuration: { getValue: key => settings[key], inspect: key => ({ userValue: settings[key] }), async updateValue(key, value) { if (value === undefined) delete settings[key]; else settings[key] = value; window.changed({ affectsConfiguration: name => name === key }); }, onDidChangeConfiguration(run) { window.changed = run; return none; } },
      contexts: { createKey: (name, value) => { keys[name] = value; return { set(next) { keys[name] = next; } }; }, getContextKeyValue: name => keys[name], onDidChangeContext(run) { window.told = names => run({ affectsSome: set => names.some(name => set.has(name)) }); return none; } },
      views: { isViewVisible: () => window.visible },
    };
    window.run = async (id, ...args) => { if (window.rbCommands?.[id]) return window.rbCommands[id]({ get: name => services[name] }, ...args); calls.push([id, ...args]); return window.answers[id]?.(...args); };
    window.host = doc.connectDocumentation({ root, mode: () => window.mode, run, say: error => calls.push(['say', String(error)]), command: (id, run) => { (window.rbCommands ??= {})[id] = (_, ...args) => run(...args); return none; },
      menu: (point, label, entries) => { window.menu = entries; }, tree: () => document.querySelector('.monaco-list'), editor: () => window.editor, key: name => keys[name] });
    // An editor at 400, 100 with columns of 8 and lines of 20 pixels: the words of a line are the columns 5 to 10 and 13 to 18.
    const box = document.querySelector('#code'), editorOf = language => ({ getDomNode: () => box, getScrolledVisiblePosition: ({ lineNumber, column }) => ({ left: column * 8, top: lineNumber * 20, height: 20 }), getPosition: () => null, getModel: () => models[language] });
    const models = Object.fromEntries(['java', 'sql', 'json'].map(language => [language, { getLanguageId: () => language, getVersionId: () => 1, uri: { toString: () => 'file:///a' }, getOffsetAt: ({ lineNumber, column }) => lineNumber * 100 + column,
      getWordAtPosition: ({ column }) => column >= 5 && column <= 11 ? { startColumn: 5, endColumn: 11 } : column >= 13 && column <= 19 ? { startColumn: 13, endColumn: 19 } : null }]));
    window.token = { isCancellationRequested: false };
    // The text of the hover of Code OSS, or empty when it shows nothing.
    window.hover = async (source, { language = 'java', problem = false, column = 7 } = {}) => {
      const parts = [];
      for await (const part of new doc.MarkdownHoverParticipant(editorOf(language)).computeAsync({ range: { startLineNumber: 4, startColumn: column } }, problem ? [{ options: { description: 'marker-decoration' } }] : [], source, token)) parts.push(part);
      return parts[0] ?? 'empty';
    };
  }, { mode, settings });
  return { page, errors, taken: () => page.evaluate(() => calls.splice(0)), values: names => page.evaluate(names => names.map(name => keys[name]), names) };
}

test('the choices are kept per mode, marked in context keys, and the mouse choice is one for both', options, async t => {
  const { page, errors, values } = await open(t), marks = ['java', 'sql'].flatMap(name => ['PopupFirst', 'MouseMove'].map(key => `rocketbrain.${name}.documentation${key}`));
  assert.deepEqual(await values(marks), [true, true, true, true]);
  await page.evaluate(() => run('rocketbrain.java.documentationPopupFirst')); assert.deepEqual(await values(marks), [false, true, true, true]);
  await page.evaluate(() => run('rocketbrain.sql.documentationMouseMove')); assert.deepEqual(await values(marks), [false, false, true, false]);
  assert.deepEqual(await page.evaluate(() => settings), { 'rocketbrain.java.documentationPopupFirst': false, 'rocketbrain.editor.documentationOnHover': false });
  await page.evaluate(async () => { await run('rocketbrain.java.documentationPopupFirst'); await run('rocketbrain.java.documentationMouseMove'); }); assert.deepEqual(await values(marks), [true, true, true, true]);
  assert.deepEqual(errors, []);
});

test('the hover switch of Code OSS that Settings used to turn off becomes Show on Mouse Move', options, async t => {
  const { page, values } = await open(t, { settings: { 'editor.hover.enabled': 'off' } });
  await page.waitForFunction(() => !('editor.hover.enabled' in settings));
  assert.deepEqual(await page.evaluate(() => settings), { 'rocketbrain.editor.documentationOnHover': false });
  assert.deepEqual(await values(['rocketbrain.java.documentationMouseMove']), [false]);
});

test('the documentation under the mouse shows in the popup, goes to the window that follows the source, or stays away', options, async t => {
  const { page, errors, taken } = await open(t), hover = (...args) => page.evaluate(args => window.hover(...args), args); await taken();
  assert.equal(await hover(0), 'popup', 'no window that follows the source, and no page for the name');
  assert.deepEqual(await taken(), [['rocketbrain.java.documentationUnderMouse', 'file:///a', 3, 6]]);
  await page.evaluate(() => { keys['rocketbrain.java.documentationFollowing'] = true; });
  assert.equal(await hover(0), 'empty'); assert.deepEqual(await taken(), [['rocketbrain.java.documentationHover', 'file:///a', 3, 6]]);
  // A problem under the mouse shows alone, and the page stays.
  assert.equal(await hover(0, { problem: true }), 'empty'); assert.deepEqual(await taken(), []);
  // Ctrl+Q and Type Info are no mouse, other languages have no page, and a hidden window follows nothing.
  assert.equal(await hover(2), 'popup'); assert.equal(await hover(0, { language: 'json' }), 'popup');
  await page.evaluate(() => { visible = false; }); assert.equal(await hover(0), 'popup'); assert.deepEqual((await taken()).map(call => call[0]), ['rocketbrain.java.documentationUnderMouse']);
  await page.evaluate(() => run('rocketbrain.java.documentationMouseMove'));
  assert.equal(await hover(0), 'empty'); assert.equal(await hover(0, { language: 'json' }), 'empty'); assert.equal(await hover(2), 'popup'); assert.deepEqual(await taken(), []);
  await page.evaluate(() => { host.dispose(); }); assert.equal(await hover(0), 'popup'); assert.deepEqual(errors, []);
});

// The original kept its popup in the same way (docs/desktop-04550-documentation-under-mouse.md).
test('the page of the name under the mouse shows below it and leaves the focus in the editor, until the mouse or a key goes elsewhere', options, async t => {
  const { page, errors, taken } = await open(t), popup = page.locator('.rb-java-doc'), focus = () => page.evaluate(() => document.activeElement.id || document.activeElement.className);
  const hover = (column = 7, more = {}) => page.evaluate(options => window.hover(0, options), { column, ...more }), at = (column, line = 4) => page.mouse.move(400 + column * 8, 100 + line * 20 + 10);
  await page.evaluate(() => { let id = 0; answers['rocketbrain.java.documentationUnderMouse'] = (uri, line, character) => ({ id: ++id, page: { kind: 'field', name: 'n' + character, label: 'n' + character, definition: ['int n' + character], content: ['text'], sections: [] } }); });
  const title = () => popup.getAttribute('aria-label');
  await page.locator('#code').focus(); await at(7); await taken();
  assert.equal(await hover(), 'empty', 'the hover of Code OSS stays away'); assert.equal(await title(), 'Documentation: n6'); assert.equal(await focus(), 'code');
  const box = await popup.boundingBox(); assert.deepEqual([box.x, box.y], [400 + 56, 100 + 100], 'the left edge at the character under the mouse, below its line');
  // Within the word it stays as it is and nothing is asked again; so it does in the popup.
  await taken(); await at(9); assert.equal(await hover(9), 'empty'); assert.deepEqual(await taken(), []); await page.mouse.move(box.x + 20, box.y + 20, { steps: 5 }); await page.waitForTimeout(300); assert.equal(await popup.count(), 1);
  // Over another name its page takes the place.
  await at(15); assert.equal(await hover(15), 'empty'); assert.equal(await popup.count(), 1); assert.equal(await title(), 'Documentation: n14');
  // Away from the name and the popup it closes; another key than a modifier closes it too.
  await page.mouse.move(900, 180, { steps: 6 }); await page.waitForFunction(() => !document.querySelector('.rb-java-doc')); assert.equal(await focus(), 'code');
  await at(7); await hover(); await page.keyboard.press('Shift'); assert.equal(await popup.count(), 1); await page.keyboard.press('ArrowDown'); assert.equal(await popup.count(), 0); assert.equal(await focus(), 'code');
  await hover(); await page.mouse.wheel(0, 40); await page.waitForFunction(() => !document.querySelector('.rb-java-doc'));
  // A press in the popup gives it the focus: then it stays until it is closed, and other names leave it alone.
  await hover(); await popup.locator('.rb-java-doc-definition').click(); await page.mouse.move(1200, 700, { steps: 6 }); await page.waitForTimeout(300); assert.equal(await popup.count(), 1);
  await at(15); assert.equal(await hover(15), 'empty'); assert.equal(await title(), 'Documentation: n6'); await popup.focus(); await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0); assert.equal(await focus(), 'code');
  // Nothing shows for a place the mouse has left, off a word, and over a problem: that is the hover of Code OSS.
  await page.evaluate(() => { token.isCancellationRequested = true; }); assert.equal(await hover(), 'empty'); assert.equal(await popup.count(), 0); await page.evaluate(() => { token.isCancellationRequested = false; });
  assert.equal(await hover(12), 'popup'); assert.equal(await hover(7, { problem: true }), 'popup'); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('a name of a SQL console shows its page under the mouse, and Ctrl+Q then shows the popup of the caret', options, async t => {
  const { page, errors, taken } = await open(t, { mode: 'database' }), popup = page.locator('.rb-source-doc'), hover = column => page.evaluate(column => window.hover(0, { language: 'sql', column }), column);
  await page.evaluate(() => { answers['rocketbrain.db.editorDocumentation'] = (uri, offset) => offset === 407 ? { title: 'crate', rows: [['Table', 'crate']], contents: [] } : undefined; });
  await page.locator('#code').focus(); await page.mouse.move(456, 190); await taken();
  assert.equal(await hover(7), 'empty'); assert.equal(await popup.count(), 1); assert.equal(await page.evaluate(() => document.activeElement.id), 'code');
  assert.deepEqual(await taken(), [['rocketbrain.db.editorDocumentation', 'file:///a', 407]]); const box = await popup.boundingBox(); assert.deepEqual([box.x, box.y], [456, 200]);
  assert.equal(await hover(15), 'popup', 'a name without a page keeps the hover of Code OSS');
  await page.keyboard.press('Control+q'); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('Adjust Font Size… opens a slider of seven steps at the mouse, applies each step and closes with Escape', options, async t => {
  const { page, errors } = await open(t), size = () => page.evaluate(() => [settings['rocketbrain.java.documentationFontSize'], document.querySelector('.monaco-workbench').style.getPropertyValue('--rb-documentation-font-size')]);
  assert.deepEqual(await size(), [undefined, '13px']);
  await page.mouse.move(600, 300); await page.locator('.monaco-list').focus(); await page.evaluate(() => run('rocketbrain.java.documentationFontSize'));
  const popup = page.locator('.rb-doc-size'), slider = page.getByRole('slider', { name: 'Font size' }), box = await popup.boundingBox();
  assert.ok(Math.abs(box.x + box.width / 2 - 600) <= 1 && Math.abs(box.y + box.height / 2 - 300) <= 1, 'centred on the mouse'); assert.equal(box.height, 33);
  assert.equal(await popup.innerText(), 'Font size:'); assert.equal(await page.locator('.rb-doc-size-tick').count(), 7); assert.equal(await slider.getAttribute('aria-valuenow'), '3', 'the third one is the usual size');
  const track = await page.locator('.rb-doc-size-track').boundingBox(), press = at => page.mouse.click(track.x + track.width * at, track.y + 1);
  await press(1); assert.deepEqual(await size(), [14, '14px'], 'a press on the track goes one step'); await press(0); await press(0); assert.deepEqual(await size(), [12, '12px']);
  await page.keyboard.press('ArrowRight'); assert.deepEqual(await size(), [13, '13px']);
  const thumb = await page.locator('.rb-doc-size-thumb').boundingBox(); await page.mouse.move(thumb.x + 6, thumb.y + 6); await page.mouse.down(); await page.mouse.move(track.x + track.width, track.y + 2); await page.mouse.up(); assert.deepEqual(await size(), [24, '24px'], 'the thumb can be dragged');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'documentation-size.png'), clip: { x: 400, y: 200, width: 420, height: 200 } });
  await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0); assert.equal(await page.evaluate(() => document.activeElement.className), 'monaco-list', 'the focus goes back');
  // The other mode has a size of its own.
  await page.evaluate(() => { mode = 'database'; told(['rocketbrain.workspaceMode']); }); assert.equal((await size())[1], '13px');
  await page.mouse.move(1295, 795); await page.evaluate(() => run('rocketbrain.sql.documentationFontSize')); const corner = await popup.boundingBox(); assert.ok(corner.x + corner.width <= 1300 && corner.y + corner.height <= 800, 'inside the window');
  await page.mouse.click(300, 600); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('a step of the font size and a mark count before the settings are written, and a page tells where it was pressed', options, async t => {
  const { page, errors, taken, values } = await open(t, { mode: 'database' });
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute;left:300px;top:200px;width:600px;height:400px;border:0'; root.append(frame); frame.focus();
  });
  await page.mouse.move(20, 20); await page.evaluate(() => run('rocketbrain.sql.documentationFontSize', { x: 100, y: 50 }));
  const box = await page.locator('.rb-doc-size').boundingBox(); assert.ok(Math.abs(box.x + box.width / 2 - 400) <= 1 && Math.abs(box.y + box.height / 2 - 250) <= 1, JSON.stringify(box));
  await taken(); await page.keyboard.press('ArrowRight');
  assert.deepEqual(await taken(), [['rocketbrain.sql.documentationSize', 14]], 'the page hears of the step at once');
  await page.keyboard.press('Escape');
  // Nothing has the focus in a page: the window opens at the mouse.
  await page.evaluate(() => document.activeElement.blur()); await page.mouse.move(1000, 700); await page.evaluate(() => run('rocketbrain.sql.documentationFontSize', { x: 100, y: 50 }));
  const other = await page.locator('.rb-doc-size').boundingBox(); assert.ok(Math.abs(other.x + other.width / 2 - 1000) <= 1); await page.keyboard.press('Escape');
  assert.deepEqual(await page.evaluate(() => { run('rocketbrain.sql.documentationPopupFirst'); return keys['rocketbrain.sql.documentationPopupFirst']; }), false, 'the mark turns at the press');
  assert.deepEqual(await values(['rocketbrain.java.documentationPopupFirst']), [true]); assert.deepEqual(errors, []);
});

test('the list of tabs opens on the chosen tab, and the arrows go on from there', options, async t => {
  const { page, errors } = await open(t), focus = () => page.evaluate(() => document.activeElement.textContent);
  await page.evaluate(() => { doc.showRecordedMenu(document.querySelector('.monaco-workbench'), { x: 40, y: 40 }, 'Tabs', [['lamp', false], ['room', true], ['id', false]].map(([title, shown]) => ({ title, checked: shown, start: shown, run() {} }))); });
  assert.equal(await focus(), 'room'); await page.keyboard.press('ArrowDown'); assert.equal(await focus(), 'id'); await page.keyboard.press('ArrowDown'); assert.equal(await focus(), 'lamp');
  await page.keyboard.press('Escape'); assert.equal(await page.getByRole('menu').count(), 0); assert.deepEqual(errors, []);
});

test('a menu that would reach below the window moves up, and one taller than the window scrolls', options, async t => {
  const { page, errors } = await open(t);
  const placed = await page.evaluate(() => {
    const menu = document.createElement('div'); document.body.append(menu); const at = (top, height) => {
      menu.style.cssText = `position:fixed;box-sizing:border-box;left:0;top:${top}px`; menu.innerHTML = `<div style="height:${height}px"></div>`;
      doc.keepMenuInWindow(menu, innerHeight); const box = menu.getBoundingClientRect(); return [Math.round(box.top), Math.round(innerHeight - box.bottom), menu.style.overflowY];
    };
    return { room: at(20, 100), low: at(innerHeight - 40, 100), tall: at(20, innerHeight + 200) };
  });
  assert.deepEqual(placed.room.filter((_v, i) => i !== 1), [20, '']); assert.deepEqual(placed.low.slice(1), [8, '']); assert.deepEqual(placed.tall, [8, 8, 'auto']); assert.deepEqual(errors, []);
});

test('in Database Explorer the second Ctrl+Q moves the focus into the popup and the third opens the tool window', options, async t => {
  const { page, errors, taken } = await open(t, { mode: 'database' }), press = () => page.evaluate(() => run('rocketbrain.desktop.sourceDocumentation')), popup = page.locator('.rb-source-doc'), focus = () => page.evaluate(() => document.activeElement.className);
  await page.evaluate(() => { answers['rocketbrain.db.sourceDocumentation'] = () => ({ title: 'second.sqlite', rows: [['Dialect', 'SQLite']], contents: [] }); }); await page.locator('.monaco-list').focus(); await taken();
  assert.equal(await page.evaluate(() => run('rocketbrain.desktop.databaseTreeFocused')), true);
  await press(); assert.equal(await popup.count(), 1); assert.equal(await focus(), 'monaco-list'); assert.deepEqual((await taken())[0], ['rocketbrain.sql.documentationKey', { tree: true }]);
  await press(); assert.equal(await popup.count(), 1); assert.equal(await focus(), 'rb-source-doc');
  await page.keyboard.press('Control+q'); assert.equal(await popup.count(), 0); assert.equal(await focus(), 'monaco-list', 'the focus goes back to the tree');
  assert.deepEqual(await taken(), [['rocketbrain.sql.documentationPage', { key: 'second.sqlite', label: 'second.sqlite', text: 'Dialect: SQLite', found: { title: 'second.sqlite', rows: [['Dialect', 'SQLite']], contents: [] } }]]);
  // The More menu has the choices as they are now; a check mark keeps the menu open.
  await press(); await popup.getByRole('button', { name: 'More' }).click();
  const rows = () => page.evaluate(() => menu.filter(row => row !== '-').map(row => [row.title, row.checked, row.stay === true, !!row.run]));
  assert.deepEqual(await rows(), [['Open in Documentation Tool Window', undefined, false, true], ['Show Documentation Popup First', true, true, true], ['Show on Mouse Move', true, true, true], ['Adjust Font Size…', undefined, false, true], ['Back', undefined, false, false], ['Forward', undefined, false, false]]);
  await page.evaluate(() => { menu[1].run(); }); await page.waitForFunction(() => settings['rocketbrain.database.documentationPopupFirst'] === false);
  await popup.getByRole('button', { name: 'More' }).click(); assert.equal((await rows())[1][1], false);
  // The window for the font size leaves the popup on show, and Escape closes it first.
  await page.evaluate(() => { menu[3].run(); }); assert.equal(await page.locator('.rb-doc-size').count(), 1); await page.keyboard.press('ArrowRight');
  assert.equal(await popup.evaluate(element => getComputedStyle(element).fontSize), '14px'); await page.keyboard.press('Escape'); assert.equal(await popup.count(), 1); await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0);
  // A window that answers the key leaves no popup.
  await page.evaluate(() => { answers['rocketbrain.sql.documentationKey'] = () => true; }); await taken(); await press(); assert.equal(await popup.count(), 0); assert.deepEqual((await taken()).map(call => call[0]), ['rocketbrain.sql.documentationKey']); assert.deepEqual(errors, []);
});
