'use strict';

// The count of the problems at the top right of an editor (desktop/workbench/rocketbrainInspectionWidget.ts) on a page with small stand-ins
// for the services of Code OSS, and the tooltip of a problem (desktop/problem-tooltip.cjs).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { sourcePath, edits, patchText, patchSource } = require('../desktop/problem-tooltip.cjs');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `${['URI', 'IModelService', 'ICommandService', 'IContextKeyService', 'IKeybindingService', 'IMarkerService'].map(name => `export const ${name} = '${name}';`).join('\n')}
export class StandardKeyboardEvent { constructor(event) { this.browserEvent = event; } }
export class Range { constructor(...place) { this.place = place; } }
export const HoverStartMode = { Immediate: 1 }, HoverStartSource = { Keyboard: 2 }, shownProblemFix = globalThis.rbFix = {}, ContextKeyExpr = { deserialize: text => text };
export const ContentHoverController = { get: () => ({ showContentHover: (range, mode, source, focus) => globalThis.rbCalls.push(['tooltip', range.place.join(), mode, source, focus]) }) };
export const MessageController = { get: () => ({ showMessage: (text, place) => globalThis.rbCalls.push(['hint', text, place.lineNumber]) }) };
export const MenuRegistry = { addCommand: () => ({ dispose() {} }) };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const build = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainInspectionWidget'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts';", resolveDir: workbench, loader: 'ts' },
  plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;

test('problems are counted by severity, and F2 goes around them', async () => {
  const module_ = { exports: {} }; new Function('module', 'exports', await build({ format: 'cjs', platform: 'node' }))(module_, module_.exports);
  const { problemSummary, nextProblem } = module_.exports, at = (severity, startLineNumber, startColumn = 1) => ({ severity, startLineNumber, startColumn });
  assert.equal(problemSummary([at(4, 1), at(4, 2), at(2, 3), at(1, 4)]), '2 warnings, 1 weak warning');
  assert.equal(problemSummary([at(8, 1)]), '1 error'); assert.equal(problemSummary([at(1, 1)]), 'No problems found');
  const all = [at(4, 9), at(8, 5, 3), at(2, 2), at(8, 12), at(1, 6)], go = (line, column, backward, any) => { const found = nextProblem(all, { lineNumber: line, column }, backward, any); return found && [found.startLineNumber, found.startColumn]; };
  assert.deepEqual([go(1, 1, false, false), go(5, 3, false, false), go(12, 1, false, false)], [[5, 3], [12, 1], [5, 3]], 'only the errors while there are any');
  assert.deepEqual([go(5, 3, true, false), go(5, 4, true, false)], [[12, 1], [5, 3]]);
  assert.deepEqual([go(1, 1, false, true), go(5, 3, false, true)], [[2, 1], [9, 1]], 'every problem, but no hint');
  assert.equal(nextProblem([at(1, 3)], { lineNumber: 1, column: 1 }, false, true), undefined); assert.equal(nextProblem([], { lineNumber: 1, column: 1 }, false, false), undefined);
});

