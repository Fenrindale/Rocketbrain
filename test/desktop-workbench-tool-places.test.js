'use strict';

// Each side has two places for tool windows, as in IntelliJ IDEA and DataGrip 2026.3 (docs/desktop-05550-tool-window-places.md): Move to, the
// groups of buttons on the bars, and the headers of two windows that share a side.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

const project = 'workbench.view.extension.rocketbrain', bookmarks = 'rocketbrain.bookmarks.view', results = 'workbench.view.extension.rocketbrain-query-panel', services = 'rocketbrain.java.servicesTool';
const settle = async () => { for (let index = 0; index < 6; index++) await flush(); };
const start = async (mode = 'intellij', settings = {}) => { const workbench = createWorkbench(mode, false, 1, [], { sidebarPaneTitles: ['Project', 'Bookmarks', 'Structure'], ...settings }); await settle(); return workbench; };
const move = async (workbench, id, kind, place) => { await workbench.instance.moveToolWindow(id, kind, place); await settle(); };
const labels = group => group.children.filter(item => !item.hidden && item.tag === 'button').map(item => item.getAttribute('aria-label'));
/** The groups of the bars: the upper left one, the one below it, the lower left one, and the same at the right. */
const bars = workbench => {
  const rail = workbench.part('workbench.parts.activitybar').querySelector('.rb-workbench-tool-rail').children, right = workbench.root.querySelector('.rb-workbench-right-tools');
  const named = name => [...rail, ...right.children].find(child => child.getAttribute('aria-label') === `Java tool windows: ${name}`);
  return { 'Left Top': labels(rail[0]), 'Left Bottom': labels(named('Left Bottom')), 'Bottom Left': labels(rail.find(child => child.className.includes('rb-java-bottom-tools'))), 'Right Top': labels(right), 'Right Bottom': labels(named('Right Bottom')), 'Bottom Right': labels(named('Bottom Right')) };
};
const placeOf = (workbench, id) => workbench.instance.places.place(id);

test('an open window stays open in its new place, and one that is closed stays closed', async () => {
  const workbench = await start();
  await workbench.commands.executeCommand(project); await workbench.instance.views.openView('terminal', true); await settle();
  assert.equal(workbench.visible.get(1), 'terminal'); assert.equal(placeOf(workbench, 'terminal'), 'Bottom Left');
  await move(workbench, 'terminal', 'view', 'Right Top');
  assert.equal(workbench.visible.get(1), undefined); assert.equal(workbench.visible.get(2), 'terminal'); assert.equal(placeOf(workbench, 'terminal'), 'Right Top');
  // Bookmarks is closed.
  await move(workbench, bookmarks, 'view', 'Right Bottom');
  assert.equal(workbench.instance.views.isViewVisible(bookmarks), false); assert.equal(workbench.visible.get(2), 'terminal'); assert.equal(placeOf(workbench, bookmarks), 'Right Bottom');
  // Opened now, it stands below the one of the first place.
  await workbench.instance.views.openView(bookmarks, true); await settle();
  assert.deepEqual({ ...workbench.instance.places.inside('terminal') }, { first: 'terminal', second: bookmarks });
  // Asked for the place that it has, nothing happens.
  const before = workbench.moveCalls.length; await move(workbench, bookmarks, 'view', 'Right Bottom'); assert.equal(workbench.moveCalls.length, before);
});

test('a window that comes to a place takes it from the one that was there', async () => {
  const workbench = await start();
  await workbench.commands.executeCommand(project); await workbench.commands.executeCommand('rocketbrain.desktop.focusStructureToolWindow'); await settle();
  assert.deepEqual({ ...workbench.instance.places.inside(project) }, { first: project, second: 'outline' });
  await workbench.instance.views.openView('terminal', true); await settle(); await move(workbench, 'terminal', 'view', 'Left Bottom');
  assert.deepEqual({ ...workbench.instance.places.inside(project) }, { first: project, second: 'terminal' }); assert.equal(workbench.instance.views.isViewVisible('outline'), false);
  assert.equal(workbench.visible.get(1), undefined);
  // The one of the first place leaves the other one alone behind.
  await move(workbench, project, 'container', 'Right Top');
  assert.equal(workbench.visible.get(0), 'terminal'); assert.equal(workbench.visible.get(2), project);
});

