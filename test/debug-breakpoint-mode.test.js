'use strict';

// What a breakpoint does at a hit reaches the debugger and is not forgotten (desktop/debug-breakpoint-mode.cjs). With a checkout of the
// pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE its patched model, small editor and debug service answer.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { sourcePath, patchText, patchSource, widgetPath, patchWidget, servicePath, patchService } = require('../desktop/debug-breakpoint-mode.cjs');
const { browserRuntime } = require('./helpers/browser-runtime');
const { codeOssBundle, missingCheckout } = require('./helpers/code-oss-bundle');

test('the build changes the pinned model and no other', () => {
  assert.throws(() => patchSource('export class DebugModel {}'), /Unexpected original src\/vs\/workbench\/contrib\/debug\/common\/debugModel\.ts/);
  assert.throws(() => patchWidget('export class BreakpointWidget {}'), /Unexpected original src\/vs\/workbench\/contrib\/debug\/browser\/breakpointWidget\.ts/);
  assert.throws(() => patchService('export class DebugService {}'), /Unexpected original src\/vs\/workbench\/contrib\/debug\/browser\/debugService\.ts/);
  assert.throws(() => patchText('export class DebugModel {}'), /missing or repeated/);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /breakpointModePatched = patchBreakpointModeSource\(fs\.readFileSync\(breakpointModeFile, 'utf8'\)\)/);
  assert.match(patcher, /fs\.writeFileSync\(breakpointModeFile, breakpointModePatched\);/);
  assert.match(patcher, /breakpointWidgetPatched = patchBreakpointWidget\(fs\.readFileSync\(breakpointWidgetFile, 'utf8'\)\)/); assert.match(patcher, /fs\.writeFileSync\(breakpointWidgetFile, breakpointWidgetPatched\);/);
  assert.match(patcher, /debugServicePatched = patchDebugService\(fs\.readFileSync\(debugServiceFile, 'utf8'\)\)/); assert.match(patcher, /fs\.writeFileSync\(debugServiceFile, debugServicePatched\);/);
});

test('the model sends the mode of methods and fields, and forgets a condition that was taken away', { skip: missingCheckout ?? false }, async () => {
  const names = { name: 'names', setup(build) {
    build.onResolve({ filter: /^\.\/debug\.js$/ }, () => ({ path: 'debug', namespace: 'names' }));
    build.onLoad({ filter: /.*/, namespace: 'names' }, () => ({ contents: 'module.exports = new Proxy({ DataBreakpointSetType: { Variable: 0, Address: 1 } }, { get: (known, name) => known[name] ?? {}, getOwnPropertyDescriptor: (known, name) => ({ value: known[name], configurable: true, enumerable: true }) });' }));
  } };
  const text = await codeOssBundle(`export { DebugModel } from './workbench/contrib/debug/common/debugModel.js'; export { constObservable } from './base/common/observable.js';`,
    { own: /^workbench\/contrib\/debug\/common\/debugModel\.ts$/u, patches: { [sourcePath]: patchSource }, plugins: [names], platform: 'node' });
  const { DebugModel, constObservable } = Function(`${text}; return code;`)(), all = () => constObservable([]);
  const model = new DebugModel({ breakpoints: all(), functionBreakpoints: all(), exceptionBreakpoints: all(), dataBreakpoints: all(), watchExpressions: all() }, {}, {}, {});
  const mode = 'rocketbrain:{"suspend":"thread"}', method = model.addFunctionBreakpoint({ name: 'demo.Counter#add', condition: 'value > 3', mode }, 'method');
  model.addDataBreakpoint({ description: 'demo.Counter#total', src: { type: 0, dataId: 'demo.Counter#total' }, accessType: 'write', canPersist: true, hitCondition: '2', mode }, 'field'); const [field] = model.getDataBreakpoints();
  assert.deepEqual(method.toDAP(), { name: 'demo.Counter#add', condition: 'value > 3', hitCondition: undefined, mode });
  assert.deepEqual(await field.toDAP({}), { dataId: 'demo.Counter#total', accessType: 'write', condition: undefined, hitCondition: '2', mode });
  model.updateFunctionBreakpoint('method', { condition: undefined }); model.updateDataBreakpoint('field', { hitCondition: undefined, mode: undefined });
  assert.deepEqual([method.toDAP(), await field.toDAP({})], [{ name: 'demo.Counter#add', condition: undefined, hitCondition: undefined, mode }, { dataId: 'demo.Counter#total', accessType: 'write', condition: undefined, hitCondition: undefined, mode: undefined }]);
  model.updateFunctionBreakpoint('method', { condition: 'value > 5' }); assert.deepEqual([method.condition, method.mode], ['value > 5', mode], 'what is not named stays');
  assert.equal(method.toJSON().mode, mode, 'it is kept with the project');
});

