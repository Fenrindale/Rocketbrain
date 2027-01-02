'use strict';

// Where the focus is after a tool window opened, hid or had its menu used, and what the window writes when it ends.
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const bookmarks = 'rocketbrain.bookmarks.view', project = 'workbench.view.extension.rocketbrain', database = 'workbench.view.extension.rocketbrain-database';
const editor = 'workbench.parts.editor';
// Structure takes the focus a while after it is asked to.
const settle = async () => { for (let index = 0; index < 4; index++) await flush(); await new Promise(resolve => setTimeout(resolve, 15)); await flush(); };
const start = async (mode, settings = {}) => { const workbench = createWorkbench(mode, false, 1, [], settings); await settle(); return workbench; };
const run = async (workbench, command) => { await workbench.commands.executeCommand('rocketbrain.desktop.' + command); await settle(); };
const press = async (workbench, label) => { workbench.button(label).listeners.get('click')(); await settle(); };

for (const [name, view, command] of [['Structure', 'outline', 'focusStructureToolWindow'], ['Bookmarks', bookmarks, 'focusBookmarksToolWindow']]) test(name + ' stays below Project without the focus: the editor has it after Project hides, and Project when it comes back', async () => {
  const workbench = await start('intellij', { sidebarPaneTitles: ['Project', 'Bookmarks', 'Structure'] });
  if (workbench.visible.get(0) !== project) await press(workbench, 'Project');
  await run(workbench, command);
  assert.equal(workbench.focusTaken.at(-1), view, 'its own key gives it the focus');
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.project');
  await run(workbench, 'hideActiveToolWindow');
  assert.equal(workbench.focusTaken.at(-1), editor);
  assert.equal(workbench.isViewVisible?.(view) ?? true, true);
  await run(workbench, 'focusProjectToolWindow');
  assert.equal(workbench.focusTaken.at(-1), 'rocketbrain.project', 'Alt+1');
  await press(workbench, 'Project'); await press(workbench, 'Project');
  assert.equal(workbench.focusTaken.at(-1), 'rocketbrain.project', 'the button of the bar');
  // The side hides as a whole while the lower one has the focus, and Code OSS would give it back to that one.
  await run(workbench, command); assert.equal(workbench.focusTaken.at(-1), view); workbench.instance.views.closeViewContainer(project); await press(workbench, 'Project');
  assert.equal(workbench.focusTaken.at(-1), 'rocketbrain.project', 'the button after the whole side was hidden');
});

test('Files of DataGrip has the focus when it opens with Structure below it', async () => {
  const workbench = await start('datagrip', { auxiliaryPaneTitles: ['Files', 'Structure'] });
  await run(workbench, 'focusStructureToolWindow');
  await press(workbench, 'Files');
  assert.equal(workbench.focusTaken.at(-1), editor);
  await run(workbench, 'focusFilesTool');
  assert.equal(workbench.focusTaken.at(-1), 'rocketbrain.dbFiles');
});

test('Alt+1 of DataGrip opens Database Explorer with Bookmarks below it again and gives it the focus', async () => {
  const workbench = await start('datagrip', { sidebarPaneTitles: ['Database Explorer', 'Bookmarks'] });
  await run(workbench, 'focusBookmarksToolWindow');
  assert.deepEqual(workbench.moveCalls.filter(call => call[1] === bookmarks).at(-1), ['view-container', bookmarks, database, 'rocketbrain-tool-window-place']);
  // Bookmarks had the focus last, and it shares the container of Database Explorer.
  await run(workbench, 'focusDatabaseTool');
  assert.equal(workbench.focusTaken.at(-1), 'rocketbrain.databases');
  await press(workbench, 'Database Explorer');
  assert.equal(workbench.visible.get(0), bookmarks, 'Bookmarks alone');
  await run(workbench, 'focusDatabaseTool');
  assert.equal(workbench.visible.get(0), database);
  assert.deepEqual(workbench.moveCalls.filter(call => call[1] === bookmarks).at(-1), ['view-container', bookmarks, database, 'rocketbrain-tool-window-place']);
  assert.equal(workbench.focusTaken.at(-1), 'rocketbrain.databases');
});

test('Structure that comes back with the Java mode does not take the focus', async () => {
  const workbench = createWorkbench('intellij', true, 1); await settle();
  await press(workbench, 'Database Mode');
  // It stood alone on the right, where an earlier version had it.
  workbench.instance.restoreStructure = true;
  const at = workbench.events.length, taken = workbench.focusTaken.length;
  await press(workbench, 'Java Mode');
  assert.ok(workbench.events.slice(at).some(([kind, id]) => kind === 'command' && id === 'outline.focus'), 'it is opened');
  assert.ok(!workbench.focusTaken.slice(taken).includes('outline'));
});