test('the buttons stand with the others of their place, after them above and before them below', async () => {
  const workbench = await start(), at = bars(workbench);
  assert.deepEqual(at['Left Top'], ['Project']); assert.deepEqual(at['Left Bottom'], ['Structure']); assert.deepEqual(at['Bottom Right'], []);
  assert.ok(at['Right Top'].includes('Notifications')); assert.deepEqual(at['Bottom Left'].filter(label => /^(?:Services|Terminal|Problems)$/.test(label)), ['Services', 'Terminal', 'Problems']);
  await move(workbench, 'terminal', 'view', 'Bottom Right'); await move(workbench, services, 'view', 'Bottom Right');
  assert.deepEqual(bars(workbench)['Bottom Right'], ['Services', 'Terminal']); assert.ok(!bars(workbench)['Bottom Left'].includes('Terminal'));
  await move(workbench, 'terminal', 'view', 'Left Bottom'); assert.deepEqual(bars(workbench)['Left Bottom'], ['Structure', 'Terminal']); assert.deepEqual(bars(workbench)['Bottom Right'], ['Services']);
  await move(workbench, 'terminal', 'view', 'Right Top'); assert.equal(bars(workbench)['Right Top'].at(-1), 'Terminal');
  await move(workbench, 'terminal', 'view', 'Bottom Left'); assert.equal(bars(workbench)['Bottom Left'][0], 'Terminal');
});

test('the default layout has every window where it was at first', async () => {
  const workbench = await start(); await workbench.commands.executeCommand(project); await workbench.instance.views.openView('terminal', true); await settle();
  await move(workbench, 'terminal', 'view', 'Right Top'); await move(workbench, services, 'view', 'Left Bottom'); await move(workbench, bookmarks, 'view', 'Right Bottom'); assert.equal(placeOf(workbench, services), 'Left Bottom');
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout'); await settle();
  assert.deepEqual(['terminal', services, bookmarks, 'outline', project].map(id => placeOf(workbench, id)), ['Bottom Left', 'Bottom Left', 'Left Bottom', 'Left Bottom', 'Left Top']); assert.ok(bars(workbench)['Bottom Left'].includes('Terminal'));
  assert.deepEqual([0, 1, 2].map(side => workbench.visible.get(side)), [project, undefined, undefined]);
});

test('results that are shown in Services are a part of it, not a second window beside it', async () => {
  const own = 'workbench.view.extension.rocketbrain-db-services-panel', tree = 'rocketbrain.dbServices', key = 'rocketbrain.database.showResultsIn'; let value = 'services', changed;
  const workbench = await start('datagrip', { configurationService: { keys: () => ({ default: [key] }), getValue: asked => asked === key ? value : undefined, inspect: () => ({ defaultValue: 'databaseOutput', userValue: value }), onDidChangeConfiguration(listener) { changed = listener; return { dispose() {} }; }, async updateValue() {} } });
  await workbench.instance.views.openView(tree, true); await settle();
  assert.equal(workbench.viewContainers.get('rocketbrain.results'), own); assert.equal(workbench.visible.get(1), own);
  // With a second window both would have the headers of their panes, and the part none: Services would have no title, Options or Hide.
  assert.deepEqual({ ...workbench.instance.places.inside(own) }, { first: tree }); assert.equal(workbench.part('workbench.parts.panel').classList.contains('rb-title-in-view'), false);
  await workbench.commands.executeCommand('rocketbrain.desktop.resetToolWindowLayout'); await settle(); assert.equal(workbench.viewContainers.get('rocketbrain.results'), own, 'the default layout leaves them there');
  // Back in their own window they can share the side with Services like any other.
  value = 'databaseOutput'; changed({ affectsConfiguration: name => name === key }); await settle(); assert.equal(workbench.viewContainers.get('rocketbrain.results'), results);
  await move(workbench, results, 'container', 'Bottom Right'); await workbench.instance.views.openView(tree, true); await settle(); await workbench.instance.views.openView('rocketbrain.results', true); await settle();
  assert.deepEqual({ ...workbench.instance.places.inside(own) }, { first: tree, second: results });
});

