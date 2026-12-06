'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { patchJavaDefinitionGesture, patchJavaNavigationGestureTrace } = require('../desktop/patch-workbench.cjs');

class Emitter {
  listeners = new Set();
  event = listener => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  };
  fire(value) { for (const listener of this.listeners) listener(value); }
  dispose() { this.listeners.clear(); }
}

class Disposable {
  _register(value) { return value; }
}

function loadPinnedGesture(record = () => {}) {
  const pinned = path.join(__dirname, 'fixtures/code-oss-click-link-gesture.ts');
  const source = fs.readFileSync(pinned, 'utf8').replaceAll('\r\n', '\n');
  assert.equal(createHash('sha256').update(source).digest('hex'),
    '382393020ac114bd001cb47b356751074a9ea3e19661d43ab2e237e15b2ca55a');
  const patched = patchJavaNavigationGestureTrace(patchJavaDefinitionGesture(source));
  const code = transformSync(patched, { loader: 'ts', format: 'cjs', target: 'es2022' }).code;
  const module = { exports: {} };
  const dependencies = {
    '/event.js': { Emitter },
    '/keyCodes.js': { KeyCode: { Ctrl: 1, Alt: 2, Meta: 3 } },
    '/lifecycle.js': { Disposable },
    '/platform.js': { isMacintosh: false },
    '/editorOptions.js': { EditorOption: { multiCursorModifier: 1, mouseMiddleClickAction: 2 } },
  };
  const localRequire = name => {
    const entry = Object.entries(dependencies).find(([suffix]) => name.endsWith(suffix));
    if (!entry) throw Error(`Unexpected pinned gesture dependency: ${name}`);
    return entry[1];
  };
  vm.runInNewContext('(function(require,module,exports){' + code + '\n})',
    { __rocketbrainRecordJavaNavigation: record })(
    localRequire, module, module.exports);
  return module.exports.ClickLinkGesture;
}

function editorFixture() {
  const listeners = new Map();
  let language = 'java';
  let multiCursorModifier = 'ctrlKey';
  const on = name => listener => {
    const entries = listeners.get(name) || new Set();
    entries.add(listener);
    listeners.set(name, entries);
    return { dispose: () => entries.delete(listener) };
  };
  const editor = {
    getModel: () => ({ getLanguageId: () => language }),
    getOption: option => option === 1 ? multiCursorModifier : 'openLink',
    onDidChangeConfiguration: on('configuration'),
    onMouseMove: on('mouseMove'), onMouseDown: on('mouseDown'), onMouseUp: on('mouseUp'),
    onKeyDown: on('keyDown'), onKeyUp: on('keyUp'), onMouseDrag: on('mouseDrag'),
    onDidChangeCursorSelection: on('selection'), onDidChangeModel: on('model'),
    onDidChangeModelLanguage: on('modelLanguage'), onDidChangeModelContent: on('content'),
    onDidScrollChange: on('scroll'),
  };
  const fire = (name, value) => {
    for (const listener of listeners.get(name) || []) listener(value);
  };
  return {
    editor, fire,
    setLanguage(value, event = 'modelLanguage') { language = value; fire(event, {}); },
    setModifier(value) { multiCursorModifier = value; fire('configuration', { hasChanged: () => true }); },
  };
}

function mouse(modifier) {
  return { target: { position: { lineNumber: 5 } }, event: {
    leftButton: true, middleButton: false, rightButton: false, detail: 1,
    ctrlKey: modifier === 'ctrl', altKey: modifier === 'alt', shiftKey: false, metaKey: false,
  } };
}

test('pinned Java definition gesture keeps Ctrl+click after language and editor modifier changes', () => {
  const Gesture = loadPinnedGesture();
  const fixture = editorFixture();
  const clicks = [];
  const gesture = new Gesture(fixture.editor);
  gesture.onExecute(event => clicks.push(event));
  const click = modifier => {
    const event = mouse(modifier);
    fixture.fire('mouseDown', event);
    fixture.fire('mouseUp', event);
  };

  click('ctrl');
  click('alt');
  assert.equal(clicks.length, 1, 'Java must use Ctrl even when multi cursor uses Ctrl');
  assert.equal(clicks[0].hasTriggerModifier, true);

  fixture.setLanguage('sql');
  click('ctrl');
  click('alt');
  assert.equal(clicks.length, 2, 'SQL retains the configured Alt navigation gesture');

  fixture.setLanguage('java', 'model');
  click('ctrl');
  assert.equal(clicks.length, 3, 'switching the model restores the Java gesture');

  fixture.setModifier('altKey');
  click('ctrl');
  assert.equal(clicks.length, 4, 'changing editor.multiCursorModifier cannot remove Java Ctrl+click');
});

test('renderer trace records only Java Ctrl gesture phases', () => {
  const phases = [];
  const Gesture = loadPinnedGesture(phase => phases.push(phase));
  const fixture = editorFixture();
  new Gesture(fixture.editor);
  const event = mouse('ctrl');
  fixture.fire('mouseMove', event);
  fixture.fire('mouseDown', event);
  fixture.fire('mouseUp', event);
  assert.deepEqual(phases, ['ctrl-hover', 'ctrl-down', 'ctrl-up', 'gesture-execute']);
  fixture.setLanguage('sql');
  fixture.fire('mouseMove', event);
  fixture.fire('mouseDown', event);
  fixture.fire('mouseUp', event);
  assert.equal(phases.length, 4);
});
