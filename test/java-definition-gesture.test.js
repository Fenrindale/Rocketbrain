'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { patchJavaDefinitionGesture } = require('../desktop/patch-workbench.cjs');

// Exercise the pinned link-gesture constructor and both of its option refresh
// paths. The source patch verifies the complete upstream file by SHA-256.
const source = `class Gesture {
  constructor(editor) {
    this._editor = editor;
    this._opts = createOptions(this._editor.getOption(EditorOption.multiCursorModifier), this._editor.getOption(EditorOption.mouseMiddleClickAction));
    this._register(this._editor.onDidChangeConfiguration((e) => {
      if (e.hasChanged(EditorOption.multiCursorModifier) || e.hasChanged(EditorOption.mouseMiddleClickAction)) {
        const newOpts = createOptions(this._editor.getOption(EditorOption.multiCursorModifier), this._editor.getOption(EditorOption.mouseMiddleClickAction));
        if (this._opts.equals(newOpts)) return;
        this._opts = newOpts;
      }
    }));
    this._register(this._editor.onDidChangeModel((e) => this._resetHandler()));
  }
  _register(value) { return value; }
  _resetHandler() {}
}
return Gesture;`;

function makeGesture(language, modifier, isMacintosh = false) {
  const editor = {
    language, modifier,
    getModel() { return { getLanguageId: () => this.language }; },
    getOption(key) { return key === 'multiCursorModifier' ? this.modifier : 'default'; },
    onDidChangeConfiguration(callback) { this.changeConfiguration = callback; },
    onDidChangeModel(callback) { this.changeModel = callback; },
    onDidChangeModelLanguage(callback) { this.changeModelLanguage = callback; },
  };
  const createOptions = value => ({ modifier: value, equals(other) { return this.modifier === other.modifier; } });
  const patched = patchJavaDefinitionGesture(source);
  const Gesture = new Function('platform', 'EditorOption', 'createOptions', patched)(
    { isMacintosh }, { multiCursorModifier: 'multiCursorModifier', mouseMiddleClickAction: 'mouseMiddleClickAction' },
    createOptions);
  return { editor, gesture: new Gesture(editor), patched };
}

test('Java Ctrl+click keeps the Windows definition modifier after user setting and model changes', () => {
  const { editor, gesture, patched } = makeGesture('java', 'ctrlKey');
  assert.equal(gesture._opts.modifier, 'altKey', 'Code OSS maps altKey multi-cursor to Ctrl+click definition');
  editor.modifier = 'altKey';
  editor.changeConfiguration({ hasChanged: () => true });
  assert.equal(gesture._opts.modifier, 'altKey');
  editor.modifier = 'ctrlKey';
  editor.changeConfiguration({ hasChanged: () => true });
  assert.equal(gesture._opts.modifier, 'altKey');
  editor.language = 'sql';
  editor.changeModel({});
  assert.equal(gesture._opts.modifier, 'ctrlKey', 'a reused SQL editor keeps its own modifier');
  editor.language = 'java';
  editor.changeModel({});
  assert.equal(gesture._opts.modifier, 'altKey', 'a reused Java editor restores Ctrl+click');
  editor.language = 'sql';
  editor.changeModelLanguage({});
  assert.equal(gesture._opts.modifier, 'ctrlKey', 'changing language on the same model restores SQL input');
  editor.language = 'java';
  editor.changeModelLanguage({});
  assert.equal(gesture._opts.modifier, 'altKey', 'changing language on the same model restores Java Ctrl+click');
  assert.throws(() => patchJavaDefinitionGesture(patched), /insertion point/);
});

test('SQL, other languages, and macOS retain the configured link gesture', () => {
  for (const language of ['sql', 'plaintext']) {
    const { gesture } = makeGesture(language, 'ctrlKey');
    assert.equal(gesture._opts.modifier, 'ctrlKey');
  }
  const { gesture } = makeGesture('java', 'ctrlKey', true);
  assert.equal(gesture._opts.modifier, 'ctrlKey');
});

test('compiled pinned gesture patch changes only the model-sensitive option reads', () => {
  const fragment = 'this._opts=CJo(this._editor.getOption(86),this._editor.getOption(87));' +
    'let n=CJo(this._editor.getOption(86),this._editor.getOption(87));' +
    'this._register(this._editor.onDidChangeModel(i=>this._resetHandler()))';
  const patched = patchJavaDefinitionGesture(fragment, true);
  const callback = new Function('vt', 'CJo', patched + ';return this._opts.modifier;');
  const editor = { language: 'java', modifier: 'ctrlKey',
    getModel() { return { getLanguageId: () => this.language }; },
    getOption(key) { return key === 86 ? this.modifier : 'default'; },
    onDidChangeModel(handler) { this.changeModel = handler; },
    onDidChangeModelLanguage(handler) { this.changeModelLanguage = handler; } };
  const host = { _editor: editor, _register(value) { return value; }, _resetHandler() {} };
  assert.equal(callback.call(host, false, value => ({ modifier: value })), 'altKey');
  editor.language = 'sql';
  editor.changeModel({});
  assert.equal(host._opts.modifier, 'ctrlKey');
  editor.language = 'java';
  editor.changeModelLanguage({});
  assert.equal(host._opts.modifier, 'altKey');
  assert.throws(() => patchJavaDefinitionGesture(patched, true), /insertion point/);
});
