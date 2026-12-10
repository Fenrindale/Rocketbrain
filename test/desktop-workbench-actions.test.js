'use strict';

// Tool window bar composition (0.174.0), the Reformat File, File Path and Copy windows (0.175.0) and the Project JDK
// banner (0.176.0).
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
  assert.equal(focused, 3, 'Cancel also returns to the editor');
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
    activeEditor: { resource: { scheme: 'file', fsPath: 'd:\\Work\\menu-observe\\src\\App.java', path: '/D:/Work/menu-observe/src/App.java' } } });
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
    { get: () => ({}) }, { name: 'observe.sql', directory: 'd:\\Work\\menu-observe',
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
  // As in the originals: ?, Open in editor, then OK and Cancel.
  assert.deepEqual(footer.children.map(child => child.textContent ?? child.children[1].textContent), ['?', 'Open in editor', 'OK', 'Cancel']);
  assert.equal(footer.children[0].disabled, true);
  assert.equal(footer.children[1].children[0].checked, true);
  footer.children[2].click();
  assert.equal((await running).action, 'copy');
  workbench.dispose();
});

test('a Java file shows Project JDK is not defined, and Setup SDK lists the JDKs found, Download JDK… and Add JDK from disk…', async () => {
  // A code editor: its container holds the banner and the editor, and layout() sets the editor's size.
  const layouts = [], focused = [];
  let size = { width: 800, height: 600 };
  const makeEditor = (path, container) => ({ getModel: () => ({ uri: { scheme: 'file', path } }),
    getContainerDomNode: () => container, getLayoutInfo: () => size,
    layout(dimension) { layouts.push([path, dimension]); if (dimension) size = dimension; },
    focus() { focused.push(path); },
    onDidChangeModel() { return { dispose() {} }; }, onDidDispose() { return { dispose() {} }; } });
  const controls = [], calls = [];
  const workbench = createWorkbench('intellij', false, 1, [], { visibleTextEditorControls: controls, externalCommands: {
    'rocketbrain.java.sdkBanner.choices': () => ({ jdks: [{ label: '25 Eclipse Temurin 25.0.1', path: 'C:\\jdks\\temurin-25' }],
      download: { version: '25', vendor: 'Eclipse Temurin', location: 'c:\\data\\java-engine' } }),
    'rocketbrain.java.sdkBanner.useJdk': path => calls.push(['use', path]),
    'rocketbrain.java.sdkBanner.addFromDisk': () => calls.push(['disk']),
    'rocketbrain.java.sdkBanner.install': () => calls.push(['install']) } });
  await flush();
  const box = () => {
    const container = workbench.root.ownerDocument.createElement('div');
    const view = workbench.root.ownerDocument.createElement('div');
    view.className = 'monaco-editor';
    container.append(view);
    return container;
  };
  const javaBox = box(), sqlBox = box();
  const java = makeEditor('/p/src/main/java/demo/App.java', javaBox);
  controls.push(java, { ...makeEditor('/p/observe.sql', sqlBox), layout: () => assert.fail('only Java editors make room') });
  const banners = () => javaBox.children.filter(child => child.className.split(' ').includes('rb-editor-banner'));
  assert.equal(banners().length, 0, 'nothing is missing yet');
  workbench.updateContext('rocketbrain.java.sdkBanner', 'jdk');
  assert.equal(banners().length, 1);
  assert.equal(sqlBox.children.length, 1, 'only Java files show the banner');
  const banner = javaBox.children[0];
  assert.equal(javaBox.children[1].className, 'monaco-editor', 'the banner comes before the editor');
  assert.deepEqual(banner.children.map(child => child.textContent ?? child.className), ['codicon codicon-warning rb-editor-banner-icon', 'Project JDK is not defined', 'Setup SDK']);
  assert.deepEqual({ ...size }, { width: 800, height: 568 }, 'the editor gives the banner its height, so no line hides under it');
  java.layout({ width: 900, height: 700 });
  assert.deepEqual({ ...size }, { width: 900, height: 668 }, 'and keeps doing so when the editor group resizes');

  const popup = () => workbench.root.querySelector('.rb-sdk-popup');
  const key = name => popup().listeners.get('keydown')({ key: name, preventDefault() {}, stopPropagation() {} });
  const open = async () => { banner.children[2].click(); await flush(); await flush(); };
  await open();
  assert.deepEqual(popup().children.map(row => row.attributes.get('role') === 'separator' ? '-' : row.children[1].textContent),
    ['25 Eclipse Temurin 25.0.1', '-', 'Download JDK…', 'Add JDK from disk…']);
  assert.equal(popup().children[0].attributes.get('aria-selected'), 'true');
  key('Enter');
  await flush(); await flush();
  assert.deepEqual(calls.at(-1), ['use', 'C:\\jdks\\temurin-25']);
  await open();
  key('End'); key('Enter');
  await flush(); await flush();
  assert.deepEqual(calls.at(-1), ['disk']);
  // Download JDK… shows the original's Version, Vendor and Location, then installs.
  await open();
  key('ArrowDown'); key('Enter');
  await flush(); await flush();
  const dialog = workbench.root.querySelector('.rb-dialog-backdrop').children[0];
  assert.equal(dialog.children[0].textContent, 'Download JDK');
  const form = dialog.children[1];
  assert.deepEqual(form.children.filter((_, index) => index % 2 === 0).map(label => label.textContent), ['Version:', 'Vendor:', 'Location:']);
  assert.equal(form.children[5].children[0].value, 'C:\\data\\java-engine', 'the drive letter is upper case, as Windows writes it');
  assert.deepEqual(dialog.children[2].children.map(button => button.textContent), ['Download', 'Cancel']);
  dialog.children[2].children[0].click();
  await flush(); await flush();
  assert.deepEqual(calls.at(-1), ['install']);
  await open();
  key('Escape');
  await flush();
  assert.equal(popup(), undefined);
  assert.equal(calls.length, 3, 'Escape chooses nothing');
  assert.equal(focused.length, 4, 'the editor has the focus again after each choice and after Escape');
  assert.equal(focused.every(path => path.endsWith('App.java')), true);

  // A chosen JDK without the language engine: the same banner offers the engine.
  workbench.updateContext('rocketbrain.java.sdkBanner', 'engine');
  assert.equal(banners().length, 1);
  assert.deepEqual(banners()[0].children.map(child => child.textContent).slice(1), ['Java language engine is not installed', 'Install']);
  assert.deepEqual({ ...size }, { width: 900, height: 668 }, 'the new banner takes the same room');
  banners()[0].children[2].click();
  await flush();
  assert.deepEqual(calls.at(-1), ['install']);
  workbench.updateContext('rocketbrain.java.sdkBanner', '');
  assert.equal(banners().length, 0);
  assert.deepEqual({ ...size }, { width: 900, height: 700 }, 'the editor gets its room back');
  assert.equal(Object.hasOwn(java, 'layout'), true, 'the editor keeps its own layout');
  java.layout({ width: 900, height: 650 });
  assert.deepEqual({ ...size }, { width: 900, height: 650 });
  // The originals show it only in IntelliJ IDEA.
  workbench.updateContext('rocketbrain.java.sdkBanner', 'jdk');
  assert.equal(banners().length, 1);
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.equal(banners().length, 0);
  workbench.dispose();
});

