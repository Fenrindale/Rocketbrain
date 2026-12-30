'use strict';

// IntelliJ IDEA and DataGrip 2026.3 show a tool window and the one split below it independently. Hiding the upper one
// (Project, Database Explorer, Files) leaves the lower one (Bookmarks, Structure) on that side alone at full height; showing
// the upper one again splits the side in two again. Bookmarks and Structure share IntelliJ IDEA's Left Bottom slot, so one
// replaces the other.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const bookmarks = 'rocketbrain.bookmarks.view';
const project = 'workbench.view.extension.rocketbrain';
const files = 'workbench.view.extension.rocketbrain-database-files';
const settle = async () => { for (let index = 0; index < 4; index++) await flush(); };
const pressed = (workbench, label) => workbench.button(label).attributes.get('aria-pressed');
const lastMove = (workbench, id) => workbench.moveCalls.filter(call => call[1] === id).at(-1);

async function java() {
  const workbench = createWorkbench('intellij', false, 1, [], { sidebarPaneTitles: ['Project', 'Bookmarks', 'Structure'] });
  await settle();
  if (workbench.visible.get(0) !== project) await workbench.commands.executeCommand(project);
  return workbench;
}

test('hiding Project leaves Bookmarks alone on the left, and Project splits it again', async () => {
  const workbench = await java();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusBookmarksToolWindow');
  await settle();
  assert.deepEqual(lastMove(workbench, bookmarks), ['view-container', bookmarks, project, 'rocketbrain-tool-window-place']);
  const before = workbench.events.length;
  workbench.button('Project').listeners.get('click')();
  await settle();
  assert.ok(!workbench.events.slice(before).some(event => event[0] === 'hidden' && event[1] === true),
    'the left side stays open');
  assert.deepEqual(lastMove(workbench, bookmarks), ['view-container', bookmarks, bookmarks, 'rocketbrain-tool-window-place']);
  assert.equal(workbench.visible.get(0), bookmarks);
  assert.equal(pressed(workbench, 'Project'), 'false');
  workbench.button('Project').listeners.get('click')();
  await settle();
  assert.deepEqual(lastMove(workbench, bookmarks), ['view-container', bookmarks, project, 'rocketbrain-tool-window-place']);
  assert.equal(workbench.visible.get(0), project);
  assert.equal(pressed(workbench, 'Project'), 'true');
});

test('Shift+Escape in Project leaves Structure alone on the left until Structure itself hides', async () => {
  const workbench = await java();
  workbench.button('Structure').listeners.get('click')();
  await settle();
  assert.deepEqual(lastMove(workbench, 'outline'), ['view-container', 'outline', project, 'rocketbrain-tool-window-place']);
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.project');
  await workbench.commands.executeCommand('rocketbrain.desktop.hideActiveToolWindow');
  await settle();
  // Code OSS makes Structure a container of its own on the left.
  assert.deepEqual(lastMove(workbench, 'outline'), ['view', 'outline', 0]);
  assert.equal(workbench.visible.get(0), 'outline');
  assert.ok(!workbench.events.some(([kind, id]) => kind === 'close-container' && id === project));
  assert.deepEqual([pressed(workbench, 'Project'), pressed(workbench, 'Structure')], ['false', 'true']);
  workbench.button('Structure').listeners.get('click')();
  await settle();
  assert.deepEqual(workbench.events.at(-1), ['hidden', true, 'workbench.parts.sidebar']);
  // With Project still hidden, Structure opens alone again.
  const moves = workbench.moveCalls.length;
  workbench.button('Structure').listeners.get('click')();
  await settle();
  assert.equal(workbench.moveCalls.length, moves);
  assert.equal(workbench.visible.get(0), 'outline');
  assert.equal(pressed(workbench, 'Project'), 'false');
});