async function menuOf(mode, id, label, settings = {}) {
  let workbench; const taken = [], tool = { focus() { taken.push('tool'); workbench.root.ownerDocument.activeElement = workbench.part('workbench.parts.panel'); } };
  workbench = await start(mode, { paneContainer: asked => asked === id ? tool : null, ...settings });
  await workbench.instance.views.openViewContainer(id, true); await settle();
  const menu = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu'), row = item => item.children[0] ?? item;
  const button = workbench.toolHeader('panel').children.find(child => child.className.includes('rb-tool-header-options'));
  return { workbench, taken, tool, active: () => workbench.root.ownerDocument.activeElement, menu,
    show() { workbench.instance.showToolWindowContextMenu(button, label, id, 'container', { x: 40, y: 40 }, undefined, 'tab'); },
    async choose(text) { const item = menu().children.map(row).find(candidate => candidate.textContent === text); item.focus(); item.click(); await settle(); } };
}

test('a row of a tab of Find or Build leaves the focus in the tool window', async () => {
  for (const [id, label, part] of [['workbench.view.extension.rocketbrain-find-panel', 'Find', 'finding'], ['workbench.view.extension.rocketbrain-build-panel', 'Build', 'building']]) {
    const view = await menuOf('intellij', id, label), { workbench } = view;
    workbench.instance[part].option = name => ['any', 'many', 'loose'].includes(name);
    for (const text of ['Pin Tab', 'Close Other Tabs', 'Close Tab']) {
      view.show(); assert.ok(view.menu().contains(view.active()), 'the menu has the focus');
      await view.choose(text);
      assert.equal(view.menu(), undefined);
      assert.equal(view.active(), workbench.part('workbench.parts.panel'), label + ' › ' + text);
    }
  }
});

test('Escape gives the focus back to the tool window when its menu was opened at a tab or the header', async () => {
  const id = 'workbench.view.extension.rocketbrain-find-panel', view = await menuOf('intellij', id, 'Find'), { workbench } = view, panel = workbench.part('workbench.parts.panel');
  const button = workbench.toolHeader('panel').children.find(child => child.className.includes('rb-tool-header-options')), escape = async () => { workbench.documentListeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} }); await settle(); };
  workbench.instance.finding.option = name => name === 'any'; const point = { x: 40, y: 40 };
  for (const place of ['tab', 'fixedTab', undefined]) {
    workbench.instance.showToolWindowContextMenu(button, 'Find', id, 'container', point, undefined, place); assert.ok(view.menu().contains(view.active()));
    const taken = view.taken.length; await escape(); assert.deepEqual([view.menu(), view.active(), view.taken.length], [undefined, panel, taken + 1], place ?? 'header');
  }
  // The menu of the button itself, opened by the key on it, gives the focus back to the button.
  workbench.instance.showToolWindowContextMenu(button, 'Find', id, 'container'); await escape(); assert.equal(view.active(), button);
});

test('the last tab closes its tool window, and Hide does too: the editor has the focus then', async () => {
  const id = 'workbench.view.extension.rocketbrain-find-panel', view = await menuOf('intellij', id, 'Find', { paneContainer: () => null }), { workbench } = view;
  workbench.instance.finding.option = name => name === 'any' || name === 'loose'; const plain = workbench.commands.executeCommand.bind(workbench.commands);
  workbench.instance.commands.executeCommand = async (command, ...args) => command === 'rocketbrain.desktop.findTab.close' ? workbench.instance.views.closeViewContainer(id) : plain(command, ...args);
  view.show(); await view.choose('Close Tab');
  assert.equal(workbench.focusTaken.at(-1), editor);
  await workbench.instance.views.openViewContainer(id, true); await settle();
  view.show(); await view.choose('Hide');
  assert.equal(workbench.instance.views.isViewContainerVisible(id), false);
  assert.equal(workbench.focusTaken.at(-1), editor);
});

