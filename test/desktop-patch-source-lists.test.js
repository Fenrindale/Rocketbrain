'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { patchListContextMenu, patchInitialPersistentHover, patchSourceLists } = require('../desktop/patch-workbench.cjs');

test('list context menus keep Shift+F10 and let chords with other modifiers reach the IDE', () => {
  for (const compiled of [false, true]) {
    const sample = compiled
      ? '.filter(r=>o=r.keyCode===58||r.shiftKey&&r.keyCode===68).filter(r=>r.keyCode===58||r.shiftKey&&r.keyCode===68)'
      : '.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))' +
        '.filter(e => e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))';
    const result = patchListContextMenu(sample, compiled);
    assert.equal([...result.matchAll(/!\w+\.ctrlKey\s*&&\s*!\w+\.altKey\s*&&\s*!\w+\.metaKey/g)].length, 2);
    assert.throws(() => patchListContextMenu(result, compiled), /insertion point/);
  }
});

test('only the Java intention action list opens its hover on initial focus', () => {
  const source = 'private _focusCheckedOrFirst(): void {\n\t\tconst suppressHover = this._suppressHover;\n\t\tthis._suppressHover = true;';
  const compiled = '_focusCheckedOrFirst(){let e=this._suppressHover;this._suppressHover=!0;try{let t=this._initialFocusItemId;';
  for (const [sample, minified] of [[source, false], [compiled, true]]) {
    const patched = patchInitialPersistentHover(sample, minified);
    assert.match(patched, /persistentHover.*className.*rb-intention-actions/);
    assert.throws(() => patchInitialPersistentHover(patched, minified), /insertion point/);
  }
});

test('source patch keeps list context keys and ActionList initial hover in their own files', () => {
  const listSource = '.filter(e => didJustPressContextMenuKey = e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))' +
    '.filter(e => e.keyCode === KeyCode.ContextMenu || (e.shiftKey && e.keyCode === KeyCode.F10))';
  const actionListSource = 'private _focusCheckedOrFirst(): void {\n\t\tconst suppressHover = this._suppressHover;\n\t\tthis._suppressHover = true;';
  const { listPatched, actionListPatched } = patchSourceLists(listSource, actionListSource);
  assert.match(listPatched, /!e\.ctrlKey && !e\.altKey && !e\.metaKey/);
  assert.doesNotMatch(listPatched, /rb-intention-actions/);
  assert.match(actionListPatched, /rb-intention-actions/);
  assert.doesNotMatch(actionListPatched, /KeyCode\.F10/);
});
