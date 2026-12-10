'use strict';

// Tool window bar composition (0.174.0) and the Reformat File, File Path and Copy windows (0.175.0).
const assert = require('node:assert/strict');
const { setImmediate: flush } = require('node:timers/promises');
const test = require('node:test');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');

test('the IntelliJ IDEA tool window bar keeps opened tool windows and shows build tools only in their projects', async () => {
  const profileStorage = new Map();
  const first = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  const shown = workbench => [...workbench.javaTools.children, ...workbench.javaBottomTools.children, ...workbench.javaRightTools.children]
    .filter(item => !item.hidden).map(item => item.attributes.get('aria-label'));
  assert.deepEqual(shown(first), ['Project', 'Structure', 'Services', 'Terminal', 'Problems', 'Version Control',
    'Notifications', 'Database Explorer']);
  first.button('Run').click();
  await flush();
  assert.ok(shown(first).includes('Run'), 'Run joins the bar once opened');
  first.updateContext('gitOpenRepositoryCount', 1);
  first.updateContext('rocketbrain.mavenProject', true);
  await flush();
  assert.deepEqual(shown(first), ['Project', 'Structure', 'Commit', 'Run', 'Services', 'Terminal', 'Problems', 'Version Control',
    'Notifications', 'Database Explorer', 'Maven']);
  first.dispose();
  // The project remembers which tool windows were opened.
  const second = createWorkbench('intellij', false, 1, [], { profileStorage });
  await flush();
  assert.ok(shown(second).includes('Run'));
  assert.equal(shown(second).includes('Find'), false);
  second.dispose();
});

test('Reformat File opens the recorded dialog and runs the chosen scope', async () => {
  const profileStorage = new Map();
  let selected = true, focused = 0;
  const editor = { getModel: () => ({ uri: { scheme: 'file', path: '/p/src/demo/App.java' } }),
    getSelection: () => ({ isEmpty: () => !selected }), getOption: () => false, focus() { focused++; } };
  const workbench = createWorkbench('intellij', false, 1, [], { profileStorage, activeTextEditorControl: editor });
  await flush();
  const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
  const open = () => workbench.commandRegistry.getCommand('rocketbrain.desktop.reformatFileDialog').handler({});
  const dialog = () => workbench.root.querySelector('.rb-dialog-backdrop')?.children[0];
  let running = open();
  await flush();
  assert.equal(dialog().attributes.get('aria-label'), 'Reformat File: App.java');
  const [heading, scope, options, footer] = dialog().children;
  assert.equal(heading.textContent, 'Reformat File: App.java');
  const choices = group => group.children.slice(1).flatMap(child => child.className === 'rb-dialog-option-grid' ? child.children : [child])
    .map(row => [row.children[1].textContent, row.children[0].disabled ? 'off' : row.children[0].checked ? 'checked' : 'on']);
  assert.equal(scope.children[0].textContent, 'Scope');
  assert.deepEqual(choices(scope), [['Only changes uncommitted to VCS', 'off'], ['Selected text', 'checked'], ['Whole file', 'on']]);
  assert.equal(options.children[0].textContent, 'Options');
  assert.deepEqual(choices(options), [['Optimize imports', 'on'], ['Rearrange code', 'off'], ['Code cleanup', 'off'], ['Do not keep line breaks', 'off']]);
  assert.deepEqual(footer.children.map(button => button.textContent), ['?', 'Run', 'Cancel']);
  options.children[1].children[0].children[0].checked = true;
  footer.children[1].click();
  await running;
  assert.equal(dialog(), undefined);
  assert.deepEqual(workbench.events.filter(event => event[0] === 'command' && event[1].startsWith('editor.action.')).map(event => event[1]),
    ['editor.action.organizeImports', 'editor.action.formatSelection']);
  assert.equal(focused, 1);
  // Without a selection the whole file is chosen; Optimize imports keeps its last state.
  selected = false;
  workbench.updateContext('gitOpenRepositoryCount', 1);
  running = open();
  await flush();
  assert.deepEqual(choices(dialog().children[1]), [['Only changes uncommitted to VCS', 'on'], ['Selected text', 'off'], ['Whole file', 'checked']]);
  assert.equal(dialog().children[2].children[1].children[0].children[0].checked, true);
  dialog().children[1].children[1].children[0].checked = true;
  dialog().children[1].children[3].children[0].checked = false;
  dialog().children[3].children[1].click();
  await running;
  assert.equal(workbench.events.filter(event => event[0] === 'command').at(-1)[1], 'editor.action.formatChanges');
  // Cancel runs nothing.
  const before = workbench.events.length;
  running = open();
  await flush();
  assert.deepEqual(choices(dialog().children[1]).map(row => row[1]), ['checked', 'off', 'on'], 'the uncommitted scope is remembered');
  dialog().children[3].children[2].click();
  await running;
  assert.equal(workbench.events.slice(before).some(event => event[0] === 'command' && event[1].startsWith('editor.action.')), false);
  workbench.dispose();
});

