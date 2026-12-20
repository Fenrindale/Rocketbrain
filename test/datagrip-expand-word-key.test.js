'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');

// The DataGrip 2026.3 keymap has Cyclic Expand Word on Alt+/ and its backward twin on Alt+Shift+/, and Alt+/ expanded "la" to a
// word of the same console there (docs/desktop-04320-cyclic-expand-word-datagrip.md).
test('Cyclic Expand Word keys reach a writable editor in IntelliJ IDEA and in DataGrip mode', () => {
  for (const [key, command] of [['alt+/', 'rocketbrain.desktop.expandWord'], ['alt+shift+/', 'rocketbrain.desktop.expandWordBackward']]) {
    const rows = newBindings.filter(row => row[0] === key && row[1] === command);
    assert.equal(rows.length, 1);
    assert.match(rows[0][2], /\(rocketbrain\.workspaceMode == intellij \|\| rocketbrain\.workspaceMode == datagrip\)$/);
    assert.match(rows[0][2], /editorTextFocus.*!editorReadonly/);
  }
});
