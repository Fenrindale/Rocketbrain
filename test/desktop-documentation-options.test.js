'use strict';

// Show Documentation Popup First, Show on Mouse Move and Adjust Font Size… (docs/desktop-04530-documentation-options.md), and the popup
// under the mouse with what is wrong there as its head: desktop/workbench/rocketbrainDocumentation.ts on a page with small stand-ins for
// the services of Code OSS. The popup, its head, the watch of the mouse and the menus are the real ones.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { problemTable } = require('../src/inspections/checks');
const { readInspection } = require('../src/inspections/java-inspector');
const { registerLiveInspections } = require('../src/inspections/java-live');
const { PROJECT_DEFAULT, inspections: catalog, newProfile, toolState } = require('../src/inspections/profile');
// The choice of the first fix is the one that is put into the tooltip of Code OSS.
const { problemFix } = require('../desktop/problem-tooltip.cjs');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const IConfigurationService = 'configuration', IContextKeyService = 'contexts', IViewsService = 'views', ConfigurationTarget = { USER: 2 };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };
export const AsyncIterableProducer = { EMPTY: [] };
export class MarkdownHoverParticipant { constructor(editor) { this._editor = editor; } computeAsync(anchor, decorations, source) { return ['popup']; } }
// The tooltip of Code OSS has a part for each problem at the place.
export class MarkerHoverParticipant { constructor(editor) { this._editor = editor; } computeSync(anchor, decorations) { return decorations.filter(item => item.marker).map(item => 'problem ' + item.marker.message); } }
export const IKeybindingService = 'keybindings', IMarkerDecorationsService = 'markers', ILanguageFeaturesService = 'features', ILanguageService = 'languages', tokenizeToString = () => '';
export const EditorOption = { hover: 'hover', readOnly: 'readOnly', fontInfo: 'fontInfo' }, CodeActionTriggerType = { Invoke: 1 }, CodeActionKind = { QuickFix: 'quickfix' }, CodeActionTriggerSource = { QuickFixHover: 'quickfix hover' };
export const ApplyCodeActionReason = { FromProblemsHover: 'fromProblemsHover' }, Progress = { None: {} };
export class Range { constructor(startLineNumber, startColumn, endLineNumber, endColumn) { Object.assign(this, { startLineNumber, startColumn, endLineNumber, endColumn }); } }
export class StandardKeyboardEvent { constructor(event) { this.browserEvent = event; } }
export const getCodeActions = (...args) => globalThis.codeActions(...args), CodeActionController = { get: editor => globalThis.fixer }, ContentHoverController = { get: editor => globalThis.tooltip };
export class CancellationTokenSource { token = { isCancellationRequested: false }; cancel() { this.token.isCancellationRequested = true; } dispose(cancel) { if (cancel) this.cancel(); } }
${problemFix}`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services|common)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'ts' }));
} };
const entry = "export * from './rocketbrainDocumentation'; export { showRecordedMenu, keepMenuInWindow } from './rocketbrainToolWindowLayouts'; export { MarkdownHoverParticipant } from '../../editor/contrib/hover/browser/markdownHoverParticipant.js'; export { MarkerHoverParticipant } from '../../editor/contrib/hover/browser/markerHoverParticipant.js';";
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
    Object.assign(window, { calls: [], keys: {}, settings, mode, visible: true, answers: {}, kept: {}, delay: 0, readOnly: false, fixes: () => [], dropped: 0, heard: new Set(), marks: [] });
    // The keys as the profile of Rocketbrain binds them; a pressed key is told by its modifiers and its name.
    const bound = window.bound = { 'rocketbrain.desktop.applyShownFix': ['Alt+Shift+Enter', 'alt+shift+Enter'], 'editor.action.quickFix': ['Alt+Enter', 'alt+Enter'] };
    const chord = event => [event.ctrlKey && 'ctrl', event.altKey && 'alt', event.shiftKey && 'shift', event.key].filter(Boolean).join('+');
    // The actions of a place: what window.fixes gives for it, in a set that tells when it is dropped.
    window.codeActions = async (registry, model, range, trigger) => { calls.push(['fixes', registry, range.startColumn, range.endColumn, trigger.filter.include]); return { validActions: window.fixes(range).map(action => ({ action })), dispose() { window.dropped++; } }; };
    window.fixer = { async applyCodeAction(item, again, preview, reason) { calls.push(['apply', item.action.title, again, preview, reason]); } };
    const services = {
      configuration: { getValue: key => settings[key], inspect: key => ({ userValue: settings[key] }), async updateValue(key, value) { if (value === undefined) delete settings[key]; else settings[key] = value; window.changed({ affectsConfiguration: name => name === key }); }, onDidChangeConfiguration(run) { window.changed = run; return none; } },
      contexts: { createKey: (name, value) => { keys[name] = value; return { set(next) { keys[name] = next; } }; }, getContextKeyValue: name => keys[name], onDidChangeContext(run) { window.told = names => run({ affectsSome: set => names.some(name => set.has(name)) }); return none; } },
      views: { isViewVisible: () => window.visible },
      keybindings: { lookupKeybinding: command => bound[command] && { getLabel: () => bound[command][0], getDispatchChords: () => bound[command].slice(1) }, resolveKeyboardEvent: event => ({ getDispatchChords: () => [chord(event.browserEvent)] }) },
      markers: { getMarker: (uri, decoration) => decoration.marker ?? null, onDidChangeMarker(run) { heard.add(run); return { dispose: () => heard.delete(run) }; } }, features: { codeActionProvider: 'actions' },
    };
    window.run = async (id, ...args) => { if (window.rbCommands?.[id]) return window.rbCommands[id]({ get: name => services[name] }, ...args); calls.push([id, ...args]); return window.answers[id]?.(...args); };
    window.host = doc.connectDocumentation({ root, mode: () => window.mode, run, say: error => calls.push(['say', String(error)]), command: (id, run) => { (window.rbCommands ??= {})[id] = (_, ...args) => run(...args); return none; },
      menu: (point, label, entries) => { window.menu = entries; }, tree: () => document.querySelector('.monaco-list'), editor: () => window.editor, key: name => keys[name],
      read: key => kept[key] ?? null, write: (key, value) => { kept[key] = value; } });
    // An editor at 400, 100 with columns of 8 and lines of 20 pixels: the words of a line are the columns 5 to 10 and 13 to 18.
    const box = document.querySelector('#code'), editorOf = language => ({ getDomNode: () => box, getScrolledVisiblePosition: ({ lineNumber, column }) => column > window.wrapAt ? { left: (column - window.wrapAt) * 8, top: lineNumber * 20 + 20, height: 20 } : { left: column * 8, top: lineNumber * 20, height: 20 }, getPosition: () => null, getModel: () => models[language],
      getOption: name => name === 'hover' ? { delay: window.delay } : name === 'fontInfo' ? { typicalHalfwidthCharacterWidth: 8 } : window.readOnly, getLineDecorations: line => marks.filter(({ range }) => range.startLineNumber <= line && line <= range.endLineNumber), setPosition: ({ lineNumber, column }) => calls.push(['caret', lineNumber, column]), focus: () => { calls.push(['focus']); box.focus(); } });
    const models = Object.fromEntries(['java', 'sql', 'json'].map(language => [language, { getLanguageId: () => language, getVersionId: () => 1, uri: { toString: () => 'file:///a' }, getOffsetAt: ({ lineNumber, column }) => lineNumber * 100 + column, getLineMaxColumn: () => 40,
      getWordAtPosition: ({ column }) => column >= 5 && column <= 11 ? { startColumn: 5, endColumn: 11 } : column >= 13 && column <= 19 ? { startColumn: 13, endColumn: 19 } : null }]));
    window.token = { isCancellationRequested: false };
    // The hover of Code OSS: what it shows stays when it has nothing for the next place and the mouse comes nearer to it.
    window.tooltip = { isHoverVisible: false, hideContentHover() { this.isHoverVisible = false; } };
    // What the hover of Code OSS shows, as it asks its parts: the problems at once, the rest as it comes. Empty when it shows nothing.
    // problem: the messages at the place, each with its severity (8 an error, 4 a warning, 1 a hint) and the columns it takes. kind: 1 for
    // a place of the text, 2 for a hint that stands between its words. end: the column behind the character, the same one behind a line.
    const marked = problem => (problem === true ? [['unused']] : problem || []).map(([message, severity = 4, startColumn = 5, endColumn = 11]) => ({ options: { description: 'marker-decoration' }, range: { startLineNumber: 4, startColumn, endLineNumber: 4, endColumn },
      marker: { message, severity, startLineNumber: 4, startColumn, endLineNumber: 4, endColumn } }));
    // The problems of a file change while its popup is open.
    window.change = (problem, language = 'java') => { window.marks = marked(problem); for (const run of [...heard]) run(models[language]); };
    window.hover = async (source, { language = 'java', problem = false, column = 7, end = column + 1, kind = 1 } = {}) => {
      const marks = window.marks = marked(problem);
      const editor = editorOf(language), anchor = { type: kind, range: { startLineNumber: 4, startColumn: column, endLineNumber: 4, endColumn: end } }, parts = [];
      for await (const part of new doc.MarkdownHoverParticipant(editor).computeAsync(anchor, marks, source, token)) parts.push(part);
      parts.unshift(...new doc.MarkerHoverParticipant(editor).computeSync(anchor, marks, source)); if (parts.length) tooltip.isHoverVisible = true;
      return parts.join(' + ') || 'empty';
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
  // A problem under the mouse shows alone, in a popup of ours, and the page of the window stays.
  assert.equal(await hover(0, { problem: true }), 'empty'); await page.waitForSelector('.rb-doc-problem-only'); assert.deepEqual((await taken()).map(call => call[0]), ['fixes']);
  assert.equal(await page.locator('.rb-doc-problem-only').innerText(), 'unused'); await page.keyboard.press('Escape'); assert.equal(await page.locator('.rb-source-doc').count(), 0);
  // Ctrl+Q and Type Info are no mouse, other languages have no page, and a hidden window follows nothing.
  assert.equal(await hover(2), 'popup'); assert.equal(await hover(0, { language: 'json' }), 'popup');
  await page.evaluate(() => { visible = false; }); assert.equal(await hover(0), 'popup'); assert.deepEqual((await taken()).map(call => call[0]), ['rocketbrain.java.documentationUnderMouse']);
  await page.evaluate(() => run('rocketbrain.java.documentationMouseMove'));
  assert.equal(await hover(0), 'empty'); assert.equal(await hover(0, { language: 'json' }), 'empty'); assert.equal(await hover(2), 'popup'); assert.deepEqual(await taken(), []);
  // With Show on Mouse Move off a problem still tells what it is, without the page of its name.
  await page.evaluate(() => { answers['rocketbrain.java.documentationUnderMouse'] = () => ({ id: 1, page: { kind: 'field', name: 'n', label: 'n', definition: ['int n'], content: [], sections: [] } }); });
  assert.equal(await hover(0, { problem: [['never read']] }), 'empty'); await page.waitForSelector('.rb-doc-problem-only'); assert.equal(await page.locator('.rb-java-doc').count(), 0); assert.deepEqual((await taken()).map(call => call[0]), ['fixes']);
  await page.evaluate(() => { host.dispose(); }); assert.equal(await page.locator('.rb-source-doc').count(), 0, 'what is on show goes with the module');
  assert.equal(await hover(0), 'popup'); assert.equal(await hover(0, { problem: true }), 'problem unused + popup', 'the tooltip of Code OSS is whole again'); assert.deepEqual(errors, []);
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
  // Nothing shows for a place the mouse has left, and off a word: that is the hover of Code OSS.
  await page.evaluate(() => { token.isCancellationRequested = true; }); assert.equal(await hover(), 'empty'); assert.equal(await popup.count(), 0); await page.evaluate(() => { token.isCancellationRequested = false; });
  assert.equal(await hover(12), 'popup'); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('a name of a SQL console shows its page under the mouse, and Ctrl+Q then shows the popup of the caret', options, async t => {
  const { page, errors, taken } = await open(t, { mode: 'database' }), popup = page.locator('.rb-source-doc'), hover = column => page.evaluate(column => window.hover(0, { language: 'sql', column }), column);
  await page.evaluate(() => { answers['rocketbrain.sql.nameDocumentation'] = (uri, offset) => offset === 407 ? { title: 'crate', rows: [['Table', 'crate']], contents: [] } : undefined; });
  await page.locator('#code').focus(); await page.mouse.move(456, 190); await taken();
  assert.equal(await hover(7), 'empty'); assert.equal(await popup.count(), 1); assert.equal(await page.evaluate(() => document.activeElement.id), 'code');
  assert.deepEqual(await taken(), [['rocketbrain.sql.nameDocumentation', 'file:///a', 407]]); const box = await popup.boundingBox(); assert.deepEqual([box.x, box.y], [456, 200]);
  assert.equal(await hover(15), 'popup', 'a name without a page keeps the hover of Code OSS');
  await page.keyboard.press('Control+q'); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('Adjust Font Size… opens a slider of seven steps at the mouse, applies each step and closes with Escape', options, async t => {
  const { page, errors } = await open(t), size = () => page.evaluate(() => [settings['rocketbrain.java.documentationFontSize'], document.querySelector('.monaco-workbench').style.getPropertyValue('--rb-documentation-font-size')]);
  assert.deepEqual(await size(), [undefined, '13px']);
  await page.mouse.move(600, 300); await page.locator('.monaco-list').focus(); await page.evaluate(() => { window.gone = 0; void run('rocketbrain.java.documentationFontSize').then(() => { gone++; }); });
  const popup = page.locator('.rb-doc-size'), slider = page.getByRole('slider', { name: 'Font size' }), box = await popup.boundingBox();
  assert.ok(Math.abs(box.x + box.width / 2 - 600) <= 1 && Math.abs(box.y + box.height / 2 - 300) <= 1, 'centred on the mouse'); assert.equal(box.height, 33);
  assert.equal(await popup.innerText(), 'Font size:'); assert.equal(await page.locator('.rb-doc-size-tick').count(), 7); assert.equal(await slider.getAttribute('aria-valuenow'), '3', 'the third one is the usual size');
  const track = await page.locator('.rb-doc-size-track').boundingBox(), press = at => page.mouse.click(track.x + track.width * at, track.y + 1);
  await press(1); assert.deepEqual(await size(), [14, '14px'], 'a press on the track goes one step'); await press(0); await press(0); assert.deepEqual(await size(), [12, '12px']);
  await page.keyboard.press('ArrowRight'); assert.deepEqual(await size(), [13, '13px']);
  const thumb = await page.locator('.rb-doc-size-thumb').boundingBox(); await page.mouse.move(thumb.x + 6, thumb.y + 6); await page.mouse.down(); await page.mouse.move(track.x + track.width, track.y + 2); await page.mouse.up(); assert.deepEqual(await size(), [24, '24px'], 'the thumb can be dragged');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'documentation-size.png'), clip: { x: 400, y: 200, width: 420, height: 200 } });
  assert.equal(await page.evaluate(() => gone), 0); await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0); assert.deepEqual(await page.evaluate(() => [document.activeElement.className, gone]), ['monaco-list', 1], 'the focus goes back, and the one who asked hears of it');
  // The other mode has a size of its own.
  await page.evaluate(() => { mode = 'database'; told(['rocketbrain.workspaceMode']); }); assert.equal((await size())[1], '13px');
  await page.mouse.move(1295, 795); await page.evaluate(() => void run('rocketbrain.sql.documentationFontSize')); const corner = await popup.boundingBox(); assert.ok(corner.x + corner.width <= 1300 && corner.y + corner.height <= 800, 'inside the window');
  await page.mouse.click(300, 600); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('Adjust Appearance… of a drawn comment has the width below the slider, and Reset brings both back', options, async t => {
  const { page, errors } = await open(t), look = () => page.evaluate(() => looked.splice(0));
  await page.evaluate(() => { window.looked = []; doc.showDocumentationSize(document.querySelector('.monaco-workbench'), { x: 600, y: 300 }, 5, at => looked.push(['size', at]), () => looked.push(['ended']), { value: 500, usual: 680, least: 200, most: 2000, change: value => looked.push(['width', value]) }); });
  const popup = page.locator('.rb-doc-size'), field = page.getByRole('textbox', { name: 'Max width' }), slider = page.getByRole('slider', { name: 'Font size' });
  assert.deepEqual([await popup.getAttribute('aria-label'), await field.inputValue(), await slider.getAttribute('aria-valuenow')], ['Appearance', '500', '6']); assert.match((await popup.innerText()).replace(/\s+/gu, ' '), /^Font size: Max width: px Reset$/u);
  const box = await popup.boundingBox(), row = await field.boundingBox(), track = await page.locator('.rb-doc-size-track').boundingBox(); assert.ok(row.y > track.y && row.x + row.width < box.x + box.width && row.y + row.height < box.y + box.height, 'inside, below the slider');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'appearance.png'), clip: { x: 400, y: 200, width: 420, height: 220 } });
  // Only a width that a comment can have counts, and the field tells the others.
  const isWrong = () => field.evaluate(item => item.classList.contains('rb-doc-size-wrong'));
  await field.fill('19'); assert.deepEqual([await look(), await isWrong()], [[], true]); await field.fill('wide'); assert.deepEqual([await look(), await isWrong()], [[], true]); await field.fill('720'); assert.deepEqual([await look(), await isWrong()], [[['width', 720]], false]);
  await slider.focus(); await page.keyboard.press('ArrowLeft'); assert.deepEqual(await look(), [['size', 4]]);
  await popup.getByText('Reset').click(); assert.deepEqual([await look(), await field.inputValue(), await slider.getAttribute('aria-valuenow')], [[['size', 2], ['width', 680]], '680', '3']);
  await field.focus(); await page.keyboard.press('Enter'); assert.equal(await popup.count(), 0); assert.deepEqual([await look(), errors], [[['ended']], []]);
});

test('a step of the font size and a mark count before the settings are written, and a page tells where it was pressed', options, async t => {
  const { page, errors, taken, values } = await open(t, { mode: 'database' });
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute;left:300px;top:200px;width:600px;height:400px;border:0'; root.append(frame); frame.focus();
  });
  await page.mouse.move(20, 20); await page.evaluate(() => void run('rocketbrain.sql.documentationFontSize', { x: 100, y: 50 }));
  const box = await page.locator('.rb-doc-size').boundingBox(); assert.ok(Math.abs(box.x + box.width / 2 - 400) <= 1 && Math.abs(box.y + box.height / 2 - 250) <= 1, JSON.stringify(box));
  await taken(); await page.keyboard.press('ArrowRight');
  assert.deepEqual(await taken(), [['rocketbrain.sql.documentationSize', 14]], 'the page hears of the step at once');
  await page.keyboard.press('Escape');
  // Nothing has the focus in a page: the window opens at the mouse.
  await page.evaluate(() => document.activeElement.blur()); await page.mouse.move(1000, 700); await page.evaluate(() => void run('rocketbrain.sql.documentationFontSize', { x: 100, y: 50 }));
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

test('a JDBC popup reads a preview only on request and treats comments and cells as plain text', options, async t => {
  const { page, errors, taken } = await open(t, { mode: 'database' });
  const popup = page.locator('.rb-source-doc'), command = 'rocketbrain.db.sourceDocumentationPreview';
  await page.locator('.monaco-list').focus();
  await page.evaluate(() => {
    answers['rocketbrain.db.sourceDocumentation'] = () => ({ title: 'available', rows: [['View', 'available']], contents: [],
      lines: ['<img src=x>'], code: 'select 2 < 3', preview: { ticket: 'one' } });
    answers['rocketbrain.db.sourceDocumentationPreview'] = target => target.count ? { count: 1 } : new Promise(resolve => {
      window.rowsReady = () => resolve({ columns: ['id', '<em>title</em>'], rows: [[null, '<b>notes</b>']] });
    });
    return run('rocketbrain.desktop.sourceDocumentation');
  });
  assert.equal((await taken()).filter(entry => entry[0] === command).length, 0);
  const link = name => popup.getByRole('button', { name, exact: true });
  const preview = link('Show table preview');
  await preview.click();
  assert.ok(await preview.isDisabled());
  await page.evaluate(() => rowsReady());
  assert.deepEqual(await popup.locator('th,td').allTextContents(), ['id', '<em>title</em>', 'null', '<b>notes</b>']);
  assert.equal(await popup.locator('img,em,td b').count(), 0);
  assert.match(await popup.innerText(), /<img src=x>/);
  await link('click to count(*)').click();
  await link('click to refresh').click();
  assert.match(await popup.innerText(), /Rows:\s*1/);
  assert.deepEqual(await taken(), [false, true, true].map(count => [command, { ticket: 'one', count }]));
  assert.deepEqual(errors, []);
});

test('a delayed JDBC answer cannot replace a newer popup or appear after Escape or a caret change', options, async t => {
  const { page, errors, taken } = await open(t, { mode: 'database' });
  const popup = page.locator('.rb-source-doc');
  await page.locator('.monaco-list').focus();
  await page.evaluate(() => {
    const show = title => ({ title, rows: [['Table', title]], contents: [] });
    const slow = () => new Promise(resolve => { window.reply = () => resolve(show('old')); });
    answers['rocketbrain.db.sourceDocumentation'] = slow;
    window.pending = run('rocketbrain.desktop.sourceDocumentation');
    window.next = () => { answers['rocketbrain.db.sourceDocumentation'] = () => show('new'); return run('rocketbrain.desktop.sourceDocumentation'); };
    answers['rocketbrain.sql.nameDocumentation'] = slow;
    const model = { uri: { toString: () => 'file:///q.sql' }, getVersionId: () => 1, getOffsetAt: () => 8 };
    window.editor = { getModel: () => model, getPosition: () => ({ equals: () => !window.moved }) };
  });
  await page.waitForFunction(() => !!window.reply);
  await page.evaluate(() => next());
  const finish = () => page.evaluate(() => { reply(); window.reply = undefined; return pending; });
  await finish();
  assert.equal(await popup.count(), 1);
  assert.match(await popup.innerText(), /Table: new/);
  await page.keyboard.press('Escape');
  for (const escape of [true, false]) {
    await page.evaluate(() => { window.pending = run('rocketbrain.desktop.editorSourceDocumentation'); });
    await page.waitForFunction(() => !!window.reply);
    if (escape) await page.keyboard.press('Escape');
    else await page.evaluate(() => { window.moved = true; });
    await finish();
    assert.equal(await popup.count(), 0);
  }
  assert.ok(!(await taken()).some(entry => entry[0] === 'editor.action.showHover'));
  assert.deepEqual(errors, []);
});

// ----- What is wrong under the mouse
// IntelliJ IDEA 2026.3 shows one popup over a name with a warning: the message, the first fix and "More actions…" above the documentation.
const lampPage = () => { answers['rocketbrain.java.documentationUnderMouse'] = () => ({ id: 1, page: { kind: 'field', name: 'lamp', label: 'lamp', definition: ['int lamp = 1'], content: [], sections: [] } }); };
const typedKeys = () => { window.typed = []; document.querySelector('#code').addEventListener('keydown', event => typed.push(event.key)); };

test('what is wrong at the name under the mouse stands above its page, with the first fix and the way to all actions', options, async t => {
  const { page, errors, taken } = await open(t), popup = page.locator('.rb-java-doc'), head = popup.locator('.rb-doc-problems'), focus = () => page.evaluate(() => document.activeElement.id);
  const shown = async () => { assert.equal(await page.evaluate(() => window.hover(0, { problem: [['The lamp is never lit']] })), 'empty', 'no part of the hover of Code OSS'); await head.waitFor(); return taken(); };
  await page.evaluate(lampPage); await page.evaluate(typedKeys);
  await page.evaluate(() => { fixes = () => [{ title: 'Remove the lamp' }, { title: "Add cast to 'long'", isPreferred: true }]; });
  await page.locator('#code').focus(); await page.mouse.move(456, 190); await taken();
  assert.deepEqual((await shown()).sort(), [['fixes', 'actions', 5, 11, 'quickfix'], ['rocketbrain.java.documentationUnderMouse', 'file:///a', 3, 6]], 'the fixes of the problem and the page of the name are asked for');
  // The head: the message with More, and the fix the tooltip of F2 would choose, in the words of the original, with the keys of both.
  assert.deepEqual(await popup.evaluate(element => [...element.children].map(child => child.className.split(' ')[0])), ['rb-doc-problems', 'rb-source-doc-body', 'rb-source-doc-more']);
  assert.deepEqual(await head.evaluate(element => [...element.children].map(child => child.className.split(' ')[0])), ['rb-doc-problem', 'rb-doc-problem-more', 'rb-doc-problem-fixes']);
  assert.equal(await head.locator('.rb-doc-problem').innerText(), 'The lamp is never lit');
  assert.deepEqual(await head.locator('.rb-doc-problem-fixes > *').allInnerTexts(), ["Cast expression to 'long'", 'Alt+Shift+Enter', 'More actions…', 'Alt+Enter']);
  assert.equal(await popup.locator('.rb-java-doc-definition').innerText(), 'int lamp = 1'); assert.equal(await focus(), 'code', 'the focus stays in the editor');
  // Where it stands: at the character under the mouse below its line; the head goes from edge to edge, 37 and 25 pixels and a line.
  const box = await popup.boundingBox(), top = await head.boundingBox(), dots = await head.getByRole('button', { name: 'More', exact: true }).boundingBox(), body = await popup.locator('.rb-source-doc-body').boundingBox();
  assert.deepEqual([box.x, box.y], [456, 200]); assert.deepEqual([top.x - box.x, top.y - box.y, box.width - top.width, top.height], [1, 1, 2, 62]);
  assert.deepEqual([top.x + top.width - dots.x - dots.width, dots.y - top.y, dots.width, dots.height], [7, 7, 22, 22]); assert.equal(body.y - top.y - top.height, 16);
  const [window_, part] = await popup.evaluate(element => [getComputedStyle(element).backgroundColor, getComputedStyle(element.querySelector('.rb-doc-problems')).backgroundColor]);
  assert.equal(part, 'rgb(43, 45, 48)', 'the head has the colour of the window'); assert.notEqual(window_, part, 'and the documentation a darker one');
  if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'problem-head.png'), clip: { x: 400, y: 150, width: 560, height: 260 } });
  // Alt+Shift+Enter runs the fix where the problem is; the editor does not get the key.
  await page.keyboard.press('Alt+Shift+Enter'); assert.equal(await popup.count(), 0);
  assert.deepEqual(await taken(), [['caret', 4, 5], ['focus'], ['apply', "Add cast to 'long'", false, false, 'fromProblemsHover']]);
  assert.deepEqual(await page.evaluate(() => typed.splice(0)), ['Alt', 'Shift']); await page.waitForFunction(() => dropped === 1); assert.equal(await focus(), 'code');
  // Alt+Enter opens the list of all actions there, and so does its link.
  await shown(); await page.keyboard.press('Alt+Enter'); assert.equal(await popup.count(), 0); assert.deepEqual(await taken(), [['caret', 4, 5], ['focus'], ['editor.action.quickFix']]);
  assert.deepEqual(await page.evaluate(() => [typed.splice(0), dropped]), [['Alt'], 2], 'the actions that were not used are let go');
  await shown(); await head.getByRole('button', { name: 'More actions…' }).click(); assert.equal(await popup.count(), 0); assert.deepEqual(await taken(), [['caret', 4, 5], ['focus'], ['editor.action.quickFix']]);
  await shown(); await head.getByRole('button', { name: "Cast expression to 'long'" }).click(); assert.equal(await popup.count(), 0); assert.equal(await focus(), 'code');
  assert.deepEqual((await taken()).at(-1), ['apply', "Add cast to 'long'", false, false, 'fromProblemsHover']);
  // Any other key closes the popup and is the editor's, as without a problem.
  await shown(); await page.keyboard.press('ArrowDown'); assert.equal(await popup.count(), 0); assert.deepEqual(await page.evaluate(() => typed.splice(0)), ['ArrowDown']);
  // The mouse may go into the head; a press on More there leaves the focus where it is. Escape closes the popup.
  await shown(); await page.mouse.move(box.x + 30, box.y + 12, { steps: 4 }); await page.waitForTimeout(300); assert.equal(await popup.count(), 1);
  await head.getByRole('button', { name: 'More', exact: true }).click(); assert.equal(await focus(), 'code'); assert.equal(await page.evaluate(() => menu.length), 1);
  await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('a problem nothing fixes has its message alone, several problems stand below each other, and a file that is not to be changed has no links', options, async t => {
  const { page, errors, taken } = await open(t), popup = page.locator('.rb-java-doc'), head = popup.locator('.rb-doc-problems'), links = head.locator('.rb-doc-problem-fixes');
  const shown = async problem => { assert.equal(await page.evaluate(problem => window.hover(0, { problem }), problem), 'empty'); await head.waitFor(); return taken(); };
  await page.evaluate(lampPage); await page.evaluate(typedKeys); await page.locator('#code').focus(); await page.mouse.move(456, 190); await taken();
  // The options of an inspection are no fix (the list of Alt+Enter shows them in the same way).
  await page.evaluate(() => { fixes = () => [{ title: "Inspection 'Lamps' options", command: { $ident: 'rocketbrain.java.inspections.live /7', id: '__vsc0', arguments: ['rocketbrain.java.inspections.live /7'] } }]; });
  await shown([['The lamp is lit twice', 1]]); assert.equal(await links.count(), 0); assert.equal((await head.boundingBox()).height, 37); assert.equal(await page.evaluate(() => dropped), 1);
  // Without links their keys are keys like any other.
  await page.keyboard.press('Alt+Shift+Enter'); assert.equal(await popup.count(), 0); assert.deepEqual(await page.evaluate(() => typed.splice(0)), ['Alt', 'Shift', 'Enter']); assert.deepEqual(await taken(), []);
  // One of each message, the worst first; the links are those of the first.
  await page.evaluate(() => { fixes = range => range.startColumn === 5 ? [{ title: 'Light the lamp' }] : [{ title: 'Other' }]; });
  const asked = await shown([['Only a hint', 1, 7, 9], ['A real error', 8], ['A real error', 8], ['Some warning', 4, 5, 9]]);
  assert.deepEqual(asked.filter(call => call[0] === 'fixes'), [['fixes', 'actions', 5, 11, 'quickfix']]);
  assert.deepEqual(await head.locator('.rb-doc-problem').allInnerTexts(), ['A real error', 'Some warning', 'Only a hint']); assert.equal(await links.locator('button').first().innerText(), 'Light the lamp');
  const rows = await head.locator('.rb-doc-problem').evaluateAll(all => all.map(row => Math.round(row.getBoundingClientRect().top))); assert.ok(rows[0] < rows[1] && rows[1] < rows[2]);
  await page.keyboard.press('Escape');
  // A file that is not to be changed is asked for no fix.
  await page.evaluate(() => { readOnly = true; }); assert.deepEqual((await shown([['A real error', 8]])).map(call => call[0]), ['rocketbrain.java.documentationUnderMouse']); assert.equal(await links.count(), 0);
  await page.keyboard.press('Escape'); assert.deepEqual(errors, []);
});

test('a problem at a place without a page has a popup of its own, and the tooltip of Code OSS stays for F2 and for other languages', options, async t => {
  const { page, errors, taken } = await open(t), popup = page.locator('.rb-doc-problem-only'), hover = (source, more) => page.evaluate(([source, more]) => window.hover(source, more), [source, more]);
  await page.evaluate(() => { fixes = () => [{ title: 'Light the lamp' }]; }); await page.locator('#code').focus(); await taken();
  // Off a word: the problem is what the mouse is on.
  await page.mouse.move(400 + 12 * 8 + 4, 190); assert.equal(await hover(0, { column: 12, problem: [['Nothing may stand here', 8, 12, 14]] }), 'empty'); await popup.waitFor();
  assert.deepEqual(await taken(), [['fixes', 'actions', 12, 14, 'quickfix']], 'no page is asked for');
  assert.equal(await popup.getAttribute('aria-label'), 'Nothing may stand here'); assert.deepEqual(await popup.locator('.rb-doc-problems > :not(button)').allInnerTexts(), ['Nothing may stand here', 'Light the lamp\nAlt+Shift+Enter\nMore actions…\nAlt+Enter']);
  const box = await popup.boundingBox(); assert.deepEqual([box.x, box.y, box.height], [400 + 96, 200, 63]); assert.equal(await popup.locator(':scope > :not(.rb-doc-problems)').evaluateAll(all => all.filter(item => item.getBoundingClientRect().height).length), 0, 'nothing below the head');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'code');
  // It stays while the mouse is on the problem or in the popup, and goes when the mouse does.
  await page.mouse.move(400 + 13 * 8 + 4, 190); await page.mouse.move(box.x + 10, box.y + 10, { steps: 4 }); await page.waitForTimeout(300); assert.equal(await popup.count(), 1);
  await page.mouse.move(900, 500, { steps: 6 }); await page.waitForFunction(() => !document.querySelector('.rb-doc-problem-only')); assert.equal(await page.evaluate(() => dropped), 1);
  // A word without a page; its key runs the fix.
  await hover(0, { problem: [['The lamp is never lit']] }); await popup.waitFor(); assert.deepEqual((await taken()).map(call => call[0]).sort(), ['fixes', 'rocketbrain.java.documentationUnderMouse']);
  await page.keyboard.press('Alt+Shift+Enter'); assert.equal(await popup.count(), 0); assert.deepEqual((await taken()).at(-1), ['apply', 'Light the lamp', false, false, 'fromProblemsHover']);
  // F2 and the keys ask Code OSS as before, and so does the mouse in a language that is not the mode's.
  assert.equal(await hover(2, { problem: true }), 'problem unused + popup'); assert.equal(await hover(1, { problem: true }), 'problem unused + popup');
  assert.equal(await hover(0, { language: 'json', problem: true }), 'problem unused + popup'); assert.equal(await hover(0, { language: 'sql', problem: true }), 'problem unused + popup');
  assert.equal(await hover(0, { kind: 2, problem: true }), 'problem unused + popup', 'a hint between the words is no name'); assert.equal(await page.locator('.rb-source-doc').count(), 0);
  assert.deepEqual(errors, []);
});

test('Show Quick Fixes behind More of the head hides the links and their keys, and the choice is kept', options, async t => {
  const { page, errors } = await open(t), popup = page.locator('.rb-java-doc'), head = popup.locator('.rb-doc-problems'), links = head.locator('.rb-doc-problem-fixes'), rows = () => page.evaluate(() => menu.map(row => [row.title, row.checked, !!row.run]));
  const shown = async () => { await page.evaluate(() => window.hover(0, { problem: [['The lamp is never lit']] })); await head.waitFor(); };
  await page.evaluate(lampPage); await page.evaluate(() => { fixes = () => [{ title: 'Light the lamp' }]; }); await page.locator('#code').focus(); await page.mouse.move(456, 190);
  await shown(); assert.equal(await links.isVisible(), true); await head.getByRole('button', { name: 'More', exact: true }).click(); assert.deepEqual(await rows(), [['Show Quick Fixes', true, true]]);
  await page.evaluate(() => { menu[0].run(); }); assert.equal(await links.isVisible(), false); assert.equal((await head.boundingBox()).height, 37); assert.deepEqual(await page.evaluate(() => kept), { 'rocketbrain.workbench.problemFixes': 'off' });
  // The keys of the links are the editor's now.
  await page.evaluate(() => { calls.length = 0; }); await page.keyboard.press('Alt+Shift+Enter'); assert.equal(await popup.count(), 0); assert.deepEqual(await page.evaluate(() => calls), []);
  await shown(); assert.equal(await links.isVisible(), false); await head.getByRole('button', { name: 'More', exact: true }).click(); assert.deepEqual(await rows(), [['Show Quick Fixes', false, true]]);
  await page.evaluate(() => { menu[0].run(); }); assert.equal(await links.isVisible(), true); assert.equal(await page.evaluate(() => kept['rocketbrain.workbench.problemFixes']), 'on'); assert.deepEqual(errors, []);
});

test('the popup comes when the mouse has rested as long as the hover of Code OSS asks, and not for a place the mouse has left', options, async t => {
  const { page, errors } = await open(t), popup = page.locator('.rb-source-doc');
  await page.evaluate(lampPage); await page.evaluate(() => { delay = 800; }); await page.locator('#code').focus(); await page.mouse.move(456, 190);
  // Code OSS asks at half of the time: the other half is waited for here.
  const began = Date.now(); assert.equal(await page.evaluate(() => window.hover(0, { problem: [['The lamp is never lit']] })), 'empty'); await page.waitForTimeout(150); assert.equal(await popup.count(), 0);
  await popup.waitFor(); assert.ok(Date.now() - began >= 390, `after ${Date.now() - began} ms`); await page.keyboard.press('Escape');
  const plain = Date.now(); await page.evaluate(() => window.hover(0)); assert.equal(await popup.count(), 1, 'the page alone waits in the same way'); assert.ok(Date.now() - plain >= 390); await page.keyboard.press('Escape');
  // The mouse left meanwhile: nothing shows, and the actions are let go.
  await page.evaluate(() => { fixes = () => [{ title: 'Light the lamp' }]; dropped = 0; window.hover(0, { problem: [['The lamp is never lit']] }); token.isCancellationRequested = true; });
  await page.waitForFunction(() => dropped === 1); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

test('in SQL the head stands above the page of a table, the page scrolls below it, and a small window keeps the popup inside', options, async t => {
  const { page, errors } = await open(t, { mode: 'database' }), popup = page.locator('.rb-source-doc'), head = popup.locator('.rb-doc-problems');
  const shown = async () => { assert.equal(await page.evaluate(() => window.hover(0, { language: 'sql', problem: [['The crate has no lid']] })), 'empty'); await head.waitFor(); };
  await page.evaluate(() => {
    answers['rocketbrain.sql.nameDocumentation'] = () => ({ title: 'crate', rows: [['Data Source', 'store'], ['Schema', 'home'], ['Table', 'crate']], contents: [], code: Array.from({ length: 60 }, (_, at) => `    part_${at} int,`).join('\n') });
    fixes = () => [{ title: 'Give the crate of the schema a lid that fits it' }];
  });
  await page.locator('#code').focus(); await page.mouse.move(456, 190); await shown();
  const box = await popup.boundingBox(), top = await head.boundingBox(); assert.deepEqual([box.x, box.y, box.height], [456, 200, 500]); assert.deepEqual([top.x - box.x, top.y - box.y, box.width - top.width, top.height], [1, 1, 2, 62]);
  assert.equal(await popup.evaluate(element => element.classList.contains('rb-java-doc')), false); assert.deepEqual(await head.locator('.rb-doc-problem-fixes > button').allInnerTexts(), ['Give the crate of the schema a lid that fits it', 'More actions…'], 'a title of SQL is shown as it is');
  // The wheel in the popup moves the page and leaves the head; elsewhere it closes the popup.
  await page.mouse.move(box.x + 60, box.y + 300, { steps: 4 }); await page.mouse.wheel(0, 240); await page.waitForFunction(() => document.querySelector('.rb-source-doc-body').scrollTop > 0);
  assert.equal((await head.boundingBox()).y, top.y); assert.equal(await popup.count(), 1);
  await page.mouse.move(box.x + 60, box.y + 300); await page.mouse.move(1100, 60, { steps: 3 }); await page.mouse.wheel(0, 40); await page.waitForFunction(() => !document.querySelector('.rb-source-doc'));
  // A window narrower and lower than the popup wants: it stands inside, above the line, and the second link goes below the first.
  await page.setViewportSize({ width: 330, height: 330 }); await page.evaluate(() => { answers['rocketbrain.sql.nameDocumentation'] = () => ({ title: 'crate', rows: [['Table', 'crate']], contents: [] }); }); await shown();
  const small = await popup.boundingBox(), parts = await head.locator('.rb-doc-problem-fixes > *').evaluateAll(all => all.map(part => { const { left, right, top } = part.getBoundingClientRect(); return [Math.floor(left), Math.ceil(right), Math.round(top)]; }));
  assert.ok(small.x >= 8 && small.x + small.width <= 322, JSON.stringify(small)); assert.equal(Math.round(small.y + small.height), 180, 'above the line of the name');
  assert.ok(parts.every(([left, right]) => left >= small.x && right <= small.x + small.width), JSON.stringify(parts)); assert.ok(parts[2][2] > parts[0][2], 'the links wrap');
  await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0); assert.deepEqual(errors, []);
});

// ----- The popup under the mouse beside other windows, other names and slow answers
const top = 180, bottom = 200; // of the line with the names
const popupOf = page => page.locator('.rb-source-doc'), headOf = page => page.locator('.rb-doc-problems');
const over = async (page, { x = 456, ...more } = {}) => { await page.mouse.move(x, 190); return page.evaluate(more => window.hover(0, { problem: [['An error', 8]], ...more }), more); };

test('an editor in a window above the popup keeps the tooltip of Code OSS, and a window with the focus keeps its keys', options, async t => {
  const { page, errors, taken } = await open(t);
  await page.evaluate(lampPage); await page.evaluate(() => { fixes = () => [{ title: 'Light the lamp' }]; }); await taken();
  // The preview of Find in Files, of Search Everywhere and of Quick Definition: these windows cover the popup, so the editor draws what it has.
  for (const name of ['rb-fd', 'rb-se', 'rb-qd']) {
    const height = await page.evaluate(name => { const box = document.createElement('div'); box.className = name; box.style.cssText = 'left:380px;top:60px;width:700px;height:500px'; box.innerHTML = '<input id="field">'; document.querySelector('.monaco-workbench').append(box); box.append(document.querySelector('#code')); document.querySelector('#field').focus(); return Number(getComputedStyle(box).zIndex); }, name);
    assert.ok(height > 990, `${name} stands above the popup`);
    assert.equal(await over(page), 'problem An error + popup', name); assert.equal(await over(page, { problem: false }), 'popup', name); await page.waitForTimeout(50); assert.equal(await popupOf(page).count(), 0); assert.deepEqual(await taken(), [], 'nothing is asked for a popup');
    await page.evaluate(() => { document.querySelector('.monaco-workbench').append(document.querySelector('#code')); document.querySelector('#field').parentElement.remove(); });
  }
  // An editor of another window: the popup would open in this one.
  await page.evaluate(() => { const frame = document.createElement('iframe'); frame.id = 'other'; document.body.append(frame); frame.contentDocument.body.append(document.querySelector('#code')); });
  assert.equal(await over(page), 'problem An error + popup'); assert.equal(await popupOf(page).count(), 0);
  await page.evaluate(() => { document.querySelector('.monaco-workbench').append(document.querySelector('#other').contentDocument.querySelector('#code')); document.querySelector('#other').remove(); });
  // The mouse on the editor beside such a window: the popup shows, and Escape and the keys of the fixes go to the window at the first press.
  await page.evaluate(() => { const box = document.createElement('div'); box.className = 'rb-fd'; box.style.cssText = 'left:10px;top:500px;width:300px;height:200px'; box.innerHTML = '<input id="field">'; document.querySelector('.monaco-workbench').append(box); window.pressed = []; box.addEventListener('keydown', event => { if (!['Alt', 'Shift'].includes(event.key)) pressed.push(event.key); }); document.querySelector('#field').focus(); });
  for (const key of ['Escape', 'Alt+Shift+Enter', 'Alt+Enter']) {
    assert.equal(await over(page), 'empty'); await headOf(page).waitFor(); await page.locator('.rb-doc-problem-fixes').waitFor(); await taken();
    await page.keyboard.press(key); assert.equal(await popupOf(page).count(), 0); assert.deepEqual(await page.evaluate(() => pressed.splice(0)), [key.split('+').at(-1)], key); assert.deepEqual(await taken(), [], key);
  }
  // With the focus in the editor the popup answers them as ever.
  await page.evaluate(() => { document.querySelector('#code').focus(); document.querySelector('.rb-fd').remove(); }); await page.evaluate(typedKeys);
  await over(page); await headOf(page).waitFor(); await page.keyboard.press('Escape'); assert.equal(await popupOf(page).count(), 0); assert.deepEqual(await page.evaluate(() => typed), []); assert.deepEqual(errors, []);
});

test('the link is a fix of the problem on show, not of another one inside it', options, async t => {
  const { page, errors, taken } = await open(t), links = page.locator('.rb-doc-problem-link'), shown = async problem => { await over(page, { problem }); await headOf(page).waitFor(); await page.waitForTimeout(30); const found = await links.allInnerTexts(); await taken(); return found; };
  const wide = [['The text is put together in a loop', 4, 1, 40]], place = { startLineNumber: 4, endLineNumber: 4 };
  // Two inspections at one place, as the live inspections of Java answer: each action names its problem.
  await page.evaluate(place => {
    window.wide = { message: 'The text is put together in a loop', ...place, startColumn: 1, endColumn: 40 }; window.call = { message: 'The call is not needed', ...place, startColumn: 20, endColumn: 30 };
    window.optionsOf = (name, problem) => ({ title: `Inspection '${name}' options`, command: { $ident: 'rocketbrain.java.inspections.live /7', id: '__vsc0', arguments: ['rocketbrain.java.inspections.live /7'] }, diagnostics: [problem] });
    fixes = () => [{ title: 'Remove call', isPreferred: true, diagnostics: [call] }, { title: 'Cleanup code', diagnostics: [call] }, optionsOf('Loops', wide)];
  }, place);
  assert.deepEqual(await shown(wide), [], 'nothing fixes the wide one'); assert.equal(await page.evaluate(() => dropped), 1);
  await page.keyboard.press('Alt+Shift+Enter'); assert.deepEqual(await taken(), []); assert.equal(await popupOf(page).count(), 0);
  assert.deepEqual(await shown([['The call is not needed', 4, 20, 30]]), ['Remove call', 'More actions…']); await page.keyboard.press('Escape');
  // A fix for it alone goes before one that is for several, and one that names no problem is taken as before.
  await page.evaluate(() => { fixes = () => [{ title: 'For both', isPreferred: true, diagnostics: [call, wide] }, { title: 'Use a builder', diagnostics: [wide] }, optionsOf('Calls', call)]; });
  assert.deepEqual(await shown(wide), ['Use a builder', 'More actions…']); await page.keyboard.press('Escape');
  await page.evaluate(() => { fixes = () => [optionsOf('Calls', call), { title: 'For both', diagnostics: [call, wide] }, { title: 'For the place', isPreferred: true }]; });
  assert.deepEqual(await shown(wide), ['For the place', 'More actions…']); assert.deepEqual(errors, []);
});

/** The problems that the live inspections of Java show in a text, and what they answer for the place of each, as both reach the workbench. */
async function liveProblems(t, text, found) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-hover-')), none = { dispose() {} }, quiet = () => none, uri = file => ({ scheme: 'file', authority: '', fsPath: file, toString: () => pathToFileURL(file).href }), profile = newProfile(PROJECT_DEFAULT), said = []; let shown = [];
  const kinds = Object.fromEntries(['quickfix', 'refactor.rewrite'].map(value => [value, { value, contains: other => other.value === value }])), Range = class { constructor(start, end) { Object.assign(this, { start, end }); } };
  const document = { uri: uri(path.join(folder, 'Loop.java')), languageId: 'java', version: 1, isClosed: false, getText: () => text, offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, character), positionAt: offset => { const before = text.slice(0, offset).split('\n'); return { line: before.length - 1, character: before.at(-1).length }; } };
  const vscode = { Uri: { file: uri }, Range, Diagnostic: class { constructor(range, message) { Object.assign(this, { range, message }); } }, DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 }, CodeActionKind: { QuickFix: kinds.quickfix, RefactorRewrite: kinds['refactor.rewrite'] }, CodeActionTriggerKind: { Invoke: 1 }, CodeAction: class { constructor(title, kind) { Object.assign(this, { title, kind }); } }, WorkspaceEdit: class { replace() {} }, RelativePattern: class {},
    languages: { createDiagnosticCollection: () => ({ set: (_uri, list) => { shown = list; }, delete() {}, dispose() {} }), registerCodeActionsProvider: quiet }, window: { visibleTextEditors: [{ document }], onDidChangeVisibleTextEditors: quiet }, commands: { registerCommand: quiet, executeCommand: async id => id === 'rocketbrain.project.findModules' ? [] : undefined },
    workspace: { isTrusted: true, workspaceFolders: [{ name: 'loop', uri: uri(folder) }], textDocuments: [document], findFiles: async () => [], onDidChangeTextDocument: quiet, onDidCloseTextDocument: quiet, onDidSaveTextDocument: quiet } };
  const active = () => ({ order: [], tools: Object.fromEntries(catalog('java').filter(row => problemTable()[`own:${row.id}`]).map(row => [row.id, toolState(profile, row)])) }), project = { id: 'p', root: folder, name: 'loop', uri: 'x', compliance: '21', outputRoots: [], libraries: [], sourceRoots: [{ path: folder, scope: 'main' }] };
  const part = registerLiveInspections({ subscriptions: [], globalStorageUri: uri(folder) }, vscode, { delay: 0, engine: () => undefined, output: { appendLine: line => said.push(line) }, inspections: { mode: () => 'java', active, ready: Promise.resolve(), onDidChange: quiet, filesInScopes: async () => ({}), takeOver() {} },
    java: { start: async () => {}, projectSdks: { list: () => [] }, requestWorkspaceCommand: async () => ({ classpaths: [] }), workbench: { onDidChange: quiet, refresh: async () => ({ projects: [project] }) } }, create: () => ({ dispose() {}, inspect: async () => ({ isBroken: false, isLater: false, ...readInspection(['in\t0', ...found, 'end']) }) }) });
  t.after(() => { part.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });
  // The extension host keeps a command with arguments and sends a number for it (CommandsConverter.toInternal in extHostCommands.ts).
  const range = ({ start, end }) => ({ startLineNumber: start.line + 1, startColumn: start.character + 1, endLineNumber: end.line + 1, endColumn: end.character + 1 }), sent = ({ command, title, arguments: given }) => given?.length ? { $ident: `${command} /1`, id: '__vsc0', title, arguments: [`${command} /1`] } : { id: command, title };
  const problems = []; for (const until = Date.now() + 10_000; !shown.length && !said.length && Date.now() < until;) await new Promise(resolve => { setTimeout(resolve, 10); }); assert.deepEqual(said, []);
  for (const item of shown) problems.push({ message: item.message, ...range(item.range), actions: (await part.provider.provideCodeActions(document, item.range, { triggerKind: 1, only: kinds.quickfix })).map(({ title, command, diagnostics }) => ({ title, ...command && { command: sent(command) }, diagnostics: diagnostics.map(({ message, range: at }) => ({ message, ...range(at) })) })) });
  return problems;
}

test('the options of an inspection are no fix, and of two problems on show the first that has a fix gives the link', options, async t => {
  const text = 'class Loop {\n  static String all(int[] list) { String text = "";\n    for (int i : list)\n      text += ", " + String.valueOf(i);\n    return text; } }\n', from = text.indexOf('text +='), call = text.indexOf('String.valueOf'), end = text.indexOf(';\n    return');
  const [wide, inside] = await liveProblems(t, text, [`problem\tStringConcatenationInLoops\t${from}\t${end}\t\t0\tThe text is put together in a loop`, `problem\tUnnecessaryCallToStringValueOf\t${call}\t${end}\t\t0\tThe call is not needed`, 'fix\tRemove call', `edit\t${call}\t${end}\ti`]);
  assert.deepEqual([wide, inside].map(item => [item.startLineNumber, item.startColumn, item.endColumn, item.actions[0].title]), [[4, 7, 39, 'Remove call'], [4, 22, 39, 'Remove call']]); assert.match(wide.actions.at(-1).title, /^Inspection '.*' options$/u); assert.ok(wide.actions.at(-1).command.arguments.length, 'the command has something to tell');
  const { page, errors, taken } = await open(t), problem = [wide, inside].map(item => [item.message, 4, item.startColumn, item.endColumn]), links = page.locator('.rb-doc-problem-link'), messages = page.locator('.rb-doc-problem');
  await page.evaluate(answers => { fixes = range => answers[range.startColumn]; }, { [wide.startColumn]: wide.actions, [inside.startColumn]: inside.actions }); await page.locator('#code').focus(); await taken();
  // The mouse on the variable: the loop is all that is wrong there, and nothing repairs it.
  await over(page, { problem: [problem[0]] }); await headOf(page).waitFor(); await page.waitForTimeout(50); assert.deepEqual(await messages.allInnerTexts(), [wide.message]); assert.deepEqual(await links.allInnerTexts(), []); await taken();
  await page.keyboard.press('Alt+Shift+Enter'); assert.equal(await popupOf(page).count(), 0); assert.deepEqual(await taken(), []);
  // On the call both are wrong. The link repairs the second one, where it is.
  await over(page, { x: 590, column: 23, problem }); await links.first().waitFor(); assert.deepEqual(await messages.allInnerTexts(), [wide.message, inside.message]); assert.deepEqual(await links.allInnerTexts(), ['Remove call', 'More actions…']);
  await taken(); await page.keyboard.press('Alt+Shift+Enter'); assert.deepEqual(await taken(), [['caret', 4, 22], ['focus'], ['apply', 'Remove call', false, false, 'fromProblemsHover']]);
  await over(page, { x: 590, column: 23, problem }); await links.first().waitFor(); await taken(); await page.keyboard.press('Alt+Enter'); assert.deepEqual(await taken(), [['caret', 4, 22], ['focus'], ['editor.action.quickFix']]);
  // Each set that gave nothing is let go at once, the others with their popup.
  await page.waitForFunction(() => dropped === 5); assert.deepEqual(errors, []);
});

// After a start the engine's own problem is there for some seconds before the inspection of Rocketbrain takes its place.
test('an open popup follows the problems at its place, with their messages and their first fix', options, async t => {
  const { page, errors, taken } = await open(t), links = page.locator('.rb-doc-problem-link'), messages = page.locator('.rb-doc-problem'), change = (...args) => page.evaluate(args => window.change(...args), args), asked = async () => (await taken()).filter(call => call[0] === 'fixes').length;
  // Each set is given when the test says so.
  await page.evaluate(() => { window.sets = []; window.codeActions = (registry, model, range, trigger, progress, own) => new Promise(done => { calls.push(['fixes']); sets.push({ own, give: (...titles) => done({ validActions: titles.map(title => ({ action: { title } })), dispose() { dropped++; } }) }); }); });
  const give = (at, ...titles) => page.evaluate(([at, titles]) => { sets[at].give(...titles); return new Promise(done => setTimeout(done)); }, [at, titles]), shown = async () => [await messages.allInnerTexts(), await links.allInnerTexts()];
  await page.locator('#code').focus(); await taken(); await over(page, { problem: [['The method is never used locally', 4]] }); await headOf(page).waitFor(); assert.equal(await asked(), 1);
  // Nothing fixes the first one. Then there is another: its message and its fix stand in the popup that is open.
  await give(0); assert.deepEqual(await shown(), [['The method is never used locally'], []]);
  await change([['The method is never used locally', 4], ['Something behind it', 4, 30, 34]]); assert.equal(await asked(), 0, 'what is wrong elsewhere on the line is no news here');
  await change([]); assert.deepEqual([await popupOf(page).count(), await asked()], [1, 0], 'between the two there is none');
  await change([['Nobody uses the method', 4]]); assert.deepEqual([await shown(), await asked()], [[['Nobody uses the method'], []], 1]); assert.equal(await popupOf(page).getAttribute('aria-label'), 'Nobody uses the method');
  await give(1, 'Remove the method'); assert.deepEqual(await shown(), [['Nobody uses the method'], ['Remove the method', 'More actions…']]); assert.deepEqual(await headOf(page).evaluate(element => [...element.children].map(child => child.className.split(' ')[0])), ['rb-doc-problem', 'rb-doc-problem-more', 'rb-doc-problem-fixes']);
  // The mouse goes on to the next character: it is the same popup, for the problem it has now.
  assert.equal(await page.evaluate(() => window.hover(0, { problem: [['Nobody uses the method', 4]], column: 8 })), 'empty'); assert.equal(await asked(), 0);
  // The fix on show works until the next ones are there. An answer to the problem of before comes too late, and the set that is not used any more is let go.
  await change([['Nobody uses the method', 4], ['And it has an error', 8]]); await change([['It has an error', 8]]); assert.deepEqual([await shown(), await asked()], [[['It has an error'], ['Remove the method', 'More actions…']], 2]); assert.equal(await page.evaluate(() => sets[2].own.isCancellationRequested), true);
  await give(2, 'Too late'); assert.deepEqual((await shown())[1], ['Remove the method', 'More actions…']); await give(3, 'Correct the error'); assert.deepEqual((await shown())[1], ['Correct the error', 'More actions…']); const { dropped } = await page.evaluate(() => ({ dropped })); assert.equal(dropped, 3, 'the empty one, the late one and the one of before');
  // Without a fix the links go. The key of the fix is the editor's then.
  await change([['It is as it is', 4]]); await give(4); assert.deepEqual(await shown(), [['It is as it is'], []]); await page.keyboard.press('Alt+Shift+Enter'); assert.equal(await popupOf(page).count(), 0); assert.ok(!(await taken()).some(call => call[0] === 'apply'));
  // With its popup the watch ends.
  assert.equal(await page.evaluate(() => heard.size), 0); await change([['Once more', 4]]); assert.equal(await popupOf(page).count(), 0); assert.deepEqual(errors, []);
});

test('the popup stays while the mouse is on the character behind the name, on the whole problem or behind the end of the line', options, async t => {
  const { page, errors, taken } = await open(t), stays = async (name, x, more, moves = [1, 0, 1, 0]) => {
    await over(page, { x, ...more }); await popupOf(page).waitFor(); for (const by of moves) await page.mouse.move(x + by, 190); await page.waitForTimeout(350); assert.equal(await popupOf(page).count(), 1, name);
  };
  await page.evaluate(lampPage); await page.locator('#code').focus();
  // The name takes 440 to 488. The mouse is on the next character, which Code OSS counts to it; it does not ask again there.
  await stays('an error on the character behind the name', 489, { column: 11, problem: [['Nothing may stand here', 8, 11, 12]] }); await page.keyboard.press('Escape');
  await stays('a problem of the whole line', 489, { column: 11, problem: [['A wide one', 4, 1, 40]] }); await page.keyboard.press('Escape');
  await stays('a problem that ends with the name', 489, { column: 11 }); await page.keyboard.press('Escape');
  await stays('a name with nothing wrong', 489, { column: 11, problem: false }); await page.keyboard.press('Escape');
  await stays('behind the last character of a line', 489, { column: 11, end: 11, problem: false }, [2, 1, 2, 1]); await page.keyboard.press('Escape');
  await stays('at the other end of the problem', 456, { problem: [['A wide one', 4, 1, 40]] }, [100, 200, 201]);
  // Another name in the same problem has its own popup, and away from both the popup goes.
  await taken(); await over(page, { x: 520, column: 15, problem: [['A wide one', 4, 1, 40]] }); await page.waitForFunction(() => document.querySelector('.rb-source-doc')?.getBoundingClientRect().left === 520);
  assert.deepEqual((await taken()).filter(call => call[0] !== 'fixes'), [['rocketbrain.java.documentationUnderMouse', 'file:///a', 3, 14]]); assert.equal(await popupOf(page).count(), 1);
  await page.mouse.move(456, 120, { steps: 4 }); await page.waitForFunction(() => !document.querySelector('.rb-source-doc'));
  // A soft wrap breaks the line behind column 20: the problem goes on in the next row, and no further than the editor.
  await page.evaluate(() => { window.wrapAt = 20; }); await stays('in the next row', 456, { problem: [['A wide one', 4, 1, 40]] }, []); await page.mouse.move(560, 190); await page.mouse.move(561, 190); await page.waitForTimeout(350); assert.equal(await popupOf(page).count(), 1, 'the rest of the first row');
  await page.mouse.move(380, 190); await page.waitForFunction(() => !document.querySelector('.rb-source-doc')); assert.deepEqual(errors, []);
});

test('there is one popup at a time, ours or that of Code OSS', options, async t => {
  const { page, errors } = await open(t), visible = async () => [await page.evaluate(() => tooltip.isHoverVisible), await popupOf(page).count()];
  // The alias of a table has the hover of Code OSS alone, its column our popup.
  await page.evaluate(() => { answers['rocketbrain.java.documentationUnderMouse'] = (uri, line, character) => character === 6 ? undefined : { id: 1, page: { kind: 'field', name: 'n', label: 'n', definition: ['int n'], content: [], sections: [] } }; });
  await page.locator('#code').focus(); assert.equal(await over(page, { problem: false }), 'popup'); assert.deepEqual(await visible(), [true, 0]);
  assert.equal(await over(page, { x: 520, column: 15, problem: false }), 'empty'); await popupOf(page).waitFor(); assert.deepEqual(await visible(), [false, 1]);
  // Back on the first name the hover of Code OSS shows, and ours goes; so it is with what is wrong.
  assert.equal(await over(page, { problem: false }), 'popup'); assert.deepEqual(await visible(), [true, 0]);
  await over(page, { x: 520, column: 15 }); await popupOf(page).waitFor(); assert.deepEqual(await visible(), [false, 1]);
  // An answer that comes when the mouse has gone on to the next name leaves the popup there.
  assert.equal(await page.evaluate(() => { token = { isCancellationRequested: true }; return window.hover(0).finally(() => { token = { isCancellationRequested: false }; }); }), 'popup'); assert.equal(await popupOf(page).count(), 1); await page.evaluate(() => { tooltip.isHoverVisible = false; });
  // A popup that got the focus stays.
  await popupOf(page).locator('.rb-java-doc-definition').click(); assert.equal(await over(page, { problem: false }), 'popup'); assert.deepEqual(await visible(), [true, 1]); assert.deepEqual(errors, []);
});

test('the message shows when the mouse has rested, and the links and the page join it when they are found', options, async t => {
  const { page, errors, taken } = await open(t), links = page.locator('.rb-doc-problem-fixes'), popup = popupOf(page), box = async () => { const { x, y, height } = await popup.boundingBox(); return [x, y, y + height]; };
  await page.evaluate(lampPage); await page.evaluate(() => {
    const page = answers['rocketbrain.java.documentationUnderMouse']; answers['rocketbrain.java.documentationUnderMouse'] = () => new Promise(done => { window.givePage = () => done(page()); });
    window.sets = []; window.codeActions = (registry, model, range, trigger, progress, own) => new Promise(done => { sets.push({ own, give: (...titles) => done({ validActions: titles.map(title => ({ action: { title } })), dispose() { dropped++; } }) }); });
  });
  await page.evaluate(typedKeys); await page.locator('#code').focus();
  // The engine is busy: neither the fixes nor the page are there.
  await over(page); await headOf(page).waitFor({ timeout: 1000 }); assert.equal(await headOf(page).innerText(), 'An error'); assert.equal(await links.count(), 0); assert.deepEqual(await box(), [456, bottom, 238]);
  // The mouse goes on to the next character of the name: Code OSS gives up its question, the popup and the lookup stay.
  await page.evaluate(() => { token.isCancellationRequested = true; }); await page.mouse.move(464, 190); await page.evaluate(() => { token = { isCancellationRequested: false }; return window.hover(0, { problem: [['An error', 8]], column: 8 }); });
  assert.deepEqual(await page.evaluate(() => sets.map(set => set.own.isCancellationRequested)), [false]);
  await page.evaluate(() => sets[0].give('Light the lamp')); await links.waitFor(); assert.deepEqual(await links.locator('button').allInnerTexts(), ['Light the lamp', 'More actions…']);
  await page.evaluate(() => givePage()); await page.locator('.rb-java-doc').waitFor(); assert.equal(await popup.count(), 1); assert.deepEqual(await popup.evaluate(element => [...element.children].map(child => child.className.split(' ')[0])), ['rb-doc-problems', 'rb-source-doc-body', 'rb-source-doc-more']);
  assert.equal(await headOf(page).count(), 1); assert.deepEqual(await links.locator('button').allInnerTexts(), ['Light the lamp', 'More actions…']); assert.deepEqual((await box()).slice(0, 2), [456, bottom]); assert.equal(await page.evaluate(() => document.activeElement.id), 'code');
  // It is still watched, and its keys run the fix that came later.
  await page.mouse.move(470, 230, { steps: 3 }); await page.waitForTimeout(300); assert.equal(await popup.count(), 1); await taken(); await page.keyboard.press('Alt+Shift+Enter'); assert.equal(await popup.count(), 0); assert.deepEqual((await taken()).at(-1), ['apply', 'Light the lamp', false, false, 'fromProblemsHover']);
  await page.waitForFunction(() => dropped === 1); await page.evaluate(() => { typed.length = 0; });
  // Before the fixes are there their keys are the editor's. Then nobody needs them: the lookup ends, and what it still brings is let go.
  await over(page); await headOf(page).waitFor(); await page.keyboard.press('Alt+Shift+Enter'); assert.equal(await popup.count(), 0); assert.deepEqual(await page.evaluate(() => typed), ['Alt', 'Shift', 'Enter']);
  assert.equal(await page.evaluate(() => sets[1].own.isCancellationRequested), true); await page.evaluate(() => { sets[1].give('Too late'); givePage(); }); await page.waitForFunction(() => dropped === 2); assert.equal(await popup.count(), 0);
  // Above the line the popup grows upwards and does not cover the name. A press in it gives it the focus: then the page leaves it as it is.
  await page.setViewportSize({ width: 1300, height: 240 }); await over(page); await headOf(page).waitFor(); assert.deepEqual(await box(), [456, top - 38, top]); await page.evaluate(() => sets[2].give('Light the lamp')); await links.waitFor(); assert.deepEqual(await box(), [456, top - 63, top]);
  await headOf(page).locator('.rb-doc-problem').click(); await page.evaluate(() => givePage()); await page.waitForTimeout(50); assert.equal(await page.locator('.rb-java-doc').count(), 0); assert.equal(await popup.count(), 1); assert.deepEqual(errors, []);
});

test('Escape closes the popup and is not the editor\'s, also after the page has joined the message', options, async t => {
  for (const mode of ['java', 'database']) {
    const { page, errors } = await open(t, { mode }), language = mode === 'java' ? 'java' : 'sql'; await page.evaluate(typedKeys); await page.locator('#code').focus();
    await page.evaluate(() => { const give = page => () => new Promise(done => { window.givePage = () => done(page); }); answers['rocketbrain.java.documentationUnderMouse'] = give({ id: 1, page: { kind: 'field', name: 'n', label: 'n', definition: ['int n'], content: [], sections: [] } }); answers['rocketbrain.sql.nameDocumentation'] = give({ title: 'crate', rows: [['Table', 'crate']], contents: [] }); });
    for (const isJoined of [false, true]) {
      await over(page, { language }); await headOf(page).waitFor(); await page.evaluate(isJoined => { if (isJoined) givePage(); }, isJoined); if (isJoined) await page.waitForFunction(() => !document.querySelector('.rb-doc-problem-only')); assert.equal(await popupOf(page).count(), 1);
      await page.keyboard.press('Escape'); assert.equal(await popupOf(page).count(), 0); assert.deepEqual(await page.evaluate(() => typed), [], `${mode}, ${isJoined ? 'with' : 'without'} its page`);
    }
    assert.deepEqual(errors, []);
  }
});

test('the popup goes when the mouse leaves at one stroke, into a page of its own or out of the window', options, async t => {
  const { page, errors } = await open(t), popup = popupOf(page), gone = () => page.waitForFunction(() => !document.querySelector('.rb-source-doc'), undefined, { timeout: 1500 });
  const shown = async () => { await over(page); await headOf(page).waitFor(); }; await page.locator('#code').focus();
  await shown(); await page.mouse.move(1200, 700); await gone();
  await shown(); await page.mouse.move(457, 190); await page.mouse.move(1200, 700); await gone();
  // The way into the popup leads over its corner: one step beside both, and the next one nearer.
  await page.evaluate(() => { fixes = () => [{ title: 'Light the lamp' }]; }); await shown(); await page.mouse.move(500, 198); await page.waitForTimeout(60); await page.mouse.move(500, 199); await page.waitForTimeout(60); await page.mouse.move(505, 215); await page.waitForTimeout(350); assert.equal(await popup.count(), 1);
  // A preview fills the space below the editor: from inside it nothing more is heard. Through the popup, and with the popup above the line.
  await page.evaluate(() => { const frame = document.createElement('iframe'); frame.id = 'preview'; frame.style.cssText = 'position:absolute;left:300px;top:204px;width:800px;height:500px;border:0;z-index:1'; document.querySelector('.monaco-workbench').append(frame); });
  const box = await popup.boundingBox(); await page.mouse.move(box.x + 40, box.y + box.height + 60, { steps: 12 }); await gone();
  await page.setViewportSize({ width: 1300, height: 240 }); await shown(); await page.mouse.move(470, 235, { steps: 9 }); await gone(); await page.setViewportSize({ width: 1300, height: 800 });
  // Out of the window; a mouse that comes back at once finds it.
  const leave = () => page.mouse.move(-20, 300);
  await shown(); await leave(); await page.waitForTimeout(60); await page.mouse.move(457, 190); await page.waitForTimeout(300); assert.equal(await popup.count(), 1); await leave(); await gone();
  // With the focus in it, it stays.
  await shown(); await headOf(page).locator('.rb-doc-problem').click(); await leave(); await page.waitForTimeout(350); assert.equal(await popup.count(), 1); await page.mouse.move(1200, 60); await page.waitForTimeout(350); assert.equal(await popup.count(), 1); assert.deepEqual(errors, []);
});

test('Show Quick Fixes leaves a popup above the line at the line', options, async t => {
  const { page, errors } = await open(t), edge = async () => { const { y, height } = await popupOf(page).boundingBox(); return [y, y + height]; };
  await page.setViewportSize({ width: 1300, height: 240 }); await page.evaluate(() => { fixes = () => [{ title: 'Light the lamp' }]; }); await page.locator('#code').focus();
  await over(page); await page.locator('.rb-doc-problem-fixes').waitFor(); assert.deepEqual(await edge(), [top - 63, top]); const press = async () => { await headOf(page).getByRole('button', { name: 'More', exact: true }).click(); await page.evaluate(() => { menu[0].run(); }); };
  await press(); assert.deepEqual(await edge(), [top - 38, top]); await press(); assert.deepEqual(await edge(), [top - 63, top]); assert.deepEqual(errors, []);
});

test('a key of two strokes is not taken at its first one, and the head does not name it', options, async t => {
  const { page, errors, taken } = await open(t), keys = page.locator('.rb-doc-problem-key');
  await page.evaluate(() => { fixes = () => [{ title: 'Light the lamp' }]; bound['rocketbrain.desktop.applyShownFix'] = ['Ctrl+K F', 'ctrl+k', 'f']; }); await page.evaluate(typedKeys); await page.locator('#code').focus();
  await over(page); await page.locator('.rb-doc-problem-fixes').waitFor(); assert.deepEqual(await keys.allInnerTexts(), ['Alt+Enter']); await taken();
  await page.keyboard.press('Control+k'); assert.deepEqual(await taken(), []); assert.deepEqual(await page.evaluate(() => typed), ['Control', 'k'], 'the editor has it'); assert.deepEqual(errors, []);
});
