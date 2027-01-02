'use strict';

// The count of the problems at the top right of an editor (desktop/workbench/rocketbrainInspectionWidget.ts) on a page with small stand-ins
// for the services of Code OSS, and the tooltip of a problem (desktop/problem-tooltip.cjs).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { sourcePath, problemFix, edits, patchText, patchSource } = require('../desktop/problem-tooltip.cjs');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `${['URI', 'IModelService', 'ICommandService', 'IContextKeyService', 'IKeybindingService', 'IMarkerService'].map(name => `export const ${name} = '${name}';`).join('\n')}
export class StandardKeyboardEvent { constructor(event) { this.browserEvent = event; } }
export class Range { constructor(...place) { this.place = place; } }
export const HoverStartMode = { Immediate: 1 }, HoverStartSource = { Keyboard: 2 }, shownProblemFix = globalThis.rbFix = {}, ContextKeyExpr = { deserialize: text => text };
export const ContentHoverController = { get: () => ({ showContentHover: (range, mode, source, focus) => globalThis.rbCalls.push(['tooltip', range.place.join(), mode, source, focus]) }) };
export const MessageController = { get: () => ({ showMessage: (text, place) => globalThis.rbCalls.push(['hint', text, place.lineNumber]) }) };
export const MenuRegistry = { addCommand: () => ({ dispose() {} }) }, problemRows = { turn: 0 };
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
    // The Reader mode: its button, and whether it leaves the problems out.
    const readers = [], reader = { button: () => { const made = document.createElement('button'); made.className = 'rb-reader'; made.textContent = 'Reader Mode'; return made; }, shows: () => !window.reading, onChange: run => { readers.push(run); return { dispose: () => { window.readerGone = true; } }; } };
    window.read = value => { window.reading = value; for (const run of readers) run(editor); };
    let closeMenu;
    Object.assign(window, { rbCalls: [], uri, mark, service, store, power: value => { keys['rocketbrain.powerSave'] = value; contexts({ affectsSome: () => true }); } });
    window.widget = problems.connectInspectionWidget({ root, reader, editors: () => window.gone ? [] : [editor], active: () => editor, run: async (id, ...args) => rbCommands[id] ? rbCommands[id]({ get: name => services[name] }, ...args) : void rbCalls.push([id, ...args]),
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
  // The Reader mode has its button left of the count, and leaves the problems out unless its page says otherwise.
  assert.deepEqual(await bar.evaluate(element => [...element.children].map(item => item.className.split(' ')[0])), ['rb-reader', 'rb-inspections-status', 'rb-inspections-steps']);
  await page.evaluate(() => read(true)); assert.deepEqual([await status.locator('.codicon-check').count(), await status.locator('.rb-inspections-count').count(), await steps.isVisible()], [1, 0, false]);
  await page.evaluate(() => rbCommands['rocketbrain.desktop.nextProblem']()); assert.deepEqual((await calls()).map(([what]) => what), ['hint']);
  await page.evaluate(() => read(false)); assert.equal(await status.getAttribute('aria-label'), '1 error, 2 warnings, 1 weak warning');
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
  // The tooltip takes the fix that is chosen for its own problem; without one it has no row below the message.
  assert.ok(patched.includes(problemFix) && patched.includes('firstFix = problemFix(actions.validActions, marker);') && patched.includes('hasCodeActions: !!firstFix };') && patched.includes('if (!firstFix) {') && !patched.includes('actions.validActions[0]'));
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /verify\(problemTooltipPath, digest\(problemTooltip\), problemTooltipSha256\);/); assert.match(patcher, /fs\.writeFileSync\(problemTooltipFile, patchProblemTooltipSource\(problemTooltip\)\);/);
});

