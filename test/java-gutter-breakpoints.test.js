'use strict';

// Where a click beside the text sets a breakpoint, and where one is offered (desktop/java-gutter-breakpoints.cjs). With a checkout of the
// pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE the patched class of the debugger answers the pointer itself.

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { sourcePath, sourceSha256, glyphClass, carriedClass, patchBreakpointGutter, patchBreakpointHint, patchBreakpointLook } = require('../desktop/java-gutter-breakpoints.cjs');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('the class names are those of the workbench, and the build uses all changes', () => {
  assert.match(read('desktop/workbench/rocketbrainTitlebar.ts'), new RegExp(`const javaGutterRunClass = '${glyphClass}';`, 'u'));
  assert.match(read('desktop/workbench/rocketbrainCodeFolds.ts'), new RegExp(`const codeFoldCarriedClass = '${carriedClass}';`, 'u'));
  assert.match(read('desktop/workbench/rocketbrainGutterMarks.ts'), /const gutterMarkClass = 'codicon-rocketbrain-mark-'/u);
  assert.match(read('desktop/patch-workbench.cjs'), /patchBreakpointLook\(patchBreakpointHint\(patchBreakpointGutter\(breakpointGutter\)\)\)/u);
  assert.throws(() => patchBreakpointLook(''), /hover did not have a unique insertion point/u);
  assert.throws(() => patchBreakpointHint(''), /hint condition did not have a unique insertion point/u);
});