// Code OSS only folds one of two views that share a side: the focus stayed in the folded one, and its key did nothing afterwards.
test('a window that hides from a shared side gives the focus to the editor before it goes', async () => {
  for (const [name, view, command] of [['Structure', 'outline', 'focusStructureToolWindow'], ['Bookmarks', bookmarks, 'focusBookmarksToolWindow']]) {
    const workbench = await java();
    await workbench.commands.executeCommand('rocketbrain.desktop.' + command);
    await settle();
    workbench.focus('workbench.parts.sidebar', view);
    const before = workbench.events.length;
    await workbench.commands.executeCommand('rocketbrain.desktop.hideActiveToolWindow');
    await settle();
    const done = workbench.events.slice(before), focus = done.findIndex(([kind, part]) => kind === 'focus-part' && part === 'workbench.parts.editor'), close = done.findIndex(([kind, id]) => kind === 'close-view' && id === view);
    assert.ok(focus >= 0 && close > focus, name + ': ' + JSON.stringify(done));
    assert.ok(!done.some(([kind, value]) => kind === 'hidden' && value === true || kind === 'close-container'), name + ' leaves Project');
    // The key of the window asks for this: with the hidden view as the focused one it would neither show nor hide it.
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(workbench.contextValue('focusedView'), '', name);
  }
});

test('hiding Structure without the focus in it leaves the focus where it is', async () => {
  const workbench = await java();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
  await settle();
  workbench.focus('workbench.parts.sidebar', 'rocketbrain.project');
  const before = workbench.events.length;
  workbench.button('Structure').listeners.get('click')();
  await settle();
  const done = workbench.events.slice(before);
  assert.ok(done.some(([kind, id]) => kind === 'close-view' && id === 'outline'));
  assert.ok(!done.some(([kind]) => kind === 'focus-part'));
});

test('hiding the upper window gives the focus to the editor, not to the one that stays', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], { auxiliaryPaneTitles: ['Files', 'Structure'] });
  await settle();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
  await settle();
  workbench.focus('workbench.parts.auxiliarybar', 'rocketbrain.dbFiles');
  const before = workbench.events.length;
  await workbench.commands.executeCommand('rocketbrain.desktop.hideActiveToolWindow');
  await settle();
  const done = workbench.events.slice(before), shown = done.findLastIndex(([kind, id]) => kind === 'command' && id === 'outline.focus');
  assert.ok(shown >= 0 && done.findLastIndex(([kind, part]) => kind === 'focus-part' && part === 'workbench.parts.editor') > shown, JSON.stringify(done));
  assert.equal(workbench.visible.get(2), 'outline');
});

test('Structure replaces Bookmarks below Project, as both are Left Bottom tool windows', async () => {
  const workbench = await java();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusBookmarksToolWindow');
  await settle();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
  await settle();
  assert.equal(workbench.instance.views.isViewVisible(bookmarks), false);
  assert.deepEqual(lastMove(workbench, bookmarks), ['view-container', bookmarks, bookmarks, 'rocketbrain-tool-window-place']);
  assert.deepEqual(lastMove(workbench, 'outline'), ['view-container', 'outline', project, 'rocketbrain-tool-window-place']);
  assert.equal(workbench.visible.get(0), project);
});

test('hiding DataGrip Files leaves Structure alone on the right, and Files splits it again', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], { auxiliaryPaneTitles: ['Files', 'Structure'] });
  await settle();
  assert.equal(workbench.visible.get(2), files);
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
  await settle();
  assert.deepEqual(lastMove(workbench, 'outline'), ['view-container', 'outline', files, 'rocketbrain-tool-window-place']);
  workbench.button('Files').listeners.get('click')();
  await settle();
  assert.deepEqual(lastMove(workbench, 'outline'), ['view', 'outline', 2]);
  assert.equal(workbench.visible.get(2), 'outline');
  assert.deepEqual([pressed(workbench, 'Files'), pressed(workbench, 'Structure')], ['false', 'true']);
  workbench.button('Files').listeners.get('click')();
  await settle();
  assert.deepEqual(lastMove(workbench, 'outline'), ['view-container', 'outline', files, 'rocketbrain-tool-window-place']);
  assert.equal(workbench.visible.get(2), files);
  assert.deepEqual([pressed(workbench, 'Files'), pressed(workbench, 'Structure')], ['true', 'true']);
});

test('the Hide row of Project keeps Bookmarks open alone', async () => {
  const workbench = await java();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusBookmarksToolWindow');
  await settle();
  workbench.button('Project').listeners.get('contextmenu')({ clientX: 20, clientY: 70, preventDefault() {}, stopPropagation() {} });
  const menu = workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const row = menu.children.find(item => (item.children[0] ?? item).textContent === 'Hide');
  (row.children[0] ?? row).click();
  await settle();
  assert.ok(!workbench.events.some(([kind, id]) => kind === 'close-container' && id === project));
  assert.equal(workbench.visible.get(0), bookmarks);
});

