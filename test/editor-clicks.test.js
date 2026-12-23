'use strict';

// A click on a name in an editor (desktop/editor-clicks.cjs): the two pinned files of Code OSS 1.143.1 are patched as the source
// build patches them, with the Java patches on top, and then run on small stand-ins for what they import.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const clicks = require('../desktop/editor-clicks.cjs');
const { patchJavaDefinitionGesture, patchJavaNavigationGestureTrace, patchJavaNavigationActionTrace, patchJavaDefinitionFailureMessage,
  patchJavaDefinitionPreview } = require('../desktop/patch-workbench.cjs');

const pinned = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const compile = source => transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2022', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } }).code;
const load = (code, find) => { const module = { exports: {} }; vm.runInNewContext('(function(require,module,exports){' + code + '\n})', {})(find, module, module.exports); return module.exports; };
const later = () => new Promise(done => setTimeout(done, 5));

class Emitter {
  listeners = new Set();
  event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
  fire(value) { for (const listener of this.listeners) listener(value); }
  dispose() { this.listeners.clear(); }
}

/** The gesture of the build in an editor of one language; `middle` is editor.mouseMiddleClickAction. */
function gesture(language = 'sql', middle = 'default') {
  const source = patchJavaNavigationGestureTrace(patchJavaDefinitionGesture(clicks.patchClickGestureSource(pinned('code-oss-click-link-gesture.ts'))));
  const parts = { '/event.js': { Emitter }, '/keyCodes.js': { KeyCode: { Ctrl: 1, Alt: 2, Meta: 3 } }, '/lifecycle.js': { Disposable: class { _register(value) { return value; } } },
    '/platform.js': { isMacintosh: false }, '/editorOptions.js': { EditorOption: { multiCursorModifier: 1, mouseMiddleClickAction: 2 } } };
  const { ClickLinkGesture } = load(compile(source), name => Object.entries(parts).find(([end]) => name.endsWith(end))[1]);
  const listeners = new Map(), on = name => listener => { listeners.set(name, [...listeners.get(name) ?? [], listener]); return { dispose() {} }; };
  const editor = { getModel: () => ({ getLanguageId: () => language }), getOption: option => option === 1 ? 'altKey' : middle };
  for (const name of ['DidChangeConfiguration', 'MouseMove', 'MouseDown', 'MouseUp', 'KeyDown', 'KeyUp', 'MouseDrag', 'DidChangeCursorSelection', 'DidChangeModel', 'DidChangeModelLanguage',
    'DidChangeModelContent', 'DidScrollChange']) editor['on' + name] = on(name);
  const ran = []; new ClickLinkGesture(editor).onExecute(event => ran.push(event));
  /** One press and release on a line, with the keys that are held, e.g. click('middle'), click('left', 'ctrl', 'shift'). */
  const click = (button, ...held) => {
    const event = { target: { position: { lineNumber: 5 } }, event: { leftButton: button === 'left', middleButton: button === 'middle', rightButton: false, detail: 1,
      ctrlKey: held.includes('ctrl'), altKey: held.includes('alt'), shiftKey: held.includes('shift'), metaKey: false } };
    const before = ran.length; for (const name of ['MouseDown', 'MouseUp']) for (const listener of listeners.get(name)) listener(event);
    return ran.slice(before);
  };
  return click;
}

test('the middle button alone clicks as Ctrl+Click does', () => {
  for (const language of ['java', 'sql', 'typescript']) {
    const click = gesture(language), [event, ...more] = click('middle');
    assert.deepEqual(more, []); assert.deepEqual([event.isLeftClick, event.isMiddleClick, event.hasTriggerModifier, event.hasShiftModifier, event.hasSideBySideModifier], [true, false, true, false, false], language);
    // With a key it belongs to the rectangular selection of the keymaps.
    for (const held of ['alt', 'shift', 'ctrl']) assert.deepEqual(click('middle', held).filter(found => found.isLeftClick), [], `${language} ${held}`);
    assert.deepEqual(click('left'), [], 'a plain click only puts the caret');
  }
});

