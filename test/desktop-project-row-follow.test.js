'use strict';

// Project › Options › Behavior › Open Files with Single Click in the workbench: which clicks and keys reach the Project view.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('with Open Files with Single Click a plain click or an arrow key on a Project row is passed on', async () => {
  let followed = 0;
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: { 'rocketbrain.project.followRow': () => { followed++; } } });
  await flush();
  // The same listener hears clicks and released keys; the test calls it with both.
  const listener = workbench.root.listeners.get('keyup');
  const on = (...parts) => ({ closest: selector => parts.some(part => selector.includes(part)) ? {} : null, querySelector: selector => parts.some(part => selector.includes(part)) ? {} : null });
  const row = on('data-rocketbrain-item'), twistie = on('data-rocketbrain-item', 'monaco-tl-twistie'), elsewhere = on();
  const events = [
    [{ button: 0, detail: 1, target: row }, 1], [{ button: 0, detail: 2, target: row }, 0], [{ button: 2, detail: 1, target: row }, 0],
    [{ button: 0, detail: 1, ctrlKey: true, target: row }, 0], [{ button: 0, detail: 1, target: twistie }, 0], [{ button: 0, detail: 1, target: elsewhere }, 0],
    [{ key: 'ArrowDown', target: row }, 1], [{ key: 'End', target: row }, 1], [{ key: 'a', target: row }, 0], [{ key: 'ArrowDown', target: elsewhere }, 0],
  ];
  for (const [event] of events) listener(event);
  await flush(); assert.equal(followed, 0, 'nothing is passed on while the option is off');
  workbench.updateContext('rocketbrain.project.openSingleClick', true);
  for (const [event, expected] of events) {
    followed = 0; listener(event); await flush();
    assert.equal(followed, expected, JSON.stringify({ ...event, target: undefined }));
  }
});
