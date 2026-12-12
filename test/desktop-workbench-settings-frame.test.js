'use strict';

// The Settings window frame as recorded in DataGrip and IntelliJ IDEA 2026.3 (orig-dg/settings-frame-*-0238.png,
// orig-dg/settings-advanced-0237.json, orig-idea/settings-advanced-0237.json): Back, Forward and Pin Window at the top
// right of the page, Help at the bottom left, then OK, Cancel, Apply.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const open = async (product = 'datagrip') => {
  const workbench = createWorkbench(product, false, 1, []);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const all = () => descendants(dialog());
  const named = label => all().find(element => element.attributes.get('aria-label') === label);
  const page = label => all().find(element => element.className.split(' ').includes('rb-settings-page') &&
    element.textContent === label);
  const selected = () => all().find(element => element.className.split(' ').includes('rb-settings-page') &&
    element.attributes.get('aria-selected') === 'true')?.textContent;
  const key = (keyName, modifiers = {}) => {
    const event = { key: keyName, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...modifiers,
      defaultPrevented: false, propagationStopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.propagationStopped = true; } };
    dialog().listeners.get('keydown')(event);
    return event;
  };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'advanced-settings' });
  return { workbench, dialog, all, named, page, selected, key };
};

test('Settings has Back, Forward and Pin Window at the top right of the page, outside the scrolling page', async () => {
  const { all, named } = await open();
  const pane = all().find(element => element.className === 'rb-settings-content-pane');
  assert.deepEqual(pane.children.map(element => element.className), ['rb-settings-content', 'rb-settings-page-tools']);
  const tools = pane.children[1];
  assert.equal(tools.attributes.get('role'), 'toolbar');
  assert.deepEqual(tools.children.map(element => element.attributes.get('aria-label')), ['Back', 'Forward', 'Pin Window']);
  assert.equal(named('Back').disabled, true, 'nothing to go back to yet');
  assert.equal(named('Forward').disabled, true);
  assert.equal(named('Pin Window').disabled, true);
  assert.equal(named('Pin Window').attributes.get('aria-pressed'), 'true', 'pinned, as the originals open');
});

test('Back returns through the pages in the order they were shown, and Forward stays disabled', async () => {
  const { named, page, selected } = await open();
  assert.equal(selected(), 'Advanced Settings');
  page('Keymap').listeners.get('click')();
  page('Quick Lists').listeners.get('click')();
  assert.equal(selected(), 'Quick Lists');
  assert.equal(named('Back').disabled, false);
  named('Back').listeners.get('click')();
  assert.equal(selected(), 'Keymap', 'the page shown before, not the row above');
  assert.equal(named('Forward').disabled, true, 'Forward stayed disabled after Back in the originals');
  named('Back').listeners.get('click')();
  assert.equal(selected(), 'Advanced Settings');
  assert.equal(named('Back').disabled, true);
  named('Back').listeners.get('click')();
  assert.equal(selected(), 'Advanced Settings');
});

test('Ctrl+Alt+Left goes back from anywhere in Settings; Ctrl+Alt+Right does nothing', async () => {
  const { page, selected, key, named } = await open();
  page('Keymap').listeners.get('click')();
  const right = key('ArrowRight', { ctrlKey: true, altKey: true });
  assert.equal(right.defaultPrevented, true, 'kept away from the editor behind Settings');
  assert.equal(selected(), 'Keymap');
  const left = key('ArrowLeft', { ctrlKey: true, altKey: true });
  assert.equal(left.defaultPrevented, true);
  assert.equal(selected(), 'Advanced Settings');
  assert.equal(named('Back').disabled, true);
  assert.equal(key('ArrowLeft', { altKey: true }).defaultPrevented, false, 'Alt+Left alone is left to the focused control');
});

test('the Settings footer has Help at the left and OK, Cancel, Apply in that order', async () => {
  const { all, named } = await open('intellij');
  const footer = all().find(element => element.className.split(' ').includes('rb-settings-footer'));
  assert.equal(footer.children[0].attributes.get('aria-label'), 'Help');
  assert.equal(named('Help').disabled, true);
  const actions = footer.children.find(element => element.className === 'rb-clone-actions');
  assert.deepEqual(actions.children.filter(element => !element.hidden).map(element => element.textContent), ['OK', 'Cancel', 'Apply']);
});