test('Alt+1 splits Bookmarks below Project again', async () => {
  const workbench = await java();
  await workbench.commands.executeCommand('rocketbrain.desktop.focusBookmarksToolWindow');
  await settle();
  workbench.button('Project').listeners.get('click')();
  await settle();
  assert.equal(workbench.visible.get(0), bookmarks);
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  await settle();
  assert.deepEqual(lastMove(workbench, bookmarks), ['view-container', bookmarks, project, 'rocketbrain-tool-window-place']);
  assert.equal(workbench.visible.get(0), project);
});

test('Bookmarks joins the IntelliJ IDEA left bar below Structure once it has been opened', async () => {
  const workbench = await java();
  const labels = () => workbench.javaTools.children.filter(item => !item.hidden).map(item => item.attributes.get('aria-label'));
  assert.deepEqual(labels(), ['Project', 'Structure']);
  await workbench.commands.executeCommand('rocketbrain.desktop.focusBookmarksToolWindow');
  await settle();
  assert.deepEqual(labels(), ['Project', 'Structure', 'Bookmarks']);
  assert.equal(pressed(workbench, 'Bookmarks'), 'true');
  // Its button hides it alone, as the Hide button in its header does.
  const before = workbench.events.length;
  workbench.button('Bookmarks').listeners.get('click')();
  await settle();
  assert.ok(workbench.events.some(([kind, id]) => kind === 'close-view' && id === bookmarks));
  assert.ok(!workbench.events.slice(before).some(event => event[0] === 'hidden' && event[1] === true ||
    event[0] === 'close-container' && event[1] === project), 'Project stays open');
  assert.deepEqual(labels(), ['Project', 'Structure', 'Bookmarks'], 'the button stays on the bar');
});

test('Project keeps its buttons in its header row while Structure is split below it', async () => {
  let split = true;
  const panes = [];
  const workbench = createWorkbench('intellij', false, 1, [], { sidebarPaneTitles: ['Project', 'Structure'],
    paneContainer: id => id === project && split ? { panes } : null });
  const [projectHeader, structureHeader] = workbench.part('workbench.parts.sidebar').children
    .filter(child => child.className.split(/\s+/).includes('pane-header'));
  const actions = workbench.root.ownerDocument.createElement('div');
  actions.className = 'actions';
  projectHeader.append(actions);
  const pane = (id, header) => ({ id,
    element: { querySelector: selector => selector.split('.').filter(Boolean).slice(1)
      .every(name => header.classList.contains(name)) ? header : null },
    visible: true,
    get headerVisible() { return this.visible; },
    set headerVisible(visible) { this.visible = visible; header.classList.toggle('hidden', !visible); },
  });
  panes.push(pane('rocketbrain.project', projectHeader), pane('outline', structureHeader));
  await settle();
  if (workbench.visible.get(0) !== project) await workbench.commands.executeCommand(project);
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
  await settle();
  const title = workbench.toolHeader('sidebar');
  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  assert.equal(panes[0].headerVisible, false, 'the Project view header gives way');
  assert.equal(panes[1].headerVisible, true, 'Structure keeps its header');
  assert.equal(actions.parentElement, title, 'the Project buttons join the part header');
  assert.ok(title.children.indexOf(actions) < title.children.indexOf(options), 'before Options');
  assert.ok(actions.classList.contains('rb-left-top-actions'));
  // Structure hidden again: Project is alone and its buttons go back to its view.
  split = false;
  workbench.button('Structure').listeners.get('click')();
  await settle();
  assert.equal(actions.parentElement, projectHeader);
  assert.ok(!actions.classList.contains('rb-left-top-actions'));
});

test('every tool window header ends with Hide, which hides that tool window and leaves the one split below it', async () => {
  const workbench = await java();
  const title = workbench.toolHeader('sidebar');
  const hide = () => title.children.find(child => child.className.includes('rb-tool-header-hide'));
  const options = title.children.find(child => child.className.includes('rb-tool-header-options'));
  assert.equal(title.children.indexOf(hide()), title.children.indexOf(options) + 1, 'Hide follows Options');
  assert.equal(hide().hidden, false);
  assert.equal(hide().getAttribute('aria-label'), 'Hide');
  await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow');
  await settle();
  hide().listeners.get('click')();
  await settle();
  // Project hides; Structure stays on the left alone.
  assert.equal(workbench.visible.get(0), 'outline');
  hide().listeners.get('click')();
  await settle();
  assert.ok(workbench.events.some(([kind, id]) => kind === 'close-view' && id === 'outline'), 'then Structure hides');
});

