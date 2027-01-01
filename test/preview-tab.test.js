'use strict';

// The preview tab of the desktop app (desktop/preview-tab.cjs): which editors a group keeps when they open.
const test = require('node:test');
const assert = require('node:assert/strict');
const { transformSync } = require('esbuild');
const { after, before, patchPreviewTab } = require('../desktop/preview-tab.cjs');

test('an editor group previews what a single click opens, and keeps everything else', () => {
  const source = 'const pinned = options?.sticky\n' + before + '\t\t\t|| editor.isDirty()\n\t\t\t|| (options?.pinned ?? false);\n';
  const patched = patchPreviewTab(source.replaceAll('\n', '\r\n')); assert.ok(patched.includes(after) && !patched.includes('enablePreview'));
  assert.throws(() => patchPreviewTab(source + before), /missing or repeated/); assert.throws(() => patchPreviewTab('x'), /missing or repeated/);
  const code = transformSync('function run(this: any, editor: any, options: any) {' + patched + 'return pinned; }', { loader: 'ts' }).code;
  const run = (options, tab = {}) => Boolean(new Function(code + 'return run;')().call({ model: { contains: () => tab.open === true, isPinned: () => tab.kept === true } }, { isDirty: () => tab.dirty === true }, options));
  assert.equal(run(undefined), true); assert.equal(run({ pinned: false }), true, 'Code OSS says so for a single click in any of its lists');
  assert.equal(run({ pinned: false, rocketbrainPreview: true }), false); assert.equal(run({ rocketbrainPreview: true }), false); assert.equal(run({ transient: true }), false);
  assert.equal(run({ rocketbrainPreview: true }, { dirty: true }), true, 'a changed file is kept');
  // The preview stays the preview when its tab is chosen, and is kept when it is opened by a double-click.
  assert.equal(run({}, { open: true }), false); assert.equal(run(undefined, { open: true }), false); assert.equal(run({ pinned: true }, { open: true }), true); assert.equal(run({}, { open: true, kept: true }), true);
});