/** The debugger's part of an editor with these glyphs beside line 5. `text`: the lines of the file, `breakpoints`: those of the debugger, `numbers`: how wide the numbers are. */
async function open(glyphs, { text: written = '', breakpoints = [], programs = [], settings = {}, numbers = 40, language = 'java', scheme = 'file' } = {}) {
  const source = fs.readFileSync(path.join(checkout, sourcePath), 'utf8').replaceAll('\r\n', '\n'); assert.equal(createHash('sha256').update(source).digest('hex'), sourceSha256);
  const given = { 'range.js': 'export class Range { constructor(...at) { [this.startLineNumber, this.startColumn, this.endLineNumber, this.endColumn] = at; } equalsRange(other) { return JSON.stringify(this) === JSON.stringify(other); } }', 'editorOptions.js': 'export const EditorOption = { lineNumbers: 76 };',
    'debug.js': 'export const IDebugService = () => {}, CONTEXT_BREAKPOINT_WIDGET_VISIBLE = { bindTo() {} }, State = {}, BreakpointWidgetContext = {}, BREAKPOINT_EDITOR_CONTRIBUTION_ID = "";', 'editorBrowser.js': 'export const MouseTargetType = { GUTTER_GLYPH_MARGIN: 2, GUTTER_LINE_NUMBERS: 3 }, ContentWidgetPositionPreference = {};', 'browser.js': 'export const isSafari = false;', 'canIUse.js': 'export const BrowserFeatures = { pointerEvents: true };',
    'model.js': 'export const GlyphMarginLane = { Left: 1, Center: 2, Right: 3 }, TrackedRangeStickiness = { NeverGrowsWhenTypingAtEdges: 1 }, OverviewRulerLane = {};', 'nls.js': 'export const localize = (key, text) => text;',
    'htmlContent.js': 'export class MarkdownString { appendText(value) { this.value = value; return this; } }', 'async.js': 'export class RunOnceScheduler { constructor(run) { this.run = run; } schedule() { (globalThis.rbLater ??= []).push(this.run); } isScheduled() { return false; } } export const timeout = () => new Promise(() => {});' };
  // The other modules are named only, and no service of a decorator is needed.
  const empty = `const any = () => new Proxy(function () {}, { get: (target, key) => key === 'prototype' ? target.prototype : key === Symbol.toPrimitive ? () => '' : key === 'then' || typeof key === 'symbol' ? undefined : any(),
    apply: (target, self, args) => args.length === 3 ? undefined : any() }); module.exports = Object.create(any());`;
  const others = { name: 'others', setup(build) { build.onResolve({ filter: /rocketbrain\w+\.js$/ }, ({ path: name }) => ({ path: path.join(__dirname, '..', 'desktop', 'workbench', path.basename(name).replace(/js$/u, 'ts')) })); build.onResolve({ filter: /\.js$/ }, ({ path: name }) => ({ path: path.basename(name), namespace: 'other' })); build.onLoad({ filter: /.*/, namespace: 'other' }, ({ path: name }) => ({ contents: given[name] ?? empty, loader: 'js' })); } };
  const { outputFiles: [{ text }] } = await esbuild.build({ stdin: { contents: patchBreakpointLook(patchBreakpointHint(patchBreakpointGutter(source))), loader: 'ts' }, bundle: true, write: false, logLevel: 'silent', format: 'cjs', plugins: [others],
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false, target: 'ES2022' } } });
  const module = { exports: {} }; Function('module', 'exports', text)(module, module.exports);
  const listeners = {}, hints = new Map(), points = [], lines = written.split('\n'), drawn = { marks: [], grounds: [], offer: undefined };
  const model = { uri: { scheme, path: '/Loops.java' }, getVersionId: () => 1, getLanguageId: () => language, getValue: () => written, getLineCount: () => lines.length, getLineContent: line => lines[line - 1], getLineFirstNonWhitespaceColumn: line => lines[line - 1].search(/\S/u) + 1, validateRange: range => range, getDecorationRange: id => ranges.get(id) ?? null }, ranges = new Map();
  const never = { dispose() {} }, on = name => run => { listeners[name] = run; return never; }; let last = 0;
  const editor = { onMouseDown: on('down'), onMouseMove: on('move'), onMouseLeave: on('leave'), onDidChangeModel: () => never, onDidChangeModelDecorations: on('moved'), onDidChangeConfiguration: on('options'), getModel: () => model, hasModel: () => true, getLayoutInfo: () => ({ lineNumbersWidth: numbers }),
    createDecorationsCollection: () => ({ set: list => { drawn.grounds = list; }, clear() { drawn.grounds = []; } }),
    getLineDecorations: line => line === 5 ? glyphs.map(glyphMarginClassName => ({ options: { glyphMarginClassName } })) : [],
    changeDecorations: change => change({ addDecoration: ({ startLineNumber }, options) => { hints.set(++last, [startLineNumber, options.glyphMarginHoverMessage.value]); drawn.offer = options; return last; }, removeDecoration: id => hints.delete(id), deltaDecorations: (_, list) => { if (list.length) drawn.marks = list; return list.map(({ range }) => { ranges.set(String(++last), range); return String(last); }); } }) };
  const debug = { getAdapterManager: () => ({ hasEnabledDebuggers: () => true }), canSetBreakpointsIn: () => true, getViewModel: () => ({}), getModel: () => ({ getBreakpoints: ({ lineNumber } = {}) => breakpoints.filter(point => !lineNumber || point.lineNumber === lineNumber), onDidChangeBreakpoints: on('changed'), getSessions: () => programs, areBreakpointsActivated: () => settings.active !== false }), onDidChangeState: () => never, addBreakpoints: (_, [{ lineNumber }]) => points.push(lineNumber),
    async updateBreakpoints(_, data) { for (const item of breakpoints) Object.assign(item, data.get(item.getId())); listeners.changed(); } };
  const fields = new Map(), getModel = debug.getModel;
  debug.getModel = () => ({ ...getModel(), getDataBreakpoints: () => [...fields.values()] });
  debug.addDataBreakpoint = async field => { fields.set(field.description, { ...field, getId: () => field.description }); points.push(field); };
  debug.removeDataBreakpoints = async name => { fields.delete(name); points.push('removed ' + name); };
  globalThis.rbLater = []; new module.exports.BreakpointEditorContribution(editor, debug, {}, { invokeFunction: run => run({ get: () => debug }) }, { createKey() {} }, {}, { onDidChangeConfiguration: on('settings'), getValue: name => name === 'debug' ? { showBreakpointsInOverviewRuler: false } : settings[name] }, {});
  // What was put off is done now.
  const draw = async () => { for (const run of globalThis.rbLater.splice(0)) await run(); return drawn; };
  const event = (className, lineNumber, type) => ({ event: { leftButton: true }, target: { type, position: { lineNumber }, detail: { isAfterLines: false }, element: { className, classList: { contains: name => className.split(' ').includes(name) } } } });
  // A line typed above: the text and what is drawn on it move down, and the class hears of it.
  const type = async (above, words) => { lines.splice(above - 1, 0, words); for (const [id, { startLineNumber, startColumn, endLineNumber, endColumn }] of ranges) if (startLineNumber >= above) ranges.set(id, new (class Range { constructor() { Object.assign(this, { startLineNumber: startLineNumber + 1, startColumn, endLineNumber: endLineNumber + 1, endColumn }); } equalsRange(other) { return JSON.stringify(this) === JSON.stringify(other); } })()); await listeners.moved(); };
  return { draw, type, listeners, drawn, resize(width) { numbers = width; }, rest(className, { line = 5, type = 2 } = {}) { listeners.move(event(className, line, type)); return [...hints.values()]; }, async press(className, line = 5) { points.length = 0; await listeners.down(event(className, line, 2)); return [...points]; } };
}

