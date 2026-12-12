'use strict';

// Settings > File Colors in DataGrip mode: the page follows the original layout (orig-idea/settings-file-colors-0227.png,
// orig-dg/settings-file-colors-0227.png) and the first matching scope colors the active editor tab.

const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { registerDataGripFileScopes, COMMANDS: fileScopeCommands } = require('../src/db/scopes-vscode');

test('DataGrip File Colors stages a local scope color and applies it to the active project tab', async () => {
  const profileStorage = new Map();
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/query.sql' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    profileStorage, workspaceFolders: [folder], activeEditor: { resource }
  });
  const document = workbench.root.ownerDocument;
  const activeTab = document.createElement('div'); activeTab.style.backgroundColor = 'initial';
  // Code OSS modern tabs set the tab background with an important rule; the scope color must win over it.
  const priorities = [];
  activeTab.style.setProperty = (name, value, priority) => { priorities.push([name, value, priority]); };
  const nativeQuery = workbench.root.querySelectorAll.bind(workbench.root);
  workbench.root.querySelectorAll = selector => selector.includes('.tab.active') ? [activeTab] : nativeQuery(selector);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' &&
    (element.textContent === label || element.attributes.get('aria-label') === label));
  const addScope = name => { button('Add').click();
    descendants(dialog()).find(element => element.attributes.get('role') === 'menuitem' && element.textContent === name).click(); };
  const stored = () => [...profileStorage].filter(([key]) => key.startsWith('rocketbrain.workbench.fileColors.v1:'));

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush();
  assert.equal(field('Enable file colors').checked, true);
  assert.equal(field('Use in editor tabs').checked, true);
  assert.deepEqual([field('Use in project view').checked, field('Use in project view').disabled], [true, true]);
  assert.ok(button('Manage scopes…'), 'the scope-management link stays in the File Colors page');
  addScope('Files');
  assert.equal(field('Color for Files').value, '#b8cbe8');
  field('Color for Files').value = '#3377aa';
  field('Color for Files').listeners.get('change')();
  assert.deepEqual(stored(), []);
  assert.equal(activeTab.style.backgroundColor, 'initial', 'staged color is not painted');
  button('Cancel').click();
  assert.deepEqual(stored(), []);

  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  addScope('Files');
  field('Color for Files').value = '#3377aa';
  field('Color for Files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(stored().length, 1);
  assert.deepEqual(JSON.parse(stored()[0][1]).associations, [{ scopeId: 'files', color: '#3377aa' }]);
  assert.equal(activeTab.style.backgroundColor, '#3377aa');
  assert.deepEqual(priorities.at(-1), ['background-color', '#3377aa', 'important']);
  field('Enable file colors').checked = false;
  field('Enable file colors').listeners.get('change')();
  button('Cancel').click();
  assert.equal(activeTab.style.backgroundColor, '#3377aa', 'Cancel keeps the last applied color');
  assert.equal(JSON.parse(stored()[0][1]).enabled, true);

  const reopened = createWorkbench('datagrip', false, 1, [], {
    profileStorage, workspaceFolders: [folder], activeEditor: { resource }
  });
  await reopened.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  const savedFields = descendants(reopened.root.querySelector('.rb-settings-backdrop').children[0]);
  assert.equal(savedFields.find(element => element.attributes.get('aria-label') === 'Color for Files').value, '#3377aa');
  // A modern Code OSS tab paints its fill over the tab background, so the color goes on the fill.
  const fill = document.createElement('div'); fill.className = 'tab-fill'; activeTab.append(fill);
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  field('Color for Files').value = '#2266aa'; field('Color for Files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(fill.style.backgroundColor, '#2266aa');
  assert.equal(activeTab.style.backgroundColor, 'initial', 'the earlier color on the tab itself is taken back');
  button('Cancel').click();
});

function realFileScopeService() {
  const values = new Map(), registered = new Map();
  class Emitter {
    constructor() { this.event = () => ({ dispose() {} }); }
    fire() {}
    dispose() {}
  }
  const context = { subscriptions: [], workspaceState: {
    get: key => values.get(key),
    async update(key, value) { values.set(key, value); }
  } };
  const vscode = { EventEmitter: Emitter, workspace: { isTrusted: true }, commands: {
    registerCommand(id, handler) { registered.set(id, handler); return { dispose() { registered.delete(id); } }; }
  } };
  const service = registerDataGripFileScopes(context, vscode, { getMode: () => 'datagrip' });
  const externalCommands = Object.fromEntries(Object.values(fileScopeCommands).map(id =>
    [id, (...args) => registered.get(id)(...args)]));
  return { service, externalCommands };
}