test('Move to lists the six places and has the one of the window switched off', async () => {
  const workbench = await start();
  const popup = () => workbench.root.children.find(child => child.className === 'rb-tool-window-context-menu');
  const rows = label => {
    workbench.button(label).listeners.get('contextmenu')({ clientX: 24, clientY: 80, preventDefault() {}, stopPropagation() {} });
    const row = popup().children.find(child => child.children[0]?.textContent === 'Move to'); row.children[0].listeners.get('mouseenter')();
    return row.children[1].children;
  };
  const shown = label => rows(label).map(item => `${item.textContent}${item.disabled ? ' (here)' : ''}`);
  assert.deepEqual(shown('Structure'), ['Left Top', 'Left Bottom (here)', 'Bottom Left', 'Bottom Right', 'Right Bottom', 'Right Top']);
  assert.deepEqual(shown('Terminal'), ['Left Top', 'Left Bottom', 'Bottom Left (here)', 'Bottom Right', 'Right Bottom', 'Right Top']);
  rows('Terminal').find(item => item.textContent === 'Bottom Right').listeners.get('click')(); await settle();
  assert.equal(placeOf(workbench, 'terminal'), 'Bottom Right'); assert.deepEqual(shown('Terminal').filter(label => label.endsWith('(here)')), ['Bottom Right (here)']);
  assert.equal(workbench.instance.views.isViewVisible('terminal'), false);
});

test('side by side in the lower area each window has the header of its pane and the part has none', async () => {
  const workbench = await start('intellij', { layout: undefined });
  const document = workbench.root.ownerDocument, made = {}, panes = [];
  const pane = (id, title) => { const header = document.createElement('div'), heading = document.createElement('h3'); header.className = 'pane-header'; header.classList.add('pane-header'); heading.className = 'title'; heading.textContent = title; header.append(heading); made[id] = header; return { id, header, element: { querySelector: selector => selector.includes('.pane-header') ? header : undefined }, headerVisible: true, isExpanded: () => true }; };
  panes.push(pane(results, 'Database Output'), pane('terminal', 'Terminal'));
  const { instance } = workbench, native = instance.views.getActiveViewPaneContainerWithId.bind(instance.views);
  instance.views.getActiveViewPaneContainerWithId = id => [results, 'terminal', services].includes(id) ? { panes: [pane.first ??= pane(services, 'Services'), panes[1]] } : native(id);
  await instance.views.openView(services, true); await settle(); await instance.views.openView('terminal', true); await settle(); await move(workbench, 'terminal', 'view', 'Bottom Right');
  await instance.views.openView(services, true); await settle();
  assert.equal(instance.places.inside(workbench.visible.get(1)).second, 'terminal');
  const names = header => header.children.filter(child => child.tag === 'button' && !child.hidden).map(child => child.getAttribute('aria-label'));
  assert.deepEqual(names(made.terminal), ['Options for Terminal', 'Hide']); assert.deepEqual(names(made[services]), ['Select Opened File', 'Options for Services', 'Hide']);
  assert.ok(made.terminal.classList.contains('rb-left-bottom-header') && made[services].classList.contains('rb-left-bottom-header')); assert.equal(panes[1].collapsible, false);
  assert.equal(workbench.toolHeader('panel').children.find(child => child.className.includes('rb-tool-header-options codicon codicon-ellipsis')).hidden, true);
  // Hide of the right one leaves the left one, and the header of the part comes back.
  const event = target => ({ target, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} });
  made.terminal.listeners.get('click')(event(made.terminal.children.at(-1))); await settle();
  assert.equal(instance.views.isViewVisible('terminal'), false); assert.equal(instance.places.inside(workbench.visible.get(1)).second, undefined);
  assert.equal(workbench.toolHeader('panel').children.find(child => child.className.includes('rb-tool-header-options codicon codicon-ellipsis')).hidden, false); assert.deepEqual(names(made[services]), []);
});

test('a layout with a name brings the places and the windows that share a side back', async () => {
  const workbench = await start(); const { instance } = workbench;
  await workbench.commands.executeCommand(project); await instance.views.openView('terminal', true); await settle(); await move(workbench, 'terminal', 'view', 'Left Bottom');
  const kept = instance.captureModeLayout('java') ?? instance.modeLayouts.get('java');
  assert.deepEqual([...kept.joined], ['terminal']); assert.equal(kept.places.second.terminal, true);
  await move(workbench, 'terminal', 'view', 'Bottom Left'); assert.equal(placeOf(workbench, 'terminal'), 'Bottom Left');
  instance.modeLayouts.set('java', kept); await instance.restoreModeLayout('java'); await settle();
  assert.equal(placeOf(workbench, 'terminal'), 'Left Bottom'); assert.deepEqual({ ...instance.places.inside(project) }, { first: project, second: 'terminal' });
});