test('IntelliJ IDEA F5 opens Copy Class for a class and the same Copy dialog as DataGrip for other files', async () => {
  let panelMaximized = false;
  const settings = { layout: { isPanelMaximized: () => panelMaximized } };
  const workbench = createWorkbench('intellij', false, 1, [], settings);
  await flush();
  const handler = id => workbench.commandRegistry.getCommand(id).handler;
  let running = handler('rocketbrain.desktop.copyClassDialog')({ get: () => ({}) },
    { qualifiedName: 'demo.app.App', name: 'App', packageName: 'demo.app', packages: ['demo.app', 'demo', 'demo.model'] });
  await flush();
  let dialog = workbench.root.querySelector('.rb-dialog-backdrop').children[0];
  assert.equal(dialog.children[0].textContent, 'Copy Class');
  assert.equal(dialog.children[1].textContent, 'Copy class demo.app.App');
  const form = dialog.children[2];
  const [name, destination] = form.children;
  assert.deepEqual([name, destination].map(field => field.children[0].textContent), ['New name', 'Destination package']);
  const footer = form.children.at(-1);
  const open = footer.children[1];
  assert.equal(form.children.length, 3, 'New name, Destination package and the button row');
  assert.equal(name.children[1].value, 'App');
  assert.deepEqual(name.children[1].selection, [0, 3], 'the whole name is selected');
  const packageInput = destination.children[1];
  assert.equal(packageInput.value, 'demo.app');
  const list = destination.children[2];
  assert.equal(list.tag, 'datalist');
  assert.equal(packageInput.attributes.get('list'), list.id, 'the package stays editable and offers the project\'s packages');
  assert.deepEqual(list.children.map(option => option.value), ['demo.app', 'demo', 'demo.model']);
  assert.equal(open.children[1].textContent, 'Open in editor');
  assert.equal(open.children[0].checked, true);
  assert.deepEqual(footer.children.map(child => child.textContent ?? '[Open in editor]'), ['?', '[Open in editor]', 'OK', 'Cancel']);
  name.children[1].value = 'Copy'; packageInput.value = 'demo.copied';
  footer.children[2].click();
  assert.deepEqual({ ...(await running).values }, { newName: 'Copy', destinationPackage: 'demo.copied', openInEditor: true });
  // Enter in a field presses OK, although the form has two text fields and no submit button.
  running = handler('rocketbrain.desktop.copyClassDialog')({ get: () => ({}) },
    { qualifiedName: 'demo.app.App', name: 'App', packageName: 'demo.app', packages: [] });
  await flush();
  dialog = workbench.root.querySelector('.rb-dialog-backdrop').children[0];
  const nameInput = dialog.children[2].children[0].children[1];
  nameInput.value = 'Entered';
  let stopped = false;
  dialog.listeners.get('keydown')({ key: 'Enter', target: nameInput, preventDefault() {}, stopPropagation() { stopped = true; } });
  const entered = await running;
  assert.equal(entered.action, 'copy');
  assert.equal(entered.values.newName, 'Entered');
  assert.equal(stopped, true);
  // Opened from a menu row, whose focus is gone with the menu, the dialog returns the focus to the editor.
  let editorFocused = 0, rowFocused = 0;
  settings.activeTextEditorControl = { focus() { editorFocused++; } };
  workbench.root.ownerDocument.activeElement = { isConnected: true, focus() { rowFocused++; },
    closest: selector => selector.includes('.monaco-menu-container') ? {} : null };
  running = handler('rocketbrain.desktop.copyClassDialog')({ get: () => ({}) },
    { qualifiedName: 'demo.app.App', name: 'App', packageName: 'demo.app', packages: [] });
  await flush();
  workbench.root.querySelector('.rb-dialog-backdrop').children[0].listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal((await running), undefined);
  assert.equal(editorFocused, 1);
  assert.equal(rowFocused, 0, 'not the menu row that had the focus');
  // A maximized tool window hides the editor, so that tool window gets the focus back.
  await workbench.openView('terminal');
  panelMaximized = true;
  workbench.events.length = 0;
  workbench.root.ownerDocument.activeElement = { isConnected: true, focus() { rowFocused++; },
    closest: selector => selector.includes('.monaco-menu-container') ? {} : null };
  running = handler('rocketbrain.desktop.copyClassDialog')({ get: () => ({}) },
    { qualifiedName: 'demo.app.App', name: 'App', packageName: 'demo.app', packages: [] });
  await flush();
  workbench.root.querySelector('.rb-dialog-backdrop').children[0].listeners.get('keydown')({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal((await running), undefined);
  assert.deepEqual(workbench.events.filter(event => event[0] === 'focus-part'), [['focus-part', 'workbench.parts.panel']]);
  assert.equal(editorFocused, 1);
  panelMaximized = false;

  running = handler('rocketbrain.desktop.copyProjectFileDialog')({ get: () => ({}) }, { name: 'pom.xml', directory: 'D:\\Work\\menu-observe',
    destinations: [{ label: 'menu-observe', path: 'D:\\Work\\menu-observe' }] });
  await flush();
  dialog = workbench.root.querySelector('.rb-dialog-backdrop').children[0];
  assert.equal(dialog.children[1].textContent, 'Copy file D:\\Work\\menu-observe\\pom.xml');
  assert.deepEqual(dialog.children[2].children[0].children[1].selection, [0, 3]);
  dialog.children[2].children.at(-1).children[3].click();
  assert.equal((await running).action, 'cancel');
  workbench.updateContext('rocketbrain.workspaceMode', 'datagrip');
  assert.throws(() => handler('rocketbrain.desktop.copyClassDialog')({ get: () => ({}) },
    { qualifiedName: 'App', name: 'App', packageName: '', packages: [] }), /Choose a Java class to copy/);
  workbench.dispose();
});

test('DataGrip File > Save As… opens Copy even though Code OSS has a Save As… row of its own', async () => {
  const workbench = createWorkbench('datagrip', false, 1, [], {});
  await flush();
  const title = item => item.command?.title?.value ?? item.command?.title ?? item.title;
  const row = workbench.openMenu('file').find(item => title(item) === 'Save As…');
  assert.equal(row.command.id, 'rocketbrain.db.files.copyItem', 'the recorded row keeps its own command, not workbench.action.files.saveAs');
  workbench.dispose();
});