// The names of the debugger, which stand in a module that brings half the workbench with it.
const debugNames = { name: 'names', setup(build) {
  build.onResolve({ filter: /^\.(?:\.\/common)?\/debug\.js$/ }, () => ({ path: 'debug', namespace: 'names' }));
  build.onLoad({ filter: /.*/, namespace: 'names' }, () => ({ contents: `const kinds = { DataBreakpointSetType: { Variable: 0, Address: 1 }, BreakpointWidgetContext: { CONDITION: 0, HIT_COUNT: 1, LOG_MESSAGE: 2, TRIGGER_POINT: 3 }, State: { Inactive: 0, Initializing: 1, Stopped: 2, Running: 3 } };
    module.exports = Object.create(new Proxy(kinds, { get: (known, name) => known[name] ?? Object.assign(() => undefined, { bindTo: () => ({ set() {}, reset() {} }) }) }));` }));
} };
const inPage = async (t, script, own, patches) => {
  const text = await codeOssBundle(script, { own, patches, plugins: [debugNames], platform: 'browser' }), { chromium, executablePath } = browserRuntime(), browser = await chromium.launch({ executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage(); await page.addScriptTag({ content: text }); return page;
};

test('the small editor for a condition keeps what the breakpoint does at a hit', { skip: missingCheckout ?? browserRuntime().skip ?? false }, async t => {
  const page = await inPage(t, `export { Breakpoint } from './workbench/contrib/debug/common/debugModel.js'; export { BreakpointWidget } from './workbench/contrib/debug/browser/breakpointWidget.js'; export { URI } from './base/common/uri.js';`,
    /^workbench\/contrib\/debug\/(?:common\/debugModel|browser\/breakpointWidget)\.ts$/u, { [sourcePath]: patchSource, [widgetPath]: patchWidget });
  const thread = 'rocketbrain:{"suspend":"thread","stack":true}', logs = 'rocketbrain:{"suspend":"none","log":"value"}';
  const closed = (point, typed) => page.evaluate(({ point, typed }) => {
    const { Breakpoint, BreakpointWidget, URI } = code, made = new Breakpoint({ uri: URI.file('/p/A.java'), lineNumber: 5, enabled: true, ...point }, { isDirty: () => false }, { asCanonicalUri: uri => uri }, {}, 'one');
    const editor = Object.assign(Object.create(BreakpointWidget.prototype), { breakpoint: made, context: 0, conditionInput: '', hitCountInput: '', logMessageInput: '', rememberInput() { }, dispose() { }, debugService: { async updateBreakpoints(uri, data) { made.update(data.get('one')); } }, ...typed });
    editor.close(true); const { condition, logMessage, mode } = made.toDAP(); return [condition, logMessage, mode];
  }, { point, typed });
  assert.deepEqual(await closed({ condition: 'n > 1', mode: thread }, { conditionInput: 'n > 2' }), ['n > 2', undefined, thread]);
  assert.deepEqual(await closed({ logMessage: '{value}', mode: logs }, { conditionInput: 'n > 2', logMessageInput: '{value}' }), ['n > 2', '{value}', logs]);
  assert.deepEqual(await closed({ mode: thread }, { context: 2, logMessageInput: 'here' }), [undefined, 'here', undefined], 'a message of its own means that the program goes on');
});

test('Run to Cursor in a thread that stands alone stops no other', { skip: missingCheckout ?? browserRuntime().skip ?? false }, async t => {
  const page = await inPage(t, `export { DebugService } from './workbench/contrib/debug/browser/debugService.js';`, /^workbench\/contrib\/debug\/browser\/debugService\.ts$/u, { [servicePath]: patchService });
  const run = (type, stoppedDetails) => page.evaluate(async ({ type, stoppedDetails }) => {
    const asked = [], thread = { stopped: true, stoppedDetails, getTopStackFrame: () => undefined, session: { onDidChangeState: () => ({ dispose() { } }) }, async continue() { asked.push('continue'); } }, session = { configuration: { type }, getAllThreads: () => [thread] };
    const service = Object.assign(Object.create(code.DebugService.prototype), { getModel: () => ({ getBreakpoints: () => [], getSession: () => session }), getViewModel: () => ({ focusedThread: thread, focusedSession: session }), async addBreakpoints(uri, points) { asked.push(...points); return [{ verified: true, sessionsThatVerified: ['one'], getId: () => 'point' }]; } });
    Object.defineProperty(service, 'state', { value: 2 }); await service.runTo({ path: '/p/A.java' }, 7); return asked;
  }, { type, stoppedDetails });
  assert.deepEqual(await run('rocketbrain-java', { reason: 'breakpoint', allThreadsStopped: false }), [{ lineNumber: 7, column: undefined, mode: 'rocketbrain:{"suspend":"thread"}' }, 'continue']);
  for (const [type, details] of [['rocketbrain-java', { reason: 'breakpoint', allThreadsStopped: true }], ['rocketbrain-java', { reason: 'step' }], ['rocketbrain-python', { reason: 'breakpoint', allThreadsStopped: false }]]) assert.deepEqual(await run(type, details), [{ lineNumber: 7, column: undefined }, 'continue'], type);
});