// The changed parts of the tooltip at work: marks are the problems at one place, actionsOf what can be done there for each range asked about.
async function tooltip(marks, actionsOf) {
  const [dollar, source, severity, place, status, head, ask, then, known, row, get] = edits.map(([before]) => before);
  const code = patchText(`${dollar}export class Tooltip {
	recentMarkerCodeActionsInfo: any; _languageFeaturesService: any = {};
	constructor(private readonly _editor: any) {}
	render(context: any, hoverParts: any[]) {
		const markerHoverForStatusbar = hoverParts.sort((a, b) => b.marker.severity - a.marker.severity)[0];
${status}		return disposables;
	}
	words(markerHover: any, source: any, code: any) {
${source}		}
${severity}		}
	}
${head}		const disposables = new DisposableStore();
${place}${ask}		disposables.add(toDisposable(() => codeActionsPromise.cancel()));
${then}${known}					actions.dispose();
					return;
				}
				let showing = false;
				disposables.add(toDisposable(() => { if (!showing) { actions.dispose(); } }));
${row}					commandId: 'more', run: () => { showing = true; shown(actions); }
				});
		}, () => undefined);
		return disposables;
	}
${get}}`), calls = [], rows = [], module_ = { exports: {} }, toDisposable = dispose => ({ dispose });
  const stand = {
    dom: { $: () => ({ style: {} }) }, nls: { localize: (_key, text) => text }, MarkerSeverity: { Error: 8, Warning: 4, Info: 2 }, Progress: {}, markerCodeActionTrigger: {}, ApplyCodeActionReason: {}, shown: set => calls.push(['more', set.of]), toDisposable,
    DisposableStore: class { all = []; add(item) { this.all.push(item); return item; } dispose() { for (const item of this.all.splice(0)) item.dispose(); } }, Range: class { constructor(...at) { this.at = at.join(); } },
    CodeActionController: { get: () => ({ applyCodeAction: async item => { calls.push(['apply', item.action.title]); } }) },
    getCodeActions: async (_providers, _model, range) => { calls.push(['ask', range.at]); await new Promise(setImmediate); return { of: range.at, validActions: actionsOf(range.at), dispose: () => calls.push(['dispose', range.at]) }; },
    // As in Code OSS: what comes after the end is disposed of.
    createCancelablePromise(run) {
      const token = { isCancellationRequested: false }, made = run(token), promise = new Promise((resolve, reject) => { made.then(value => { if (!token.isCancellationRequested) return resolve(value); value?.dispose?.(); reject(Error('Canceled')); }, reject); });
      return { cancel: () => { token.isCancellationRequested = true; }, then: (...then) => promise.then(...then) };
    },
  };
  new Function('module', 'exports', ...Object.keys(stand), esbuild.transformSync(code, { loader: 'ts', format: 'cjs' }).code)(module_, module_.exports, ...Object.values(stand));
  const made = new module_.exports.Tooltip({ getModel: () => ({}), focus() {} }), box = made.render({ statusBar: { append: element => element, addAction: item => rows.push(item) }, hide: () => calls.push(['hide']) }, marks.map(marker => ({ marker })));
  return { rows, box, take: () => calls.splice(0), key: () => module_.exports.shownProblemFix.run, settled: async () => { for (let at = 0; at < 8; at++) await new Promise(setImmediate); } };
}

test('of two problems at one place the tooltip has the fix of the worst one that has a fix', async () => {
  const at = (message, severity, startColumn, endColumn) => ({ message, severity, startLineNumber: 5, startColumn, endLineNumber: 5, endColumn }), warning = at('not needed', 4, 23, 43), error = at('wrong', 8, 7, 43), wide = '5,7,5,43', narrow = '5,23,5,43';
  const fix = (title, marker) => ({ action: { title, diagnostics: [{ ...marker }] } }), named = { action: { title: "Inspection 'Loops' options", diagnostics: [{ ...error }], command: { $ident: 'rocketbrain.java.inspections.live /7', id: '__vsc0' } } }, titles = shown => shown.rows.map(row => row.label);
  // Every action of the place comes for either problem, as the Java engine answers.
  for (const [name, all] of Object.entries({ 'nothing for the error': [fix('Remove call', warning)], 'only the options of its inspection': [named, fix('Remove call', warning)] })) {
    const shown = await tooltip([warning, error], () => all); await shown.settled(); assert.deepEqual(titles(shown), ['Remove call', 'More actions…'], name); assert.deepEqual(shown.take(), [['ask', wide], ['dispose', wide], ['ask', narrow]], name);
    // More actions… has the list of the same problem; the fix keeps it until it is done.
    shown.rows[1].run(); assert.deepEqual(shown.take(), [['more', narrow]]); assert.equal(typeof shown.key(), 'function'); shown.rows[0].run(); await shown.settled(); assert.deepEqual(shown.take(), [['hide'], ['apply', 'Remove call'], ['dispose', narrow]]); shown.box.dispose(); assert.equal(shown.key(), undefined);
  }
  const worst = await tooltip([warning, error], () => [fix('Remove call', warning), fix('Correct it', error)]); await worst.settled(); assert.deepEqual(titles(worst), ['Correct it', 'More actions…']); assert.deepEqual(worst.take(), [['ask', wide]], 'the others are not asked about'); worst.box.dispose(); assert.deepEqual(worst.take(), [['dispose', wide]]);
  const none = await tooltip([warning, error], () => [named]); await none.settled(); assert.deepEqual(titles(none), []); assert.deepEqual(none.take(), [['ask', wide], ['dispose', wide], ['ask', narrow], ['dispose', narrow]]);
  // A tooltip that is gone asks no more and keeps nothing.
  const gone = await tooltip([warning, error], () => [fix('Remove call', warning)]); gone.box.dispose(); await gone.settled(); assert.deepEqual(titles(gone), []); assert.deepEqual(gone.take(), [['ask', wide], ['dispose', wide]]);
});