test('a breakpoint is offered only where a click sets one', real, async () => {
  const blank = 'codicon-rocketbrain-mark-blank codicon-debug-hint', page = await open([blank, 'codicon-rocketbrain-mark-recursive', glyphClass, `codicon codicon-debug-breakpoint ${carriedClass}`]), offered = line => [[line, 'Click to add a breakpoint']]; await page.draw();
  // From the line above onto the mark: the offer goes and does not stay behind on the other line.
  assert.deepEqual(page.rest('glyph-margin', { line: 4 }), offered(4));
  for (const kind of ['recursive', 'implemented', 'overridden', 'implementing', 'overriding']) { assert.deepEqual(page.rest(`cgmr codicon-rocketbrain-mark-${kind}`), [], kind); assert.deepEqual(page.rest(`cgmr ${blank}`), offered(5), 'the empty cell beside it'); }
  assert.deepEqual([page.rest('line-numbers', { type: 3 }), page.rest('cgmr')], [offered(5), offered(5)]);
  for (const className of [`cgmr ${glyphClass}`, `cgmr ${glyphClass} rb-java-suite rb-java-failed`, `cgmr codicon codicon-debug-breakpoint ${carriedClass}`]) assert.deepEqual([page.rest(className), await page.press(className)], [[], []], className);
  assert.deepEqual([page.rest('cgmr codicon codicon-debug-hint'), await page.press('cgmr codicon codicon-debug-hint'), await page.press(`cgmr ${blank}`)], [offered(5), [5], [5]]);
});

const setting = 'rocketbrain.editor.breakpointsOverLineNumbers', told = action => `rocketbrain:${JSON.stringify(action)}`;
const LOOPS = ['package demo;', 'class Loops {', '    int total;', '    int add(int value) {', '        total += value;', '        return total;', '    }', '}'].join('\n');
const point = (lineNumber, more = {}) => ({ lineNumber, uri: { path: '/project/Loops.java' }, enabled: true, getId: () => `line-${lineNumber}`, ...more });

test('an unambiguous Java field in the glyph margin watches writes, leaving statements and local classes alone', real, async () => {
  const text = ['package demo;', 'class Shelf {', '  class Inner {', '    int count;', '    int left, right;', '    void turn() {', '      class Local { int value; }', '      count++;', '    }', '  }', '}'].join('\n');
  const page = await open([], { text, settings: { [setting]: false } }), name = 'demo.Shelf$Inner#count';
  assert.deepEqual(await page.press('cgmr', 4), [{ description: name, src: { type: 0, dataId: name }, canPersist: true, accessTypes: ['read', 'write', 'readWrite'], accessType: 'write' }]);
  assert.deepEqual(await page.press('cgmr', 4), ['removed ' + name]);
  for (const line of [5, 6, 7, 8]) assert.deepEqual(await page.press('cgmr', line), [line]);
  const sql = await open([], { text, language: 'sql' });
  assert.deepEqual(await sql.press('cgmr', 4), [4]);
});