test('DataGrip Reformat File offers only the SQL options', async () => {
  const editor = { getModel: () => ({ uri: { scheme: 'file', path: '/p/observe.sql' } }),
    getSelection: () => ({ isEmpty: () => true }), getOption: () => false, focus() {} };
  const workbench = createWorkbench('datagrip', false, 1, [], { activeTextEditorControl: editor });
  await flush();
  const running = workbench.commandRegistry.getCommand('rocketbrain.desktop.reformatFileDialog').handler({});
  await flush();
  const dialog = workbench.root.querySelector('.rb-dialog-backdrop').children[0];
  assert.equal(dialog.children[0].textContent, 'Reformat File: observe.sql');
  assert.deepEqual(dialog.children[2].children[1].children.map(row => row.children[1].textContent), ['Code cleanup', 'Do not keep line breaks']);
  dialog.children[3].children[1].click();
  await running;
  assert.equal(workbench.events.filter(event => event[0] === 'command').at(-1)[1], 'editor.action.formatDocument');
  workbench.dispose();
});

test('File Path lists the file and the folders above it and opens the chosen one in File Explorer', async () => {
  const opened = [];
  const nativeHostService = { windowId: 1, async getWindows() { return []; }, async focusWindow() {},
    async showItemInFolder(path) { opened.push(['select', path]); }, async openExternal(url) { opened.push(['open', url]); return true; } };
  const workbench = createWorkbench('intellij', false, 1, [], { nativeHostService,
    activeEditor: { resource: { scheme: 'file', fsPath: 'D:\\Work\\menu-observe\\src\\App.java', path: '/D:/Work/menu-observe/src/App.java' } } });
  await flush();
  const popup = () => workbench.root.querySelector('.rb-file-path-popup');
  const key = name => popup().children[1].listeners.get('keydown')({ key: name, preventDefault() {}, stopPropagation() {} });
  let running = workbench.commandRegistry.getCommand('rocketbrain.desktop.showFilePath').handler({});
  await flush();
  assert.equal(popup().children[0].textContent, 'Show in Explorer');
  const rows = popup().children[1].children;
  assert.deepEqual(rows.map(row => [row.children[0].className, row.children[1].textContent]), [
    ['codicon codicon-file', 'App.java'], ['codicon codicon-folder', 'src'], ['codicon codicon-folder', 'menu-observe'],
    ['codicon codicon-folder', 'Work'], ['codicon codicon-folder', 'D:']]);
  assert.equal(rows[0].attributes.get('aria-selected'), 'true');
  key('Enter');
  await running;
  assert.equal(popup(), undefined);
  running = workbench.commandRegistry.getCommand('rocketbrain.desktop.showFilePath').handler({});
  await flush();
  key('ArrowDown'); key('ArrowDown');
  assert.equal(popup().children[1].children[2].attributes.get('aria-selected'), 'true');
  key('Enter');
  await running;
  running = workbench.commandRegistry.getCommand('rocketbrain.desktop.showFilePath').handler({});
  await flush();
  key('Escape');
  await running;
  assert.deepEqual(opened, [['select', 'D:\\Work\\menu-observe\\src\\App.java'], ['open', 'file:///D:/Work/menu-observe']]);
  workbench.dispose();
});

test('the DataGrip Copy dialog names the file, selects the name without its extension and puts OK first', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], {});
  await flush();
  const running = workbench.commandRegistry.getCommand('rocketbrain.desktop.copyProjectFileDialog').handler(
    { get: () => ({}) }, { name: 'observe.sql', directory: 'D:\\Work\\menu-observe',
      destinations: [{ label: 'menu-observe', path: 'D:\\Work\\menu-observe' }] });
  await flush();
  const dialog = workbench.root.querySelector('.rb-dialog-backdrop').children[0];
  assert.equal(dialog.children[0].textContent, 'Copy');
  assert.equal(dialog.children[1].textContent, 'Copy file D:\\Work\\menu-observe\\observe.sql');
  const form = dialog.children[2];
  const name = form.children[0].children[1];
  assert.equal(name.value, 'observe.sql');
  assert.deepEqual(name.selection, [0, 7]);
  const footer = form.children.at(-1);
  assert.deepEqual(footer.children.map(button => button.textContent), ['OK', 'Cancel']);
  footer.children[0].click();
  assert.equal((await running).action, 'copy');
  workbench.dispose();
});