test('the first fix of a problem is not one of another problem at its place', () => {
  const module_ = { exports: {} }; new Function('module', 'exports', esbuild.transformSync(problemFix, { loader: 'ts', format: 'cjs' }).code)(module_, module_.exports);
  const at = (message, startColumn, endColumn, line = 5) => ({ message, startLineNumber: line, startColumn, endLineNumber: line, endColumn }), loop = at('put together in a loop', 7, 43), call = at('not needed', 23, 43), copy = marker => ({ ...marker });
  const action = (title, diagnostics, more = {}) => ({ action: { title, ...diagnostics && { diagnostics: diagnostics.map(copy) }, ...more } }), options = marker => action("Inspection 'Loops' options", [marker], { command: { $ident: 'rocketbrain.java.inspections.live /7', id: '__vsc0', arguments: ['rocketbrain.java.inspections.live /7'] } });
  const chosen = (marker, ...actions) => module_.exports.problemFix(actions, marker)?.action.title;
  // The narrow problem comes first in the answer, and it alone has a fix.
  assert.equal(chosen(loop, action('Remove call', [call]), action('Cleanup code', [call]), options(loop)), undefined); assert.equal(chosen(call, action('Remove call', [call]), action('Cleanup code', [call]), options(loop)), 'Remove call');
  assert.equal(chosen(call, options(loop), action('Remove call', [call])), 'Remove call', 'the options of the other problem do not hide the fix');
  // The options are no fix, whatever stands beside them.
  assert.equal(chosen(loop, options(loop)), undefined); assert.equal(chosen(loop, options(loop), action('Use a builder', [loop])), 'Use a builder'); assert.equal(chosen(loop, options(loop), action('First', [loop]), action('Second', [loop], { isPreferred: true })), 'Second');
  assert.equal(chosen(loop, action("Inspection 'Loops' options", [loop], { command: { $ident: 'other.command /7', id: '__vsc1' } })), "Inspection 'Loops' options", 'only the options of Rocketbrain');
  // The same message twice at one start or at one end is two problems.
  assert.equal(chosen(at('not needed', 7, 43), action('Remove call', [call])), undefined); assert.equal(chosen(at('not needed', 23, 30), action('Remove call', [call])), undefined); assert.equal(chosen(at('not needed', 23, 43, 6), action('Remove call', [call])), undefined);
  // The engine names every problem of the place in each action, and the fixes of SQL name none.
  assert.equal(chosen(loop, action('For both', [call, loop]), action('Use a builder', [loop])), 'Use a builder'); assert.equal(chosen(loop, action('First', [call, loop]), action('Second', [call, loop], { isPreferred: true })), 'Second');
  assert.equal(chosen(loop, action('First'), action('Second', undefined, { isPreferred: true })), 'Second'); assert.equal(chosen(loop, action('First', [])), 'First'); assert.equal(chosen(loop), undefined);
  // The imports of Rocketbrain are no first fix, wherever they stand: Alt+Enter does not list them either.
  for (const title of ['Add Java Static Member Import…', 'Add Java Type Import…']) { assert.equal(chosen(loop, action(title, [loop]), action("Create method 'lamp()'", [loop])), "Create method 'lamp()'"); assert.equal(chosen(loop, action(title, [loop]), action("Create method 'lamp()'", [call, loop])), "Create method 'lamp()'", 'two problems of the engine with one range'); assert.equal(chosen(loop, action(title, [loop])), undefined); }
  // The marker of a whole line begins at its first word by the time the tooltip asks.
  assert.equal(chosen(at('a line', 5, Number.MAX_VALUE), action('Remove line', [at('a line', 1, Number.MAX_VALUE)])), 'Remove line');
});
