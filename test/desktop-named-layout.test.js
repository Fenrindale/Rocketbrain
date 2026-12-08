'use strict';

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench, layoutDialog } = require('./support/desktop-workbench-harness.js');

test('a named Java layout reopens Project and Run in their saved view modes', async () => {
  const workbench = createWorkbench('intellij', false, 1, [], { externalCommands: {
    'rocketbrain.java.runTool.snapshot': () => ({ revision: 1, sessions: [] }),
  } });
  await flush();
  const chooseMode = (slot, index) => {
    workbench.toolHeader(slot).children.find(child =>
      child.className.includes('rb-tool-header-options')).click();
    workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
      .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[index].click();
  };
  chooseMode('sidebar', 3);
  await flush();
  workbench.button('Run').click();
  await flush();
  chooseMode('panel', 4);
  await flush();
  assert.equal(workbench.auxiliaryWindows.length, 2);

  const pending = workbench.commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  layoutDialog(workbench.root).input.value = 'Separate tools';
  layoutDialog(workbench.root).action('save').click();
  await pending;
  const saved = JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].snapshot;
  assert.equal(saved.toolWindows.project.viewMode, 'float');
  assert.equal(saved.toolWindows.run.viewMode, 'window');
  assert.equal(saved.toolWindows.project.detachedOpen, true);
  assert.equal(saved.toolWindows.run.detachedOpen, true);

  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'dock-pinned');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'dock-pinned');
  await workbench.commands.executeCommand('rocketbrain.desktop.namedLayout.java.layout-1.apply');
  await flush();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.projectToolWindowViewMode.v1'), 'float');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.runToolWindowViewMode.v1'), 'window');
  assert.equal(workbench.auxiliaryWindows.length, 4);
  assert.equal(workbench.auxiliaryWindows[2].options.alwaysOnTop, true);
  assert.equal(workbench.auxiliaryWindows[3].options.nativeTitlebar, true);
  workbench.auxiliaryWindows[2].closeByUser();
  workbench.auxiliaryWindows[3].closeByUser();
  await flush();
});

test('a named Database layout restores the Explorer window instead of the global dock mode', async () => {
  const workbench = createWorkbench('datagrip');
  await flush();
  workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options')).click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[4].click();
  await flush();
  workbench.auxiliaryWindows[0].options.bounds = { x: 40, y: 50, width: 610, height: 640 };

  const pending = workbench.commands.executeCommand('rocketbrain.desktop.saveNewLayout');
  await flush();
  layoutDialog(workbench.root).input.value = 'Database window';
  layoutDialog(workbench.root).action('save').click();
  await pending;
  const saved = JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.namedLayouts.v1'))[0].snapshot;
  assert.equal(saved.toolWindows.database.viewMode, 'window');
  assert.equal(saved.toolWindows.database.detachedOpen, true);
  assert.deepEqual(saved.toolWindows.database.detachedBounds,
    { x: 40, y: 50, width: 610, height: 640 });
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout');
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'dock-pinned');
  workbench.toolHeader('sidebar').children.find(child =>
    child.className.includes('rb-tool-header-options')).click();
  workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
    .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[4].click();
  await flush();
  workbench.auxiliaryWindows[1].options.bounds = { x: 100, y: 120, width: 800, height: 700 };
  workbench.auxiliaryWindows[1].closeByUser();
  await flush();
  await workbench.commands.executeCommand('rocketbrain.desktop.namedLayout.database.layout-1.apply');
  await flush();
  assert.equal(workbench.profileStorage.get('rocketbrain.workbench.databaseToolWindowViewMode.v1'), 'window');
  assert.equal(workbench.auxiliaryWindows.length, 3);
  assert.equal(workbench.auxiliaryWindows[2].options.nativeTitlebar, true);
  assert.deepEqual(JSON.parse(JSON.stringify(workbench.auxiliaryWindows[2].options.bounds)),
    { x: 40, y: 50, width: 610, height: 640 });
  workbench.auxiliaryWindows[2].closeByUser();
  await flush();
});

for (const scenario of [
  { initialMode: 'intellij', mode: 'java', label: 'Project', index: 3,
    tree: 'projectTree', native: 'nativeProjectTreeContainer' },
  { initialMode: 'datagrip', mode: 'database', label: 'Database Explorer', index: 4,
    tree: 'databaseTree', native: 'nativeDatabaseTreeContainer' },
]) {
  test(`a named dock layout restores the ${scenario.label} tree after a detached view`, async () => {
    let workbench;
    const externalCommands = scenario.mode === 'java' ? {
      'rocketbrain.project.focus': () => workbench.openView('rocketbrain.project'),
    } : {};
    workbench = createWorkbench(scenario.initialMode, false, 1, [], { externalCommands });
    await flush();
    const chooseDetached = () => {
      workbench.toolHeader('sidebar').children.find(child =>
        child.className.includes('rb-tool-header-options')).click();
      workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu')
        .children.find(row => row.children[0]?.textContent === 'View Mode').children[1].children[scenario.index].click();
    };
    const pending = workbench.commands.executeCommand('rocketbrain.desktop.saveNewLayout');
    await flush();
    layoutDialog(workbench.root).input.value = 'Docked';
    layoutDialog(workbench.root).action('save').click();
    await pending;

    chooseDetached();
    await flush();
    assert.equal(workbench[scenario.tree].visible, true);
    assert.equal(workbench.auxiliaryWindows.length, 1);

    await workbench.commands.executeCommand(`rocketbrain.desktop.namedLayout.${scenario.mode}.layout-1.apply`);
    await flush();
    assert.equal(workbench[scenario.tree].visible, true);
    assert.equal(workbench[scenario.tree].node.parentElement, workbench[scenario.native]);

    workbench.button(scenario.label).click();
    await flush();
    const hiddenPending = workbench.commands.executeCommand('rocketbrain.desktop.saveNewLayout');
    await flush();
    layoutDialog(workbench.root).input.value = 'Hidden Dock';
    layoutDialog(workbench.root).action('save').click();
    await hiddenPending;
    workbench.button(scenario.label).click();
    await flush();
    chooseDetached();
    await flush();
    await workbench.commands.executeCommand(`rocketbrain.desktop.namedLayout.${scenario.mode}.layout-2.apply`);
    await flush();
    assert.equal(workbench[scenario.tree].visible, false);
    workbench.button(scenario.label).click();
    await flush();
    assert.equal(workbench[scenario.tree].visible, true);
    assert.equal(workbench[scenario.tree].node.parentElement, workbench[scenario.native]);

    chooseDetached();
    await flush();
    await workbench.commands.executeCommand(`rocketbrain.desktop.namedLayout.${scenario.mode}.layout-2.apply`);
    await flush();
    assert.equal(workbench[scenario.tree].visible, false);
    if (scenario.mode === 'java') {
      await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
    } else {
      await workbench.openView('rocketbrain.databases');
    }
    await flush();
    assert.equal(workbench[scenario.tree].visible, true);
  });
}