test('the marks beside the text tell the kind and the state, and stand over the numbers', real, async () => {
  const answers = { 'line-5': { verified: true }, 'line-8': { verified: false, message: 'No executable code found at this line' }, 'line-2': { verified: false, message: 'Not loaded yet.' } }, programs = [{ getDebugProtocolBreakpoint: id => answers[id] }], settings = {};
  const breakpoints = [point(2), point(3, { enabled: false }), point(4), point(5, { condition: 'value > 3', hitCondition: '7' }), point(6, { mode: told({ suspend: 'none', hit: true, stack: true, log: 'total' }) }), point(8), point(99)], page = await open([], { text: LOOPS, breakpoints, programs, settings });
  const drawn = await page.draw(), looks = key => Object.fromEntries(drawn.marks.map(({ range, options }) => [range.startLineNumber, options[key]?.replace(/^.*?rb-bp rb-bp-/u, '')]));
  const seen = { 2: 'line', 3: 'line rb-bp-off', 4: 'method', 5: 'line rb-bp-when rb-bp-sure', 6: 'line rb-bp-free', 8: 'line rb-bp-bad' }; assert.deepEqual([looks('lineNumberClassName'), looks('glyphMarginClassName')], [seen, seen]);
  assert.ok(drawn.marks.every(({ options }) => /^rb-bp-number /u.test(options.lineNumberClassName) && / rb-bp-away /u.test(options.glyphMarginClassName) && !options.glyphMarginHoverMessage));
  // The text is red where the program would stop. That is not part of the mark: each part of a wrapped line would show the mark again.
  assert.deepEqual([drawn.grounds.map(({ range, options }) => [range.startLineNumber, options.isWholeLine, options.className]), drawn.marks.some(({ options }) => options.isWholeLine || options.className)], [[2, 4, 5, 8].map(line => [line, true, 'rb-bp-ground']), false]);
  const words = line => drawn.marks.find(({ range }) => range.startLineNumber === line).options; const plain = value => value.replace(/\\(.)/gu, '$1').split('\n\n');
  assert.deepEqual([4, 5, 6, 8].map(line => plain(words(line).lineNumberHoverMessage.value)), [['Loops.java:4, Method breakpoint'], ['Loops.java:5, Line breakpoint', 'Condition: value > 3', 'Pass count: 7'], ['Loops.java:6, Line breakpoint', 'Suspend: No', 'Log: "Breakpoint hit" message, Stack trace, total'], ['Loops.java:8, Line breakpoint', 'No executable code found at this line']]);
  // Without the setting, or without numbers, the marks stand in the margin. Both are heard.
  settings[setting] = false; await page.listeners.settings({ affectsConfiguration: name => name === setting });
  assert.deepEqual([looks('glyphMarginClassName'), drawn.marks.some(({ options }) => options.lineNumberClassName), plain(words(5).glyphMarginHoverMessage.value)[1]], [seen, false, 'Condition: value > 3']);
  settings[setting] = true; await page.listeners.settings({ affectsConfiguration: name => name === setting }); assert.equal(words(5).lineNumberClassName.startsWith('rb-bp-number'), true);
  page.resize(0); page.listeners.options({ hasChanged: id => id === 76 }); await page.draw(); assert.equal(words(5).lineNumberClassName, undefined);
  // Mute Breakpoints: grey, with no word of the program and no red text.
  settings.active = false; page.listeners.changed(); await page.draw(); assert.deepEqual([looks('glyphMarginClassName')[5], looks('glyphMarginClassName')[3], drawn.grounds], ['line rb-bp-muted rb-bp-when', 'line rb-bp-off rb-bp-muted', []]);
});

test('a breakpoint that moves with its text names its new line', real, async () => {
  const breakpoints = [point(2), point(5)], page = await open([], { text: LOOPS, breakpoints }), names = drawn => drawn.marks.map(({ range, options }) => [range.startLineNumber, options.lineNumberHoverMessage.value.replace(/\\(.)/gu, '$1')]);
  assert.deepEqual(names(await page.draw()), [[2, 'Loops.java:2, Line breakpoint'], [5, 'Loops.java:5, Line breakpoint']]);
  await page.type(3, '    int other;'); assert.deepEqual(breakpoints.map(item => item.lineNumber), [2, 6]); assert.deepEqual(names(await page.draw()), [[2, 'Loops.java:2, Line breakpoint'], [6, 'Loops.java:6, Line breakpoint']]);
  assert.deepEqual(page.drawn.grounds.map(({ range }) => range.startLineNumber), [2, 6]);
});

test('a breakpoint is offered where its mark will stand, not on a mark', real, async () => {
  const page = await open([], { text: LOOPS, breakpoints: [point(5)] }); await page.draw();
  assert.deepEqual([page.rest('line-numbers', { line: 6, type: 3 }), page.drawn.offer.lineNumberClassName, page.drawn.offer.glyphMarginClassName], [[[6, 'Click to add a breakpoint']], 'rb-bp-offer', undefined]);
  assert.deepEqual(page.rest('line-numbers rb-bp-number rb-bp rb-bp-line', { type: 3 }), []); assert.deepEqual(page.rest('cgmr codicon-rocketbrain-breakpoint rb-bp-away rb-bp rb-bp-method', { line: 4 }), []);
  const beside = await open([], { text: LOOPS, settings: { [setting]: false } }); await beside.draw(); beside.rest('cgmr', { line: 6 }); assert.deepEqual([beside.drawn.offer.lineNumberClassName, beside.drawn.offer.glyphMarginClassName], [undefined, 'codicon codicon-debug-hint']);
  // A number alone selects its line without the setting, and always in SQL.
  assert.deepEqual(beside.rest('line-numbers', { line: 6, type: 3 }), []); const sql = await open([], { text: 'select 1;', language: 'sql' }); await sql.draw(); assert.deepEqual([sql.rest('line-numbers', { line: 1, type: 3 }), sql.rest('cgmr', { line: 1 })], [[], [[1, 'Click to add a breakpoint']]]);
  // The older side of a comparison is no text of the program.
  const older = await open([], { text: LOOPS, scheme: 'git' }); await older.draw(); assert.deepEqual(older.rest('line-numbers', { line: 6, type: 3 }), []);
});
