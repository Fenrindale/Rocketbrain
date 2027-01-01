'use strict';

// Editor > Code Editing as recorded in DataGrip and IntelliJ IDEA 2026.3: orig-dg/settings-code-editing-0247.png with the scrolled
// shot -200-0247.png, the same files in orig-idea, and the Next Error list in orig-idea/settings-code-editing-next-error-0247.json.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { editorSettingDefaults } = require('./helpers/editor-setting-defaults');

const open = async ({ mode = 'datagrip', options = { page: 'editor-code-editing' } } = {}) => {
  const writes = [], values = new Map();
  const known = new Map([['editor.matchBrackets', 'always'], ['editor.occurrencesHighlight', 'singleFile'],
    ['rocketbrain.editor.documentationOnHover', true], ['editor.hover.delay', 500], ...editorSettingDefaults()]);
  const configurationService = {
    keys: () => ({ default: [...known.keys()] }),
    inspect: key => ({ defaultValue: known.get(key), userValue: values.get(key) }),
    async updateValue(key, value, target) { writes.push(JSON.parse(JSON.stringify([key, value, target]))); values.set(key, value); },
  };
  const workbench = createWorkbench(mode, false, 1, [], { configurationService });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', options);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const all = () => descendants(workbench.root.querySelector('.rb-settings-backdrop').children[0]);
  const control = label => all().find(element => element.attributes.get('aria-label') === label);
  const button = label => all().find(element => element.tag === 'button' && element.textContent === label);
  const name = element => element.children.find(child => child.className?.startsWith('rb-settings-field-name'))?.textContent;
  const rows = () => all().filter(element => element.className?.split(' ').includes('rb-settings-field'));
  const row = label => rows().find(element => name(element) === label);
  return { workbench, writes, all, control, button, name, rows, row, flush: () => new Promise(resolve => setImmediate(resolve)) };
};
const check = (control, checked) => { control.checked = checked; control.listeners.get('change')(); };
const suffix = row => row.children.find(child => child.className === 'rb-settings-suffix')?.textContent;

test('Editor > Code Editing has the groups and rows of the original form in each mode', async () => {
  const datagrip = await open();
  assert.deepEqual(datagrip.all().filter(element => element.className === 'rb-settings-section-heading').map(element => element.textContent),
    ['Highlight on Caret Movement', 'Quick Documentation', 'Refactorings', 'Error Highlighting', 'Editor Tooltips']);
  const rows = ['Matched brace', 'Current scope', 'Usages of element at caret', 'Show quick documentation on hover',
    'Specify refactoring options:', 'Preselect current symbol name for Rename refactoring', 'Show inline dialog for local variables',
    'Error stripe mark min height:', 'Autoreparse delay:', "The 'Next Error' action goes through:"];
  assert.deepEqual(datagrip.rows().map(datagrip.name), [...rows, 'Tooltip delay:']);
  const idea = await open({ mode: 'intellij' });
  assert.deepEqual(idea.rows().map(idea.name), [...rows, 'Suppress with @SuppressWarnings', 'Tooltip delay:']);
  assert.deepEqual([idea.control('Suppress with @SuppressWarnings').checked, idea.control('Suppress with @SuppressWarnings').disabled],
    [true, false]);
  // The tree lists Code Editing right after General, as the originals do.
  const tree = idea.all().filter(element => element.className?.split(' ').includes('rb-settings-page'))
    .map(element => element.attributes.get('aria-label')).filter(label => /^Editor > [^>]+$/.test(label));
  assert.equal(tree.indexOf('Editor > Code Editing'), tree.indexOf('Editor > General') + 1, tree.join(', '));
});

