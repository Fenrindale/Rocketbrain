'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { patchKeybindingLabels, sourceSha256 } = require('../desktop/keybinding-labels.cjs');

const original = fs.readFileSync(path.join(__dirname, 'fixtures/code-oss-keybinding-labels.ts'), 'utf8');

function load(source) {
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2022' });
  const modules = {
    './platform.js': { OperatingSystem: { Windows: 1, Macintosh: 2, Linux: 3 } },
    './keybindings.js': {},
    '../../nls.js': { localize: (_key, text) => text },
  };
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: name => modules[name] });
  return module.exports;
}

const chord = (key, ...mods) => ({ key, ctrlKey: mods.includes('ctrl'), shiftKey: mods.includes('shift'),
  altKey: mods.includes('alt'), metaKey: mods.includes('meta') });
const label = (provider, os, ...chords) => provider.toLabel(os, chords, item => item.key);

test('menu shortcuts read as the originals write them on Windows and Linux', () => {
  const { UILabelProvider, AriaLabelProvider } = load(patchKeybindingLabels(original));
  for (const os of [1, 3]) {
    assert.equal(label(UILabelProvider, os, chord('I', 'ctrl', 'shift', 'alt')), 'Ctrl+Alt+Shift+I');
    assert.equal(label(UILabelProvider, os, chord('Insert', 'shift', 'alt')), 'Alt+Shift+Insert');
    assert.equal(label(UILabelProvider, os, chord('Del', 'alt')), 'Alt+Delete');
    assert.equal(label(UILabelProvider, os, chord("'", 'ctrl', 'shift')), 'Ctrl+Shift+Quote');
    assert.equal(label(UILabelProvider, os, chord('NumPad_Add', 'ctrl', 'alt')), 'Ctrl+Alt+NumPad +');
    assert.equal(label(UILabelProvider, os, chord('LeftArrow', 'ctrl', 'alt', 'shift')), 'Ctrl+Alt+Shift+Left');
    assert.equal(label(UILabelProvider, os, chord('.', 'ctrl', 'shift')), 'Ctrl+Shift+.');
    assert.equal(label(UILabelProvider, os, chord('PageDown', 'ctrl')), 'Ctrl+Page Down');
    assert.equal(label(UILabelProvider, os, chord('F1', 'alt'), chord('1')), 'Alt+F1, 1');
    assert.equal(label(UILabelProvider, os, chord('', 'shift'), chord('', 'shift')), 'Shift Shift');
    assert.equal(UILabelProvider.toLabel(os, [chord('A', 'ctrl')], () => null), null);
  }
  // macOS symbols and every other provider keep the Code OSS order.
  assert.equal(label(UILabelProvider, 2, chord('I', 'ctrl', 'shift', 'alt')), '⌃⇧⌥I');
  assert.equal(label(AriaLabelProvider, 1, chord('I', 'ctrl', 'shift', 'alt')), 'Control+Shift+Alt+I');
  assert.equal(UILabelProvider.toLabel(1, [], item => item.key), null);
});

test('the key label patch accepts only the pinned Code OSS source', () => {
  assert.match(sourceSha256, /^[a-f0-9]{64}$/);
  assert.throws(() => patchKeybindingLabels(original + '\n'), /Unexpected original/);
  assert.equal(patchKeybindingLabels(original.replaceAll('\n', '\r\n')), patchKeybindingLabels(original));
});
