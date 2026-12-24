'use strict';

// Where a click beside the text sets a breakpoint, and where one is offered (desktop/java-gutter-breakpoints.cjs). With a checkout of the
// pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE the patched class of the debugger answers the pointer itself.

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { sourcePath, sourceSha256, glyphClass, carriedClass, patchBreakpointGutter, patchBreakpointHint } = require('../desktop/java-gutter-breakpoints.cjs');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('the class names are those of the workbench, and the build uses both changes', () => {
  assert.match(read('desktop/workbench/rocketbrainTitlebar.ts'), new RegExp(`const javaGutterRunClass = '${glyphClass}';`, 'u'));
  assert.match(read('desktop/workbench/rocketbrainCodeFolds.ts'), new RegExp(`const codeFoldCarriedClass = '${carriedClass}';`, 'u'));
  assert.match(read('desktop/workbench/rocketbrainGutterMarks.ts'), /const gutterMarkClass = 'codicon-rocketbrain-mark-'/u);
  assert.match(read('desktop/patch-workbench.cjs'), /patchBreakpointHint\(patchBreakpointGutter\(breakpointGutter\)\)/u);
  assert.throws(() => patchBreakpointHint(''), /hint condition did not have a unique insertion point/u);
});

/** The debugger's part of an editor with no breakpoint and these glyphs beside line 5. */
async function open(glyphs) {
  const source = fs.readFileSync(path.join(checkout, sourcePath), 'utf8').replaceAll('\r\n', '\n'); assert.equal(createHash('sha256').update(source).digest('hex'), sourceSha256);
  const given = { 'editorBrowser.js': 'export const MouseTargetType = { GUTTER_GLYPH_MARGIN: 2, GUTTER_LINE_NUMBERS: 3 }, ContentWidgetPositionPreference = {};', 'browser.js': 'export const isSafari = false;', 'canIUse.js': 'export const BrowserFeatures = { pointerEvents: true };',
    'model.js': 'export const GlyphMarginLane = { Left: 1, Center: 2, Right: 3 }, TrackedRangeStickiness = {}, OverviewRulerLane = {};', 'nls.js': 'export const localize = (key, text) => text;',
    'htmlContent.js': 'export class MarkdownString { appendText(value) { this.value = value; return this; } }', 'async.js': 'export class RunOnceScheduler { schedule() {} isScheduled() { return false; } } export const timeout = 0;' };
  // The other modules are named only, and no service of a decorator is needed.
  const empty = `const any = () => new Proxy(function () {}, { get: (target, key) => key === 'prototype' ? target.prototype : key === Symbol.toPrimitive ? () => '' : key === 'then' || typeof key === 'symbol' ? undefined : any(),
    apply: (target, self, args) => args.length === 3 ? undefined : any() }); module.exports = Object.create(any());`;
  const others = { name: 'others', setup(build) { build.onResolve({ filter: /\.js$/ }, ({ path: name }) => ({ path: path.basename(name), namespace: 'other' })); build.onLoad({ filter: /.*/, namespace: 'other' }, ({ path: name }) => ({ contents: given[name] ?? empty, loader: 'js' })); } };
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents: patchBreakpointHint(patchBreakpointGutter(source)), loader: 'ts' }, bundle: true, write: false, logLevel: 'silent', format: 'cjs', plugins: [others],
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } });
  const module = { exports: {} }; Function('module', 'exports', text)(module, module.exports);
  const listeners = {}, hints = new Map(), points = [], never = { dispose() {} }, on = name => run => { listeners[name] = run; return never; }; let last = 0;
  const editor = { onMouseDown: on('down'), onMouseMove: on('move'), onMouseLeave: on('leave'), onDidChangeModel: () => never, onDidChangeModelDecorations: () => never, getModel: () => ({ uri: 'file:///Loops.java' }),
    getLineDecorations: line => line === 5 ? glyphs.map(glyphMarginClassName => ({ options: { glyphMarginClassName } })) : [],
    changeDecorations: change => change({ addDecoration: ({ startLineNumber }, options) => { hints.set(++last, [startLineNumber, options.glyphMarginHoverMessage.value]); return last; }, removeDecoration: id => hints.delete(id) }) };
  const debug = { getAdapterManager: () => ({ hasEnabledDebuggers: () => true }), canSetBreakpointsIn: () => true, getModel: () => ({ getBreakpoints: () => [], onDidChangeBreakpoints: () => never }), onDidChangeState: () => never, addBreakpoints: (_, [{ lineNumber }]) => points.push(lineNumber) };
  new module.exports.BreakpointEditorContribution(editor, debug, {}, {}, { createKey() {} }, {}, { onDidChangeConfiguration: () => never }, {});
  const event = (className, lineNumber, type) => ({ event: { leftButton: true }, target: { type, position: { lineNumber }, detail: { isAfterLines: false }, element: { className, classList: { contains: name => className.split(' ').includes(name) } } } });
  return { rest(className, { line = 5, type = 2 } = {}) { listeners.move(event(className, line, type)); return [...hints.values()]; }, async press(className, line = 5) { points.length = 0; await listeners.down(event(className, line, 2)); return [...points]; } };
}

test('a breakpoint is offered only where a click sets one', real, async () => {
  const page = await open(['codicon-rocketbrain-mark-blank', 'codicon-rocketbrain-mark-recursive', glyphClass, `codicon codicon-debug-breakpoint ${carriedClass}`]), offered = line => [[line, 'Click to add a breakpoint']];
  // From the line above onto the mark: the offer goes and does not stay behind on the other line.
  assert.deepEqual(page.rest('glyph-margin', { line: 4 }), offered(4));
  for (const kind of ['recursive', 'implemented', 'overridden', 'implementing', 'overriding']) { assert.deepEqual(page.rest(`cgmr codicon-rocketbrain-mark-${kind}`), [], kind); assert.deepEqual(page.rest('cgmr codicon-rocketbrain-mark-blank'), offered(5), 'the empty cell beside it'); }
  assert.deepEqual([page.rest('line-numbers', { type: 3 }), page.rest('cgmr')], [offered(5), offered(5)]);
  for (const className of [`cgmr ${glyphClass}`, `cgmr ${glyphClass} rb-java-suite rb-java-failed`, `cgmr codicon codicon-debug-breakpoint ${carriedClass}`]) assert.deepEqual([page.rest(className), await page.press(className)], [[], []], className);
  assert.deepEqual([page.rest('cgmr codicon codicon-debug-hint'), await page.press('cgmr codicon codicon-debug-hint'), await page.press('cgmr codicon-rocketbrain-mark-blank')], [offered(5), [5], [5]]);
});