test('the middle button keeps what its setting says', () => {
  // Open Link: the links take the click, and no declaration is looked for.
  const [link] = gesture('java', 'openLink')('middle'); assert.deepEqual([link.isLeftClick, link.isMiddleClick, link.hasTriggerModifier], [false, true, false]);
  const [asLeft] = gesture('java', 'ctrlLeftClick')('middle', 'shift'); assert.deepEqual([asLeft.isLeftClick, asLeft.hasTriggerModifier, asLeft.hasShiftModifier], [true, true, true]);
});

test('a click says which keys were held', () => {
  for (const language of ['java', 'sql']) {
    const click = gesture(language), keys = (...held) => click('left', ...held).map(event => [event.hasTriggerModifier, event.hasShiftModifier, event.hasSideBySideModifier]);
    assert.deepEqual(keys('ctrl'), [[true, false, false]]); assert.deepEqual(keys('ctrl', 'shift'), [[true, true, false]]); assert.deepEqual(keys('ctrl', 'alt'), [[true, false, true]]);
    assert.deepEqual(keys('ctrl', 'alt', 'shift'), [[true, true, true]]); assert.deepEqual(keys('shift'), []); assert.deepEqual(keys('alt'), []);
  }
});

/**
 * The contribution of the build that answers a click. `answer` is what the workbench says to its command: true, false, or
 * nothing at all while the command is not there yet.
 */
function routes(answer) {
  const source = patchJavaNavigationActionTrace(patchJavaDefinitionFailureMessage(patchJavaDefinitionPreview(clicks.patchClickRoutesSource(pinned('code-oss-go-to-definition-at-position.ts.txt')))));
  // What the file imports besides: it can be asked for anything, built, and called for nothing.
  const anything = new Proxy(function () {}, { get: (target, name) => name === 'prototype' ? target.prototype : name === 'then' ? undefined : anything, construct: () => anything, apply: () => undefined });
  const log = { commands: [], carets: [], opened: [], failures: [] }; let execute;
  const parts = {
    '/clickLinkGesture.js': { ClickLinkGesture: class { onMouseMoveOrRelevantKeyDown() { return {}; } onCancel() { return {}; } onExecute(run) { execute = run; return {}; } } },
    '/goToCommands.js': { DefinitionAction: class { constructor(options) { this.options = options; } run() { log.opened.push(this.options); return Promise.resolve(); } } },
    '/editorBrowser.js': { MouseTargetType: { CONTENT_TEXT: 6, CONTENT_WIDGET: 9 } }, '/lifecycle.js': { DisposableStore: class { add(item) { return item; } clear() {} dispose() {} } },
    '/commands.js': { ICommandService: 'commands' }, '/errors.js': { onUnexpectedError: error => log.failures.push(error) }, '/nls.js': { localize: () => '' },
  };
  const { GotoDefinitionAtPositionEditorContribution } = load(compile(source), name => Object.entries(parts).find(([end]) => name.endsWith(end))?.[1] ?? anything);
  const commands = { executeCommand: (id, ...args) => { log.commands.push([id, ...args]); return answer === undefined ? Promise.reject(new Error('command not found')) : Promise.resolve(answer); } };
  const editor = { createDecorationsCollection: () => ({ length: 0, clear() {} }), hasModel: () => true, getModel: () => ({ getLanguageId: () => 'java' }), getOption: () => false,
    setPosition: position => log.carets.push(position.lineNumber), invokeWithinContext: run => run({ get: id => id === 'commands' ? commands : anything }) };
  new GotoDefinitionAtPositionEditorContribution(editor, {}, {}, { definitionProvider: { has: () => true } });
  /** A click of the gesture on line 7 of the text. */
  const click = async (keys = {}) => {
    execute({ target: { type: 6, position: { lineNumber: 7, column: 3 }, detail: {} }, isLeftClick: true, isNoneOrSingleMouseDown: true, hasTriggerModifier: true, hasShiftModifier: false, hasSideBySideModifier: false, ...keys });
    await later(); assert.deepEqual(log.failures, []); return log;
  };
  return click;
}