test('the count, its summary, the levels and the menu of the stripe', options, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1303, height: 700 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  const shot = async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); };
  const colors = { foreground: '#dfe1e5', 'editor-foreground': '#bcbec4', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5', 'editorHoverWidget-background': '#2b2d30', 'editorHoverWidget-foreground': '#dfe1e5', 'editorHoverWidget-border': '#43454a',
    'editorHoverWidget-statusBarBackground': '#1e1f22', 'textLink-foreground': '#6b9bfa', descriptionForeground: '#9da0a8', 'widget-border': '#43454a' };
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0}
.monaco-workbench{position:relative;width:100vw;height:100vh;background:#191a1c;color:#dfe1e5;font:13px "Segoe UI",sans-serif}.monaco-editor{position:absolute;left:300px;top:60px;width:900px;height:500px;background:#1e1f22}
.overlayWidgets>*{position:absolute;top:0;right:28px}.decorationsOverviewRuler{position:absolute;right:0;top:0;width:14px;height:100%;background:#333}</style>
<div class="monaco-workbench rb-workbench vs-dark" tabindex="0"><div class="monaco-editor"><div class="overlayWidgets"></div><div class="decorationsOverviewRuler"></div></div></div>`);
  await page.addScriptTag({ content: await build({ format: 'iife', globalName: 'problems', platform: 'browser' }) });
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), container = document.querySelector('.monaco-editor'), store = new Map(), none = { dispose() {} };
    const uri = { path: '/demo/Shape.java', toString: () => 'file:///demo/Shape.java' }; let changed, contexts, all = [], keys = { 'rocketbrain.powerSave': false };
    const mark = (severity, startLineNumber, code = '1', owner = 'jdt', source = 'Java') => ({ owner, resource: uri, severity, startLineNumber, startColumn: 5, code, source });
    const service = { read: () => all, changeOne(owner, resource, data) { all = [...all.filter(item => item.owner !== owner), ...data.map(item => ({ ...item, owner, resource }))]; changed?.([uri]); }, changeAll() {}, onMarkerChanged: run => { changed = run; return none; } };
    window.caret = { lineNumber: 1, column: 1 };
    const editor = { focus() {}, getModel: () => ({ uri }), getPosition: () => caret, setPosition: place => { caret = place; }, revealPositionInCenterIfOutsideViewport() {}, getContainerDomNode: () => container, getScrolledVisiblePosition: () => ({ left: 60, top: 100, height: 22 }),
      addOverlayWidget: widget => container.querySelector('.overlayWidgets').append(widget.getDomNode()), layoutOverlayWidget() {}, removeOverlayWidget: widget => widget.getDomNode().remove(), onDidChangeModel: () => none, onDidDispose: () => none };
    const services = { IMarkerService: service, IModelService: { getModel: () => undefined }, ICommandService: { executeCommand: async () => ({}) }, IKeybindingService: { softDispatch: ({ browserEvent: event }) => event.altKey && event.shiftKey && event.key === 'Enter' ? { kind: 2, commandId: 'rocketbrain.desktop.applyShownFix' } : { kind: 0 }, lookupKeybinding: id => /next/.test(id) ? { getLabel: () => 'F2' } : undefined },
      IContextKeyService: { getContextKeyValue: key => keys[key], onDidChangeContext: run => { contexts = run; return none; } } };
    let closeMenu;
    Object.assign(window, { rbCalls: [], uri, mark, service, store, power: value => { keys['rocketbrain.powerSave'] = value; contexts({ affectsSome: () => true }); } });
    window.widget = problems.connectInspectionWidget({ root, editors: () => window.gone ? [] : [editor], active: () => editor, run: async (id, ...args) => rbCommands[id] ? rbCommands[id]({ get: name => services[name] }, ...args) : void rbCalls.push([id, ...args]),
      list: (point, label, rows) => { closeMenu?.(); closeMenu = problems.showRecordedMenu(root, point, label, rows); }, problems: () => rbCalls.push(['problems']), read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value) });
  });
  const bar = page.locator('.rb-inspections'), status = bar.locator('.rb-inspections-status'), steps = bar.locator('.rb-inspections-steps'), popup = page.locator('.rb-inspections-popup'), menu = page.locator('.rb-tool-window-context-menu').first();
  const calls = () => page.evaluate(() => rbCalls.splice(0)), away = async () => { await page.mouse.move(200, 600); await popup.waitFor({ state: 'detached' }); };
  // Without problems there is a check alone.
  assert.equal(await status.getAttribute('aria-label'), 'No problems found'); assert.equal(await steps.isVisible(), false); assert.equal(await status.locator('.codicon-check').count(), 1); await shot('inspections-clean');
  await page.evaluate(() => rbCommands['rocketbrain.desktop.nextProblem']()); assert.deepEqual(await calls(), [['hint', 'No errors found in this file', 1]]);
  // The editor closes a tooltip on any key, so the key of its fix must not reach the editor.
  await page.evaluate(() => { document.querySelector('.monaco-editor').tabIndex = 0; document.querySelector('.monaco-editor').addEventListener('keydown', event => rbCalls.push(['key', event.key])); document.querySelector('.monaco-editor').focus(); });
  await page.evaluate(() => { rbFix.run = () => rbCalls.push(['fix']); }); await page.keyboard.press('Alt+Shift+Enter'); assert.deepEqual((await calls()).filter(([what, key]) => what === 'fix' || key === 'Enter'), [['fix']]);
  await page.evaluate(() => { rbFix.run = undefined; }); await page.keyboard.press('Alt+Shift+Enter'); assert.deepEqual((await calls()).filter(([what, key]) => what === 'fix' || key === 'Enter'), [['key', 'Enter']]);
  await page.evaluate(() => { service.changeOne('jdt', uri, [mark(8, 4, String(0x40000000 + 5)), mark(4, 9), mark(4, 12), mark(1, 20)]); service.changeOne('lint', uri, [mark(2, 30, 'x', 'lint', 'Lint')]); });
  assert.deepEqual(await status.locator('.rb-inspections-count').allTextContents(), ['1', '2', '1']); assert.equal(await status.getAttribute('aria-label'), '1 error, 2 warnings, 1 weak warning');
  const box = await bar.boundingBox(), editor = await page.locator('.monaco-editor').boundingBox();
  assert.ok(Math.abs(box.x + box.width - (editor.x + editor.width - 14)) <= 1 && box.y - editor.y === 2 && box.height === 22, `beside the scroll bar: ${JSON.stringify(box)}`);
  // The pointer opens the summary.
  await status.hover(); await popup.waitFor(); await shot('inspections-popup');
  assert.equal(await popup.locator('.rb-inspections-popup-text').textContent(), '1 error, 2 warnings, 1 weak warning'); assert.equal(await popup.locator('.rb-inspections-link').textContent(), 'Highlight: All Problems');
  const under = await popup.boundingBox(), counted = await status.boundingBox(); assert.ok(Math.abs(under.y - counted.y - counted.height - 6) <= 1 && Math.abs(under.x + under.width - counted.x - counted.width - 6) <= 1);
  await away();
  await status.click(); assert.deepEqual(await calls(), [['problems']]); await away().catch(() => undefined);
  // F2: the worst problem first, with what is wrong alone.
  await bar.getByRole('button', { name: 'Next Highlighted Error' }).click(); assert.deepEqual(await calls(), [['tooltip', '4,5,4,5', 1, 2, false]]); assert.deepEqual(await page.evaluate(() => caret), { lineNumber: 4, column: 5 });
  assert.equal(await page.locator('.rb-problem-tip').count(), 1); await page.mouse.move(400, 300); assert.equal(await page.locator('.rb-problem-tip').count(), 0);
  // ⋮ has the rows as recorded; the ones without behavior are off.
  await status.hover(); await popup.waitFor(); await popup.getByRole('button', { name: 'More' }).click();
  assert.deepEqual(await menu.evaluate(element => [...element.querySelectorAll(':scope > button, :scope > div > button')].map(row => [row.textContent, row.disabled])), [['Configure Inspections…', false], ["'Next Error' Action (F2) Goes Through", false], ['Show Auto-Import Tooltip', true], ['Compact View', true]]);
  await shot('inspections-more'); await menu.getByText("'Next Error' Action (F2) Goes Through").click(); await menu.getByRole('menuitemcheckbox', { name: 'All Problems' }).click();
  await page.evaluate(() => rbCommands['rocketbrain.desktop.nextProblem']()); assert.deepEqual(await page.evaluate(() => caret), { lineNumber: 9, column: 5 });
  await page.evaluate(() => rbCommands['rocketbrain.desktop.previousProblem']()); assert.deepEqual(await page.evaluate(() => caret), { lineNumber: 4, column: 5 }); await away().catch(() => undefined);
  // The levels.
  await status.hover(); await popup.waitFor(); await popup.locator('.rb-inspections-link').click(); assert.equal(await popup.count(), 1, 'the summary stays below its list');
  assert.deepEqual(await menu.getByRole('menuitemcheckbox').evaluateAll(rows => rows.map(row => [row.textContent, row.getAttribute('aria-checked')])), [['None', 'false'], ['Syntax', 'false'], ['All Problems', 'true']]);
  await menu.getByRole('menuitemcheckbox', { name: 'Syntax' }).click(); await page.mouse.move(200, 600);
  assert.equal(await status.getAttribute('aria-label'), '1 error'); assert.deepEqual(await page.evaluate(() => JSON.parse([...store.values()].at(-1))), { 'file:///demo/Shape.java': 'syntax' });
  await page.evaluate(() => rbCommands['rocketbrain.desktop.fileAnalysis']()); assert.equal(await menu.getAttribute('aria-label'), 'Highlighting Level for Shape.java'); await shot('inspections-level');
  await menu.getByRole('menuitemcheckbox', { name: 'None' }).click(); assert.equal((await status.textContent()).trim(), 'OFF'); assert.equal(await steps.isVisible(), false);
  await status.hover(); await popup.waitFor(); assert.equal(await popup.innerText().then(text => text.replace(/\s+/g, ' ').trim()), 'No analysis has been performed Highlighting disabled Highlight: None'); await shot('inspections-off'); await away();
  // Everything is back, the problems that no inspection has too.
  await page.evaluate(() => rbCommands['rocketbrain.desktop.fileAnalysis']()); await menu.getByRole('menuitemcheckbox', { name: 'All Problems' }).click(); assert.equal(await status.getAttribute('aria-label'), '1 error, 2 warnings, 1 weak warning');
  // Power Save Mode.
  await page.evaluate(() => power(true)); assert.equal(await steps.isVisible(), false); await status.hover(); await popup.waitFor(); await shot('inspections-power'); await popup.getByRole('button', { name: 'Disable power save mode' }).click();
  assert.deepEqual((await calls()).at(-1), ['rocketbrain.desktop.powerSave']); await page.evaluate(() => power(false));
  // The stripe.
  await page.locator('.decorationsOverviewRuler').click({ button: 'right', position: { x: 5, y: 200 } });
  assert.deepEqual(await menu.evaluate(element => [...element.querySelectorAll(':scope > button, :scope > div > button')].map(row => [row.textContent, row.disabled])), [["'Next Error' Action (F2) Goes Through", false], ['Customize Highlighting Level', false], ['Show code lens on scrollbar hover', true]]);
  await shot('inspections-stripe'); await page.keyboard.press('Escape');
  await page.evaluate(() => { window.gone = true; widget.update(); }); assert.equal(await bar.count(), 0); assert.deepEqual(errors, []);
});

test('what is unused or deprecated has no wavy line, unless it is an error', () => {
  const look = require('../desktop/marker-look.cjs'), fixture = `{\n${look.edits.map(([before]) => before).join('\n')}}\n`, patched = look.patchText(fixture);
  assert.equal(patched.split('if (marker.severity !== MarkerSeverity.Error) {').length, 3); assert.throws(() => look.patchText(fixture + look.edits[0][0]), /missing or repeated/); assert.throws(() => look.patchSource(fixture), /Unexpected original/);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8'); assert.match(patcher, /verify\(markerLookPath, digest\(markerLook\), markerLookSha256\);/); assert.match(patcher, /fs\.writeFileSync\(markerLookFile, patchMarkerLookSource\(markerLook\)\);/);
});

test('the tooltip of a problem has the message, the first fix and More actions…', () => {
  assert.equal(sourcePath, 'src/vs/editor/contrib/hover/browser/markerHoverParticipant.ts');
  const fixture = edits.map(([before]) => before).join('\n'), patched = patchText(fixture);
  assert.ok(!patched.includes('Quick Fix...') && patched.includes('More actions…') && patched.includes("commandId: 'rocketbrain.desktop.applyShownFix'") && patched.includes('export const shownProblemFix'));
  assert.throws(() => patchText(`${fixture}\nconst $ = dom.$;\n`), /missing or repeated/); assert.throws(() => patchText(fixture.replace('Quick Fix...', 'Fix')), /missing or repeated/); assert.throws(() => patchSource(fixture), /Unexpected original/);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /verify\(problemTooltipPath, digest\(problemTooltip\), problemTooltipSha256\);/); assert.match(patcher, /fs\.writeFileSync\(problemTooltipFile, patchProblemTooltipSource\(problemTooltip\)\);/);
});
