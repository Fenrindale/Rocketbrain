'use strict';

// Settings > Debugger > Data Views: Show value tooltip and its delay (desktop/debug-value-tooltip.cjs), and the question before the key for
// a breakpoint takes one away (src/desktop-editor-shortcuts.js). With a checkout of the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE its
// patched editor contribution answers.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { patchSource, patchText, sourcePath } = require('../desktop/debug-value-tooltip.cjs');
const { registerDesktopEditorShortcuts } = require('../src/desktop-editor-shortcuts');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout } = require('./helpers/code-oss-bundle');

test('the build changes the pinned editor contribution and no other', () => {
  assert.throws(() => patchSource('export class DebugEditorContribution {}'), /Unexpected original src\/vs\/workbench\/contrib\/debug\/browser\/debugEditorContribution\.ts/u);
  assert.throws(() => patchText('export class DebugEditorContribution {}'), /missing or repeated/u);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /valueTooltipPatched = patchValueTooltip\(fs\.readFileSync\(valueTooltipFile, 'utf8'\)\)/u); assert.match(patcher, /fs\.writeFileSync\(valueTooltipFile, valueTooltipPatched\);/u);
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'source-patch-manifest.cjs'), 'utf8').includes(`'${sourcePath}'`));
});

test('the value waits for its delay, and without the tooltip it is there while Alt is held', { skip: missingCheckout ?? browserRuntime().skip ?? false }, async t => {
  const names = { name: 'names', setup(build) {
    build.onResolve({ filter: /^\.\.\/common\/debug\.js$|\/editorBrowser\.js$/ }, () => ({ path: 'names', namespace: 'names' }));
    build.onLoad({ filter: /.*/, namespace: 'names' }, () => ({ contents: `const kinds = { State: { Inactive: 0, Initializing: 1, Stopped: 2, Running: 3 }, MouseTargetType: { GUTTER_GLYPH_MARGIN: 2, CONTENT_TEXT: 6, CONTENT_WIDGET: 9 } }; module.exports = Object.create(new Proxy(kinds, { get: (known, name) => known[name] ?? Object.assign(() => undefined, { bindTo: () => ({ set() {}, reset() {} }) }) }));` }));
  } };
  const text = await codeOssBundle(`export { DebugEditorContribution } from './workbench/contrib/debug/browser/debugEditorContribution.js'; export { Position } from './editor/common/core/position.js'; export { MutableDisposable } from './base/common/lifecycle.js'; export { Event } from './base/common/event.js';`,
    { own: /^(?:workbench\/contrib\/debug\/browser\/debugEditorContribution|editor\/common\/core\/(?:position|range))\.ts$/u, patches: { [sourcePath]: patchSource }, plugins: [names], platform: 'browser' });
  const { chromium, executablePath } = browserRuntime(), browser = await chromium.launch({ executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(); await page.addScriptTag({ content: text });
  await page.evaluate(() => {
    const { DebugEditorContribution, Event, MutableDisposable, Position } = code, settings = window.settings = { 'rocketbrain.debug.valueTooltipDelay': 60, 'rocketbrain.debug.valueTooltip': true }, shown = window.shown = [], uri = 'A.java', model = { uri };
    const made = window.made = Object.assign(Object.create(DebugEditorContribution.prototype), { altPressed: false, mouseDown: false, gutterIsHovered: false, toDispose: [], altListener: new MutableDisposable(), defaultHoverLockout: new MutableDisposable(), editorHoverOptions: { enabled: 'on', delay: 300 }, hostService: { onDidChangeFocus: Event.None }, configurationService: { getValue: key => settings[key] },
      uriIdentityService: { extUri: { isEqual: (a, b) => a === b } }, debugService: { state: 2, getViewModel: () => ({ focusedStackFrame: { source: { uri } } }) }, editor: { getModel: () => model, getContribution: () => ({ hideContentHover() { }, showContentHover: () => shown.push('documentation') }), updateOptions() { }, getContainerDomNode: () => document.body },
      hoverWidget: { visible: false, isInSafeTriangle: () => false, isVisible() { return this.visible; }, willBeVisible() { return this.visible; }, hide() { if (this.visible) shown.push('hide'); this.visible = false; }, async showAt(position) { this.visible = true; shown.push(`value ${position.lineNumber}`); return 0; } } });
    made.applyDocumentListeners(model, { source: { uri } });
    window.over = (line, type = 6) => made.onEditorMouseMove({ target: { type, position: new Position(line, 3) }, event: { posx: 1, posy: 1 } }); window.key = type => document.dispatchEvent(new KeyboardEvent(type, { key: 'Alt', code: 'AltLeft', keyCode: 18, bubbles: true }));
  });
  const shown = () => page.evaluate(() => window.shown.splice(0)), wait = ms => page.waitForTimeout(ms);
  await page.evaluate(() => over(1)); await wait(25); assert.deepEqual(await shown(), []); await wait(120); assert.deepEqual(await shown(), ['value 1']);
  assert.deepEqual(await page.evaluate(() => { const delays = [made.hoverDelay]; settings['rocketbrain.debug.valueTooltipDelay'] = 0; delays.push(made.hoverDelay); settings['rocketbrain.debug.valueTooltipDelay'] = undefined; delays.push(made.hoverDelay); settings['rocketbrain.debug.valueTooltipDelay'] = 30; return delays; }), [60, 0, 600], 'without the setting it is that of Code OSS');
  // With the tooltip Alt shows the documentation in its place.
  await page.evaluate(() => { key('keydown'); }); assert.deepEqual(await shown(), ['hide', 'documentation']); await page.evaluate(() => { key('keyup'); });
  await page.evaluate(() => { settings['rocketbrain.debug.valueTooltip'] = false; over(2); }); await wait(120); assert.deepEqual(await shown(), [], 'nothing appears');
  await page.evaluate(() => { key('keydown'); key('keydown'); }); assert.deepEqual(await shown(), ['value 2']); await page.evaluate(() => { over(3); }); await wait(120); assert.deepEqual(await shown(), ['value 3']);
  await page.evaluate(() => { key('keyup'); }); assert.deepEqual(await shown(), ['hide']); await page.evaluate(() => { over(4); }); await wait(120); assert.deepEqual(await shown(), []);
  // Beside the text there is no value to show.
  await page.evaluate(() => { over(4, 2); key('keydown'); }); await wait(60); assert.deepEqual(await shown(), []); await page.evaluate(() => { key('keyup'); });
});

test('the key for a breakpoint of a Java line asks before one goes that has something written into it', async () => {
  const commands = new Map(), asked = [], removed = []; let confirm = true, answer = false;
  const uri = { scheme: 'file', toString: () => 'file:///p/A.java' }, nothing = () => ({ dispose() {} });
  class SourceBreakpoint { constructor(location, more = {}) { Object.assign(this, { location, enabled: true }, more); } }
  const point = more => new SourceBreakpoint({ uri, range: { start: { line: 4, character: 0 } } }, more);
  const vscode = new Proxy({ SourceBreakpoint, Position: class { constructor(line, character) { Object.assign(this, { line, character }); } }, Location: class { constructor(uri, at) { Object.assign(this, { uri, range: { start: at } }); } },
    window: new Proxy({ activeTextEditor: { document: { uri }, selection: { active: { line: 4 } } } }, { get: (known, name) => known[name] ?? nothing }), workspace: new Proxy({ isTrusted: true, getConfiguration: name => ({ get: (key, usual) => `${name}.${key}` === 'rocketbrain.debug.confirmRemoval' ? confirm : usual }) }, { get: (known, name) => known[name] ?? nothing }),
    debug: { breakpoints: [], removeBreakpoints: list => { removed.push(...list); }, addBreakpoints: list => { asked.push(['add', list.length]); } }, commands: { registerCommand(id, run) { commands.set(id, run); return nothing(); }, async executeCommand(id, ...args) { asked.push([id, ...args]); return answer; } } }, { get: (known, name) => known[name] ?? new Proxy(function () {}, { get: () => nothing, construct: () => ({}) }) });
  registerDesktopEditorShortcuts(vscode, { subscriptions: [], globalState: { get: () => undefined, update: async () => undefined }, workspaceState: { get: () => undefined, update: async () => undefined } }, {});
  const toggle = async (...points) => { asked.length = removed.length = 0; vscode.debug.breakpoints = points; await commands.get('rocketbrain.editor.toggleLineBreakpoint')(); return [asked.map(call => call.join(' ')), removed.length]; }, question = 'rocketbrain.desktop.debug.mayRemove file:///p/A.java 5';
  assert.deepEqual([await toggle(), await toggle(point()), await toggle(point({ condition: 'n > 1' }))], [[['add 1'], 0], [[], 1], [[question], 0]]);
  answer = true; assert.deepEqual(await toggle(point({ mode: 'rocketbrain:{"log":"n"}' })), [[question], 1]); confirm = false; assert.deepEqual(await toggle(point({ condition: 'n > 1' })), [[], 1]);
});
