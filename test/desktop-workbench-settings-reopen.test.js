'use strict';

// Settings opens at the page shown last, also after a restart, and its title names the open project, as in DataGrip
// and IntelliJ IDEA (orig-dg/settings-revert-before-0239.json: "Settings – grid-observe").

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const dialogOf = workbench => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
const title = workbench => descendants(dialogOf(workbench)).find(element => element.className === 'rb-clone-title')?.textContent;
const selected = workbench => descendants(dialogOf(workbench)).find(element =>
  element.className.split(' ').includes('rb-settings-page') && element.attributes.get('aria-selected') === 'true')?.textContent;
const pageItem = (workbench, label) => descendants(dialogOf(workbench)).find(element =>
  element.className.split(' ').includes('rb-settings-page') && element.textContent === label);
const cancel = workbench => descendants(dialogOf(workbench)).find(element => element.tag === 'button' && element.textContent === 'Cancel');

test('Settings opens at the page shown last, after closing and after a restart', async () => {
  const profileStorage = new Map();
  const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage });
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog');
  const first = selected(workbench);
  assert.ok(first, 'a page is selected');
  pageItem(workbench, 'Keymap').click();
  assert.equal(selected(workbench), 'Keymap');
  cancel(workbench).click();
  assert.equal(dialogOf(workbench), undefined);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog');
  assert.equal(selected(workbench), 'Keymap', 'Cancel keeps the page shown last');
  cancel(workbench).click();

  const restarted = createWorkbench('datagrip', false, 1, [], { profileStorage });
  await restarted.commands.executeCommand('rocketbrain.desktop.settingsDialog');
  assert.equal(selected(restarted), 'Keymap', 'the page is kept after a restart');
  cancel(restarted).click();
  // A page asked for by name still wins.
  await restarted.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'quick-lists' });
  assert.equal(selected(restarted), 'Quick Lists');
});

test('the Settings title names the open project', async () => {
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const withProject = createWorkbench('datagrip', false, 1, [], { workspaceFolders: [folder] });
  await withProject.commands.executeCommand('rocketbrain.desktop.settingsDialog');
  assert.equal(title(withProject), 'Settings – demo');
  assert.equal(dialogOf(withProject).attributes.get('aria-label'), 'Settings');

  // DataGrip names its project "default" when no folder is open.
  const database = createWorkbench('datagrip', false, 1, []);
  await database.commands.executeCommand('rocketbrain.desktop.settingsDialog');
  assert.equal(title(database), 'Settings – default');

  // Without a project, as on the IntelliJ IDEA Welcome screen, the title is only "Settings".
  const home = createWorkbench('intellij', false, 0, []);
  await home.commands.executeCommand('rocketbrain.desktop.settingsDialog');
  assert.equal(title(home), 'Settings');
});
