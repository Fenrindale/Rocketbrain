'use strict';

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('Code Folding stages the arrows and import folding until Apply, with the originals\' groups in both modes', async () => {
  // orig-idea/settings-code-folding-0252.json, orig-dg/settings-code-folding-0253.json, -off-0253.json: clearing the arrows box
  // disables Show bottom arrows and leaves the list usable. Imports is checked as in the originals (a workbench default).
  const defaults = new Map([
    ['editor.showFoldingControls', 'mouseover'],
    ['editor.foldingImportsByDefault', true],
    ['rocketbrain.editor.folding.jsonKeyCount', true],
    ['rocketbrain.editor.folding.jsonFirstKey', false],
    ['rocketbrain.editor.folding.numericUnderscores', false],
    ['rocketbrain.editor.folding.xmlTags', false],
    ['rocketbrain.editor.folding.xmlEntities', true],
    // The rows the extension reads when a Java file opens, with the marks of the original (package.json).
    ...Object.entries(require('../src/java/default-folds').DEFAULT_FOLDS).filter(([kind]) => kind !== 'imports').map(([kind, value]) => [`rocketbrain.editor.folding.${kind}`, value]),
  ]);
  const user = new Map(), writes = [];
  const configurationService = {
    keys: () => ({ default: [...defaults.keys()] }),
    inspect: key => ({ defaultValue: defaults.get(key), userValue: user.get(key) }),
    async updateValue(key, value, target) { writes.push([key, value, target]); user.set(key, value); },
  };
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = host => host.root.querySelector('.rb-settings-backdrop')?.children[0];
  const find = (host, predicate) => descendants(dialog(host)).find(predicate);
  const button = (host, label) => find(host, element => element.tag === 'button' && element.textContent === label);
  const field = (host, label) => find(host, element => element.attributes.get('aria-label') === label);
  const headings = host => descendants(dialog(host)).filter(element => element.className.includes('rb-settings-section-heading'))
    .map(element => element.textContent);
  const change = (host, label, value) => {
    const control = field(host, label);
    if (typeof value === 'boolean') control.checked = value; else control.value = value;
    control.listeners.get('change')();
  };
  const workbench = createWorkbench('datagrip', false, 1, [], { configurationService });

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  assert.equal(button(workbench, 'Code Folding').attributes.get('aria-label'), 'Editor > General > Code Folding');
  assert.ok(find(workbench, element => element.textContent === 'Editor › General › Code Folding'));
  assert.equal(field(workbench, 'Settings scope'), undefined);
  assert.deepEqual(headings(workbench), ['General', 'JSON', 'Markdown', 'SQL', 'XML', 'YAML']);
  assert.equal(field(workbench, 'Show code folding arrows').checked, true);
  assert.equal(field(workbench, 'Show code folding arrows mode').value, 'mouseover');
  assert.deepEqual(Array.from(field(workbench, 'Show code folding arrows mode').children, option => option.textContent),
    ['Always', 'On mouse hover']);
  assert.equal(field(workbench, 'Imports').checked, true);
  assert.equal(field(workbench, 'Imports').disabled, false);
  // Rows without Rocketbrain behavior keep the recorded marks and are disabled.
  for (const [label, checked] of [['Show bottom arrows', false], ['File header', true], ['Documentation comments', false],
    ['Collapse table of contents', true],
    ['Data URIs', true],
    ['Limit folded keys and values to', true]]) {
    assert.equal(field(workbench, label).checked, checked, label);
    assert.equal(field(workbench, label).disabled, true, label);
  }
  assert.equal(field(workbench, 'Folded key and value length').value, '20');
  assert.equal(field(workbench, 'One-line methods'), undefined, 'DataGrip has no Java group');
  change(workbench, 'Show code folding arrows mode', 'always');
  change(workbench, 'Imports', false);
  for (const label of ['Show key count in folded JSON', 'XML entities']) {
    assert.equal(field(workbench, label).disabled, false);
    assert.equal(field(workbench, label).checked, true);
    change(workbench, label, false);
  }
  const newLabels = ['Show the first key in folded JSON', 'Put underscores inside numeric literals (6-digit or longer)', 'XML tags'];
  for (const label of newLabels) {
    assert.equal(field(workbench, label).disabled, false);
    assert.equal(field(workbench, label).checked, false);
    change(workbench, label, true);
  }
  button(workbench, 'Cancel').click();
  assert.deepEqual(writes, []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  change(workbench, 'Show code folding arrows', false);
  assert.equal(field(workbench, 'Show code folding arrows mode').disabled, false);
  assert.equal(find(workbench, element => element.attributes.get('aria-label') === 'Show bottom arrows').disabled, true);
  // Changed back, nothing is left to apply.
  change(workbench, 'Show code folding arrows', true);
  assert.equal(button(workbench, 'Apply').disabled, true);
  change(workbench, 'Show code folding arrows', false);
  button(workbench, 'Apply').click(); await flush();
  assert.deepEqual(writes, [['editor.showFoldingControls', 'never', 2]]);
  assert.equal(field(workbench, 'Show code folding arrows').checked, false);
  // While the box is clear the list shows the value checking it gives.
  assert.equal(field(workbench, 'Show code folding arrows mode').value, 'mouseover');
  change(workbench, 'Show code folding arrows', true);
  change(workbench, 'Show code folding arrows mode', 'always');
  change(workbench, 'Imports', false);
  button(workbench, 'OK').click(); await flush();
  assert.deepEqual(writes.slice(1), [
    ['editor.showFoldingControls', 'always', 2],
    ['editor.foldingImportsByDefault', false, 2],
  ]);
  assert.equal(dialog(workbench), undefined);

  const reopened = createWorkbench('datagrip', false, 1, [], { configurationService });
  await reopened.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  assert.equal(field(reopened, 'Show code folding arrows').checked, true);
  assert.equal(field(reopened, 'Show code folding arrows mode').value, 'always');
  assert.equal(field(reopened, 'Imports').checked, false);
  for (const label of ['Show key count in folded JSON', 'XML entities']) {
    assert.equal(field(reopened, label).checked, true);
    change(reopened, label, false);
  }
  button(reopened, 'Apply').click(); await flush();
  assert.deepEqual(writes.slice(-2), [['rocketbrain.editor.folding.jsonKeyCount', false, 2], ['rocketbrain.editor.folding.xmlEntities', false, 2]]);
  for (const label of newLabels) change(reopened, label, true);
  button(reopened, 'Apply').click(); await flush();
  assert.deepEqual(writes.slice(-3), ['jsonFirstKey', 'numericUnderscores', 'xmlTags'].map(key => [`rocketbrain.editor.folding.${key}`, true, 2]));
  button(reopened, 'Cancel').click();

  // IntelliJ IDEA has the page too, with its Java and JavaScript groups and without the SQL group.
  const java = createWorkbench('intellij', false, 1, [], { configurationService });
  await java.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-folding' });
  assert.equal(button(java, 'Code Folding')?.attributes.get('aria-label'), 'Editor > General > Code Folding');
  assert.deepEqual(headings(java), ['General', 'Java', 'JavaScript', 'JSON', 'Markdown', 'XML', 'YAML']);
  for (const label of ['Show key count in folded JSON', 'XML entities']) {
    assert.equal(field(java, label).disabled, false);
    assert.equal(field(java, label).checked, false);
  }
  for (const label of ['XML tags', 'Show the first key in folded JSON']) assert.equal(field(java, label).checked, true);
  const closures = '"Closures" (anonymous classes implementing one method, before Java 8)';
  for (const [label, checked] of [["Replace 'var' with inferred type", false], ['I18n strings', true], ['XML literals', false]]) {
    assert.equal(field(java, label).checked, checked, label);
    assert.equal(field(java, label).disabled, true, label);
  }
  // What is folded when a Java file opens can be chosen (desktop/workbench/rocketbrainCodeFolds.ts).
  for (const [label, checked] of [['File header', true], ['Annotations', false], ['Documentation comments', false], ['Method bodies', false], ['Custom folding regions', false], ['One-line methods', true], ['Inner classes', false],
    ['Simple property accessors', false], [closures, true], ['Anonymous classes', false], ['Generic constructor and method parameters', true], ['@SuppressWarnings', true], ['End of line comments sequence', false], ['Multiline comments', false]]) {
    assert.equal(field(java, label).checked, checked, label);
    assert.equal(field(java, label).disabled, false, label);
  }
  writes.length = 0;
  change(java, 'One-line methods', false);
  change(java, 'Simple property accessors', true);
  change(java, closures, false);
  change(java, 'Documentation comments', true);
  button(java, 'Apply').click(); await flush();
  assert.deepEqual(writes.sort(), [['rocketbrain.editor.folding.closures', false, 2], ['rocketbrain.editor.folding.documentationComments', true, 2],
    ['rocketbrain.editor.folding.oneLineMethods', false, 2], ['rocketbrain.editor.folding.propertyAccessors', true, 2]]);
  writes.length = 0;
  change(java, 'File header', false);
  change(java, 'Annotations', true);
  button(java, 'Apply').click(); await flush();
  assert.deepEqual(writes.sort(), [['rocketbrain.editor.folding.annotations', true, 2], ['rocketbrain.editor.folding.fileHeader', false, 2]]);
  assert.equal(field(java, 'Put underscores inside numeric literals (6-digit or longer)'), undefined);
});
