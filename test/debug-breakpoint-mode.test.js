'use strict';

// What a method breakpoint and a field watchpoint do at a hit reaches the debugger (desktop/debug-breakpoint-mode.cjs). With a checkout of
// the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE its patched model answers.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { sourcePath, patchText, patchSource } = require('../desktop/debug-breakpoint-mode.cjs');
const { codeOssBundle, missingCheckout } = require('./helpers/code-oss-bundle');

test('the build changes the pinned model and no other', () => {
  assert.throws(() => patchSource('export class DebugModel {}'), /Unexpected original src\/vs\/workbench\/contrib\/debug\/common\/debugModel\.ts/);
  assert.throws(() => patchText('export class DebugModel {}'), /missing or repeated/);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /breakpointModePatched = patchBreakpointModeSource\(fs\.readFileSync\(breakpointModeFile, 'utf8'\)\)/);
  assert.match(patcher, /fs\.writeFileSync\(breakpointModeFile, breakpointModePatched\);/);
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
