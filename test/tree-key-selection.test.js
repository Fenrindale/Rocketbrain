'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { anchor, patchTreeKeys } = require('../desktop/tree-key-selection.cjs');

// Runs the added lines with a tree and a container that stand in for the ones of Code OSS.
function made() {
  const code = patchTreeKeys(`BEFORE\n${anchor}`).split('\n').slice(1, -1).join('\n').replace(': KeyboardEvent | undefined', '').replaceAll('treeContainer!', 'treeContainer');
  const listeners = {}, selections = []; let focus;
  const view = { treeContainer: {}, treeDisposables: { add() {} }, tree: { onDidChangeFocus(run) { focus = run; }, setSelection(rows) { selections.push(rows); } } };
  new Function('DOM', code).call(view, { addDisposableListener(_node, name, run, capture) { assert.equal(capture, true); listeners[name] = run; } });
  return { selections, focus: (...elements) => focus({ elements }), key: (key, more = {}) => listeners.keydown({ key, ...more }), press: () => listeners.mousedown() };
}

test('the arrow keys and a typed name select the row they go to', () => {
  const tree = made();
  tree.focus('start'); assert.deepEqual(tree.selections, [], 'what the program does stays as it is');
  tree.key('ArrowDown'); tree.focus('a'); tree.key('c'); tree.focus('calc'); tree.key('C', { shiftKey: true }); tree.focus('Calc');
  assert.deepEqual(tree.selections, [['a'], ['calc'], ['Calc']]);
});

test('Shift and Ctrl with an arrow key and the mouse keep their own selection', () => {
  const tree = made();
  tree.key('ArrowDown', { shiftKey: true }); tree.focus('a'); tree.key('ArrowDown', { ctrlKey: true }); tree.focus('b');
  tree.key('ArrowDown'); tree.focus(); tree.press(); tree.focus('c');
  assert.deepEqual(tree.selections, []);
});

test('the source build applies the patch last, and refuses another source', () => {
  assert.throws(() => patchTreeKeys('x'), /not unique/u); assert.throws(() => patchTreeKeys(anchor + anchor), /not unique/u);
  const patcher = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'patch-workbench.cjs'), 'utf8');
  assert.match(patcher, /patchTreeKeys\(patchTreeRows\(patchSchemaCountAction\(schemaCountAction\)\)\)/u);
});