test('the rows show the editor settings and keep the recorded value where Rocketbrain has no behavior', async () => {
  const { control, row } = await open();
  const state = label => [control(label).checked, control(label).disabled];
  assert.deepEqual(state('Matched brace'), [true, false]);
  assert.deepEqual(state('Current scope'), [false, false]);
  assert.deepEqual(state('Usages of element at caret'), [true, false]);
  assert.deepEqual(state('Show quick documentation on hover'), [true, false]);
  assert.deepEqual([state('In the editor'), state('In modal dialogs')], [[true, false], [false, false]]);
  assert.deepEqual(state('Preselect current symbol name for Rename refactoring'), [true, false]);
  assert.deepEqual(state('Show inline dialog for local variables'), [true, false]);
  assert.deepEqual([control('Error stripe mark min height:').value, control('Error stripe mark min height:').disabled,
    suffix(row('Error stripe mark min height:'))], ['2', false, 'pixels']);
  assert.deepEqual([control('Autoreparse delay:').value, control('Autoreparse delay:').disabled, suffix(row('Autoreparse delay:'))],
    ['300', false, 'milliseconds']);
  // Next Error (F2) goes to the errors first until another choice is made here or in the popup of the inspection widget.
  const next = control("The 'Next Error' action goes through:");
  assert.deepEqual([next.children.map(option => option.textContent), next.value, next.disabled],
    [['The problems with the highest priority', 'All problems'], 'highest', false]);
  assert.deepEqual([control('Tooltip delay:').value, control('Tooltip delay:').disabled, suffix(row('Tooltip delay:'))],
    ['500', false, 'milliseconds']);
});

test('the editor rows stage their changes and Apply writes them', async () => {
  const { control, button, writes, flush } = await open();
  check(control('Matched brace'), false);
  check(control('Usages of element at caret'), false);
  check(control('Show quick documentation on hover'), false);
  const delay = control('Tooltip delay:'); delay.value = '800'; delay.listeners.get('input')();
  assert.deepEqual(writes, []);
  button('Apply').click(); await flush();
  assert.deepEqual(writes.sort(), [['editor.hover.delay', 800, 2], ['editor.matchBrackets', 'never', 2],
    ['editor.occurrencesHighlight', 'off', 2], ['rocketbrain.editor.documentationOnHover', false, 2]]);
});

test('opening Settings at a Code Editing setting focuses its row', async () => {
  const { workbench, control } = await open({ options: { page: 'editor-code-editing', settingKey: 'editor.hover.delay' } });
  assert.equal(workbench.root.ownerDocument.activeElement, control('Tooltip delay:'));
});

test('the value boxes are 50 px wide and the Next Error list 258 px, each after its own name', async () => {
  const { control } = await open();
  assert.deepEqual(['Error stripe mark min height:', 'Autoreparse delay:', "The 'Next Error' action goes through:", 'Tooltip delay:']
    .map(label => [control(label).style.width, control(label).parentElement.parentElement.className === 'rb-settings-aligned']),
  [['50px', false], ['50px', false], ['258px', false], ['50px', false]]);
});

test('the rows for scopes, refactorings and marks write settings, and Next Error keeps the choice of its popup', async () => {
  const { workbench, control, button, writes, flush } = await open({ mode: 'intellij' }), type = (label, value) => { const box = control(label); box.value = value; (box.listeners.get('input') ?? box.listeners.get('change'))(); };
  check(control('Current scope'), true); check(control('In modal dialogs'), true); check(control('Preselect current symbol name for Rename refactoring'), false); check(control('Show inline dialog for local variables'), false);
  type('Error stripe mark min height:', '6'); type('Autoreparse delay:', '900'); check(control('Suppress with @SuppressWarnings'), false); const next = control("The 'Next Error' action goes through:"); next.value = 'all'; next.listeners.get('change')();
  button('Apply').click(); await flush();
  assert.deepEqual(writes.sort(), [['rocketbrain.editor.autoreparseDelay', 900, 2], ['rocketbrain.editor.currentScope', true, 2], ['rocketbrain.editor.errorStripeMarkHeight', 6, 2], ['rocketbrain.editor.inlineDialogForLocals', false, 2],
    ['rocketbrain.editor.preselectRename', false, 2], ['rocketbrain.editor.refactoringOptions', 'dialog', 2], ['rocketbrain.java.suppressWithAnnotation', false, 2]]);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'editor-code-editing' }); assert.equal(control("The 'Next Error' action goes through:").value, 'all');
});
