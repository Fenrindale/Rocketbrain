'use strict';

// The Git Branch widget of IntelliJ IDEA's status bar (docs/desktop-04330-git-branch-widget.md).
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const entryId = 'rocketbrain.gitBranch';

test('the Git Branch widget is off at first and names the branch of the toolbar button in IntelliJ IDEA mode', async () => {
  let branch = { label: 'main', available: true, ahead: 3 };
  const ownStatusbarEntries = new Map(), hiddenStatusbarEntries = new Set();
  const workbench = createWorkbench('intellij', false, 1, [], { ownStatusbarEntries, hiddenStatusbarEntries,
    externalCommands: { 'rocketbrain.desktop.gitBranch': () => branch } });
  const refresh = async () => { await workbench.commands.executeCommand('rocketbrain.desktop.refreshGitHeader'); await flush(); await flush(); };
  const entry = () => ownStatusbarEntries.get(entryId)?.entry;
  await flush(); await refresh();
  assert.deepEqual({ ...entry() }, { name: 'Git Branch', text: '$(git-branch) main', ariaLabel: 'Git Branch: main',
    tooltip: 'Git Branch: main\n3 outgoing commits', command: 'rocketbrain.desktop.statusWidget.gitBranch' });
  assert.equal(hiddenStatusbarEntries.has(entryId), true, 'the widget is off until it is chosen');
  // Once chosen it stays: the first-time switch-off runs once.
  workbench.statusbarService.updateEntryVisibility(entryId, true);
  await refresh();
  assert.equal(hiddenStatusbarEntries.has(entryId), false);
  // A branch name is shown as it is, also with what would read as an icon.
  branch = { label: 'fix$(bug)', available: true };
  await refresh();
  assert.equal(entry().text, '$(git-branch) fix\\$(bug)');
  assert.equal(entry().ariaLabel, 'Git Branch: fix$(bug)');
  // Without a repository the widget is away.
  branch = { available: false };
  await refresh();
  assert.equal(entry(), undefined);
  workbench.dispose();
});

test('DataGrip mode has the Git Branch widget too', async () => {
  const ownStatusbarEntries = new Map(), hiddenStatusbarEntries = new Set();
  const workbench = createWorkbench('datagrip', false, 1, [], { ownStatusbarEntries,
    hiddenStatusbarEntries, externalCommands: { 'rocketbrain.desktop.gitBranch': () => ({ label: 'main', available: true }) } });
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.refreshGitHeader'); await flush(); await flush();
  assert.equal(ownStatusbarEntries.get(entryId)?.entry.text, '$(git-branch) main');
  assert.equal(hiddenStatusbarEntries.has(entryId), true, 'the widget is off until it is chosen');
  workbench.dispose();
});

test('the widget stands after Indentation and JSON Schema and before Read-Only Attribute', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainWorkbench.css'), 'utf8');
  const order = id => Number(new RegExp(`\\[id="${id.replace(/\./g, '\\.')}"\\] \\{ order: (-?\\d+);`).exec(css)?.[1]);
  const ids = ['status.editor.indentation', 'rocketbrain-local.rocketbrain.jsonSchema', entryId, 'rocketbrain-local.rocketbrain.readOnlyAttribute',
    'status.notifications', 'rocketbrain.memoryIndicator'];
  // Code OSS lays the right side out in reverse, so the order falls from left to right.
  assert.deepEqual(ids.map(order), [-6, -7, -8, -9, -10, -11]);
});