test('a click asks the workbench with its kind, and the caret stands on the name first', async () => {
  for (const [keys, kind] of [[{}, 'declaration'], [{ hasShiftModifier: true }, 'type'], [{ hasSideBySideModifier: true }, 'implementation']]) {
    const log = await routes(true)(keys);
    assert.deepEqual(log.commands, [[clicks.clickCommand, kind]]); assert.deepEqual(log.carets, [7]); assert.deepEqual(log.opened, [], 'the workbench took the click');
  }
});

test('a declaration that the workbench leaves is opened by Code OSS in the same place', async () => {
  for (const answer of [false, undefined]) {
    const log = await routes(answer)();
    assert.equal(log.opened.length, 1, String(answer)); assert.equal(log.opened[0].openToSide, false);
  }
  // A type and an implementation have no other way: before the workbench listens, the click does nothing.
  for (const keys of [{ hasShiftModifier: true }, { hasSideBySideModifier: true }]) for (const answer of [false, undefined]) assert.deepEqual((await routes(answer)(keys)).opened, []);
});

test('Alt never opens the declaration at the side, and Shift with Alt goes nowhere', async () => {
  assert.deepEqual((await routes(false)({ hasSideBySideModifier: true })).opened, []);
  const both = await routes(true)({ hasShiftModifier: true, hasSideBySideModifier: true }); assert.deepEqual([both.commands, both.carets, both.opened], [[], [], []]);
  // What the gesture of Code OSS refuses stays refused: the middle button that opens links is no left click.
  const link = await routes(true)({ isLeftClick: false }); assert.deepEqual([link.commands, link.opened], [[], []]);
});

test('the click patches refuse a file that is not the pinned one', () => {
  assert.throws(() => clicks.patchClickGestureSource('export class ClickLinkMouseEvent {}'), /Unexpected original src\/vs\/editor\/contrib\/gotoSymbol\/browser\/link\/clickLinkGesture\.ts/);
  assert.throws(() => clicks.patchClickRoutesSource(pinned('code-oss-click-link-gesture.ts')), /Unexpected original src\/vs\/editor\/contrib\/gotoSymbol\/browser\/link\/goToDefinitionAtPosition\.ts/);
  assert.throws(() => clicks.patchClickGesture('export class ClickLinkMouseEvent {}'), /missing or repeated/); assert.throws(() => clicks.patchClickRoutes('class Contribution {}'), /missing or repeated/);
  // Applied twice, an anchor would be there twice or not at all.
  const gestureText = pinned('code-oss-click-link-gesture.ts').replaceAll('\r\n', '\n'); assert.throws(() => clicks.patchClickGesture(clicks.patchClickGesture(gestureText)), /missing or repeated/);
});

test('the source build puts the clicks under the Java patches of the same two files', () => {
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /require\('\.\/editor-clicks\.cjs'\)/);
  assert.match(patcher, /fs\.writeFileSync\(javaDefinitionFile, patchJavaNavigationActionTrace\(\s*patchJavaDefinitionFailureMessage\(patchJavaDefinitionPreview\(patchClickRoutesSource\(javaDefinition\)\)\)\)\);/);
  assert.match(patcher, /fs\.writeFileSync\(javaLinkGestureFile, patchJavaNavigationGestureTrace\(patchJavaDefinitionGesture\(patchClickGestureSource\(javaLinkGesture\)\)\)\);/);
  // Both files are among those the build records as changed.
  const manifest = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'source-patch-manifest.cjs'), 'utf8'); for (const file of [clicks.gesturePath, clicks.definitionPath]) assert.ok(manifest.includes(`'${file}'`), file);
});
