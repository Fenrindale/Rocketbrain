'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { patchKeyboardDefaults } = require('../desktop/keyboard-defaults.cjs');

const extension = 'rocketbrain-local.rocketbrain';
const rule = (keybinding, command, extensionId = null, clause = undefined) => ({
  keybinding, command, extensionId,
  ...(clause && { when: { serialize: () => clause } })
});
const incoming = [
  rule('ctrl+c', 'editor.action.clipboardCopyAction'),
  rule('ctrl+right', 'cursorWordRight'),
  rule('down', 'list.focusDown'),
  rule('enter', 'quickInput.accept'),
  rule('escape', 'closeFindWidget'),
  rule('f1', 'workbench.action.showCommands'),
  rule('ctrl+shift+x', 'workbench.view.extensions'),
  rule('ctrl+i', 'inlineChat.start'),
  rule('ctrl+p', 'workbench.action.quickOpen'),
  rule('f5', 'workbench.action.debug.continue'),
  rule('shift+f12', 'editor.action.goToReferences'),
  rule('ctrl+shift+space', 'editor.action.triggerParameterHints'),
  rule('ctrl+shift+w', 'workbench.action.closeWindow'),
  rule('alt+f4', 'workbench.action.closeWindow'),
  rule('ctrl+enter', 'rocketbrain.runQuery', extension, 'editorLangId == sql'),
  rule('shift+f6', 'editor.action.rename', extension),
  rule('alt+enter', 'editor.action.quickFix', extension),
  rule('ctrl+shift+a', 'rocketbrain.searchEverywhere', extension),
  rule('ctrl+e', 'rocketbrain.recentFiles', extension),
  rule('ctrl+shift+f10 r', 'rocketbrain.runQuery', extension, 'rocketbrain.keyboardProfile.enabled'),
  rule('ctrl+k ctrl+shift+a', 'rocketbrain.contextActions', extension),
  rule('ctrl+alt+p', 'unrelated.command', 'example.extension'),
  rule('ctrl+enter', 'rocketbrain.runQuery', 'different.extension')
];

function evaluateProfile(compiled) {
  const call = compiled
    ? 'this._resolveKeybindingItems(Ut.getDefaultKeybindings(),!0)'
    : 'this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)';
  const source = `({
    userKeybindings: { keybindings: userBindings },
    _resolveKeybindingItems(bindings, isDefault) {
      assert.equal(isDefault, true);
      return bindings;
    },
    _resolveUserKeybindingItems(bindings, isDefault) {
      assert.equal(isDefault, false);
      return bindings;
    },
    resolve() {
      return new Resolver(${call}, this._resolveUserKeybindingItems(this.userKeybindings.keybindings, false));
    }
  }).resolve()`;
  const registry = { getDefaultKeybindings: () => incoming.slice() };
  const parser = { parseKeybinding: key => key };
  const conditions = { deserialize: clause => ({ serialize: () => clause }) };
  const userBindings = [rule('f5', 'workbench.action.debug.continue'), rule('ctrl+u', '-cursorUndo')];
  const result = vm.runInNewContext(patchKeyboardDefaults(source, { compiled }), {
    assert, userBindings,
    Resolver: class Resolver {
      constructor(defaults, user) { this.defaults = defaults; this.user = user; }
    },
    Ut: registry, q0: parser, D: conditions,
    KeybindingsRegistry: registry, KeybindingParser: parser, ContextKeyExpr: conditions
  });
  assert.equal(result.user, userBindings);
  return Array.from(result.defaults, binding => [
    binding.keybinding, binding.command, binding.when?.serialize()
  ]);
}

test('Desktop source and bundled resolvers select the same familiar defaults', () => {
  const source = evaluateProfile(false);
  assert.deepEqual(source, evaluateProfile(true));
  const keys = command => source.filter(row => row[1] === command).map(row => row[0]);
  assert.deepEqual(keys('editor.action.clipboardCopyAction'), ['ctrl+c']);
  assert.deepEqual(keys('cursorWordRight'), ['ctrl+right']);
  assert.deepEqual(keys('list.focusDown'), ['down']);
  assert.deepEqual(keys('quickInput.accept'), ['enter']);
  assert.deepEqual(keys('closeFindWidget'), ['escape']);
  assert.deepEqual(keys('editor.action.revealDefinition'), ['ctrl+b']);
  assert.deepEqual(keys('editor.action.goToReferences'), []);
  assert.deepEqual(keys('editor.action.referenceSearch.trigger'), ['alt+f7']);
  assert.deepEqual(keys('editor.action.triggerParameterHints'), ['ctrl+p']);
  assert.match(source.find(row => row[1] === 'editor.action.triggerParameterHints')[2],
    /editorTextFocus.*editorHasSignatureHelpProvider/);
  assert.deepEqual(keys('workbench.action.closeWindow'), ['alt+f4']);
  assert.deepEqual(keys('editor.action.smartSelect.shrink'), ['ctrl+shift+w']);
  assert.deepEqual(keys('workbench.action.debug.continue'), ['f9']);
  assert.deepEqual(keys('rocketbrain.java.workbench.debug'), ['shift+f9']);
  assert.deepEqual(keys('rocketbrain.java.workbench.run'), ['shift+f10']);
  assert.deepEqual(keys('rocketbrain.runQuery'), ['ctrl+enter']);
  assert.deepEqual(keys('editor.action.rename'), ['shift+f6']);
  assert.deepEqual(keys('editor.action.quickFix'), ['alt+enter']);
  assert.deepEqual(keys('rocketbrain.searchEverywhere'), ['ctrl+shift+a']);
  assert.deepEqual(keys('rocketbrain.recentFiles'), ['ctrl+e']);
  assert.deepEqual(keys('workbench.action.quickOpen'), ['ctrl+shift+n']);
  assert.deepEqual(keys('workbench.action.showCommands'), []);
  assert.deepEqual(keys('workbench.view.extensions'), []);
  assert.deepEqual(keys('inlineChat.start'), []);
  assert.deepEqual(keys('rocketbrain.contextActions'), []);
  assert.deepEqual(keys('unrelated.command'), []);
});

test('keyboard patch rejects missing or ambiguous resolver anchors', () => {
  const source = 'this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)';
  const bundled = 'this._resolveKeybindingItems(Ut.getDefaultKeybindings(),!0)';
  for (const [anchor, compiled] of [[source, false], [bundled, true]]) {
    assert.throws(() => patchKeyboardDefaults('', { compiled }), /insertion point/);
    assert.throws(() => patchKeyboardDefaults(`${anchor}; ${anchor}`, { compiled }), /insertion point/);
  }
});