test('DataGrip File Colors respects real numeric scope revisions and withholds a stale match', async () => {
  const profileStorage = new Map();
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/query.sql' };
  const { service, externalCommands } = realFileScopeService();
  await service.save([{ id: 'scope:sql', name: 'SQL files', pattern: 'file:*.sql' }], 0);
  let stale = false;
  const calls = [];
  const matches = externalCommands[fileScopeCommands.matches];
  externalCommands[fileScopeCommands.matches] = async request => {
    calls.push(request);
    if (stale) {
      stale = false;
      await service.save(service.snapshot().scopes, service.snapshot().revision);
    }
    return matches(request);
  };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    profileStorage, workspaceFolders: [folder], activeEditor: { resource },
    externalCommands
  });
  const document = workbench.root.ownerDocument;
  const activeTab = document.createElement('div'); activeTab.style.backgroundColor = '';
  const nativeQuery = workbench.root.querySelectorAll.bind(workbench.root);
  workbench.root.querySelectorAll = selector => selector.includes('.tab.active') ? [activeTab] : nativeQuery(selector);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' &&
    (element.textContent === label || element.attributes.get('aria-label') === label));
  const addScope = name => { button('Add').click();
    descendants(dialog()).find(element => element.attributes.get('role') === 'menuitem' && element.textContent === name).click(); };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush(); await flush();
  addScope('Files');
  field('Color for Files').value = '#cc5544'; field('Color for Files').listeners.get('change')();
  addScope('SQL files');
  field('Color for SQL files').value = '#2255bb'; field('Color for SQL files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#cc5544', 'the first matching scope in the list gives the color');
  assert.equal(button('Up').disabled, false, 'the added row is selected');
  button('Up').click();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#2255bb');
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))),
    { scopeId: 'scope:sql', relativePath: 'src/query.sql', expectedRevision: 1 });
  stale = true;
  workbench.updateContext('rocketbrain.workspaceMode', 'intellij');
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '', 'stale scope matching does not retain a misleading color');
});

test('DataGrip Scopes Apply repaints an unchanged tab when its named scope changes or is removed', async () => {
  const { service, externalCommands } = realFileScopeService();
  await service.save([{ id: 'scope:sql', name: 'SQL files', pattern: 'file:*.sql' }], 0);
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/query.sql' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    profileStorage: new Map(), workspaceFolders: [folder], activeEditor: { resource }, externalCommands
  });
  const document = workbench.root.ownerDocument;
  const activeTab = document.createElement('div'); activeTab.style.backgroundColor = '';
  const nativeQuery = workbench.root.querySelectorAll.bind(workbench.root);
  workbench.root.querySelectorAll = selector => selector.includes('.tab.active') ? [activeTab] : nativeQuery(selector);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' &&
    (element.textContent === label || element.attributes.get('aria-label') === label));
  const addScope = name => { button('Add').click();
    descendants(dialog()).find(element => element.attributes.get('role') === 'menuitem' && element.textContent === name).click(); };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush(); await flush();
  addScope('SQL files');
  field('Color for SQL files').value = '#2255bb'; field('Color for SQL files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#2255bb');
  button('Manage scopes…').click(); await flush(); await flush();
  assert.ok(descendants(dialog()).some(element => element.textContent === 'Appearance & Behavior › Scopes'));
  field('Pattern').value = 'file:*.java'; field('Pattern').listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(service.snapshot().revision, 2);
  assert.equal(activeTab.style.backgroundColor, '', 'changed scope clears the stale active-tab background');
  field('Pattern').value = 'file:*.sql'; field('Pattern').listeners.get('input')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#2255bb', 'restored scope repaints the unchanged tab');
  button('Remove Scope').click(); button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '', 'deleted scope clears the active-tab background');
});

test('DataGrip File Colors can select the last of 32 saved scopes', async () => {
  const { service, externalCommands } = realFileScopeService();
  const scopes = Array.from({ length: 32 }, (_, index) => ({
    id: `scope:s${index + 1}`, name: `Scope ${index + 1}`, pattern: 'file:*.sql'
  }));
  await service.save(scopes, 0);
  // An attached project folder makes the page editable; the list under Add holds every saved scope.
  const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage: new Map(), externalCommands,
    workspaceFolders: [{ name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } }] });
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' &&
    (element.textContent === label || element.attributes.get('aria-label') === label));
  const addScope = name => { button('Add').click();
    descendants(dialog()).find(element => element.attributes.get('role') === 'menuitem' && element.textContent === name).click(); };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush(); await flush();
  addScope('Scope 32');
  assert.ok(field('Color for Scope 32'));
});

