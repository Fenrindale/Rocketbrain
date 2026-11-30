'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { createCtrlCaretGesture, patchMouseController } = require('../desktop/editor-input.cjs');

test('the held second Ctrl advances or reverses clone caret without claiming ordinary Ctrl+arrows', () => {
  const gesture = createCtrlCaretGesture();
  const target = {};
  const event = (key, timeStamp, options = {}) => ({ key, timeStamp, target, ctrlKey: key === 'Control', ...options });
  const tap = time => {
    assert.equal(gesture.keydown(event('Control', time)), false);
    gesture.keyup(event('Control', time + 20));
  };
  tap(0);
  assert.equal(gesture.keydown(event('Control', 75)), false);
  assert.equal(gesture.keydown(event('ArrowUp', 100, { ctrlKey: true })), true);
  assert.equal(gesture.keydown(event('ArrowDown', 110, { ctrlKey: true })), true);
  gesture.keyup(event('Control', 120));
  assert.equal(gesture.keydown(event('Control', 175)), false);
  assert.equal(gesture.keydown(event('ArrowDown', 185, { ctrlKey: true })), false);
  gesture.keyup(event('Control', 190));

  tap(250);
  assert.equal(gesture.keydown(event('Control', 680)), false);
  assert.equal(gesture.keydown(event('ArrowUp', 700, { ctrlKey: true })), false);
  gesture.keyup(event('Control', 720));

  tap(800);
  assert.equal(gesture.keydown(event('Control', 900)), false);
  assert.equal(gesture.keydown(event('ArrowUp', 920, { ctrlKey: true, target: {} })), false);
  tap(950);
  assert.equal(gesture.keydown(event('Control', 980)), false);
  assert.equal(gesture.keydown(event('ArrowUp', 990, { ctrlKey: true, isComposing: true })), false);
});

test('mouse routing preserves a previous rectangle and uses ordinary handling for column gestures outside Windows', () => {
  const sample = '(class {dispatchMouse(o){let e=this.configuration.options,unused=null;this.fallback(e)}})';
  const win = {};
  const start = { modelState: { selection: { isEmpty: () => false } } };
  const latest = { modelState: { selection: { isEmpty: () => false } } };
  const events = [];
  const constructor = runInNewContext(patchMouseController(sample, true), { navigator: { platform: 'Win32' } });
  const view = new constructor();
  let states = [start];
  const column = {};
  const mouse = (flags, rocketbrainGestureStart = true) => view.dispatchMouse({
    altKey: true, leftButton: true, position: win, mouseColumn: 8, rocketbrainGestureStart, ...flags
  });
  view.configuration = { options: {} };
  view.fallback = () => events.push(['fallback']);
  view._createCursor = position => events.push(['cursor', position]);
  view._lastCursorMoveToSelect = position => events.push(['extend-cursor', position]);
  view._columnSelect = (position, col, extend) => {
    events.push(['column', position, col, extend]);
    states = [latest];
  };
  view.viewModel = {
    getCursorStates: () => states,
    getCursorColumnSelectData: () => column,
    setCursorStates(origin, reason, replacements) {
      assert.equal(origin, 'mouse');
      assert.equal(reason, 3);
      states = replacements;
    },
    setCursorColumnSelectData(value) { assert.equal(value, column); }
  };
  mouse({ shiftKey: true });
  mouse({ shiftKey: true }, false);
  assert.deepEqual(events.splice(0), [['cursor', win], ['extend-cursor', win]]);
  mouse({ leftButton: false, middleButton: true, shiftKey: true });
  assert.deepEqual(events.splice(0), [['column', win, 8, true]]);
  states = [start];
  mouse({ ctrlKey: true, shiftKey: true });
  mouse({ ctrlKey: true, shiftKey: true }, false);
  assert.deepEqual(events.splice(0), [['column', win, 8, false], ['column', win, 8, true]]);
  assert.equal(states.length, 2);
  assert.equal(states[0], latest);
  assert.equal(states[1], start);
  mouse({ altKey: false });
  assert.deepEqual(events.splice(0), [['fallback']]);
  const Other = runInNewContext(patchMouseController(sample, true),
    { navigator: { platform: 'MacIntel' } });
  const other = new Other();
  other.configuration = { options: {} };
  other.fallback = () => events.push(['fallback']);
  other.dispatchMouse({ altKey: true, leftButton: true, rocketbrainGestureStart: true });
  assert.deepEqual(events, [['fallback']]);
});