// Terminal of Code OSS gives the focus to its session a turn after it is asked to, and opens its panel again for that when it was hidden meanwhile.
test('Terminal keeps the field of Rename Session, a session opened as an editor tab, and stays away after Hide', async () => {
  let workbench; const tool = { focus: () => void setTimeout(async () => { if (!workbench.instance.views.isViewContainerVisible('terminal')) await workbench.instance.views.openView('terminal', true); workbench.part('workbench.parts.panel').focus(); }) };
  workbench = await start('intellij', { paneContainer: asked => asked === 'terminal' ? tool : null }); await workbench.instance.views.openViewContainer('terminal', true); await settle();
  const document = workbench.root.ownerDocument, create = () => { const node = document.createElement('input'); workbench.root.append(node); return node; }, field = create(), tab = create();
  const plain = workbench.commands.executeCommand.bind(workbench.commands), prefix = 'workbench.action.terminal.'; let held;
  workbench.instance.commands.executeCommand = async (command, ...args) => {
    if (command === 'rocketbrain.desktop.terminalTab.rename') { field.focus(); await settle(); held = document.activeElement === field; return; }
    // The editor opens behind the command.
    if (command === prefix + 'moveToEditor') { setTimeout(() => tab.focus()); return; }
    return plain(command, ...args);
  };
  const button = workbench.toolHeader('panel').children.find(child => child.className.includes('rb-tool-header-options'));
  const choose = async (text, place) => {
    workbench.instance.showToolWindowContextMenu(button, 'Terminal', 'terminal', 'container', { x: 40, y: 40 }, undefined, place);
    const item = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu').children.map(row => row.children[0] ?? row).find(row => row.textContent === text); item.focus(); item.click(); await settle(); await settle();
  };
  await choose('Rename Session', 'tab'); assert.equal(held, true, 'the field has the focus until it closes');
  await choose('Open as Editor Tab', 'tab'); assert.equal(document.activeElement, tab);
  await choose('Hide', 'options'); assert.equal(workbench.instance.views.isViewContainerVisible('terminal'), false); assert.equal(workbench.focusTaken.at(-1), editor);
});

test('a row that opens a field keeps the focus there', async () => {
  const id = 'workbench.view.extension.rocketbrain-build-panel', view = await menuOf('intellij', id, 'Build'), { workbench } = view;
  const field = workbench.root.ownerDocument.createElement('input'); workbench.root.append(field);
  workbench.instance.building.option = name => name === 'any' || name === 'loose'; const plain = workbench.commands.executeCommand.bind(workbench.commands);
  workbench.instance.commands.executeCommand = async (command, ...args) => { if (command === 'rocketbrain.desktop.buildTab.pin') { field.focus(); return; } return plain(command, ...args); };
  view.show(); await view.choose('Pin Tab');
  assert.equal(view.active(), field);
});

test('the navigation bar has the folders of a package and no segment for the package statement', async () => {
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/Hello.java' }, at = (line, end) => ({ startLineNumber: line, startColumn: 1, endLineNumber: end, endColumn: 20 });
  let caret = { lineNumber: 1, column: 5 }; const moved = new Set();
  const workbench = await start('intellij', { workspaceFolders: [{ name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } }], activeEditor: { resource },
    activeTextEditorControl: { getModel: () => ({ uri: resource }), getPosition: () => caret, onDidChangeCursorPosition(listener) { moved.add(listener); return { dispose() { moved.delete(listener); } }; }, onDidChangeModel: () => ({ dispose() {} }), focus() {} },
    externalCommands: { '_executeDocumentSymbolProvider': () => [{ name: 'org.demo', kind: 3, range: at(1, 1), children: [] }, { name: 'Hello', kind: 4, range: at(3, 9), children: [{ name: 'Part', kind: 4, range: at(4, 6), children: [] }] }] } });
  const segments = () => workbench.statusItems.children[0].children.filter(child => child.tag === 'button').map(child => child.textContent);
  assert.deepEqual(segments(), ['demo', 'src', 'Hello']);
  caret = { lineNumber: 5, column: 5 }; for (const listener of moved) listener({ position: caret }); await new Promise(resolve => setTimeout(resolve, 350)); await settle();
  assert.deepEqual(segments(), ['demo', 'src', 'Hello', 'Part']);
});

// Code OSS takes the contributions down before the page hears of the end.
test('a side that was made wider is written when the window ends', async () => {
  for (const [mode, name, width] of [['intellij', 'java', 415], ['datagrip', 'database', 525]]) {
    const workbench = await start(mode);
    workbench.partSizes.set('workbench.parts.sidebar', { width, height: 800 });
    workbench.endWindow();
    assert.equal(JSON.parse(workbench.profileStorage.get('rocketbrain.workbench.layoutState.' + name)).sizes.sidebar.width, width);
    const again = await start(mode, { profileStorage: workbench.profileStorage });
    assert.equal(again.partSizes.get('workbench.parts.sidebar').width, width);
  }
});

test('the width the welcome screen gives the side is not kept as a layout', async () => {
  const workbench = createWorkbench('intellij', false, 0), { partSizes, profileStorage } = workbench; await settle();
  assert.ok(workbench.root.classList.contains('rb-home-visible'));
  assert.notEqual(partSizes.get('workbench.parts.sidebar').width, 440, 'wider than the side of a project');
  workbench.endWindow();
  assert.ok(!profileStorage.get('rocketbrain.workbench.layoutState.java'));
  assert.notEqual(profileStorage.get('rocketbrain.workbench.layout.java'), 'custom');
  const opened = await start('intellij', { profileStorage });
  assert.equal(opened.partSizes.get('workbench.parts.sidebar').width, 440);
});
