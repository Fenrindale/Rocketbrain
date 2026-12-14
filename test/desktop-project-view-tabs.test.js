'use strict';

// The Project header's view tabs with Group Tabs off (orig-idea/project-group-tabs-off-0285.png).

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('Group Tabs off shows the view tabs that fit and lists the rest under Show Hidden Tabs', async () => {
  const selections = [];
  const externalCommands = {
    'rocketbrain.project.getView': () => 'project',
    'rocketbrain.project.selectView': id => { selections.push(id); return id; },
  };
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands });
  await flush();
  const title = workbench.toolHeader('sidebar');
  const switcher = title.children.find(child => child.className === 'rb-project-view-switcher');
  const [, tabs, more] = switcher.children;
  assert.equal(more.className, 'rb-project-view-more');
  assert.equal(more.attributes.get('aria-label'), 'Show Hidden Tabs');
  assert.equal(more.hidden, true, 'Group Tabs on has no hidden tabs');
  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  options.click();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  menu().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0].click();
  // Tab widths as the original draws the names (orig-idea/project-group-tabs-off-0285.png: Project 61, Packages 73, Project Files 88,
  // Open Files 80, Scratches and Consoles 151).
  const widths = { Project: 61, Packages: 73, 'Project Files': 88, Production: 80, Tests: 50, Markdown: 80, 'Open Files': 80,
    'Scratches and Consoles': 151 };
  switcher.getBoundingClientRect = () => ({ left: 49, right: 319, top: 43, bottom: 84, width: 270, height: 41 });
  more.getBoundingClientRect = () => ({ width: 26, height: 24 });
  for (const tab of tabs.children) tab.getBoundingClientRect = () => ({ width: widths[tab.textContent], height: 27 });
  const shown = () => tabs.children.filter(tab => !tab.hidden).map(tab => tab.textContent);
  await workbench.commands.executeCommand('rocketbrain.desktop.projectViewChanged', 'project');
  assert.deepEqual(shown(), ['Project', 'Packages', 'Project Files']);
  assert.equal(more.hidden, false);
  const list = () => workbench.root.children.find(child => child.className.startsWith('rb-project-view-list'));
  more.click();
  assert.equal(list().className, 'rb-project-view-list rb-project-view-hidden-list');
  assert.deepEqual(list().children.map(item => [item.textContent, item.attributes.get('role'), item.attributes.has('aria-checked')]),
    [['Production', 'menuitem', false], ['Tests', 'menuitem', false], ['Markdown', 'menuitem', false], ['Open Files', 'menuitem', false],
      ['Scratches and Consoles', 'menuitem', false]]);
  list().children[4].click();
  await flush();
  assert.deepEqual(selections, ['scratches']);
  // A chosen tab past the shown run ends it (orig-idea/project-hidden-tab-chosen-0285.png).
  assert.deepEqual(shown(), ['Open Files', 'Scratches and Consoles']);
  more.click();
  assert.deepEqual(list().children.map(item => item.textContent), ['Project', 'Packages', 'Project Files', 'Production', 'Tests', 'Markdown']);
  list().children[0].click();
  await flush();
  assert.deepEqual(selections, ['scratches', 'project']);
  assert.deepEqual(shown(), ['Project', 'Packages', 'Project Files']);
  switcher.getBoundingClientRect = () => ({ width: 1000, height: 41 });
  await workbench.commands.executeCommand('rocketbrain.desktop.projectViewChanged', 'project');
  assert.equal(shown().length, 8, 'every tab shows when they all fit');
  assert.equal(more.hidden, true);
  options.click();
  menu().children.find(row => row.children[0]?.textContent === 'Group Tabs').children[0].click();
  assert.equal(more.hidden, true);
  assert.equal(tabs.hidden, true);
});