test('DataGrip File Colors falls back to Files when a saved named scope is deleted', async () => {
  const { service, externalCommands } = realFileScopeService();
  await service.save([{ id: 'scope:sql', name: 'SQL files', pattern: 'file:*.sql' }], 0);
  const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
  const resource = { scheme: 'file', authority: '', path: '/workspace/demo/src/query.sql' };
  const workbench = createWorkbench('datagrip', false, 1, [], {
    profileStorage: new Map(), workspaceFolders: [folder], activeEditor: { resource }, externalCommands
  });
  const document = workbench.root.ownerDocument;
  const activeTab = document.createElement('div'); activeTab.style.backgroundColor = '';
  const nativeQuery = workbench.root.querySelectorAll.bind(workbench.root);
  workbench.root.querySelectorAll = selector => selector.includes('.tab.active') ? [activeTab] : nativeQuery(selector);
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
  const field = label => descendants(dialog()).find(element => element.attributes.get('aria-label') === label);
  const button = label => descendants(dialog()).find(element => element.tag === 'button' &&
    (element.textContent === label || element.attributes.get('aria-label') === label));
  const addScope = name => { button('Add').click();
    descendants(dialog()).find(element => element.attributes.get('role') === 'menuitem' && element.textContent === name).click(); };
  await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
  await flush(); await flush();
  addScope('SQL files');
  field('Color for SQL files').value = '#2255bb'; field('Color for SQL files').listeners.get('change')();
  addScope('Files');
  field('Color for Files').value = '#cc5544'; field('Color for Files').listeners.get('change')();
  button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#2255bb');
  button('Manage scopes…').click(); await flush(); await flush();
  button('Remove Scope').click(); button('Apply').click(); await flush(); await flush();
  assert.equal(activeTab.style.backgroundColor, '#cc5544');
});

test('File Colors has the original layout: check boxes on one line, a table with its own buttons, the order rule and the link',
  async () => {
    const folder = { name: 'demo', uri: { scheme: 'file', authority: '', path: '/workspace/demo' } };
    const { externalCommands, service } = realFileScopeService();
    await service.save([{ id: 'scope:sql', name: 'SQL files', pattern: 'file:*.sql' }], 0);
    const workbench = createWorkbench('datagrip', false, 1, [], { profileStorage: new Map(), workspaceFolders: [folder],
      externalCommands });
    const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
    const dialog = () => workbench.root.querySelector('.rb-settings-backdrop')?.children[0];
    const all = () => descendants(dialog());
    const tool = label => all().find(element => element.tag === 'button' && element.attributes.get('aria-label') === label);
    const menuItems = () => all().filter(element => element.attributes.get('role') === 'menuitem').map(element => element.textContent);
    await workbench.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-colors' });
    await flush(); await flush();
    const line = all().find(element => element.className === 'rb-settings-line');
    assert.deepEqual(line.children.map(row => [row.dataset.kind, row.children[0].textContent]),
      [['checkbox', 'Enable file colors'], ['checkbox', 'Use in editor tabs'], ['checkbox', 'Use in project view']]);
    assert.equal(all().some(element => element.className === 'rb-settings-note'), false, 'no Rocketbrain note');
    const toolbar = all().find(element => element.className === 'rb-file-colors-toolbar');
    assert.deepEqual(toolbar.children.map(button => [button.attributes.get('aria-label'), button.disabled]),
      [['Add', false], ['Remove', true], ['Up', true], ['Down', true]]);
    assert.deepEqual(all().filter(element => element.attributes.get('role') === 'columnheader').map(cell => cell.textContent),
      ['Scope', 'Color', 'Share through VCS']);
    assert.equal(all().find(element => element.className === 'rb-file-colors-hint').textContent,
      'Files can belong to several scopes. If there are two colors for one scope, the color of the first scope in the list is used.');
    const link = all().find(element => element.tag === 'button' && element.textContent === 'Manage scopes…');
    assert.ok(link.className.includes('rb-clone-link'));
    // Add lists the scopes without a color; Escape closes the list.
    tool('Add').click();
    assert.deepEqual(menuItems(), ['Files', 'SQL files']);
    all().find(element => element.className === 'rb-file-colors-add-menu').listeners.get('keydown')({ key: 'Escape',
      stopPropagation() {} });
    assert.deepEqual(menuItems(), []);
    tool('Add').click(); all().find(element => element.attributes.get('role') === 'menuitem' && element.textContent === 'Files').click();
    tool('Add').click(); assert.deepEqual(menuItems(), ['SQL files']);
    all().find(element => element.attributes.get('role') === 'menuitem').click();
    const rows = () => all().filter(element => element.className?.startsWith('rb-file-color-row'))
      .map(row => [row.attributes.get('aria-label'), row.attributes.get('aria-selected')]);
    assert.deepEqual(rows(), [['Files', 'false'], ['SQL files', 'true']]);
    assert.deepEqual(['Remove', 'Up', 'Down'].map(label => tool(label).disabled), [false, false, true]);
    // A row is selected by its scope cell; Remove takes the selected row out.
    all().find(element => element.attributes.get('role') === 'gridcell' && element.textContent === 'Files').click();
    assert.deepEqual(rows(), [['Files', 'true'], ['SQL files', 'false']]);
    assert.deepEqual(['Remove', 'Up', 'Down'].map(label => tool(label).disabled), [false, true, false]);
    tool('Remove').click();
    assert.deepEqual(rows(), [['SQL files', 'true']]);
    assert.equal(all().find(element => element.attributes.get('aria-label') === 'Share SQL files through VCS').disabled, true);
  });
