'use strict';

// The Refactor submenu of a file in the IntelliJ IDEA Project view: class rows for a Java class of a source folder, file rows
// for any other file (docs/desktop-04020-file-refactor-rows.md).
const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const workbench = createWorkbench('intellij'), registry = workbench.menuRegistry;
const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
const context = viewItem => ({ getValue: key => ({ view: 'rocketbrain.project', viewItem })[key] ?? workbench.contextValue(key) });
const rows = (menu, viewItem) => registry.getMenuItems(menu).filter(item => !item.when || item.when.evaluate(context(viewItem)))
  .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
// The rows of the submenu with a line between groups, as the menu draws them.
function refactor(viewItem) {
  const submenu = rows('view-item-context', viewItem).find(item => title(item) === 'Refactor').submenu, shown = [];
  let group;
  for (const item of rows(submenu, viewItem)) {
    if (group !== undefined && item.group !== group) shown.push('-');
    group = item.group;
    shown.push(title(item));
  }
  return shown;
}

test('a file that is not a class has the rows IntelliJ IDEA 2026.3 showed for a text file', () => {
  const file = ['Rename…', '-', 'Inline…', '-', 'Move File…', 'Copy File…', 'Safe Delete…', '-', 'Migrate Packages and Classes'];
  assert.deepEqual(refactor('rocketbrain.project.file'), file);
  assert.deepEqual(refactor('rocketbrain.project.file.kinds.source'), file);
  // A Java file outside a source folder is not a class of the project.
  assert.deepEqual(refactor('rocketbrain.project.file.kinds.root'), file);
});

test('a Java class of a source folder keeps the class rows', () => {
  assert.deepEqual(refactor('rocketbrain.project.file.kinds.java.source'), ['Rename…', 'Rename File…', 'Change Signature…', '-', 'Introduce Parameter Object…', '-',
    'Extract Delegate…', 'Extract Interface…', 'Extract Superclass…', 'Inline…', '-', 'Move Class…', 'Copy Class…', 'Safe Delete…', '-',
    'Pull Members Up…', 'Push Members Down…', '-', 'Type Migration…', 'Make Static…', 'Convert To Instance Method…', '-',
    'Use Interface Where Possible…', 'Replace Inheritance with Delegation…', '-', 'Encapsulate Fields…', 'Migrate Packages and Classes', '-', 'Invert Boolean…']);
});

test('Move File… and Copy File… run the move and copy of the Project view', () => {
  const submenu = rows('view-item-context', 'rocketbrain.project.file').find(item => title(item) === 'Refactor').submenu;
  const found = Object.fromEntries(rows(submenu, 'rocketbrain.project.file').filter(item => item.command).map(item => [title(item), item.command.id]));
  assert.match(found['Move File…'], /rocketbrain\.project\.moveSelected/u);
  assert.match(found['Copy File…'], /rocketbrain\.project\.copySelected/u);
});

test('Migrate Packages and Classes is off on a file, as IntelliJ IDEA 2026.3 showed it on a class and a text file', () => {
  // docs/desktop-04110-file-migrate-row.md
  for (const viewItem of ['rocketbrain.project.file', 'rocketbrain.project.file.java.source']) {
    const submenu = rows('view-item-context', viewItem).find(item => title(item) === 'Refactor').submenu;
    const row = rows(submenu, viewItem).find(item => title(item) === 'Migrate Packages and Classes');
    assert.equal(row.submenu, undefined, viewItem);
    assert.equal(row.command.precondition.evaluate({ getValue: () => true }), false, viewItem);
  }
});