test('DataGrip Database Explorer alone keeps its buttons in a toolbar row under its header', async () => {
  const database = 'workbench.view.extension.rocketbrain-database';
  const panes = [];
  const workbench = createWorkbench('datagrip', false, 1, [], { sidebarPaneTitles: ['Database Explorer'],
    paneContainer: id => id === database ? { panes } : null });
  const [header] = workbench.part('workbench.parts.sidebar').children
    .filter(child => child.className.split(/\s+/).includes('pane-header'));
  const actions = workbench.root.ownerDocument.createElement('div');
  actions.className = 'actions'; actions.classList.add('actions');
  const button = workbench.root.ownerDocument.createElement('a');
  actions.append(button); header.append(actions);
  const pane = { element: { querySelector: selector => selector.endsWith('.pane-header') ? header : null }, visible: false,
    get headerVisible() { return this.visible; },
    set headerVisible(visible) { this.visible = visible; header.classList.toggle('hidden', !visible); } };
  panes.push(pane);
  await settle();
  if (workbench.visible.get(0) !== database) await workbench.commands.executeCommand(database);
  await settle();
  assert.equal(pane.headerVisible, true, 'the view header comes back as the toolbar row');
  assert.ok(workbench.part('workbench.parts.sidebar').classList.contains('rb-database-explorer-row'),
    'the part header leaves the buttons out');
  // A click between the buttons does not fold Database Explorer; a button still works.
  const click = header.listeners.get('click');
  let prevented = 0;
  click({ target: header, preventDefault() { prevented++; }, stopImmediatePropagation() {} });
  assert.equal(prevented, 1);
  click({ target: button, preventDefault() { prevented++; }, stopImmediatePropagation() {} });
  assert.equal(prevented, 1);
  // With another view in the container Code OSS draws the headers itself.
  panes.push({ element: { querySelector: () => null } });
  await workbench.commands.executeCommand('rocketbrain.desktop.focusProjectToolWindow');
  await settle();
  assert.ok(!workbench.part('workbench.parts.sidebar').classList.contains('rb-database-explorer-row'));
});

test('the last left or right tool window clicked or focused is the active one until the editor takes over', async () => {
  const workbench = createWorkbench('java', false, 1, []);
  await settle();
  const doc = workbench.root.ownerDocument;
  const sidebar = workbench.part('workbench.parts.sidebar');
  const auxiliary = workbench.part('workbench.parts.auxiliarybar');
  const editor = workbench.part('workbench.parts.editor');
  const div = (...classes) => { const element = doc.createElement('div'); element.className = classes.join(' ');
    for (const name of classes) element.classList.add(name); return element; };
  // Project with Structure split below it.
  const split = div('split-view-container');
  const views = [div('split-view-view'), div('split-view-view')];
  const panes = [div('pane'), div('pane')];
  const rows = [div('row'), div('row')];
  views.forEach((view, index) => { panes[index].append(rows[index]); view.append(panes[index]); split.append(view); });
  sidebar.append(split);
  const files = div('row'); auxiliary.append(files);
  const line = div('view-line'); editor.append(line);
  const menu = div('rb-tool-window-context-menu'); workbench.root.append(menu);
  const active = () => [sidebar, auxiliary, ...panes].filter(element => element.classList.contains('rb-tool-window-active'));
  const focus = target => workbench.root.listeners.get('focusin')({ target });
  const press = target => workbench.root.listeners.get('mousedown')({ target });
  focus(rows[0]);
  assert.deepEqual(active(), [sidebar], 'Project on top owns the part header');
  press(rows[1]);
  assert.deepEqual(active(), [panes[1]], 'Structure below has its own header');
  focus(menu);
  assert.deepEqual(active(), [panes[1]], 'a menu leaves the active tool window as it is');
  press(sidebar.children[0]);
  assert.deepEqual(active(), [sidebar], 'pressing the part header makes the top tool window active');
  focus(files);
  assert.deepEqual(active(), [auxiliary]);
  press(line);
  assert.deepEqual(active(), [], 'the editor takes the activity away');
});
