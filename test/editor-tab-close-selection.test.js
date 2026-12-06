'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { patchCompiled, patchSource, settingKey } = require('../desktop/editor-tab-close-selection.cjs');

const original = 'let l;this.focusRecentEditorAfterClose?l=this.mru[1]:n===this.editors.length-1?l=this.editors[n-1]:l=this.editors[n+1];let u=';

function chooser() {
  const patched = patchCompiled(original);
  const selection = patched.slice(0, patched.indexOf('let u='));
  return new Function('n', `${selection}return l;`);
}

test('pinned editor model patch selects left, right and recent neighbors with edge fallback', () => {
  const choose = chooser();
  const editors = ['A', 'B', 'C'];
  const selected = policy => ({
    editors, mru: ['B', 'C', 'A'], focusRecentEditorAfterClose: true,
    configurationService: { getValue: key => {
      assert.equal(key, settingKey);
      return policy;
    } },
  });
  assert.equal(choose.call(selected('left'), 1), 'A');
  assert.equal(choose.call(selected('right'), 1), 'C');
  assert.equal(choose.call(selected('recent'), 1), 'C');
  assert.equal(choose.call(selected('left'), 0), 'B');
  assert.equal(choose.call(selected('right'), 2), 'B');
  const nativeFallback = selected(undefined);
  nativeFallback.focusRecentEditorAfterClose = false;
  assert.equal(choose.call(nativeFallback, 1), 'C');
});

test('editor model patch refuses repeated or drifted source anchors', () => {
  assert.throws(() => patchCompiled(original + original), /missing or repeated/);
  assert.throws(() => patchCompiled('unrelated editor model'), /missing or repeated/);
  assert.throws(() => patchSource('unrelated editor model'), /Unexpected original/);
});
